import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { type FileBackupManifest, fileBackupManifestSchema } from '@ssm-usor/contracts';

export interface BackupReader {
  get(key: string): Promise<ReadableStream<Uint8Array> | null>;
}

export class BackupIntegrityError extends Error {}

export function objectKey({ organizationId, versionId }: FileBackupManifest) {
  return `files/${organizationId}/objects/${versionId}`;
}

export function manifestPrefix(organizationId: string) {
  return `files/${organizationId}/manifests/`;
}

export function manifestKey({ organizationId, versionId }: FileBackupManifest) {
  return `${manifestPrefix(organizationId)}${versionId}.json`;
}

const maxManifestBytes = 64 * 1024;

export function encodeManifest(manifest: FileBackupManifest) {
  const json = JSON.stringify(manifest, Object.keys(manifest).sort());
  if (new TextEncoder().encode(json).length > maxManifestBytes)
    throw new BackupIntegrityError('Oversized manifest');
  return json;
}

export async function readManifest(store: BackupReader, key: string) {
  const body = await store.get(key);
  if (!body) return null;
  const bytes = new Uint8Array(maxManifestBytes);
  let length = 0;
  const reader = body.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > maxManifestBytes) {
      await reader.cancel().catch(() => undefined);
      throw new BackupIntegrityError('Oversized manifest');
    }
    bytes.set(value, length);
    length += value.length;
  }
  try {
    const json = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      bytes.subarray(0, length)
    );
    const manifest = fileBackupManifestSchema.parse(JSON.parse(json));
    if (json === encodeManifest(manifest) && manifestKey(manifest) === key) return manifest;
  } catch {
    throw new BackupIntegrityError('Invalid manifest');
  }
  throw new BackupIntegrityError('Manifest mismatch');
}

export function verifyManifest(stored: FileBackupManifest | null, expected: FileBackupManifest) {
  if (!stored) throw new BackupIntegrityError('Missing manifest');
  if (encodeManifest(stored) !== encodeManifest(expected))
    throw new BackupIntegrityError('Manifest mismatch');
}

export function verifiedStream(body: ReadableStream<Uint8Array>, manifest: FileBackupManifest) {
  const reader = body.getReader();
  const hash = sha256.create();
  let remaining = manifest.sizeBytes;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) throw new BackupIntegrityError('Truncated file');
      remaining -= value.length;
      if (remaining < 0) {
        await reader.cancel().catch(() => undefined);
        throw new BackupIntegrityError('Oversized file');
      }
      hash.update(value);
      if (remaining > 0) {
        controller.enqueue(value);
        return;
      }

      // A fixed-length destination may commit as soon as it receives the last byte.
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        if (next.value.length) {
          await reader.cancel().catch(() => undefined);
          throw new BackupIntegrityError('Oversized file');
        }
      }
      if (bytesToHex(hash.digest()) !== manifest.sha256)
        throw new BackupIntegrityError('File digest mismatch');
      controller.enqueue(value);
      controller.close();
    },
    cancel: (reason) => reader.cancel(reason),
  });
}
