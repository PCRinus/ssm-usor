import { z } from 'zod';

import { BackupIntegrityError } from './storage';

export const pdf = 'application/pdf';
export const uuid = z.uuid().lowercase();
export const digest = z.string().regex(/^[0-9a-f]{64}$/);
export const uuidPattern =
  '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

export const sheetRole = z.enum(['signed-sheet', 'test-sheet', 'itm-report']);
const folders = {
  'signed-sheet': `signed-sheets/${uuidPattern}/${uuidPattern}/(?:ssm|su)-[1-9]\\d{0,4}/`,
  'test-sheet': `test-sheets/${uuidPattern}/${uuidPattern}/${uuidPattern}/`,
  'itm-report': `itm-reports/(?:20\\d\\d|2100)-[12]/`,
};

const item = z.object({
  snapshot_id: uuid,
  position: z.int().positive(),
  organization_id: uuid,
  file_role: sheetRole,
  source_id: uuid,
  bucket: z.literal('documents'),
  content_type: z.literal(pdf),
  size_bytes: z.null(),
  gap: z.null(),
});
const version = item.extend({
  revision: z.int().positive(),
  signature_id: z.null(),
  digest_before: z.null(),
});
const snapshotRow = z.discriminatedUnion('kind', [
  version.extend({
    kind: z.literal('file'),
    path: z.string(),
    sha256: digest,
    version_prefix: z.null(),
  }),
  version.extend({
    kind: z.literal('history'),
    path: z.string().nullable(),
    sha256: digest.nullable(),
    version_prefix: z.string(),
  }),
  item.extend({
    kind: z.literal('signature'),
    revision: z.null(),
    path: z.null(),
    signature_id: uuid,
    digest_before: digest,
    sha256: digest,
    version_prefix: z.string(),
  }),
]);
type Row = z.infer<typeof snapshotRow>;

export interface SheetObject {
  object_id: string;
  bucket: 'documents';
  path: string;
  sha256: string;
  size_bytes: number;
  content_type: string;
}

export type Sheet = ReturnType<typeof readSheet>;

export function readSheet(rows: readonly unknown[]) {
  const parsed = z.array(snapshotRow).parse(rows);
  const [current, ...others] = parsed.filter((row) => row.kind === 'file');
  if (!current || others.length) throw new BackupIntegrityError('Expected one current sheet');
  const { organization_id, file_role, source_id } = current;
  const itm = file_role === 'itm-report';
  const prefix = new RegExp(
    `^${organization_id}/${folders[file_role]}${itm ? source_id + '-' : ''}v`
  ).exec(current.path)?.[0];
  if (!prefix) throw new BackupIntegrityError('Invalid sheet folder');

  function revisionOf(path: string) {
    const match = path.startsWith(prefix!)
      ? /^([1-9]\d*)(-[0-9a-f]{8})?\.pdf$/.exec(path.slice(prefix!.length))
      : null;
    if (!match) return null;
    const frozen = itm && match[1] === '1';
    return frozen === !match[2] ? Number(match[1]) : null;
  }

  const slots = new Map<number, Exclude<Row, { kind: 'signature' }>>();
  const signatures: Extract<Row, { kind: 'signature' }>[] = [];
  for (const row of parsed) {
    if (row.kind !== 'file' && row.version_prefix !== prefix)
      throw new BackupIntegrityError('Wrong sheet folder');
    if (row.kind === 'signature') {
      signatures.push(row);
      continue;
    }
    if (slots.has(row.revision) || row.revision > current.revision)
      throw new BackupIntegrityError('Invalid sheet revision');
    if (
      row.path === null
        ? row.sha256 !== null
        : revisionOf(row.path) !== row.revision || (itm && row.kind === 'history')
    )
      throw new BackupIntegrityError('Invalid sheet path');
    slots.set(row.revision, row);
  }
  if (slots.size !== current.revision) throw new BackupIntegrityError('Missing sheet revision');
  if (itm && signatures.length !== current.revision - 1)
    throw new BackupIntegrityError('Missing ITM signature');

  return {
    current,
    prefix,
    slots,
    signatures,
    // A revision without a recorded path accepts any upload that a signature may prove.
    slotFor(path: string) {
      const slot = slots.get(revisionOf(path) ?? 0);
      return slot && (slot.path === null || slot.path === path) ? slot : null;
    },
  };
}

export function resolveSheet(sheet: Sheet, objects: readonly SheetObject[]) {
  const { current, slots } = sheet;
  const candidates = new Map<number, SheetObject[]>();
  const selected = new Map<number, SheetObject>();
  for (const object of objects) {
    const slot = sheet.slotFor(object.path);
    if (!slot) throw new BackupIntegrityError('Unexpected sheet path');
    if (slot.sha256 !== null && slot.sha256 !== object.sha256)
      throw new BackupIntegrityError('Sheet digest mismatch');
    const matches = candidates.get(slot.revision);
    if (matches) matches.push(object);
    else candidates.set(slot.revision, [object]);
    if (slot.path !== null) selected.set(slot.revision, object);
  }

  const signatures = new Map<
    number,
    { position: number; signature_id: string; before_position: number; after_position: number }
  >();
  for (const { position, signature_id, digest_before, sha256 } of sheet.signatures) {
    if (digest_before === sha256) throw new BackupIntegrityError('Unchanged signature');
    let pair;
    for (const [revision, objects] of candidates) {
      for (const before of objects) {
        if (before.sha256 !== digest_before) continue;
        for (const after of candidates.get(revision + 1) ?? []) {
          if (after.sha256 !== sha256) continue;
          if (pair) throw new BackupIntegrityError('Ambiguous signature');
          pair = { revision, before, after };
        }
      }
    }
    if (!pair) throw new BackupIntegrityError('Missing signature pair');
    const { revision, before, after } = pair;
    if (
      signatures.has(revision) ||
      (selected.get(revision) ?? before) !== before ||
      (selected.get(revision + 1) ?? after) !== after
    )
      throw new BackupIntegrityError('Conflicting signatures');
    selected.set(revision, before).set(revision + 1, after);
    signatures.set(revision, {
      position,
      signature_id,
      before_position: slots.get(revision)!.position,
      after_position: slots.get(revision + 1)!.position,
    });
  }

  const versions = Array.from(slots.values(), ({ position, revision, sha256 }) => {
    const object = selected.get(revision);
    if (!object || (sha256 === null && !signatures.has(revision - 1) && !signatures.has(revision)))
      throw new BackupIntegrityError('Unproven sheet revision');
    return { position, revision, ...object };
  });
  const { snapshot_id, organization_id, file_role, source_id } = current;
  return {
    snapshot_id,
    organization_id,
    file_role,
    source_id,
    versions,
    signatures: [...signatures.values()],
  };
}
