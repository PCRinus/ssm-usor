import {
  backupStatement,
  validBackupPath,
  workAccidentStatementsBucket,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import { adminClient } from '../../lib/admin-db';
import { type ApiEnv, isProduction } from '../../lib/env';
import { adminFileStore } from '../../lib/files';

const batchLimit = 100;
const runLimitMs = 4 * 60_000;

// The secret key passes every Storage policy, so a path is checked again before it is deleted.
const dueFile = z
  .object({
    bucket: z.enum(['documents', 'client-files', workAccidentStatementsBucket]),
    path: z.string(),
  })
  .refine(({ bucket, path }) => {
    const owner = z.uuid().safeParse(path.split('/')[0]);
    return (
      owner.success &&
      validBackupPath(owner.data, path) &&
      (bucket !== workAccidentStatementsBucket || backupStatement(path) !== null)
    );
  });

export async function removeDeferredFiles(env: ApiEnv['Bindings']) {
  const signal = AbortSignal.timeout(runLimitMs);
  const files = adminFileStore(env, signal);
  const { data, error } = await adminClient(env, signal).rpc('due_deferred_file_removals', {
    p_limit: batchLimit,
  });
  if (error || !Array.isArray(data) || data.length > batchLimit)
    throw new Error('Invalid deferred file batch');

  const due = new Map<string, z.infer<typeof dueFile>>();
  let invalid = 0;
  for (const row of data) {
    const file = dueFile.safeParse(row);
    if (file.success) due.set(`${file.data.bucket}/${file.data.path}`, file.data);
    else invalid++;
  }

  let removed = 0;
  // One file per request, so a deletion the database refuses cannot fail the others.
  for (const { bucket, path } of due.values()) {
    if (signal.aborted) break;
    if (await files.removeDeferredFile(bucket, path).catch(() => false)) removed++;
  }
  return { due: due.size, removed, invalid };
}

export async function scheduledDeferredFileRemovals(env: ApiEnv['Bindings']) {
  if (!isProduction(env)) return;
  try {
    const { due, removed, invalid } = await removeDeferredFiles(env);
    if (due) console.log(`Deferred files: ${removed} of ${due} confirmed removed.`);
    if (invalid) console.error(`Deferred files: ${invalid} rows refused as invalid.`);
  } catch {
    console.error('Deferred file removal failed');
  }
}
