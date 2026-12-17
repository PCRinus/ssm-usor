import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import {
  type FileBackupManifest,
  fileBackupManifestSchema,
  fileBackupMessageSchema,
} from '@ssm-usor/contracts';

import {
  BackupIntegrityError,
  type BackupReader,
  encodeMetadata,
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
  claim(versionId: string): Promise<Claim | 'verified' | 'busy' | null>;
  // The ledger must atomically match the token and check expiry against its own clock.
  complete(versionId: string, token: string): Promise<boolean>;
}

export interface BackupStore extends BackupReader {
  // Publish only on successful EOF. Once locked, the adapter must cancel on any early exit.
  // The provider must check and record the SHA-256, or a nightly check has to read the object.
  createIfAbsent(
    key: string,
    body: ReadableStream<Uint8Array>,
    sizeBytes: number,
    sha256: string
  ): Promise<void>;
}

export function writeMetadata(store: BackupStore, key: string, json: string) {
  const bytes = new TextEncoder().encode(json);
  return store.createIfAbsent(
    key,
    new Blob([bytes]).stream(),
    bytes.length,
    bytesToHex(sha256(bytes))
  );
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
  if (typeof claim === 'string') return claim;

  const { token } = claim;
  const parsed = fileBackupManifestSchema.safeParse(claim.manifest);
  if (!parsed.success) throw new BackupIntegrityError('Invalid claim manifest');
  const manifest = Object.freeze(parsed.data);
  if (manifest.versionId !== versionId || manifest.organizationId !== claim.organizationId) {
    throw new BackupIntegrityError('Claim mismatch');
  }

  const json = encodeMetadata(manifest);
  const inventoryKey = manifestKey(manifest);
  const existing = await readManifest(store, inventoryKey);
  if (existing) verifyManifest(existing, manifest);

  const key = objectKey(manifest);
  let object = await store.get(key);
  if (!object && !existing) {
    const source = await openSource(manifest);
    const body = verifiedStream(source, manifest);
    try {
      await store.createIfAbsent(key, body, manifest.sizeBytes, manifest.sha256);
    } finally {
      await body.cancel().catch(() => undefined);
    }
    object = await store.get(key);
  }
  if (!object) throw new BackupIntegrityError('Missing object');
  await verifiedStream(object, manifest).pipeTo(new WritableStream());

  if (!existing) {
    await writeMetadata(store, inventoryKey, json);
    verifyManifest(await readManifest(store, inventoryKey), manifest);
  }
  return (await ledger.complete(versionId, token)) ? 'verified' : 'lost-claim';
}
