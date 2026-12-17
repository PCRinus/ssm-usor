import { z } from 'zod';

import { matchesMetadata, type MeasuredSnapshot, type SnapshotVersion } from './measure-snapshot';
import { type StoredVersion, verifyStoredVersion, versionIdentity } from './retention';
import { uuid } from './sheet-history';
import { BackupIntegrityError, type BackupReader, encodeMetadata, verifyManifest } from './storage';
import { precedes, utc } from './time';

export const snapshotHeaderSchema = z.strictObject({
  id: uuid,
  cutoff: utc,
  item_count: z.int().nonnegative(),
  unknown_buckets: z.array(z.string()),
});
type SnapshotHeader = z.infer<typeof snapshotHeaderSchema>;

export interface SnapshotObligation extends StoredVersion {
  verifiedAt: string | null;
}

const alertLimit = 10;

export async function verifySnapshotCoverage(
  store: BackupReader,
  { id, cutoff, item_count, unknown_buckets }: SnapshotHeader,
  { files, sheets }: MeasuredSnapshot,
  obligations: ReadonlyMap<number, SnapshotObligation>,
  reread: (position: number) => Promise<SnapshotObligation | null>,
  providerProven: ReadonlySet<number> = new Set()
) {
  const uncovered = new Set(Array.from({ length: item_count }, (_, i) => i + 1));
  const claimed = new Set<string>();
  let verifiedVersions = 0;

  function claim(...identity: string[]) {
    const key = JSON.stringify(identity);
    if (claimed.has(key)) return false;
    claimed.add(key);
    return true;
  }

  function cover(position: number) {
    if (!uncovered.delete(position)) throw new BackupIntegrityError('Unexpected position');
  }

  async function isCovered(version: SnapshotVersion) {
    const obligation = obligations.get(version.position);
    if (!obligation) return false;
    const { manifest, verifiedAt } = obligation;
    const { bucket, path, sizeBytes, contentType } = manifest;
    if (
      !claim('version', manifest.versionId) ||
      !claim('source', versionIdentity(manifest)) ||
      !claim('path', bucket, path) ||
      (version.object_id !== null && !claim('object', version.object_id)) ||
      version.sha256 !== manifest.sha256 ||
      !matchesMetadata(version, {
        bucket,
        path,
        size_bytes: sizeBytes,
        content_type: contentType,
      }) ||
      !verifiedAt ||
      precedes(verifiedAt, manifest.committedAt)
    )
      return false;
    const { retirement } = await verifyStoredVersion(
      store,
      obligation,
      cutoff,
      providerProven.has(version.position)
    );
    if (!retirement) return version.object_id !== null;
    if (obligation.retirement) return true;
    const latest = await reread(version.position);
    if (!latest?.retirement || latest.verifiedAt !== verifiedAt) return false;
    verifyManifest(latest.manifest, manifest);
    return encodeMetadata(latest.retirement) === encodeMetadata(retirement);
  }

  async function check(version: SnapshotVersion) {
    if (!(await isCovered(version).catch(() => false))) return;
    cover(version.position);
    verifiedVersions++;
  }

  for (const file of files) await check(file);
  for (const { file_role, signatures, versions } of sheets) {
    for (const { signature_id, position } of signatures)
      if (claim('signature', signature_id)) cover(position);
    for (const version of versions) await check({ file_role, ...version });
  }

  const errors = unknown_buckets.length + uncovered.size;
  return {
    snapshotId: id,
    verifiedCutoff: errors === 0 ? cutoff : null,
    itemCount: item_count,
    verifiedVersions,
    errors,
    gapPositions: [...uncovered].slice(0, alertLimit),
  };
}
