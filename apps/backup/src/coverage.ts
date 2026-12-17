import { type FileBackupManifest, fileBackupManifestSchema } from '@ssm-usor/contracts';
import { z } from 'zod';

import { type StoredVersion, verifyStoredVersion } from './retention';
import { resolveSheetHistory, sheetRole } from './sheet-history';
import type { BackupReader } from './storage';
import { precedes } from './time';

const uuid = z.uuid().lowercase();
const instant = z.iso.datetime({ offset: true });
export const snapshotHeaderSchema = z.object({
  id: uuid,
  cutoff: instant,
  visibility: z.string().optional(),
  item_count: z.int().nonnegative(),
  unknown_buckets: z.array(z.string()),
});

interface Measurement {
  bucket: FileBackupManifest['bucket'];
  path: string;
  object_id: string;
  sha256: string;
  size_bytes: number;
  content_type: string;
}

interface Reference {
  snapshot_id: string;
  position: number;
  organization_id: string;
  file_role: FileBackupManifest['fileRole'];
  source_id: string;
  revision: number;
}

interface FileResult extends Reference {
  kind: 'file';
  gap: null;
  bucket: Measurement['bucket'];
  path: string;
  sha256: string | null;
  size_bytes: number | null;
  content_type: string | null;
  measured: Measurement;
}

export type SnapshotResult =
  | FileResult
  | {
      kind: 'sheet';
      rows: readonly unknown[];
      candidates: Parameters<typeof resolveSheetHistory>[1];
    }
  | { kind: 'gap'; snapshot_id: string; position: number };

export interface SnapshotObligation extends StoredVersion {
  verifiedAt: string | null;
}

function agrees(file: FileResult) {
  const m = file.measured;
  return (
    file.gap === null &&
    !sheetRole.safeParse(file.file_role).success &&
    file.bucket === m.bucket &&
    file.path === m.path &&
    (file.sha256 === m.sha256 || (file.sha256 === null && file.file_role === 'invoice')) &&
    (file.size_bytes === m.size_bytes ||
      (file.size_bytes === null && file.bucket !== 'client-files')) &&
    (file.content_type === m.content_type ||
      (file.content_type === null && file.file_role === 'paper-original'))
  );
}

function identity(owner: string, role: string, source: string, revision: number) {
  return JSON.stringify([owner, role, source, revision]);
}

export async function verifySnapshotCoverage(
  store: BackupReader,
  header: z.input<typeof snapshotHeaderSchema> | null,
  results: readonly SnapshotResult[],
  obligations: readonly SnapshotObligation[]
) {
  const parsed = snapshotHeaderSchema.safeParse(header);
  if (!parsed.success)
    return {
      snapshotId: null,
      verifiedCutoff: null,
      itemCount: null,
      verifiedVersions: 0,
      errors: 1,
      gapPositions: [],
    };
  const { id, cutoff, item_count, unknown_buckets } = parsed.data;
  const positions = new Set<number>();
  const gapPositions = new Set<number>();
  const alertLimit = 10;
  let errors = unknown_buckets.length;
  let verifiedVersions = 0;

  function inRange(position: number) {
    return Number.isSafeInteger(position) && position > 0 && position <= item_count;
  }

  function gap(position?: number) {
    errors++;
    if (position !== undefined && inRange(position) && gapPositions.size < alertLimit)
      gapPositions.add(position);
  }

  function record(snapshot: string, position: number) {
    if (snapshot !== id || !inRange(position) || positions.has(position)) {
      gap(position);
      return false;
    }
    positions.add(position);
    return true;
  }

  const pending = new Map<string, SnapshotObligation>();
  const ids = new Set<string>();
  for (const obligation of obligations) {
    const parsedManifest = fileBackupManifestSchema.safeParse(obligation?.manifest);
    if (!parsedManifest.success) {
      gap();
      continue;
    }
    const manifest = parsedManifest.data;
    const key = identity(
      manifest.organizationId,
      manifest.fileRole,
      manifest.sourceId,
      manifest.revision
    );
    if (ids.has(manifest.versionId) || pending.has(key)) gap();
    ids.add(manifest.versionId);
    pending.set(key, { ...obligation, manifest });
  }

  const objects = new Set<string>();
  const paths = new Set<string>();
  async function check(row: Reference, measured: Measurement) {
    const key = identity(row.organization_id, row.file_role, row.source_id, row.revision);
    const obligation = pending.get(key);
    pending.delete(key);
    const path = JSON.stringify([measured.bucket, measured.path]);
    if (!obligation || objects.has(measured.object_id) || paths.has(path)) return gap(row.position);
    objects.add(measured.object_id);
    paths.add(path);
    const { manifest, verifiedAt } = obligation;
    if (
      !uuid.safeParse(measured.object_id).success ||
      (manifest.fileRole !== 'invoice' && !uuid.safeParse(manifest.sourceId).success) ||
      manifest.bucket !== measured.bucket ||
      manifest.path !== measured.path ||
      manifest.sha256 !== measured.sha256 ||
      manifest.sizeBytes !== measured.size_bytes ||
      manifest.contentType !== measured.content_type ||
      !verifiedAt ||
      !instant.safeParse(verifiedAt).success
    )
      return gap(row.position);
    try {
      if (precedes(verifiedAt, manifest.committedAt)) return gap(row.position);
      const { retirement } = await verifyStoredVersion(store, obligation);
      if (retirement && precedes(retirement.retiredAt, cutoff)) return gap(row.position);
      verifiedVersions++;
    } catch {
      gap(row.position);
    }
  }

  const signatures = new Set<string>();
  for (const result of results) {
    if (!result) {
      gap();
      continue;
    }
    if (result.kind === 'sheet') {
      const sheet = resolveSheetHistory(result.rows, result.candidates);
      if (!sheet.ok) {
        gap(sheet.position);
        continue;
      }
      for (const proof of sheet.signatures) {
        if (!record(sheet.snapshot_id, proof.position)) continue;
        if (signatures.has(proof.signature_id)) gap(proof.position);
        signatures.add(proof.signature_id);
      }
      for (const version of sheet.versions) {
        if (record(sheet.snapshot_id, version.position))
          await check({ ...sheet, ...version }, version);
      }
    } else if (record(result.snapshot_id, result.position)) {
      if (result.kind !== 'file' || !result.measured || !agrees(result)) gap(result.position);
      else await check(result, result.measured);
    }
  }

  const missing = item_count - positions.size;
  for (let n = 1; missing && n <= item_count && gapPositions.size < alertLimit; n++)
    if (!positions.has(n)) gapPositions.add(n);
  errors += missing + pending.size;
  return {
    snapshotId: id,
    verifiedCutoff: errors === 0 ? cutoff : null,
    itemCount: item_count,
    verifiedVersions,
    errors,
    gapPositions: [...gapPositions],
  };
}
