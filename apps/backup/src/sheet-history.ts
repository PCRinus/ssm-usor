import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { z } from 'zod';

import { BackupIntegrityError } from './storage';

const id = z.uuid().lowercase();
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const positive = z.int().positive();
const pdf = { bucket: z.literal('documents'), content_type: z.literal('application/pdf') };
const metadataSchema = z.object({
  ...pdf,
  object_id: id,
  path: z.string().min(1),
  size_bytes: positive,
  sha256: digest.optional(),
});
const candidate = metadataSchema.required();
type Candidate = z.infer<typeof candidate>;

export async function measureSheetCandidate(
  metadata: z.input<typeof metadataSchema>,
  body: ReadableStream<Uint8Array>
): Promise<Candidate> {
  const expected = metadataSchema.safeParse(metadata);
  if (!expected.success) {
    await body.cancel().catch(() => undefined);
    throw new BackupIntegrityError('Invalid sheet metadata');
  }
  const hash = sha256.create();
  let remaining = expected.data.size_bytes;
  await body.pipeTo(
    new WritableStream<Uint8Array>({
      write(chunk) {
        if (chunk.byteLength > remaining) throw new BackupIntegrityError('Oversized sheet');
        remaining -= chunk.byteLength;
        hash.update(chunk);
      },
    })
  );
  if (remaining !== 0) throw new BackupIntegrityError('Truncated sheet');
  const measured = bytesToHex(hash.digest());
  if (expected.data.sha256 !== undefined && expected.data.sha256 !== measured)
    throw new BackupIntegrityError('Sheet digest mismatch');
  return { ...expected.data, sha256: measured };
}

export const sheetRole = z.enum(['signed-sheet', 'test-sheet', 'itm-report']);
const item = z.object({
  ...pdf,
  snapshot_id: id,
  position: positive,
  organization_id: id,
  file_role: sheetRole,
  source_id: id,
  size_bytes: z.null(),
  gap: z.null(),
});
const version = item.extend({
  revision: positive,
  signature_id: z.null(),
  digest_before: z.null(),
});
const file = version.extend({
  kind: z.literal('file'),
  path: z.string(),
  sha256: digest,
  version_prefix: z.null(),
});
const history = version.extend({
  kind: z.literal('history'),
  path: z.string().nullable(),
  sha256: digest.nullable(),
  version_prefix: z.string(),
});
const signature = item.extend({
  kind: z.literal('signature'),
  signature_id: id,
  revision: z.null(),
  path: z.null(),
  digest_before: digest,
  sha256: digest,
  version_prefix: z.string(),
});
const snapshotRow = z.discriminatedUnion('kind', [file, history, signature]);
type CurrentFile = z.infer<typeof file>;
type Version = CurrentFile | z.infer<typeof history>;

const sheetName = z
  .string()
  .regex(/^(ssm|su)-[1-9]\d*$/)
  .refine((value) => Number(value.split('-')[1]) <= 32767);
const folders = {
  'signed-sheet': z.tuple([id, id, sheetName]),
  'test-sheet': z.tuple([id, id, id]),
  'itm-report': z.tuple([z.string().regex(/^(?:20\d\d|2100)-[12]$/)]),
};

function prefixOf({ organization_id, file_role, source_id, path }: CurrentFile) {
  const folder = path.slice(0, path.lastIndexOf('/'));
  const [owner, role, ...parts] = folder.split('/');
  if (owner !== organization_id || role !== file_role + 's') return;
  if (!folders[file_role].safeParse(parts).success) return;
  return file_role === 'itm-report' ? folder + '/' + source_id + '-v' : folder + '/v';
}

function revisionOf(path: string, prefix: string, itm: boolean) {
  if (!path.startsWith(prefix)) return;
  const suffix = path.slice(prefix.length);
  if (itm && suffix === '1.pdf') return 1;
  const match = /^([1-9]\d*)-[0-9a-f]{8}\.pdf$/.exec(suffix);
  if (!match || (itm && match[1] === '1')) return;
  return Number(match[1]);
}

function gap<T extends string>(reason: T, position?: number) {
  return { ok: false, gap: reason, position } as const;
}

function parseSheet(snapshot: readonly unknown[]) {
  const rows = [];
  for (const input of snapshot) {
    const row = snapshotRow.safeParse(input);
    if (!row.success) {
      const location = z.object({ position: positive }).safeParse(input);
      return gap('invalid_snapshot', location.data?.position);
    }
    rows.push(row.data);
  }
  const files = rows.filter((row) => row.kind === 'file');
  const current = files[0];
  if (!current || files.length !== 1) return gap('expected_one_file');
  const prefix = prefixOf(current);
  if (!prefix) return gap('invalid_folder', current.position);
  const { snapshot_id, organization_id, file_role, source_id } = current;
  const itm = file_role === 'itm-report';
  const positions = new Set<number>();
  const evidence = new Map<string, z.infer<typeof signature>>();
  const slots = new Map<number, Version>();
  for (const row of rows) {
    if (positions.has(row.position)) return gap('duplicate_position', row.position);
    positions.add(row.position);
    if (
      row.snapshot_id !== snapshot_id ||
      row.organization_id !== organization_id ||
      row.source_id !== source_id ||
      row.file_role !== file_role ||
      (row.kind !== 'file' && row.version_prefix !== prefix)
    )
      return gap('wrong_sheet', row.position);
    if (row.kind === 'signature') {
      if (evidence.has(row.signature_id)) return gap('duplicate_signature', row.position);
      evidence.set(row.signature_id, row);
      continue;
    }
    if (slots.has(row.revision) || row.revision > current.revision)
      return gap('invalid_revision', row.position);
    if (row.path === null && row.sha256 !== null) return gap('invalid_snapshot', row.position);
    if (
      row.path !== null &&
      (revisionOf(row.path, prefix, itm) !== row.revision || (row.kind === 'history' && itm))
    )
      return gap('invalid_path', row.position);
    slots.set(row.revision, row);
  }
  if (slots.size !== current.revision) return gap('missing_revision', current.position);
  if (itm && evidence.size !== current.revision - 1)
    return gap('invalid_itm_signature_count', current.position);

  return { ok: true, current, prefix, slots, evidence, itm } as const;
}

export function resolveSheetHistory(
  snapshot: readonly unknown[],
  candidates: readonly Candidate[]
) {
  const sheet = parseSheet(snapshot);
  if (!sheet.ok) return sheet;
  const { current, prefix, slots, evidence, itm } = sheet;
  const paths = new Set<string>();
  const objects = new Set<string>();
  const selected = new Map<number, Candidate>();
  // Null records multiple paths with identical bytes at the same revision.
  const byDigest = new Map<string, Map<number, Candidate | null>>();
  for (const input of candidates) {
    const result = candidate.safeParse(input);
    if (!result.success) return gap('invalid_candidate');
    const source = result.data;
    const revision = revisionOf(source.path, prefix, itm);
    if (revision === undefined || revision > current.revision) continue;
    const row = slots.get(revision)!;
    if (objects.has(source.object_id) || paths.has(source.path))
      return gap('duplicate_candidate', row.position);
    objects.add(source.object_id);
    paths.add(source.path);
    if (row.path !== null) {
      if (row.path !== source.path) continue;
      if (row.sha256 !== null && row.sha256 !== source.sha256)
        return gap('digest_mismatch', row.position);
      selected.set(revision, source);
    }
    const matches = byDigest.get(source.sha256) ?? new Map<number, Candidate | null>();
    matches.set(revision, matches.has(revision) ? null : source);
    byDigest.set(source.sha256, matches);
  }

  const signatures = new Map<
    number,
    { position: number; signature_id: string; before_position: number; after_position: number }
  >();
  for (const row of evidence.values()) {
    if (row.digest_before === row.sha256) return gap('unchanged_signature', row.position);
    let match: { revision: number; before: Candidate; after: Candidate } | undefined;
    for (const [revision, before] of byDigest.get(row.digest_before) ?? []) {
      const after = byDigest.get(row.sha256)?.get(revision + 1);
      if (after === undefined) continue;
      if (match || !before || !after) return gap('ambiguous_signature', row.position);
      match = { revision, before, after };
    }
    if (!match) return gap('missing_signature_pair', row.position);
    const { revision, before, after } = match;
    if (
      signatures.has(revision) ||
      (selected.has(revision) && selected.get(revision) !== before) ||
      (selected.has(revision + 1) && selected.get(revision + 1) !== after)
    )
      return gap('conflicting_signatures', row.position);
    selected.set(revision, before);
    selected.set(revision + 1, after);
    signatures.set(revision, {
      position: row.position,
      signature_id: row.signature_id,
      before_position: slots.get(revision)!.position,
      after_position: slots.get(revision + 1)!.position,
    });
  }

  const versions = [];
  for (const [revision, row] of slots) {
    const source = selected.get(revision);
    if (!source) return gap(row.path ? 'missing_source' : 'unproven_history', row.position);
    if (row.sha256 === null && !signatures.has(revision - 1) && !signatures.has(revision))
      return gap('missing_digest', row.position);
    versions.push({ position: row.position, revision, ...source });
  }
  const { snapshot_id, organization_id, file_role, source_id } = current;
  return {
    ok: true,
    snapshot_id,
    organization_id,
    file_role,
    source_id,
    versions,
    signatures: [...signatures.values()],
  } as const;
}
