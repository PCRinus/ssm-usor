import { z } from 'zod';

import {
  snapshotHeaderSchema,
  type SnapshotObligation,
  type SnapshotResult,
  verifySnapshotCoverage,
} from './coverage';
import {
  measureSnapshot,
  type SnapshotItem,
  snapshotItemSchema,
  type SnapshotSource,
} from './measure-snapshot';
import { restoreReportSchema } from './reports';
import { resolveSheetHistory } from './sheet-history';
import { BackupIntegrityError, type BackupReader, sourceMetadataSchema } from './storage';
import {
  BackupRequestError,
  fileObligationSchema,
  scopedSupabase,
  SnapshotRegistrationRefused,
  type SupabaseEnv,
} from './supabase';
import { utc } from './time';

type Database = ReturnType<typeof scopedSupabase>;
export type ReconcilerEnv = SupabaseEnv & { RECONCILER_TOKEN: string };

const uuid = z.uuid().lowercase();
const capture = snapshotHeaderSchema.omit({ visibility: true }).extend({ cutoff: utc }).strict();
const metadata = sourceMetadataSchema.omit({ sha256: true }).strict().nullable();
const listing = z.strictObject({
  paths: z.array(z.string().min(1)).max(1000),
  next: z.string().min(1).nullable(),
});
const obligationRow = z.strictObject({
  position: z.int().positive(),
  obligation: fileObligationSchema.nullable(),
});
const registered = z.strictObject({ item_position: z.int().positive(), version_id: uuid });

function snapshotSource(db: Database, id: string, items: SnapshotItem[]): SnapshotSource {
  return {
    async page(_, after, limit) {
      const rows = z
        .array(snapshotItemSchema)
        .max(limit)
        .parse(
          await db.rpc('file_backup_snapshot_page', { p_id: id, p_after: after, p_limit: limit })
        );
      items.push(...rows);
      return rows;
    },
    async list(prefix, after) {
      const page = listing.parse(
        await db.rpc('snapshot_sheet_paths', { p_id: id, p_prefix: prefix, p_after: after })
      );
      let last = after;
      for (const path of page.paths) {
        if (!path.startsWith(prefix) || (last !== null && path <= last))
          throw new BackupIntegrityError('Invalid sheet listing');
        last = path;
      }
      if (page.next !== null && page.next !== page.paths.at(-1))
        throw new BackupIntegrityError('Invalid sheet cursor');
      return page;
    },
    async metadata(bucket, path) {
      return metadata.parse(
        await db.rpc('snapshot_object_metadata', { p_id: id, p_bucket: bucket, p_path: path })
      );
    },
    async open({ bucket, path, size_bytes }) {
      try {
        return await db.download(bucket, path, size_bytes, bucket === 'billing-invoices');
      } catch (error) {
        if (error instanceof BackupRequestError && [400, 404].includes(error.status)) return null;
        throw error;
      }
    },
  };
}

async function* snapshotVersions(db: Database, id: string, count: number, after = 0) {
  while (after < count) {
    const limit = Math.min(1000, count - after);
    const page = z
      .array(obligationRow)
      .min(1)
      .max(limit)
      .parse(
        await db.rpc(
          'snapshot_file_obligations',
          { p_id: id, p_after: after, p_limit: limit },
          AbortSignal.timeout(15_000)
        )
      );
    for (const { position, obligation } of page) {
      if (position !== after + 1) throw new BackupIntegrityError('Invalid obligation position');
      after++;
      if (obligation) yield { position, obligation };
    }
  }
}

export async function readRestoreInventory(
  env: ReconcilerEnv,
  report: Awaited<ReturnType<typeof reconcileSnapshot>>
) {
  try {
    const { snapshotId, itemCount, verifiedVersions } = restoreReportSchema.parse(report);
    const db = scopedSupabase(env, env.RECONCILER_TOKEN, 'file_backup_reconciler');
    const versions: SnapshotObligation[] = [];
    for await (const { obligation } of snapshotVersions(db, snapshotId, itemCount))
      versions.push(obligation);
    if (versions.length === verifiedVersions) return versions;
  } catch {
    throw new BackupIntegrityError('Restore inventory unavailable');
  }
  throw new BackupIntegrityError('Incomplete inventory');
}

async function obligations(db: Database, id: string, items: SnapshotItem[]) {
  const versions = new Map<number, SnapshotObligation>();
  for await (const { position, obligation } of snapshotVersions(db, id, items.length)) {
    const item = items[position - 1]!;
    const { manifest } = obligation;
    if (
      item.kind === 'signature' ||
      item.organization_id !== manifest.organizationId ||
      item.file_role !== manifest.fileRole ||
      item.source_id !== manifest.sourceId ||
      item.revision !== manifest.revision
    )
      throw new BackupIntegrityError('Unexpected obligation');
    versions.set(position, obligation);
  }
  return versions;
}

async function registerMissing(db: Database, results: SnapshotResult[], ids: Map<number, string>) {
  for (const result of results) {
    if (result.kind === 'gap') continue;
    try {
      if (result.kind === 'file') {
        if (!result.measured || ids.has(result.position)) continue;
        const { object_id, size_bytes, content_type, sha256 } = result.measured;
        const version = await db.rpc('register_snapshot_file', {
          p_snapshot_id: result.snapshot_id,
          p_position: result.position,
          p_object_id: object_id,
          p_size_bytes: size_bytes,
          p_content_type: content_type,
          p_sha256: sha256,
        });
        ids.set(result.position, uuid.parse(version));
        continue;
      }
      const sheet = resolveSheetHistory(result.rows, result.candidates);
      if (!sheet.ok) throw new BackupIntegrityError('Unresolved sheet');
      if (sheet.versions.every(({ position }) => ids.has(position))) continue;
      const pending = new Set(sheet.versions.map(({ position }) => position));
      const rows = z
        .array(registered)
        .length(pending.size)
        .parse(await db.rpc('register_snapshot_sheet', { p_resolution: sheet }));
      for (const { item_position, version_id } of rows) {
        const previous = ids.get(item_position);
        if (!pending.delete(item_position) || (previous && previous !== version_id))
          throw new BackupIntegrityError('Unexpected sheet registration');
        ids.set(item_position, version_id);
      }
    } catch (error) {
      // The final read checks every position again, including a concurrent registration.
      if (!(error instanceof SnapshotRegistrationRefused)) throw error;
    }
  }
}

export async function reconcileSnapshot(
  env: ReconcilerEnv,
  snapshotId: string,
  reader: BackupReader
) {
  const id = uuid.safeParse(snapshotId).data;
  try {
    if (!id) throw new BackupIntegrityError('Invalid snapshot ID');
    const db = scopedSupabase(env, env.RECONCILER_TOKEN, 'file_backup_reconciler');
    const header = capture
      .nullable()
      .parse(await db.rpc('capture_file_backup_snapshot', { p_id: id }));
    if (!header) return { status: 'disabled', snapshotId: id, verifiedCutoff: null } as const;
    if (header.id !== id) throw new BackupIntegrityError('Wrong snapshot');

    const items: SnapshotItem[] = [];
    const results = await measureSnapshot(header, snapshotSource(db, id, items));
    let current = await obligations(db, id, items);
    if (items.some((item) => item.kind !== 'signature' && !current.has(item.position))) {
      const ids = new Map(
        Array.from(current, ([position, row]) => [position, row.manifest.versionId])
      );
      await registerMissing(db, results, ids);
      current = await obligations(db, id, items);
      for (const [position, versionId] of ids) {
        if (current.get(position)?.manifest.versionId !== versionId)
          throw new BackupIntegrityError('Missing or changed obligation');
      }
    }
    const report = await verifySnapshotCoverage(
      reader,
      header,
      results,
      [...current.values()],
      async (position) => {
        for await (const { obligation } of snapshotVersions(db, id, position, position - 1))
          return obligation;
        return null;
      }
    );
    return { status: report.verifiedCutoff ? 'verified' : 'incomplete', ...report } as const;
  } catch {
    return { status: 'failed', snapshotId: id ?? null, verifiedCutoff: null } as const;
  }
}
