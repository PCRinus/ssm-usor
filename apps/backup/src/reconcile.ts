import { z } from 'zod';

import { snapshotHeaderSchema, type SnapshotObligation, verifySnapshotCoverage } from './coverage';
import {
  type MeasuredSnapshot,
  measureSnapshot,
  type SnapshotItem,
  snapshotItemSchema,
  type SnapshotSource,
} from './measure-snapshot';
import { restoreReportSchema } from './reports';
import { uuid } from './sheet-history';
import { BackupIntegrityError, type BackupReader, sourceMetadataSchema } from './storage';
import {
  BackupRequestError,
  fileObligationSchema,
  scopedSupabase,
  SnapshotRegistrationRefused,
  type SupabaseEnv,
} from './supabase';

type Database = ReturnType<typeof scopedSupabase>;
export type ReconcilerEnv = SupabaseEnv & { RECONCILER_TOKEN: string };

const metadata = sourceMetadataSchema.omit({ sha256: true }).strict().nullable();
const listing = z.strictObject({
  paths: z.array(z.string()).max(1000),
  next: z.string().min(1).nullable(),
});
const obligationRow = z.strictObject({
  position: z.int().positive(),
  obligation: fileObligationSchema.nullable(),
});
const registered = z.strictObject({ item_position: z.int().positive(), version_id: uuid });

function snapshotSource(db: Database, id: string): SnapshotSource {
  return {
    async list(prefix, after) {
      return listing.parse(
        await db.rpc('snapshot_sheet_paths', { p_id: id, p_prefix: prefix, p_after: after })
      );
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

async function* snapshotRows<T extends { position: number }>(
  db: Database,
  name: 'file_backup_snapshot_page' | 'snapshot_file_obligations',
  row: z.ZodType<T>,
  id: string,
  count: number,
  after = 0
) {
  while (after < count) {
    const limit = Math.min(1000, count - after);
    const page = z
      .array(row)
      .min(1)
      .max(limit)
      .parse(
        await db.rpc(
          name,
          { p_id: id, p_after: after, p_limit: limit },
          AbortSignal.timeout(15_000)
        )
      );
    for (const entry of page) {
      if (entry.position !== ++after) throw new BackupIntegrityError('Invalid snapshot position');
      yield entry;
    }
  }
}

function obligationRows(db: Database, id: string, count: number, after = 0) {
  return snapshotRows(db, 'snapshot_file_obligations', obligationRow, id, count, after);
}

export async function readRestoreInventory(
  env: ReconcilerEnv,
  report: Awaited<ReturnType<typeof reconcileSnapshot>>
) {
  try {
    const { snapshotId, itemCount, verifiedVersions } = restoreReportSchema.parse(report);
    const db = scopedSupabase(env, env.RECONCILER_TOKEN, 'file_backup_reconciler');
    const versions: SnapshotObligation[] = [];
    for await (const { obligation } of obligationRows(db, snapshotId, itemCount))
      if (obligation) versions.push(obligation);
    if (versions.length === verifiedVersions) return versions;
  } catch {
    throw new BackupIntegrityError('Restore inventory unavailable');
  }
  throw new BackupIntegrityError('Incomplete inventory');
}

async function readObligations(db: Database, id: string, items: readonly SnapshotItem[]) {
  const obligations = new Map<number, SnapshotObligation>();
  for await (const { position, obligation } of obligationRows(db, id, items.length)) {
    if (!obligation) continue;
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
    obligations.set(position, obligation);
  }
  return obligations;
}

async function registerMissing(
  db: Database,
  snapshotId: string,
  { files, sheets }: MeasuredSnapshot,
  ids: Map<number, string>
) {
  async function register(name: string, args: Record<string, unknown>) {
    try {
      return await db.rpc(name, args);
    } catch (error) {
      // The final read checks every position again, including a concurrent registration.
      if (error instanceof SnapshotRegistrationRefused) return undefined;
      throw error;
    }
  }

  for (const file of files) {
    if (file.object_id === null || ids.has(file.position)) continue;
    const result = await register('register_snapshot_file', {
      p_snapshot_id: snapshotId,
      p_position: file.position,
      p_object_id: file.object_id,
      p_size_bytes: file.size_bytes,
      p_content_type: file.content_type,
      p_sha256: file.sha256,
    });
    if (result !== undefined) ids.set(file.position, uuid.parse(result));
  }
  for (const sheet of sheets) {
    const pending = new Set(sheet.versions.map(({ position }) => position));
    if ([...pending].every((position) => ids.has(position))) continue;
    const result = await register('register_snapshot_sheet', {
      p_resolution: { ok: true, ...sheet },
    });
    if (result === undefined) continue;
    const rows = z.array(registered).length(pending.size).parse(result);
    for (const { item_position, version_id } of rows) {
      if (!pending.delete(item_position) || (ids.get(item_position) ?? version_id) !== version_id)
        throw new BackupIntegrityError('Unexpected sheet registration');
      ids.set(item_position, version_id);
    }
  }
}

export async function reconcileSnapshot(
  env: ReconcilerEnv,
  snapshotId: string,
  reader: BackupReader
) {
  const startedAt = new Date().toISOString();
  let capturedAt: string | null = null;
  const id = uuid.safeParse(snapshotId).data;
  try {
    if (!id) throw new BackupIntegrityError('Invalid snapshot ID');
    const db = scopedSupabase(env, env.RECONCILER_TOKEN, 'file_backup_reconciler');
    const header = snapshotHeaderSchema
      .nullable()
      .parse(await db.rpc('capture_file_backup_snapshot', { p_id: id }));
    if (!header)
      return { status: 'disabled', startedAt, snapshotId: id, verifiedCutoff: null } as const;
    if (header.id !== id) throw new BackupIntegrityError('Wrong snapshot');

    capturedAt = header.cutoff;
    const items: SnapshotItem[] = [];
    const { item_count } = header;
    const page = 'file_backup_snapshot_page';
    for await (const item of snapshotRows(db, page, snapshotItemSchema, id, item_count)) {
      if (item.snapshot_id !== id) throw new BackupIntegrityError('Wrong snapshot');
      items.push(item);
    }
    const measured = await measureSnapshot(items, snapshotSource(db, id));
    let obligations = await readObligations(db, id, items);
    if (items.some((item) => item.kind !== 'signature' && !obligations.has(item.position))) {
      const ids = new Map(
        Array.from(obligations, ([position, { manifest }]) => [position, manifest.versionId])
      );
      await registerMissing(db, id, measured, ids);
      obligations = await readObligations(db, id, items);
      for (const [position, versionId] of ids) {
        if (obligations.get(position)?.manifest.versionId !== versionId)
          throw new BackupIntegrityError('Missing or changed obligation');
      }
    }
    const report = await verifySnapshotCoverage(
      reader,
      header,
      measured,
      obligations,
      async (position) => {
        for await (const { obligation } of obligationRows(db, id, position, position - 1))
          return obligation;
        return null;
      }
    );
    return report.verifiedCutoff
      ? ({ status: 'verified', startedAt, ...report } as const)
      : ({ status: 'incomplete', startedAt, capturedAt, ...report } as const);
  } catch {
    return {
      status: 'failed',
      startedAt,
      capturedAt,
      snapshotId: id ?? null,
      verifiedCutoff: null,
    } as const;
  }
}
