import { type FileBackupManifest, fileBackupManifestSchema } from '@ssm-usor/contracts';
import { z } from 'zod';

import {
  BackupIntegrityError,
  type BackupReader,
  manifestKey,
  manifestPrefix,
  objectKey,
  readManifest,
  verifiedStream,
  verifyManifest,
} from './storage';

interface Inventory extends BackupReader {
  list(prefix: string): AsyncIterable<string>;
}

export async function* listFileBackups(store: Inventory, organizationId: string) {
  const prefix = manifestPrefix(z.uuid().parse(organizationId).toLowerCase());
  const scopedKey = z.templateLiteral([prefix, z.uuid(), '.json']);
  for await (const key of store.list(prefix)) {
    try {
      if (!scopedKey.safeParse(key).success) throw new BackupIntegrityError('Invalid manifest key');
      const manifest = await readManifest(store, key);
      if (!manifest) throw new BackupIntegrityError('Missing manifest');
      yield { key, manifest };
    } catch (error) {
      yield { key, error };
    }
  }
}

export async function recoverFileBackup(
  store: BackupReader,
  expected: FileBackupManifest,
  // Only close may publish the restored file. A digest failure can abort after partial writes.
  destination: WritableStream<Uint8Array>
) {
  try {
    const manifest = fileBackupManifestSchema.parse(expected);
    verifyManifest(await readManifest(store, manifestKey(manifest)), manifest);
    const object = await store.get(objectKey(manifest));
    if (!object) throw new BackupIntegrityError('Missing object');
    await verifiedStream(object, manifest).pipeTo(destination, { preventAbort: true });
    return manifest;
  } catch (error) {
    await destination.abort(error).catch(() => undefined);
    throw error;
  }
}
