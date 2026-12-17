import {
  backupStatement,
  clientFileExtensions,
  clientFileTypeSchema,
  type FileBackupManifest,
  maxClientFileBytes,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import {
  digest,
  pdf,
  readSheet,
  resolveSheet,
  type Sheet,
  sheetRole,
  uuid,
  uuidPattern,
} from './sheet-history';
import { BackupIntegrityError, measureSource, type sourceMetadataSchema } from './storage';

type Bucket = FileBackupManifest['bucket'];
type SourceObject = Omit<z.infer<typeof sourceMetadataSchema>, 'sha256'>;

const positive = z.int().positive();
export const snapshotItemSchema = z.strictObject({
  snapshot_id: uuid,
  position: positive,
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

export interface SnapshotSource {
  list(
    prefix: string,
    cursor: string | null
  ): Promise<{ paths: readonly string[]; next: string | null }>;
  metadata(bucket: Bucket, path: string): Promise<SourceObject | null>;
  open(
    object: Readonly<SourceObject & { bucket: Bucket }>
  ): Promise<ReadableStream<Uint8Array> | null>;
  // The digest of an unchanged version whose backup still proves it. Null means read the source.
  provenDigest?(
    position: number,
    object: Readonly<SourceObject & { bucket: Bucket }>
  ): Promise<string | null>;
}

interface Reference {
  bucket: Bucket;
  file_role: string;
  path: string;
  sha256: string | null;
  size_bytes: number | null;
  content_type: string | null;
}

export interface SnapshotVersion extends Reference {
  position: number;
  // Null when Storage confirmed that the object is gone. An inconclusive read is a gap.
  object_id: string | null;
}

export type MeasuredSnapshot = Awaited<ReturnType<typeof measureSnapshot>>;

const limits: Record<string, number | undefined> = {
  'paper-original': maxClientFileBytes,
  'signed-copy': 15 * 1024 * 1024,
  'evacuation-plan': 6_000_000,
};

export function matchesMetadata(
  file: Omit<Reference, 'sha256'>,
  { bucket, path, size_bytes, content_type }: Omit<SourceObject, 'object_id'>
) {
  return (
    file.bucket === bucket &&
    file.path === path &&
    (file.size_bytes ?? size_bytes) === size_bytes &&
    size_bytes <= (limits[file.file_role] ?? Infinity) &&
    (file.content_type === null
      ? file.file_role === 'paper-original' && clientFileTypeSchema.safeParse(content_type).success
      : file.content_type === content_type)
  );
}

const file = z.object({
  kind: z.literal('file'),
  position: positive,
  organization_id: uuid,
  source_id: uuid,
  revision: positive,
  path: z.string(),
  sha256: digest,
  size_bytes: z.null(),
  content_type: z.literal(pdf),
  gap: z.null(),
  signature_id: z.null(),
  digest_before: z.null(),
  version_prefix: z.null(),
});
const document = file.extend({ bucket: z.literal('documents') });
const statement = file.extend({
  bucket: z.literal('work-accident-statements'),
  revision: z.literal(1),
});
const once = { revision: z.literal(1) };
const word = { content_type: z.literal(clientFileExtensions.docx) };
const ordinary = z.discriminatedUnion('file_role', [
  file.extend({
    bucket: z.literal('billing-invoices'),
    file_role: z.literal('invoice'),
    source_id: z.string().regex(/^[a-z]+_[A-Za-z0-9]+$/),
    sha256: z.null(),
    ...once,
  }),
  file.extend({
    bucket: z.literal('client-files'),
    file_role: z.enum(['client-file', 'accident-evidence']),
    size_bytes: positive.max(maxClientFileBytes),
    content_type: clientFileTypeSchema,
    ...once,
  }),
  statement.extend({ file_role: z.enum(['signed', 'typed-copy', 'attested-original']) }),
  statement.extend({ file_role: z.literal('paper-original'), content_type: z.null() }),
  document.extend({ file_role: z.literal('signing-agreement'), revision: z.literal([1, 2]) }),
  document.extend({ file_role: z.enum(['draft-pdf', 'signed-copy', 'evacuation-plan']) }),
  document.extend({ file_role: z.literal('issued-pdf'), ...once }),
  document.extend({ file_role: z.literal('draft-word'), ...word }),
  document.extend({ file_role: z.literal('issued-word'), ...word, ...once }),
]);

const id = uuidPattern;
const rendition = `${id}/${id}/[1-9]\\d*-[0-9a-f]{32}`;

function publishedPath(row: z.infer<typeof ordinary>) {
  const { source_id, revision } = row;
  switch (row.file_role) {
    case 'invoice':
      return `${source_id}-${id}\\.pdf`;
    case 'client-file': {
      const type = Object.entries(clientFileExtensions).find(
        ([ext, type]) => ext !== 'jpeg' && type === row.content_type
      );
      return `${id}/${source_id}\\.${type![0]}`;
    }
    case 'accident-evidence':
      return `${id}/work-accidents/${id}/${source_id}`;
    case 'signing-agreement':
      return `signing-agreements/${id}/${id}/v${revision}-[0-9a-f]{8}\\.pdf`;
    case 'evacuation-plan':
      return `${id}/evacuation-plans/${id}/${source_id}/${id}\\.pdf`;
    case 'draft-word':
    case 'issued-word':
      return `${rendition}\\.docx`;
    case 'draft-pdf':
    case 'issued-pdf':
      return `${rendition}\\.pdf`;
    case 'signed-copy':
      return `${rendition}\\.signed\\.pdf`;
    default: {
      const found = backupStatement(row.path);
      // The contract accepts uppercase UUIDs. The app writes only lowercase keys.
      return found?.sourceId === source_id && found.fileRole === row.file_role ? '[^A-Z]+' : null;
    }
  }
}

async function readObject(source: SnapshotSource, position: number, reference: Reference) {
  const { bucket, path, sha256 } = reference;
  const object = await source.metadata(bucket, path);
  if (!object) return null;
  if (!matchesMetadata(reference, object)) throw new BackupIntegrityError('Unexpected source');
  const proven = await source.provenDigest?.(position, { ...object, bucket });
  if (proven) return { ...object, bucket, sha256: proven };
  const body = await source.open({ ...object, bucket });
  const measured =
    body && (await measureSource({ ...object, bucket, sha256: sha256 ?? undefined }, body));
  const latest = await source.metadata(bucket, path);
  if (!latest) return null;
  if (
    !measured ||
    latest.object_id !== object.object_id ||
    !matchesMetadata({ ...reference, ...object, bucket }, latest)
  )
    throw new BackupIntegrityError('Source changed');
  return measured;
}

async function measureFile(source: SnapshotSource, item: SnapshotItem): Promise<SnapshotVersion> {
  const row = ordinary.parse(item);
  const path = publishedPath(row);
  if (!path || !new RegExp(`^${row.organization_id}/${path}$`).test(row.path))
    throw new BackupIntegrityError('Invalid reference');
  const measured = await readObject(source, row.position, row);
  if (!measured && !row.sha256) throw new BackupIntegrityError('Missing source');
  return { ...row, object_id: null, ...measured };
}

async function listSheet(source: SnapshotSource, sheet: Sheet) {
  const paths: string[] = [];
  let cursor: string | null = null;
  do {
    const page = await source.list(sheet.prefix, cursor);
    for (const path of page.paths) {
      // Strict order also rules out a repeated path and an endless listing.
      if (path <= (paths.at(-1) ?? sheet.prefix) || !sheet.slotFor(path))
        throw new BackupIntegrityError('Invalid sheet listing');
      paths.push(path);
    }
    cursor = page.next;
    if (cursor !== null && cursor !== page.paths.at(-1))
      throw new BackupIntegrityError('Invalid sheet cursor');
  } while (cursor !== null);
  return paths;
}

async function measureSheet(source: SnapshotSource, rows: readonly SnapshotItem[]) {
  const sheet = readSheet(rows);
  const { file_role, content_type } = sheet.current;
  let paths: readonly string[] = [...sheet.slots.values()].flatMap(({ path }) => path ?? []);
  if (paths.length < sheet.slots.size) paths = await listSheet(source, sheet);
  const objects = [];
  for (const path of paths) {
    const bucket = 'documents' as const;
    const reference = { bucket, file_role, path, content_type, sha256: null, size_bytes: null };
    const measured = await readObject(source, sheet.slotFor(path)!.position, reference);
    if (!measured) throw new BackupIntegrityError('Missing sheet');
    objects.push({ ...measured, bucket });
  }
  return resolveSheet(sheet, objects);
}

// A position that appears in neither list is a gap. Coverage withholds the cutoff for it.
export async function measureSnapshot(items: readonly SnapshotItem[], source: SnapshotSource) {
  const sheetRows = new Map<string, SnapshotItem[]>();
  const files: SnapshotVersion[] = [];
  const sheets: ReturnType<typeof resolveSheet>[] = [];
  for (const item of items) {
    if (sheetRole.safeParse(item.file_role).success) {
      const key = JSON.stringify([item.organization_id, item.file_role, item.source_id]);
      const rows = sheetRows.get(key);
      if (rows) rows.push(item);
      else sheetRows.set(key, [item]);
      continue;
    }
    const file = await measureFile(source, item).catch(() => null);
    if (file) files.push(file);
  }
  for (const rows of sheetRows.values()) {
    const sheet = await measureSheet(source, rows).catch(() => null);
    if (sheet) sheets.push(sheet);
  }
  return { files, sheets };
}
