import { fileBackupManifestSchema, fileBackupRetirementSchema } from '@ssm-usor/contracts';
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
import { resolveSheetHistory } from './sheet-history';
import { BackupIntegrityError, type BackupReader, sourceMetadataSchema } from './storage';
import { supabase, type SupabaseEnv } from './supabase';

type Database = ReturnType<typeof supabase>;
type ReconcilerEnv = SupabaseEnv & { RECONCILER_TOKEN: string };

const uuid = z.uuid().lowercase();
const utc = z.iso.datetime({ offset: true }).regex(/T\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)$/);
const capture = snapshotHeaderSchema.omit({ visibility: true }).extend({ cutoff: utc }).strict();
const metadata = sourceMetadataSchema.omit({ sha256: true }).strict().nullable();
const listing = z.strictObject({
  paths: z.array(z.string().min(1)).max(1000),
  next: z.string().min(1).nullable(),
});
const obligationRow = z.strictObject({
  position: z.int().positive(),
  obligation: z
    .strictObject({
      manifest: fileBackupManifestSchema.refine((m) => utc.safeParse(m.committedAt).success),
      verifiedAt: utc.nullable(),
      retirement: fileBackupRetirementSchema
        .refine((r) => utc.safeParse(r.retiredAt).success)
        .nullable(),
    })
    .nullable(),
});
const registered = z.strictObject({ item_position: z.int().positive(), version_id: uuid });

function connect(env: ReconcilerEnv) {
  z.string().startsWith('sb_publishable_').parse(env.SUPABASE_PUBLISHABLE_KEY);
  const token = z.jwt().parse(env.RECONCILER_TOKEN);
  const payload = token.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/');
  z.object({
    role: z.literal('file_backup_reconciler'),
    exp: z.int().gt(Date.now() / 1000),
  }).parse(JSON.parse(atob(payload)));
  return supabase(env, token);
}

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
    open: ({ bucket, path, size_bytes }) => db.download(bucket, path, size_bytes),
  };
}

async function obligations(db: Database, id: string, items: SnapshotItem[]) {
  const versions = new Map<number, SnapshotObligation>();
  let after = 0;
  while (after < items.length) {
    const limit = Math.min(1000, items.length - after);
    const page = z
      .array(obligationRow)
      .min(1)
      .max(limit)
      .parse(
        await db.rpc('snapshot_file_obligations', { p_id: id, p_after: after, p_limit: limit })
      );
    for (const { position, obligation } of page) {
      if (position !== after + 1) throw new BackupIntegrityError('Invalid obligation position');
      const item = items[after++]!;
      if (!obligation) continue;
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
  }
  return versions;
}

async function registerMissing(db: Database, results: SnapshotResult[], ids: Map<number, string>) {
  for (const result of results) {
    if (result.kind === 'gap') continue;
    if (result.kind === 'file') {
      if (ids.has(result.position)) continue;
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
    const db = connect(env);
    const header = capture
      .nullable()
      .parse(await db.rpc('capture_file_backup_snapshot', { p_id: id }));
    if (!header) return { status: 'disabled', snapshotId: id, verifiedCutoff: null } as const;
    if (header.id !== id) throw new BackupIntegrityError('Wrong snapshot');

    const items: SnapshotItem[] = [];
    const results = await measureSnapshot(header, snapshotSource(db, id, items));
    const before = await obligations(db, id, items);
    const ids = new Map(
      Array.from(before, ([position, row]) => [position, row.manifest.versionId])
    );
    await registerMissing(db, results, ids);
    const current = await obligations(db, id, items);
    for (const [position, versionId] of ids) {
      if (current.get(position)?.manifest.versionId !== versionId)
        throw new BackupIntegrityError('Missing or changed obligation');
    }
    const report = await verifySnapshotCoverage(reader, header, results, [...current.values()]);
    return { status: report.verifiedCutoff ? 'verified' : 'incomplete', ...report } as const;
  } catch {
    return { status: 'failed', snapshotId: id ?? null, verifiedCutoff: null } as const;
  }
}
