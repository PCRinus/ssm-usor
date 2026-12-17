import {
  type FileBackupManifest,
  type FileBackupRetirement,
  fileBackupRetirementSchema,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import { type BackupStore, writeMetadata } from './copy';
import { recoverFileBackup } from './recovery';
import {
  BackupIntegrityError,
  type BackupReader,
  encodeMetadata,
  manifestKey,
  providerConfirms,
  readManifest,
  readRetirement,
  retirementKey,
  verifyManifest,
} from './storage';
import type { fileObligationSchema } from './supabase';
import { precedes } from './time';

function verifyRetirement(stored: FileBackupRetirement | null, expected: FileBackupRetirement) {
  if (!stored) throw new BackupIntegrityError('Missing retirement');
  if (encodeMetadata(stored) !== encodeMetadata(expected))
    throw new BackupIntegrityError('Retirement mismatch');
  return stored;
}

export async function writeRetirement(store: BackupStore, event: FileBackupRetirement) {
  const retirement = fileBackupRetirementSchema.parse(event);
  await writeMetadata(store, retirementKey(retirement), encodeMetadata(retirement));
  verifyRetirement(await readRetirement(store, retirement), retirement);
}

export interface StoredVersion {
  manifest: FileBackupManifest;
  retirement: FileBackupRetirement | null;
}

export async function verifyStoredVersion(
  store: BackupReader,
  expected: StoredVersion,
  snapshotCutoff?: string,
  // Only for bytes that an earlier verified run already hashed.
  acceptProviderDigest = false
) {
  const { manifest } = expected;
  if (acceptProviderDigest && (await providerConfirms(store, manifest)))
    verifyManifest(await readManifest(store, manifestKey(manifest)), manifest);
  else await recoverFileBackup(store, manifest, new WritableStream());
  const stored = await readRetirement(store, manifest);
  if (expected.retirement) verifyRetirement(stored, expected.retirement);
  else if (stored && !snapshotCutoff) throw new BackupIntegrityError('Unexpected retirement');
  if (
    stored &&
    (precedes(stored.retiredAt, manifest.committedAt) ||
      (snapshotCutoff && precedes(stored.retiredAt, snapshotCutoff)))
  )
    throw new BackupIntegrityError('Invalid retirement time');
  return { manifest, retirement: stored };
}

const uuid = z.uuid().lowercase();

export function versionIdentity({
  organizationId,
  fileRole,
  sourceId,
  revision,
}: FileBackupManifest) {
  return JSON.stringify([organizationId, fileRole, sourceId, revision]);
}

export function checkVerifiedObligations(
  versions: readonly z.input<typeof fileObligationSchema>[],
  asOf: string,
  cutoff: string,
  latestRetirement: string
) {
  const ids = new Set<string>();
  const identities = new Set<string>();
  const livePaths = new Set<string>();
  for (const { manifest, retirement, verifiedAt } of versions) {
    const { organizationId, versionId, fileRole, sourceId, committedAt } = manifest;
    const identity = versionIdentity(manifest);
    if (
      !uuid.safeParse(versionId).success ||
      !uuid.safeParse(organizationId).success ||
      (fileRole !== 'invoice' && !uuid.safeParse(sourceId).success) ||
      ids.has(versionId) ||
      identities.has(identity) ||
      !verifiedAt ||
      precedes(verifiedAt, committedAt) ||
      precedes(asOf, verifiedAt)
    )
      throw new BackupIntegrityError('Invalid obligation');
    ids.add(versionId);
    identities.add(identity);
    if (retirement) {
      if (
        retirement.organizationId !== organizationId ||
        retirement.versionId !== versionId ||
        precedes(retirement.retiredAt, committedAt) ||
        precedes(retirement.retiredAt, cutoff) ||
        precedes(latestRetirement, retirement.retiredAt)
      )
        throw new BackupIntegrityError('Invalid retirement');
    }
    const path = JSON.stringify([manifest.bucket, manifest.path]);
    if (livePaths.has(path)) throw new BackupIntegrityError('Duplicate live path');
    livePaths.add(path);
  }
}
