import {
  type OrganizationExportKind,
  organizationExportKindLabels,
  organizationExportKinds,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import type { AdminClient } from '../../lib/admin-db';
import { everyRow, fromDatabaseError } from '../../lib/db';
import { errorMessage } from '../../lib/errors';
import { hex } from '../../lib/hash';
import { printedDay, romanianTime } from '../../lib/romanian';
import {
  type ArchiveJoinData,
  type ArchiveLayoutInput,
  archiveTotalLength,
  buildArchiveJoinData,
  recutStream,
  RESUMABLE_UPLOAD_CHUNK_SIZE,
  type ZipEntryRecord,
} from './archive';
import { retentionExpiresAt } from './expiry';
import { failOrganizationExport, sendExportReadyEmail } from './notifications';
import { archiveFileName } from './planning';
import type { OrganizationExportQueueDeps } from './queue';
import {
  createResumableUpload,
  getResumableUploadOffset,
  patchResumableUploadChunk,
  storageObjectKeyFromFileName,
} from './resumable-upload';

export const maxArchiveSizeBytes = 5 * 1024 * 1024 * 1024;
export const defaultMaxJoinDurationMs = 13 * 60 * 1000;
export const defaultJoinLeaseStaleMs = 2 * 60 * 1000;
export const joinLiveLeaseRetryDelaySeconds = 150;
export const defaultJoinHeartbeatIntervalMs = 30 * 1000;
export const defaultMaxOffsetConflictRetries = 5;

export type JoinEngineOptions = {
  maxArchiveSizeBytes?: number;
  maxDurationMs?: number;
  leaseStaleMs?: number;
  heartbeatIntervalMs?: number;
  chunkSize?: number;
  maxConflictRetries?: number;
  now?: () => Date;
  createLeaseHolder?: () => string;
  createAttemptId?: () => string;
};

const partChunkSchema = z.object({
  path: z.string().min(1),
  size: z.int().nonnegative(),
});

const zipEntryRecordSchema: z.ZodType<ZipEntryRecord> = z.object({
  name: z.string().min(1),
  size: z.int().nonnegative(),
  crc: z.int().nonnegative(),
  flags: z.int().nonnegative(),
  dosTime: z.int().nonnegative(),
  dosDate: z.int().nonnegative(),
  offset: z.int().nonnegative(),
});

const partChunksSchema = z.array(partChunkSchema);
const partEntriesSchema = z.array(zipEntryRecordSchema);
const partOmissionsSchema = z.array(z.string());

// PostgREST reads and writes bytea as hex text with a `\x` prefix.
const toByteaHex = (bytes: Uint8Array) => `\\x${hex(bytes)}`;

function fromByteaHex(text: string): Uint8Array {
  const value = text.startsWith('\\x') ? text.slice(2) : text;
  if (value.length === 0) return new Uint8Array(0);
  return Uint8Array.from(value.match(/../g) ?? [], (pair) => parseInt(pair, 16));
}

function postgrestFilterValue(value: string): string {
  if (!/[,()."\\]/.test(value)) return value;
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function formatArchiveManifest(input: {
  organizationName: string;
  requestedAt: string;
  requestedByName: string | null;
  kinds: readonly OrganizationExportKind[];
  includeArchived: boolean;
  fileCount: number;
  omissions: readonly string[];
}): string {
  const selected = new Set(input.kinds);
  const orderedKinds = [
    ...organizationExportKinds.filter((kind) => selected.has(kind)),
    ...input.kinds.filter((kind) => !organizationExportKinds.includes(kind)),
  ];

  const lines = [
    'Arhiva organizației',
    '',
    `Organizație: ${input.organizationName}`,
    `Data solicitării: ${printedDay(input.requestedAt)}, ${romanianTime(input.requestedAt)}`,
    `Solicitată de: ${input.requestedByName ?? 'necunoscut'}`,
    'Conținut selectat:',
    ...orderedKinds.map((kind) => `- ${organizationExportKindLabels[kind] ?? kind}`),
    `Clienți arhivați și lucrători plecați: ${input.includeArchived ? 'da' : 'nu'}`,
    `Număr de fișiere: ${input.fileCount}`,
  ];

  if (input.omissions.length > 0) {
    lines.push('', 'Fișiere omise:', ...input.omissions.map((item) => `- ${item}`));
  }

  return `${lines.join('\n')}\n`;
}

async function lookupRequesterName(db: AdminClient, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const { data, error } = await db
    .from('profiles')
    .select('full_name')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    console.error(`Profile lookup for export requester failed: ${error.code}`);
    return null;
  }
  return data?.full_name?.trim() || null;
}

async function releaseJoinLeaseBestEffort(
  db: AdminClient,
  exportId: string,
  leaseHolder: string
): Promise<void> {
  try {
    await db
      .from('organization_exports')
      .update({ join_lease_holder: null, join_lease_heartbeat_at: null })
      .eq('id', exportId)
      .eq('state', 'preparing')
      .eq('join_lease_holder', leaseHolder);
  } catch {
    // Lease expires after defaultJoinLeaseStaleMs if this release fails.
  }
}

async function refreshJoinLease(
  db: AdminClient,
  exportId: string,
  leaseHolder: string,
  nowIso: string
): Promise<boolean> {
  const { data, error } = await db
    .from('organization_exports')
    .update({
      join_lease_heartbeat_at: nowIso,
      last_progressed_at: nowIso,
    })
    .eq('id', exportId)
    .eq('state', 'preparing')
    .eq('join_lease_holder', leaseHolder)
    .select('id')
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'refresh organization export join lease');
  return data !== null;
}

type ParsedPart = {
  chunks: { path: string; size: number }[];
  entries: ZipEntryRecord[];
  omissions: string[];
  size: number;
};

type ArchiveSegment =
  | { start: number; end: number; kind: 'bytes'; bytes: Uint8Array }
  | { start: number; end: number; kind: 'chunk'; path: string; size: number };

function buildArchiveSegments(
  joinData: ArchiveJoinData,
  parts: readonly ParsedPart[]
): ArchiveSegment[] {
  const segments: ArchiveSegment[] = [
    {
      start: 0,
      end: joinData.manifestPrefix.byteLength,
      kind: 'bytes',
      bytes: joinData.manifestPrefix,
    },
  ];
  let cursor = joinData.manifestPrefix.byteLength;

  for (const part of parts) {
    for (const chunk of part.chunks) {
      if (chunk.size === 0) continue;
      segments.push({
        start: cursor,
        end: cursor + chunk.size,
        kind: 'chunk',
        path: chunk.path,
        size: chunk.size,
      });
      cursor += chunk.size;
    }
  }

  segments.push({
    start: cursor,
    end: cursor + joinData.centralDirectory.byteLength,
    kind: 'bytes',
    bytes: joinData.centralDirectory,
  });

  return segments;
}

function createArchiveSourceFromOffset(
  segments: readonly ArchiveSegment[],
  startOffset: number,
  readChunk: (path: string) => Promise<Uint8Array>
): { baseOffset: number; source: AsyncIterable<Uint8Array> } {
  const firstIndex = segments.findIndex((segment) => segment.end > startOffset);
  if (firstIndex === -1) {
    async function* empty() {}
    return {
      baseOffset: startOffset,
      source: empty(),
    };
  }
  const baseOffset = segments[firstIndex]!.start;
  async function* source() {
    for (let i = firstIndex; i < segments.length; i += 1) {
      const segment = segments[i]!;
      if (segment.kind === 'bytes') {
        yield segment.bytes;
        continue;
      }
      const bytes = await readChunk(segment.path);
      if (bytes.byteLength !== segment.size) {
        throw new Error(
          `Stored chunk ${segment.path} length ${bytes.byteLength} does not match recorded size ${segment.size}`
        );
      }
      yield bytes;
    }
  }
  return { baseOffset, source: source() };
}

export async function runOrganizationExportJoin(
  deps: OrganizationExportQueueDeps,
  message: { exportId: string; leaseHolder?: string },
  options: JoinEngineOptions = {}
): Promise<void> {
  const now = options.now ?? (() => new Date());
  const startedAtMs = now().getTime();
  const startedAtIso = new Date(startedAtMs).toISOString();
  const sizeLimit = options.maxArchiveSizeBytes ?? maxArchiveSizeBytes;
  const maxDurationMs = options.maxDurationMs ?? defaultMaxJoinDurationMs;
  const leaseStaleMs = options.leaseStaleMs ?? defaultJoinLeaseStaleMs;
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? defaultJoinHeartbeatIntervalMs;
  const chunkSize = options.chunkSize ?? RESUMABLE_UPLOAD_CHUNK_SIZE;
  const maxConflictRetries = options.maxConflictRetries ?? defaultMaxOffsetConflictRetries;
  const newLeaseHolder = (options.createLeaseHolder ?? (() => crypto.randomUUID()))();
  const createAttemptId = options.createAttemptId ?? (() => crypto.randomUUID());

  const staleBeforeIso = new Date(startedAtMs - leaseStaleMs).toISOString();
  const leaseConditions = [
    'join_lease_holder.is.null',
    `join_lease_heartbeat_at.lt.${staleBeforeIso}`,
    ...(message.leaseHolder
      ? [`join_lease_holder.eq.${postgrestFilterValue(message.leaseHolder)}`]
      : []),
  ];

  const { data: exportRow, error: claimError } = await deps.db
    .from('organization_exports')
    .update({
      join_lease_holder: newLeaseHolder,
      join_lease_heartbeat_at: startedAtIso,
      last_progressed_at: startedAtIso,
    })
    .eq('id', message.exportId)
    .eq('state', 'preparing')
    .or(leaseConditions.join(','))
    .select(
      'id, organization_id, kinds, include_archived, requested_by, requested_at, state, cuprins_bytes, cuprins_modified_at, upload_url, storage_path'
    )
    .maybeSingle();
  if (claimError) throw fromDatabaseError(claimError, 'claim organization export join lease');
  if (!exportRow) {
    // Re-enqueue past the 2-minute staleness window without burning retries when another holder's
    // lease is live, so a crashed join is resumed; drop when no longer preparing.
    const { data: current, error: currentError } = await deps.db
      .from('organization_exports')
      .select('state')
      .eq('id', message.exportId)
      .maybeSingle();
    if (currentError) throw fromDatabaseError(currentError, 'check organization export state');
    if (current?.state === 'preparing') {
      if (!deps.queue) throw new Error('EXPORT_QUEUE is not configured');
      await deps.queue.send(
        { type: 'join', exportId: message.exportId },
        { delaySeconds: joinLiveLeaseRetryDelaySeconds }
      );
    }
    return;
  }

  try {
    await runClaimedOrganizationExportJoin(deps, exportRow, newLeaseHolder, {
      startedAtMs,
      sizeLimit,
      maxDurationMs,
      heartbeatIntervalMs,
      chunkSize,
      maxConflictRetries,
      now,
      createAttemptId,
    });
  } catch (error) {
    // Release our lease on a clean error exit so the queue's 30s retry does not mistake this
    // finished attempt for a live holder and drop.
    await releaseJoinLeaseBestEffort(deps.db, exportRow.id, newLeaseHolder);
    throw error;
  }
}

type ClaimedExportRow = {
  id: string;
  organization_id: string;
  kinds: string[];
  include_archived: boolean;
  requested_by: string | null;
  requested_at: string;
  state: 'preparing' | 'ready' | 'failed' | 'expired';
  cuprins_bytes: string | null;
  cuprins_modified_at: string | null;
  upload_url: string | null;
  storage_path: string | null;
};

async function runClaimedOrganizationExportJoin(
  deps: OrganizationExportQueueDeps,
  exportRow: ClaimedExportRow,
  newLeaseHolder: string,
  config: {
    startedAtMs: number;
    sizeLimit: number;
    maxDurationMs: number;
    heartbeatIntervalMs: number;
    chunkSize: number;
    maxConflictRetries: number;
    now: () => Date;
    createAttemptId: () => string;
  }
): Promise<void> {
  const {
    startedAtMs,
    sizeLimit,
    maxDurationMs,
    heartbeatIntervalMs,
    chunkSize,
    maxConflictRetries,
    now,
    createAttemptId,
  } = config;

  const [organizationResult, rawParts] = await Promise.all([
    deps.db.from('organizations').select('name').eq('id', exportRow.organization_id).single(),
    everyRow(
      (from, to) =>
        deps.db
          .from('organization_export_parts')
          .select('id, part_order, continuation, state, chunks, entries, omissions')
          .eq('export_id', exportRow.id)
          .order('part_order', { ascending: true })
          .order('continuation', { ascending: true })
          .range(from, to),
      'load parts for organization export join'
    ),
  ]);
  if (organizationResult.error) {
    throw fromDatabaseError(organizationResult.error, 'load organization for export join');
  }
  const organizationName = organizationResult.data.name;

  if (rawParts.some((part) => part.state !== 'done')) {
    throw new Error(`Join started while export ${exportRow.id} still has pending parts`);
  }

  const parts: ParsedPart[] = rawParts.map((part) => {
    const chunks = partChunksSchema.parse(part.chunks);
    const entries = partEntriesSchema.parse(part.entries);
    const omissions = partOmissionsSchema.parse(part.omissions);
    const size = chunks.reduce((sum, chunk) => sum + chunk.size, 0);
    return { chunks, entries, omissions, size };
  });

  let manifestBytes: Uint8Array;
  let manifestModifiedAt: Date;
  let needsManifestSave = false;

  if (exportRow.cuprins_bytes !== null && exportRow.cuprins_modified_at !== null) {
    manifestBytes = fromByteaHex(exportRow.cuprins_bytes);
    manifestModifiedAt = new Date(exportRow.cuprins_modified_at);
  } else {
    const requestedByName = await lookupRequesterName(deps.db, exportRow.requested_by);
    const fileCount = parts.reduce((sum, part) => sum + part.entries.length, 0);
    const omissions = parts.flatMap((part) => part.omissions);
    const manifestText = formatArchiveManifest({
      organizationName,
      requestedAt: exportRow.requested_at,
      requestedByName,
      kinds: exportRow.kinds as OrganizationExportKind[],
      includeArchived: exportRow.include_archived,
      fileCount,
      omissions,
    });
    manifestBytes = new TextEncoder().encode(manifestText);
    manifestModifiedAt = now();
    needsManifestSave = true;
  }

  const layout: ArchiveLayoutInput = {
    manifestBytes,
    manifestModifiedAt,
    parts: parts.map((part) => ({ size: part.size, entries: part.entries })),
  };

  const totalLength = archiveTotalLength(layout);
  if (totalLength > sizeLimit) {
    await failOrganizationExport(deps, exportRow.id, 'too_large', { now: now() });
    return;
  }

  if (needsManifestSave) {
    const { data: savedManifest, error: manifestError } = await deps.db
      .from('organization_exports')
      .update({
        cuprins_bytes: toByteaHex(manifestBytes),
        cuprins_modified_at: manifestModifiedAt.toISOString(),
      })
      .eq('id', exportRow.id)
      .eq('state', 'preparing')
      .eq('join_lease_holder', newLeaseHolder)
      .select('id')
      .maybeSingle();
    if (manifestError) throw fromDatabaseError(manifestError, 'save export manifest');
    if (!savedManifest) return;
  }

  const joinData = buildArchiveJoinData(layout);

  async function startFreshUpload(): Promise<{ uploadUrl: string; storagePath: string } | null> {
    const attemptId = createAttemptId();
    const fileName = archiveFileName(organizationName, manifestModifiedAt.toISOString());
    const storagePath = `archives/${exportRow.id}/${attemptId}/${storageObjectKeyFromFileName(fileName)}`;
    const { uploadUrl } = await createResumableUpload({
      env: deps.env,
      objectName: storagePath,
      totalLength,
      contentType: 'application/zip',
      upsert: false,
    });
    const { data: savedUpload, error: uploadError } = await deps.db
      .from('organization_exports')
      .update({ upload_url: uploadUrl, storage_path: storagePath })
      .eq('id', exportRow.id)
      .eq('state', 'preparing')
      .eq('join_lease_holder', newLeaseHolder)
      .select('id')
      .maybeSingle();
    if (uploadError) throw fromDatabaseError(uploadError, 'save export resumable upload url');
    if (!savedUpload) return null;
    return { uploadUrl, storagePath };
  }

  let uploadUrl = exportRow.upload_url;
  let storagePath = exportRow.storage_path;
  let offset = 0;

  if (uploadUrl && storagePath) {
    const existing = await getResumableUploadOffset(deps.env, uploadUrl);
    if (existing.status === 'ok') {
      offset = existing.offset;
      if (offset > totalLength) {
        throw new Error(
          `Resumable upload offset ${offset} exceeds archive total length ${totalLength}`
        );
      }
    } else {
      const fresh = await startFreshUpload();
      if (!fresh) return;
      uploadUrl = fresh.uploadUrl;
      storagePath = fresh.storagePath;
    }
  } else {
    const fresh = await startFreshUpload();
    if (!fresh) return;
    uploadUrl = fresh.uploadUrl;
    storagePath = fresh.storagePath;
  }

  const segments = buildArchiveSegments(joinData, parts);
  let lastHeartbeatAtMs = startedAtMs;
  let conflictRetries = 0;

  while (offset < totalLength) {
    const beforeStreamMs = now().getTime();
    if (beforeStreamMs - startedAtMs >= maxDurationMs) {
      const kept = await refreshJoinLease(
        deps.db,
        exportRow.id,
        newLeaseHolder,
        new Date(beforeStreamMs).toISOString()
      );
      if (!kept) return;
      if (!deps.queue) throw new Error('EXPORT_QUEUE is not configured');
      await deps.queue.send({
        type: 'join',
        exportId: exportRow.id,
        leaseHolder: newLeaseHolder,
      });
      return;
    }

    let conflictDetected = false;
    const { baseOffset, source } = createArchiveSourceFromOffset(segments, offset, (path) =>
      deps.files.readOrganizationExportChunk(path)
    );

    for await (const chunk of recutStream(source, {
      chunkSize,
      baseOffset,
      startOffset: offset,
    })) {
      const patched = await patchResumableUploadChunk(
        deps.env,
        uploadUrl,
        chunk.offset,
        chunk.bytes
      );
      if (patched.status === 'conflict') {
        conflictRetries += 1;
        if (conflictRetries > maxConflictRetries) {
          throw new Error(
            `Resumable upload offset conflict persisted after ${maxConflictRetries} retries`
          );
        }
        const refreshed = await getResumableUploadOffset(deps.env, uploadUrl);
        if (refreshed.status !== 'ok') {
          throw new Error('Resumable upload disappeared during offset conflict recovery');
        }
        if (refreshed.offset > totalLength) {
          throw new Error(
            `Resumable upload offset ${refreshed.offset} exceeds archive total length ${totalLength}`
          );
        }
        offset = refreshed.offset;
        conflictDetected = true;
        break;
      }

      conflictRetries = 0;
      offset = patched.offset;

      const currentMs = now().getTime();
      if (currentMs - lastHeartbeatAtMs >= heartbeatIntervalMs) {
        const kept = await refreshJoinLease(
          deps.db,
          exportRow.id,
          newLeaseHolder,
          new Date(currentMs).toISOString()
        );
        if (!kept) return;
        lastHeartbeatAtMs = currentMs;
      }

      if (offset < totalLength && currentMs - startedAtMs >= maxDurationMs) {
        if (currentMs > lastHeartbeatAtMs) {
          const kept = await refreshJoinLease(
            deps.db,
            exportRow.id,
            newLeaseHolder,
            new Date(currentMs).toISOString()
          );
          if (!kept) return;
        }
        if (!deps.queue) throw new Error('EXPORT_QUEUE is not configured');
        await deps.queue.send({
          type: 'join',
          exportId: exportRow.id,
          leaseHolder: newLeaseHolder,
        });
        return;
      }
    }

    if (!conflictDetected && offset < totalLength) {
      throw new Error(`Archive stream ended at offset ${offset}, expected ${totalLength}`);
    }
  }

  if (offset !== totalLength) {
    throw new Error(`Final upload offset ${offset} does not match archive length ${totalLength}`);
  }

  const readyAt = now().toISOString();
  const expiresAt = retentionExpiresAt(readyAt);
  const { data: finalizedRows, error: finalizeError } = await deps.db.rpc(
    'finalize_organization_export',
    {
      p_export_id: exportRow.id,
      p_lease_holder: newLeaseHolder,
      p_storage_path: storagePath,
      p_size_bytes: totalLength,
      p_ready_at: readyAt,
      p_expires_at: expiresAt,
    }
  );
  if (finalizeError) throw fromDatabaseError(finalizeError, 'finalize organization export');
  const finalized = finalizedRows?.[0];
  if (!finalized) return;

  await sendExportReadyEmail(
    { ...deps.env, MAIL: deps.mail },
    deps.db,
    {
      id: finalized.id,
      organization_id: finalized.organization_id,
      requested_by: finalized.requested_by,
      kinds: finalized.kinds,
      include_archived: finalized.include_archived,
      expires_at: finalized.expires_at,
      size_bytes: finalized.size_bytes,
    },
    now()
  );

  // The export is ready and the owner has been notified; clean-up failures below must not fail
  // the join because the nightly sweep removes leftover parts and replaced archives.
  try {
    await deps.files.removeOrganizationExportFolder(`parts/${exportRow.id}`);
    const { error: partsMarkError } = await deps.db
      .from('organization_exports')
      .update({ parts_cleaned_at: now().toISOString() })
      .eq('id', finalized.id);
    if (partsMarkError) {
      throw fromDatabaseError(partsMarkError, 'mark organization export parts cleaned');
    }
  } catch (cleanupError) {
    console.error(
      `Parts of ready export ${finalized.id} were left for nightly clean-up: ${errorMessage(cleanupError)}`
    );
  }

  if (finalized.replaced_export_id && finalized.replaced_storage_path) {
    try {
      await deps.files.removeOrganizationExportObjects([finalized.replaced_storage_path]);
      const { error: deleteMarkError } = await deps.db
        .from('organization_exports')
        .update({ file_deleted_at: readyAt })
        .eq('id', finalized.replaced_export_id);
      if (deleteMarkError) {
        throw fromDatabaseError(deleteMarkError, 'mark replaced organization export file deleted');
      }
    } catch (deleteError) {
      console.error(
        `Replaced export ${finalized.replaced_export_id} file was left for nightly clean-up: ${errorMessage(deleteError)}`
      );
    }
  }
}
