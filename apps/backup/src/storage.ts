import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import {
  type FileBackupManifest,
  fileBackupManifestSchema,
  type FileBackupRetirement,
  fileBackupRetirementSchema,
} from '@ssm-usor/contracts';
import { z } from 'zod';

export interface BackupReader {
  get(key: string): Promise<ReadableStream<Uint8Array> | null>;
  head?(key: string): Promise<{ size: number; checksums: { sha256?: ArrayBuffer } } | null>;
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

type Version = Pick<FileBackupRetirement, 'organizationId' | 'versionId'>;
const id = z.uuid().lowercase();

export function retirementKey({ organizationId, versionId }: Version) {
  return `files/${id.parse(organizationId)}/retirements/${id.parse(versionId)}.json`;
}

type Metadata = FileBackupManifest | FileBackupRetirement;
const maxMetadataBytes = 64 * 1024;

export function encodeMetadata(record: Metadata) {
  const json = JSON.stringify(record, Object.keys(record).sort());
  if (new TextEncoder().encode(json).length > maxMetadataBytes)
    throw new BackupIntegrityError('Oversized metadata');
  return json;
}

async function readMetadata<T extends Metadata>(
  store: BackupReader,
  key: string,
  kind: 'manifest' | 'retirement',
  schema: z.ZodType<T>,
  keyOf: (record: T) => string
) {
  const body = await store.get(key);
  if (!body) return null;
  const bytes = new Uint8Array(maxMetadataBytes);
  let length = 0;
  const reader = body.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > maxMetadataBytes) {
      await reader.cancel().catch(() => undefined);
      throw new BackupIntegrityError(`Oversized ${kind}`);
    }
    bytes.set(value, length);
    length += value.length;
  }
  try {
    const json = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      bytes.subarray(0, length)
    );
    const record = schema.parse(JSON.parse(json));
    if (json === encodeMetadata(record) && keyOf(record) === key) return record;
  } catch {
    throw new BackupIntegrityError(`Invalid ${kind}`);
  }
  throw new BackupIntegrityError(`Mismatched ${kind}`);
}

export function readManifest(store: BackupReader, key: string) {
  return readMetadata(store, key, 'manifest', fileBackupManifestSchema, manifestKey);
}

export async function readRetirement(store: BackupReader, version: Version) {
  return readMetadata(
    store,
    retirementKey(version),
    'retirement',
    fileBackupRetirementSchema,
    retirementKey
  );
}

export function verifyManifest(stored: FileBackupManifest | null, expected: FileBackupManifest) {
  if (!stored) throw new BackupIntegrityError('Missing manifest');
  if (encodeMetadata(stored) !== encodeMetadata(expected))
    throw new BackupIntegrityError('Manifest mismatch');
}

// An ETag or custom metadata proves nothing here. Only the provider's own SHA-256 counts.
export async function providerConfirms(store: BackupReader, manifest: FileBackupManifest) {
  const object = await store.head?.(objectKey(manifest));
  if (!object) return false;
  if (object.size !== manifest.sizeBytes) throw new BackupIntegrityError('Provider size mismatch');
  const checksum = object.checksums.sha256;
  if (checksum === undefined) return false;
  if (
    !(checksum instanceof ArrayBuffer) ||
    bytesToHex(new Uint8Array(checksum)) !== manifest.sha256
  )
    throw new BackupIntegrityError('Provider digest mismatch');
  return true;
}

export const sourceMetadataSchema = z.object({
  object_id: id,
  bucket: z.string(),
  path: z.string().min(1),
  size_bytes: z.int().positive(),
  content_type: z.string(),
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
});

export async function measureSource<T extends z.infer<typeof sourceMetadataSchema>>(
  metadata: T,
  body: ReadableStream<Uint8Array>
) {
  const hash = sha256.create();
  let remaining = metadata.size_bytes;
  await body.pipeTo(
    new WritableStream<Uint8Array>({
      write(chunk) {
        if (chunk.byteLength > remaining) throw new BackupIntegrityError('Oversized source');
        remaining -= chunk.byteLength;
        hash.update(chunk);
      },
    })
  );
  if (remaining !== 0) throw new BackupIntegrityError('Truncated source');
  const measured = bytesToHex(hash.digest());
  if (metadata.sha256 !== undefined && metadata.sha256 !== measured)
    throw new BackupIntegrityError('Source digest mismatch');
  return { ...metadata, sha256: measured };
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
