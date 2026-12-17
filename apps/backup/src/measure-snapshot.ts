import {
  clientFileExtensions,
  clientFileTypeSchema,
  type FileBackupManifest,
  maxClientFileBytes,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import { snapshotHeaderSchema, type SnapshotResult } from './coverage';
import { resolveSheetHistory, sheetRole, sheetScope } from './sheet-history';
import { BackupIntegrityError, measureSource, sourceMetadataSchema } from './storage';

type Bucket = FileBackupManifest['bucket'];

const uuid = z.uuid().lowercase();
export const snapshotItemSchema = z.strictObject({
  snapshot_id: uuid,
  position: z.int().positive(),
  kind: z.enum(['file', 'history', 'signature']),
  organization_id: uuid,
  bucket: z.string(),
  file_role: z.string(),
  source_id: z.string().nullable(),
  revision: z.int().nullable(),
  path: z.string().nullable(),
  sha256: z.string().nullable(),
  size_bytes: z.int().nullable(),
  content_type: z.string().nullable(),
  signature_id: uuid.nullable(),
  digest_before: z.string().nullable(),
  version_prefix: z.string().nullable(),
  gap: z.string().nullable(),
});
export type SnapshotItem = z.infer<typeof snapshotItemSchema>;

const digest = z.string().regex(/^[0-9a-f]{64}$/);
type Metadata = z.infer<typeof sourceMetadataSchema>;

export interface SnapshotSource {
  page(id: string, after: number, limit: number): Promise<readonly SnapshotItem[]>;
  list(
    prefix: string,
    cursor: string | null
  ): Promise<{ paths: readonly string[]; next: string | null }>;
  metadata(bucket: Bucket, path: string): Promise<Metadata | null>;
  open(object: Readonly<Metadata & { bucket: Bucket }>): Promise<ReadableStream<Uint8Array> | null>;
}

const pdf = 'application/pdf';
const file = z.object({
  kind: z.literal('file'),
  snapshot_id: uuid,
  position: z.int().positive(),
  organization_id: uuid,
  source_id: uuid,
  revision: z.int().positive(),
  path: z.string(),
  sha256: digest,
  size_bytes: z.null(),
  content_type: z.literal(pdf),
  gap: z.null(),
  signature_id: z.null(),
  digest_before: z.null(),
  version_prefix: z.null(),
});
const ordinary = z.discriminatedUnion('bucket', [
  file.extend({
    bucket: z.literal('billing-invoices'),
    file_role: z.literal('invoice'),
    source_id: z.string().regex(/^[a-z]+_[A-Za-z0-9]+$/),
    revision: z.literal(1),
    sha256: z.null(),
  }),
  file.extend({
    bucket: z.literal('client-files'),
    file_role: z.enum(['client-file', 'accident-evidence']),
    revision: z.literal(1),
    size_bytes: z.int().positive().max(maxClientFileBytes),
    content_type: clientFileTypeSchema,
  }),
  file.extend({
    bucket: z.literal('work-accident-statements'),
    file_role: z.enum(['signed', 'typed-copy', 'attested-original', 'paper-original']),
    revision: z.literal(1),
    content_type: z.literal(pdf).nullable(),
  }),
  file.extend({
    bucket: z.literal('documents'),
    file_role: z.enum([
      'signing-agreement',
      'draft-word',
      'issued-word',
      'draft-pdf',
      'issued-pdf',
      'signed-copy',
      'evacuation-plan',
    ]),
    content_type: z.literal([pdf, clientFileExtensions.docx]),
  }),
]);

const upload = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$/;

function validReference(row: z.infer<typeof ordinary>) {
  const { organization_id, source_id, file_role, revision, content_type } = row;
  const [owner, ...parts] = row.path.split('/');
  const name = parts.pop();
  if (owner !== organization_id || !name) return false;
  function folder(...expected: (string | typeof uuid)[]) {
    return (
      parts.length === expected.length &&
      expected.every((part, i) =>
        typeof part === 'string' ? parts[i] === part : part.safeParse(parts[i]).success
      )
    );
  }
  switch (row.bucket) {
    case 'billing-invoices':
      return (
        folder() &&
        name.startsWith(source_id + '-') &&
        upload.test(name.slice(source_id.length + 1))
      );
    case 'client-files':
      if (file_role === 'accident-evidence')
        return folder(uuid, 'work-accidents', uuid) && name === source_id;
      return (
        folder(uuid) &&
        Object.entries(clientFileExtensions).some(
          ([ext, type]) => type === content_type && ext !== 'jpeg' && name === source_id + '.' + ext
        )
      );
    case 'work-accident-statements':
      if (!folder(uuid, 'work-accidents', uuid, 'statements', source_id)) return false;
      if (file_role === 'paper-original')
        return content_type === null && /^paper-original-[0-9a-f]{32}$/.test(name);
      return (
        content_type === pdf &&
        name.startsWith(file_role) &&
        /^-[0-9a-f]{8}\.pdf$/.test(name.slice(file_role.length))
      );
    case 'documents': {
      const word = file_role === 'draft-word' || file_role === 'issued-word';
      if (content_type !== (word ? clientFileExtensions.docx : pdf)) return false;
      if (file_role === 'evacuation-plan')
        return folder(uuid, 'evacuation-plans', uuid, source_id) && upload.test(name);
      if (file_role === 'signing-agreement')
        return (
          folder('signing-agreements', uuid, uuid) &&
          revision <= 2 &&
          name.startsWith('v' + revision) &&
          /^v[12]-[0-9a-f]{8}\.pdf$/.test(name)
        );
      if (file_role.startsWith('issued-') && revision !== 1) return false;
      const extension = word ? 'docx' : file_role === 'signed-copy' ? 'signed.pdf' : 'pdf';
      return (
        folder(uuid, uuid) &&
        /^[1-9]\d*-[0-9a-f]{32}\./.test(name) &&
        name.slice(name.indexOf('.') + 1) === extension
      );
    }
  }
}

const limits: Partial<Record<FileBackupManifest['fileRole'], number>> = {
  'paper-original': maxClientFileBytes,
  'signed-copy': 15 * 1024 * 1024,
  'evacuation-plan': 6_000_000,
};

async function readObject<B extends Bucket>(
  source: SnapshotSource,
  reference: {
    bucket: B;
    path: string;
    content_type: string | null;
    size_bytes: number | null;
    file_role?: FileBackupManifest['fileRole'];
  }
) {
  const { bucket, path, content_type, size_bytes, file_role } = reference;
  const object = sourceMetadataSchema.parse(await source.metadata(bucket, path));
  if (
    object.bucket !== bucket ||
    object.path !== path ||
    (size_bytes !== null && object.size_bytes !== size_bytes) ||
    (file_role && object.size_bytes > (limits[file_role] ?? Infinity)) ||
    (content_type === null
      ? !clientFileTypeSchema.safeParse(object.content_type).success
      : object.content_type !== content_type)
  )
    throw new BackupIntegrityError('Unexpected source');
  const body = await source.open({ ...object, bucket });
  if (!body) throw new BackupIntegrityError('Missing source');
  const measured = await measureSource({ ...object, bucket }, body);
  const latest = await source.metadata(bucket, path);
  if (
    !latest ||
    latest.bucket !== bucket ||
    latest.path !== path ||
    latest.object_id !== measured.object_id ||
    latest.size_bytes !== measured.size_bytes ||
    latest.content_type !== measured.content_type ||
    (latest.sha256 !== undefined && latest.sha256 !== measured.sha256)
  )
    throw new BackupIntegrityError('Source changed');
  return measured;
}

async function measureFile(source: SnapshotSource, item: SnapshotItem): Promise<SnapshotResult> {
  const row = ordinary.parse(item);
  if (!validReference(row)) throw new BackupIntegrityError('Invalid reference');
  const measured = await readObject(source, row);
  if (row.sha256 !== null && measured.sha256 !== row.sha256)
    throw new BackupIntegrityError('Invalid measurement');
  return { ...row, measured };
}

const listing = z.object({ paths: z.array(z.string().min(1)), next: z.string().min(1).nullable() });

async function measureSheet(source: SnapshotSource, rows: SnapshotItem[]): Promise<SnapshotResult> {
  const scope = sheetScope(rows);
  if (!scope) throw new BackupIntegrityError('Invalid sheet');
  const paths = new Set(scope.paths);
  if (!scope.paths) {
    const cursors = new Set<string>();
    let cursor: string | null = null;
    do {
      const page = listing.parse(await source.list(scope.prefix, cursor));
      cursor = page.next;
      if (cursor !== null) {
        if (cursors.has(cursor)) throw new BackupIntegrityError('Repeated cursor');
        cursors.add(cursor);
      }
      for (const path of page.paths) {
        if (!scope.includes(path)) continue;
        if (paths.has(path)) throw new BackupIntegrityError('Repeated sheet path');
        paths.add(path);
      }
    } while (cursor !== null);
  }
  const candidates = [];
  for (const path of paths) {
    const measured = await readObject(source, {
      bucket: 'documents',
      path,
      content_type: pdf,
      size_bytes: null,
    });
    candidates.push({ ...measured, content_type: pdf } as const);
  }
  if (!resolveSheetHistory(rows, candidates).ok) throw new BackupIntegrityError('Unresolved sheet');
  return { kind: 'sheet', rows, candidates };
}

export async function measureSnapshot(
  header: z.input<typeof snapshotHeaderSchema> | null,
  source: SnapshotSource
): Promise<SnapshotResult[]> {
  const parsed = snapshotHeaderSchema.safeParse(header);
  if (!parsed.success) throw new BackupIntegrityError('Invalid snapshot header');
  const { id, item_count } = parsed.data;
  const sheets = new Map<string, SnapshotItem[]>();
  const files: SnapshotItem[] = [];
  let after = 0;
  try {
    while (after < item_count) {
      const limit = Math.min(1000, item_count - after);
      const page = await source.page(id, after, limit);
      if (!Array.isArray(page) || !page.length || page.length > limit)
        throw new BackupIntegrityError('Invalid page');
      for (const row of page) {
        if (row.snapshot_id !== id || row.position !== after + 1)
          throw new BackupIntegrityError('Invalid position');
        after = row.position;
        if (sheetRole.safeParse(row.file_role).success) {
          const key = JSON.stringify([row.organization_id, row.file_role, row.source_id]);
          const group = sheets.get(key) ?? [];
          group.push(row);
          sheets.set(key, group);
        } else files.push(row);
      }
    }
  } catch {
    throw new BackupIntegrityError('Incomplete snapshot');
  }
  const results: SnapshotResult[] = [];
  for (const row of files) {
    try {
      results.push(await measureFile(source, row));
    } catch {
      results.push({ kind: 'gap', snapshot_id: id, position: row.position });
    }
  }
  for (const rows of sheets.values()) {
    try {
      results.push(await measureSheet(source, rows));
    } catch {
      for (const { position } of rows) results.push({ kind: 'gap', snapshot_id: id, position });
    }
  }
  return results;
}
