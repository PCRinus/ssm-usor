import {
  clientFileTypeSchema,
  type FileBackupManifest,
  fileBackupManifestSchema,
  maxClientFileBytes,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import { type StoredVersion, verifyStoredVersion } from './retention';
import { resolveSheetHistory, sheetRole } from './sheet-history';
import { type BackupReader, encodeMetadata, verifyManifest } from './storage';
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
  bucket: Measurement['bucket'];
  path: string;
  sha256: string | null;
  size_bytes: number | null;
  content_type: string | null;
}

interface FileResult extends Reference {
  kind: 'file';
  gap: null;
  // Null means Storage confirmed absence. An inconclusive read is a gap.
  measured: Measurement | null;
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

const limits: Partial<Record<FileBackupManifest['fileRole'], number>> = {
  'paper-original': maxClientFileBytes,
  'signed-copy': 15 * 1024 * 1024,
  'evacuation-plan': 6_000_000,
};

export function matchesSourceMetadata(
  file: {
    size_bytes: number | null;
    content_type: string | null;
    file_role?: FileBackupManifest['fileRole'];
  },
  size: number,
  type: string
) {
  return (
    (file.size_bytes === null || file.size_bytes === size) &&
    (!file.file_role || size <= (limits[file.file_role] ?? Infinity)) &&
    (file.content_type === null
      ? file.file_role === 'paper-original' && clientFileTypeSchema.safeParse(type).success
      : file.content_type === type)
  );
}

function matchesSnapshot(file: Reference, manifest: FileBackupManifest) {
  return (
    file.bucket === manifest.bucket &&
    file.path === manifest.path &&
    (file.sha256 === manifest.sha256 || (file.sha256 === null && file.file_role === 'invoice')) &&
    (file.size_bytes !== null || file.bucket !== 'client-files') &&
    matchesSourceMetadata(file, manifest.sizeBytes, manifest.contentType)
  );
}

function identity(owner: string, role: string, source: string, revision: number) {
  return JSON.stringify([owner, role, source, revision]);
}

export async function verifySnapshotCoverage(
  store: BackupReader,
  header: z.input<typeof snapshotHeaderSchema> | null,
  results: readonly SnapshotResult[],
  obligations: readonly SnapshotObligation[],
  reread?: (position: number) => Promise<SnapshotObligation | null>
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
  async function check(row: Reference, measured: Measurement | null) {
    const key = identity(row.organization_id, row.file_role, row.source_id, row.revision);
    const obligation = pending.get(key);
    pending.delete(key);
    const path = JSON.stringify([row.bucket, row.path]);
    if (!obligation || paths.has(path)) return gap(row.position);
    paths.add(path);
    const { manifest, verifiedAt } = obligation;
    if (
      !matchesSnapshot(row, manifest) ||
      (manifest.fileRole !== 'invoice' && !uuid.safeParse(manifest.sourceId).success) ||
      !verifiedAt ||
      !instant.safeParse(verifiedAt).success
    )
      return gap(row.position);
    if (measured === null) {
      if (!row.sha256 || row.file_role === 'invoice') return gap(row.position);
    } else {
      if (
        !measured ||
        !uuid.safeParse(measured.object_id).success ||
        objects.has(measured.object_id) ||
        manifest.bucket !== measured.bucket ||
        manifest.path !== measured.path ||
        manifest.sha256 !== measured.sha256 ||
        manifest.sizeBytes !== measured.size_bytes ||
        manifest.contentType !== measured.content_type
      )
        return gap(row.position);
      objects.add(measured.object_id);
    }
    try {
      if (precedes(verifiedAt, manifest.committedAt)) return gap(row.position);
      const { retirement } = await verifyStoredVersion(store, obligation, cutoff);
      if (!measured && !retirement) return gap(row.position);
      if (retirement && !obligation.retirement) {
        const latest = await reread?.(row.position);
        if (
          !latest?.retirement ||
          latest.verifiedAt !== verifiedAt ||
          encodeMetadata(latest.retirement) !== encodeMetadata(retirement)
        )
          return gap(row.position);
        verifyManifest(latest.manifest, manifest);
      }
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
      if (
        result.kind !== 'file' ||
        result.gap !== null ||
        sheetRole.safeParse(result.file_role).success
      )
        gap(result.position);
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
