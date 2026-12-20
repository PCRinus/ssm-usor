import type { OrganizationExportKind } from '@ssm-usor/contracts';
import { z } from 'zod';

import type { AdminClient } from '../../lib/admin-db';
import { everyRow, fromDatabaseError } from '../../lib/db';
import { ApiError, errorMessage } from '../../lib/errors';
import {
  canAdmitToReadAhead,
  createPartChunker,
  createPartWriter,
  DEFAULT_PART_CHUNK_SIZE,
  DEFAULT_SLICE_MEMORY_BUDGET,
} from './archive';
import { listSliceFiles as defaultListSliceFiles } from './collect';
import { type OrganizationExportQueueDeps, resendNextForDonePart } from './queue';
import {
  type ArchiveFileSource,
  compareArchiveFileKeys,
  type ListSliceFiles,
  type SliceCursor,
  type SliceExport,
  type SliceListingContext,
  type SliceTarget,
} from './slice-source';

export const defaultMaxSliceBytes = 500 * 1024 * 1024;
export const defaultMaxSliceFiles = 1_000;
export const defaultMaxSliceDurationMs = 10 * 60 * 1000;
export const defaultMaxReadAheadFiles = 6;
// Largest single-file upload cap across buckets (client-files and work-accident-statements).
export const defaultUnknownFileMaxBytes = 25 * 1024 * 1024;

export type PartChunkDescriptor = {
  path: string;
  size: number;
};

export type SliceEngineOptions = {
  listFiles?: ListSliceFiles;
  maxBytes?: number;
  maxFiles?: number;
  maxDurationMs?: number;
  maxReadAheadFiles?: number;
  readAheadBudgetBytes?: number;
  chunkSize?: number;
  now?: () => Date;
  createAttemptId?: () => string;
};

const sliceCursorSchema: z.ZodType<SliceCursor> = z.object({
  afterKey: z.string().min(1),
  folders: z.record(z.string(), z.string()).optional(),
});

const entryNameSchema = z.array(z.object({ name: z.string().min(1) }));

type ReadAheadOutcome =
  { ok: true; bytes: Uint8Array; omissions: string[] } | { ok: false; error: unknown };

type ReadAheadSlot = {
  file: ArchiveFileSource;
  heldBytes: number;
  promise: Promise<ReadAheadOutcome>;
};

function parseSliceCursor(cursor: unknown): SliceCursor | null {
  if (cursor === null || cursor === undefined) return null;
  return sliceCursorSchema.parse(cursor);
}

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

async function loadEarlierPartPaths(
  db: AdminClient,
  exportId: string,
  partOrder: number,
  continuation: number
): Promise<string[]> {
  if (continuation <= 0) return [];
  const earlierParts = await everyRow(
    (from, to) =>
      db
        .from('organization_export_parts')
        .select('entries')
        .eq('export_id', exportId)
        .eq('part_order', partOrder)
        .eq('state', 'done')
        .lt('continuation', continuation)
        .order('continuation')
        .range(from, to),
    'load earlier export part entries'
  );
  const paths: string[] = [];
  for (const part of earlierParts) {
    const parsed = entryNameSchema.safeParse(part.entries);
    if (parsed.success) {
      for (const entry of parsed.data) paths.push(entry.name);
    }
  }
  return paths;
}

async function stampSliceTaken(
  db: AdminClient,
  exportRow: { id: string; first_slice_taken_at: string | null; last_progressed_at: string | null },
  partRow: { id: string; taken_at: string | null },
  nowIso: string
) {
  if (partRow.taken_at === null) {
    const { error: partError } = await db
      .from('organization_export_parts')
      .update({ taken_at: nowIso })
      .eq('id', partRow.id)
      .eq('state', 'pending')
      .is('taken_at', null);
    if (partError) throw fromDatabaseError(partError, 'stamp export part taken_at');
  }

  if (exportRow.first_slice_taken_at === null && exportRow.last_progressed_at === null) {
    const { data, error } = await db
      .from('organization_exports')
      .update({ first_slice_taken_at: nowIso, last_progressed_at: nowIso })
      .eq('id', exportRow.id)
      .eq('state', 'preparing')
      .is('first_slice_taken_at', null)
      .is('last_progressed_at', null)
      .select('id')
      .maybeSingle();
    if (error) throw fromDatabaseError(error, 'stamp first_slice_taken_at on export');
    if (data) return;
  }

  // Only fill null stamps on slice start so a retrying or watchdog-resent slice that crashes
  // before completing cannot advance last_progressed_at and mask a stall.
  if (exportRow.first_slice_taken_at === null) {
    const { error } = await db
      .from('organization_exports')
      .update({ first_slice_taken_at: nowIso })
      .eq('id', exportRow.id)
      .eq('state', 'preparing')
      .is('first_slice_taken_at', null);
    if (error) throw fromDatabaseError(error, 'stamp first_slice_taken_at on export');
  }

  if (exportRow.last_progressed_at === null) {
    const { error } = await db
      .from('organization_exports')
      .update({ last_progressed_at: nowIso })
      .eq('id', exportRow.id)
      .eq('state', 'preparing')
      .is('last_progressed_at', null);
    if (error) throw fromDatabaseError(error, 'stamp last_progressed_at on export');
  }
}

export async function runOrganizationExportSlice(
  deps: OrganizationExportQueueDeps,
  message: { exportId: string; partId: string },
  options: SliceEngineOptions = {}
): Promise<void> {
  const now = options.now ?? (() => new Date());
  const startedAtMs = now().getTime();
  const listFiles = options.listFiles ?? defaultListSliceFiles;
  const maxBytes = options.maxBytes ?? defaultMaxSliceBytes;
  const maxFiles = options.maxFiles ?? defaultMaxSliceFiles;
  const maxDurationMs = options.maxDurationMs ?? defaultMaxSliceDurationMs;
  const maxReadAheadFiles = options.maxReadAheadFiles ?? defaultMaxReadAheadFiles;
  const readAheadBudgetBytes = options.readAheadBudgetBytes ?? DEFAULT_SLICE_MEMORY_BUDGET;
  const chunkSize = options.chunkSize ?? DEFAULT_PART_CHUNK_SIZE;
  const attemptId = (options.createAttemptId ?? (() => crypto.randomUUID()))();

  const [exportResult, partResult] = await Promise.all([
    deps.db
      .from('organization_exports')
      .select(
        'id, organization_id, kinds, include_archived, requested_at, state, first_slice_taken_at, last_progressed_at'
      )
      .eq('id', message.exportId)
      .maybeSingle(),
    deps.db
      .from('organization_export_parts')
      .select(
        'id, export_id, organization_id, slice_kind, client_id, folder_name, part_order, continuation, cursor, state, taken_at'
      )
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
    await resendNextForDonePart(deps, exportRow.id, partRow);
    return;
  }

  await stampSliceTaken(deps.db, exportRow, partRow, now().toISOString());

  const cursor = parseSliceCursor(partRow.cursor);
  const existingPaths = await loadEarlierPartPaths(
    deps.db,
    exportRow.id,
    partRow.part_order,
    partRow.continuation
  );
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
  const listingContext: SliceListingContext = {
    ...(cursor?.afterKey ? { afterKey: cursor.afterKey } : {}),
    ...(cursor?.folders ? { folders: cursor.folders } : {}),
    ...(existingPaths.length > 0 ? { existingPaths } : {}),
  };

  const listing = await listFiles(deps, target, sliceExport, listingContext);
  const sortedFiles = [...listing.files].sort((a, b) => compareArchiveFileKeys(a.key, b.key));
  const remainingFiles = cursor
    ? sortedFiles.filter((file) => compareArchiveFileKeys(file.key, cursor.afterKey) > 0)
    : sortedFiles;

  const writer = createPartWriter();
  const uploadedChunks: PartChunkDescriptor[] = [];
  const runtimeOmissions: string[] = [];
  const chunker = createPartChunker(
    async (chunk, index) => {
      const path = `parts/${exportRow.id}/${partRow.id}/${attemptId}/${index}`;
      await deps.files.writeOrganizationExportChunk(path, chunk);
      uploadedChunks.push({ path, size: chunk.byteLength });
    },
    { maxChunkSize: chunkSize }
  );

  const hardEndIndex = Math.min(remainingFiles.length, maxFiles);
  const readAheadQueue: ReadAheadSlot[] = [];
  let readAheadBytes = 0;
  let admitIndex = 0;
  let filesProcessed = 0;
  let nextCursor: SliceCursor | null = null;

  function admitMore() {
    while (readAheadQueue.length < maxReadAheadFiles && admitIndex < hardEndIndex) {
      const file = remainingFiles[admitIndex]!;
      const cap = file.maxBytes ?? defaultUnknownFileMaxBytes;
      // Known sizes are bounded by their bucket cap; unknown sizes count as the bucket cap so
      // large unread files do not stack in memory.
      const estimatedSize = file.size !== null && file.size >= 0 ? Math.min(file.size, cap) : cap;
      const chunkBufferedBytes = chunker.bufferedBytes();
      const allowed =
        readAheadQueue.length === 0
          ? canAdmitToReadAhead({
              fileSize: estimatedSize,
              readAheadBytes: 0,
              chunkBufferedBytes,
              budgetBytes: readAheadBudgetBytes,
            })
          : readAheadBytes + chunkBufferedBytes + estimatedSize <= readAheadBudgetBytes &&
            canAdmitToReadAhead({
              fileSize: estimatedSize,
              readAheadBytes,
              chunkBufferedBytes,
              budgetBytes: readAheadBudgetBytes,
            });
      if (!allowed) break;

      const slotOmissions: string[] = [];
      const slot: ReadAheadSlot = {
        file,
        heldBytes: estimatedSize,
        promise: Promise.resolve()
          .then(() => file.read((omission) => slotOmissions.push(omission)))
          .then(
            (bytes): ReadAheadOutcome => {
              if (bytes.byteLength > estimatedSize) {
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
      readAheadBytes += estimatedSize;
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

      filesProcessed += 1;
      const reachedCut =
        filesProcessed >= maxFiles ||
        writer.size() >= maxBytes ||
        now().getTime() - startedAtMs >= maxDurationMs;

      if (reachedCut) {
        if (filesProcessed < remainingFiles.length) {
          const folders = listing.folders ?? cursor?.folders;
          nextCursor = {
            afterKey: slot.file.key,
            ...(folders ? { folders } : {}),
          };
        }
        break;
      }

      admitMore();
    }

    if (readAheadQueue.length > 0) {
      await Promise.allSettled(readAheadQueue.map((slot) => slot.promise));
      readAheadQueue.length = 0;
    }

    await chunker.flush();
  } catch (error) {
    if (readAheadQueue.length > 0) {
      await Promise.allSettled(readAheadQueue.map((slot) => slot.promise));
      readAheadQueue.length = 0;
    }
    await removeAttemptChunksBestEffort();
    throw error;
  }

  // Only continuation 0 records listing-level omissions so continuations never duplicate them;
  // runtime omissions belong to the part that attempted each missing file.
  const recordedOmissions = [
    ...(partRow.continuation === 0 ? listing.omissions : []),
    ...runtimeOmissions,
  ];

  let rpcResult: {
    recorded: boolean;
    next_part_id: string | null;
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
      p_next_cursor: nextCursor,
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
      .select('id, state, attempt_id, part_order, continuation')
      .eq('id', partRow.id)
      .eq('export_id', exportRow.id)
      .maybeSingle();
    if (rereadError) throw rpcError;

    if (reread?.state === 'done') {
      if (reread.attempt_id === attemptId) {
        try {
          await resendNextForDonePart(deps, exportRow.id, reread);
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
  if (rpcResult!.next_part_id) {
    if (!deps.queue) {
      console.error(
        `Continuation slice ${rpcResult!.next_part_id} for export ${exportRow.id} was not sent: EXPORT_QUEUE is not configured`
      );
      return;
    }
    try {
      await deps.queue.send({
        type: 'slice',
        exportId: exportRow.id,
        partId: rpcResult!.next_part_id,
      });
    } catch (sendError) {
      console.error(
        `Continuation slice ${rpcResult!.next_part_id} for export ${exportRow.id} was not sent: ${errorMessage(sendError)}`
      );
    }
  }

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
