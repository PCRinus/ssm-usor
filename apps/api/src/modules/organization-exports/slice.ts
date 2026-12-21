import type { OrganizationExportKind } from '@ssm-usor/contracts';

import { fromDatabaseError } from '../../lib/db';
import { ApiError, errorMessage } from '../../lib/errors';
import { createPartChunker, createPartWriter, DEFAULT_PART_CHUNK_SIZE } from './archive';
import { listSliceFiles as defaultListSliceFiles } from './collect';
import { type OrganizationExportQueueDeps, resendNextForDonePart } from './queue';
import type { ArchiveFileSource, ListSliceFiles, SliceExport, SliceTarget } from './slice-source';

// Leave 8 MiB outside this budget for the emitted chunk while it uploads, so the reads in flight
// plus the pending and uploading chunks stay within 24 MiB per slice in steady state
// (peaking around 41 MiB when a single 25 MiB upload is admitted alone).
export const defaultReadAheadBudgetBytes = 16 * 1024 * 1024;
// A Worker invocation waits for the headers of six requests at once and queues the rest.
export const defaultMaxReadAheadFiles = 6;

export type PartChunkDescriptor = {
  path: string;
  size: number;
};

export type SliceEngineOptions = {
  listFiles?: ListSliceFiles;
  maxReadAheadFiles?: number;
  readAheadBudgetBytes?: number;
  chunkSize?: number;
  createAttemptId?: () => string;
};

type ReadAheadOutcome =
  { ok: true; bytes: Uint8Array; omissions: string[] } | { ok: false; error: unknown };

type ReadAheadSlot = {
  file: ArchiveFileSource;
  heldBytes: number;
  promise: Promise<ReadAheadOutcome>;
};

function omissionForReadError(path: string, error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.diagnosticCode === 'storage.404') {
    return `${path}: fișierul lipsește din stocare.`;
  }
  if (error.reason === 'dossier_too_large') {
    return `${path}: fișierul nu a putut fi exportat deoarece depășește dimensiunea permisă.`;
  }
  if (error.reason === 'annex_not_in_library') {
    return `${path}: o instrucțiune anexată nu se mai află în bibliotecă.`;
  }
  return null;
}

export async function runOrganizationExportSlice(
  deps: OrganizationExportQueueDeps,
  message: { exportId: string; partId: string },
  options: SliceEngineOptions = {}
): Promise<void> {
  const listFiles = options.listFiles ?? defaultListSliceFiles;
  const maxReadAheadFiles = options.maxReadAheadFiles ?? defaultMaxReadAheadFiles;
  const readAheadBudgetBytes = options.readAheadBudgetBytes ?? defaultReadAheadBudgetBytes;
  const chunkSize = options.chunkSize ?? DEFAULT_PART_CHUNK_SIZE;
  const attemptId = (options.createAttemptId ?? (() => crypto.randomUUID()))();

  const [exportResult, partResult] = await Promise.all([
    deps.db
      .from('organization_exports')
      .select('id, organization_id, kinds, include_archived, requested_at, state')
      .eq('id', message.exportId)
      .maybeSingle(),
    deps.db
      .from('organization_export_parts')
      .select('id, export_id, organization_id, slice_kind, client_id, folder_name, state')
      .eq('id', message.partId)
      .eq('export_id', message.exportId)
      .maybeSingle(),
  ]);
  if (exportResult.error) throw fromDatabaseError(exportResult.error, 'read export for slice');
  if (partResult.error) throw fromDatabaseError(partResult.error, 'read export part for slice');

  const exportRow = exportResult.data;
  const partRow = partResult.data;
  if (!exportRow || exportRow.state !== 'preparing' || !partRow) return;

  if (partRow.state === 'done') {
    await resendNextForDonePart(deps, exportRow.id);
    return;
  }

  const target: SliceTarget = {
    sliceKind: partRow.slice_kind,
    clientId: partRow.client_id,
    folderName: partRow.folder_name,
  };
  const sliceExport: SliceExport = {
    id: exportRow.id,
    organizationId: exportRow.organization_id,
    kinds: exportRow.kinds as OrganizationExportKind[],
    includeArchived: exportRow.include_archived,
    requestedAt: new Date(exportRow.requested_at),
  };

  const listing = await listFiles(deps, target, sliceExport);
  const files = [...listing.files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const writer = createPartWriter();
  const uploadedChunks: PartChunkDescriptor[] = [];
  const runtimeOmissions: string[] = [];
  // One chunk uploads while the next is read and filled; the budget above leaves room for it.
  let uploading: Promise<void> = Promise.resolve();
  async function uploadChunk(chunk: Uint8Array, index: number) {
    const path = `parts/${exportRow!.id}/${partRow!.id}/${attemptId}/${index}`;
    await deps.files.writeOrganizationExportChunk(path, chunk);
    uploadedChunks.push({ path, size: chunk.byteLength });
  }
  const chunker = createPartChunker(
    async (chunk, index) => {
      await uploading;
      uploading = uploadChunk(chunk, index);
      // The next await reports a failure; until then it must not count as unhandled.
      uploading.catch(() => {});
    },
    { maxChunkSize: chunkSize }
  );

  const readAheadQueue: ReadAheadSlot[] = [];
  let readAheadBytes = 0;
  let admitIndex = 0;

  function admitMore() {
    while (readAheadQueue.length < maxReadAheadFiles && admitIndex < files.length) {
      const file = files[admitIndex]!;
      // Storage reads carry their bucket cap as a hard limit; generated files omit maxBytes so
      // large CSV registers are never rejected and account their real length once generated.
      const hardLimit =
        file.maxBytes !== undefined
          ? file.size !== null && file.size >= 0
            ? Math.min(file.size, file.maxBytes)
            : file.maxBytes
          : undefined;
      const admissionBytes =
        file.expectedBytes ?? hardLimit ?? (file.size !== null && file.size >= 0 ? file.size : 0);
      if (
        readAheadQueue.length > 0 &&
        readAheadBytes + chunker.bufferedBytes() + admissionBytes > readAheadBudgetBytes
      ) {
        break;
      }

      const slotOmissions: string[] = [];
      const slot: ReadAheadSlot = {
        file,
        heldBytes: admissionBytes,
        promise: Promise.resolve()
          .then(() => file.read((omission) => slotOmissions.push(omission)))
          .then(
            (bytes): ReadAheadOutcome => {
              if (hardLimit !== undefined && bytes.byteLength > hardLimit) {
                readAheadBytes -= slot.heldBytes;
                slot.heldBytes = 0;
                return {
                  ok: false,
                  error: ApiError.conflict(
                    'dossier_too_large',
                    'The dossier exceeds its file size limit.'
                  ),
                };
              }
              readAheadBytes += bytes.byteLength - slot.heldBytes;
              slot.heldBytes = bytes.byteLength;
              return { ok: true, bytes, omissions: slotOmissions };
            },
            (error): ReadAheadOutcome => {
              readAheadBytes -= slot.heldBytes;
              slot.heldBytes = 0;
              return { ok: false, error };
            }
          ),
      };
      readAheadBytes += admissionBytes;
      readAheadQueue.push(slot);
      admitIndex += 1;
    }
  }

  async function removeAttemptChunksBestEffort() {
    if (uploadedChunks.length === 0) return;
    try {
      await deps.files.removeOrganizationExportObjects(uploadedChunks.map((chunk) => chunk.path));
    } catch (cleanupError) {
      console.error(
        `Attempt ${attemptId} chunks for part ${partRow!.id} were left for clean-up: ${errorMessage(cleanupError)}`
      );
    }
  }

  try {
    admitMore();

    while (readAheadQueue.length > 0) {
      const slot = readAheadQueue.shift()!;
      const outcome = await slot.promise;

      if (!outcome.ok) {
        const omission = omissionForReadError(slot.file.path, outcome.error);
        if (omission === null) throw outcome.error;
        runtimeOmissions.push(omission);
      } else {
        if (outcome.omissions.length > 0) {
          runtimeOmissions.push(...outcome.omissions);
        }
        const written = writer.add({
          name: slot.file.path,
          bytes: outcome.bytes,
          modifiedAt: slot.file.modifiedAt,
        });
        await chunker.write(written.header);
        await chunker.write(written.bytes);

        readAheadBytes -= slot.heldBytes;
        slot.heldBytes = 0;
      }

      admitMore();
    }

    await chunker.flush();
    await uploading;
  } catch (error) {
    if (readAheadQueue.length > 0) {
      await Promise.allSettled(readAheadQueue.map((slot) => slot.promise));
      readAheadQueue.length = 0;
    }
    await Promise.allSettled([uploading]);
    await removeAttemptChunksBestEffort();
    throw error;
  }

  const recordedOmissions = [...listing.omissions, ...runtimeOmissions];

  let rpcResult: {
    recorded: boolean;
    start_join: boolean;
    export_id: string | null;
  } | null = null;
  let rpcError: unknown = null;
  try {
    const { data, error } = await deps.db.rpc('complete_organization_export_part', {
      p_part_id: partRow.id,
      p_chunks: uploadedChunks,
      p_entries: [...writer.entries()],
      p_omissions: recordedOmissions,
      p_attempt_id: attemptId,
    });
    if (error) throw fromDatabaseError(error, 'complete organization export part');
    rpcResult = (Array.isArray(data) ? data[0] : data) ?? null;
    if (!rpcResult) {
      throw new Error(`complete_organization_export_part returned no row for part ${partRow.id}`);
    }
  } catch (error) {
    rpcError = error;
  }

  if (rpcError !== null) {
    // Re-read before touching chunks: a timed-out RPC may have already committed our attempt.
    const { data: reread, error: rereadError } = await deps.db
      .from('organization_export_parts')
      .select('id, state, attempt_id')
      .eq('id', partRow.id)
      .eq('export_id', exportRow.id)
      .maybeSingle();
    if (rereadError) throw rpcError;

    if (reread?.state === 'done') {
      if (reread.attempt_id === attemptId) {
        try {
          await resendNextForDonePart(deps, exportRow.id);
        } catch (resendError) {
          console.error(
            `Follow-on message after committed part ${partRow.id} was not sent: ${errorMessage(resendError)}`
          );
        }
        return;
      }
      await removeAttemptChunksBestEffort();
      return;
    }

    throw rpcError;
  }

  if (!rpcResult!.recorded) {
    await removeAttemptChunksBestEffort();
    return;
  }

  // The slice is recorded in the database; a send failure here must not throw and trigger a
  // retry or failure of the export, because the watchdog re-sends untaken work.
  if (rpcResult!.start_join) {
    if (!deps.queue) {
      console.error(
        `Join message for export ${exportRow.id} was not sent: EXPORT_QUEUE is not configured`
      );
      return;
    }
    try {
      await deps.queue.send({ type: 'join', exportId: exportRow.id });
    } catch (sendError) {
      console.error(
        `Join message for export ${exportRow.id} was not sent: ${errorMessage(sendError)}`
      );
    }
  }
}
