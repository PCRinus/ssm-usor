import {
  type FileBackupManifest,
  fileBackupManifestSchema,
  fileBackupMessageSchema,
} from '@ssm-usor/contracts';

import {
  BackupIntegrityError,
  type BackupReader,
  encodeManifest,
  manifestKey,
  objectKey,
  readManifest,
  verifiedStream,
  verifyManifest,
} from './storage';

interface Claim {
  organizationId: string;
  manifest: unknown;
  token: string;
}

export interface BackupLedger {
  claim(versionId: string): Promise<Claim | null>;
  // The ledger must atomically match the token and check expiry against its own clock.
  complete(versionId: string, token: string): Promise<boolean>;
}

export interface BackupStore extends BackupReader {
  // Publish only on successful EOF, or cancel the stream if the key already exists.
  createIfAbsent(key: string, body: ReadableStream<Uint8Array>, sizeBytes: number): Promise<void>;
}

export interface Copier {
  ledger: BackupLedger;
  openSource(manifest: FileBackupManifest): Promise<ReadableStream<Uint8Array>>;
  store: BackupStore;
}

export async function copyFileBackup(message: unknown, { ledger, openSource, store }: Copier) {
  const { versionId } = fileBackupMessageSchema.parse(message);
  const claim = await ledger.claim(versionId);
  if (!claim) return 'unclaimed';

  const { token } = claim;
  const manifest = Object.freeze(fileBackupManifestSchema.parse(claim.manifest));
  if (manifest.versionId !== versionId || manifest.organizationId !== claim.organizationId) {
    throw new BackupIntegrityError('Claim mismatch');
  }

  const json = new Blob([encodeManifest(manifest)]);
  const inventoryKey = manifestKey(manifest);
  const existing = await readManifest(store, inventoryKey);
  if (existing) verifyManifest(existing, manifest);

  const key = objectKey(manifest);
  let object = await store.get(key);
  if (!object && !existing) {
    const source = await openSource(manifest);
    await store.createIfAbsent(key, verifiedStream(source, manifest), manifest.sizeBytes);
    object = await store.get(key);
  }
  if (!object) throw new BackupIntegrityError('Missing object');
  await verifiedStream(object, manifest).pipeTo(new WritableStream());

  if (!existing) {
    await store.createIfAbsent(inventoryKey, json.stream(), json.size);
    verifyManifest(await readManifest(store, inventoryKey), manifest);
  }
  return (await ledger.complete(versionId, token)) ? 'verified' : 'lost-claim';
}
