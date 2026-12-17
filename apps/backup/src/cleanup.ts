import { backupStatement, validBackupPath } from '@ssm-usor/contracts';
import { z } from 'zod';

import {
  BackupRequestError,
  batchWindowMs,
  leaseRequestMs,
  scopedSupabase,
  type SupabaseEnv,
} from './supabase';

interface CleanupBindings extends SupabaseEnv {
  REMOVAL_TOKEN: string;
}

const uuid = z.uuid().lowercase();
const claim = z
  .strictObject({
    organization_id: uuid,
    bucket: z.enum(['client-files', 'documents', 'work-accident-statements']),
    path: z.string(),
    object_id: uuid,
    object_version: uuid,
    claim_token: uuid,
  })
  .refine(
    ({ organization_id, bucket, path }) =>
      validBackupPath(organization_id, path) &&
      (bucket !== 'work-accident-statements' || backupStatement(path) !== null)
  );

async function remove(env: CleanupBindings, row: z.infer<typeof claim>) {
  const { bucket, path, object_id, object_version, claim_token } = row;
  const response = await fetch(
    `${env.SUPABASE_URL}/storage/v1/object/${bucket}/${path}?versionId=${object_version}`,
    {
      method: 'DELETE',
      signal: AbortSignal.timeout(leaseRequestMs),
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${env.REMOVAL_TOKEN}`,
        'x-removal-claim': claim_token,
        'x-removal-object': object_id,
      },
      redirect: 'manual',
    }
  );
  await response.body?.cancel();
  if (response.status !== 200 || response.redirected)
    throw new BackupRequestError('Removal refused', response.status);
}

async function claimRemovals(env: CleanupBindings) {
  const db = scopedSupabase(env, env.REMOVAL_TOKEN, 'file_removal_worker');
  return z
    .array(z.unknown())
    .max(100)
    .parse(await db.rpc('claim_deferred_file_removals', {}, AbortSignal.timeout(leaseRequestMs)));
}

export default {
  async scheduled(_event, env) {
    const stopAt = Date.now() + batchWindowMs;
    const rows = await claimRemovals(env).catch((error: unknown) => {
      console.error({
        event: 'removal_claim_failed',
        status: error instanceof BackupRequestError ? error.status : undefined,
      });
      throw new Error('Removal claim failed');
    });

    let incomplete = false;
    for (const row of rows) {
      if (Date.now() >= stopAt) throw new Error('Backup batch deadline reached');
      const parsed = claim.safeParse(row);
      try {
        if (!parsed.success) throw new Error('Invalid removal claim');
        await remove(env, parsed.data);
      } catch (error) {
        incomplete = true;
        console.error({
          event: 'removal_failed',
          objectId: parsed.data?.object_id,
          status: error instanceof BackupRequestError ? error.status : undefined,
        });
      }
    }
    if (incomplete) throw new Error('Deferred file removal incomplete');
  },
} satisfies ExportedHandler<CleanupBindings>;
