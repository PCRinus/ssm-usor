import { z } from 'zod';

import { BackupRequestError, scopedSupabase, type SupabaseEnv } from './supabase';

interface CleanupBindings extends SupabaseEnv {
  REMOVAL_TOKEN: string;
}

const uuid = z.uuid().lowercase();
const claim = z
  .strictObject({
    organization_id: uuid,
    bucket: z.enum(['client-files', 'documents', 'work-accident-statements']),
    path: z.string().regex(/^[^/]+(?:\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)+$/),
    object_id: uuid,
    object_version: uuid,
    claim_token: uuid,
  })
  .refine(
    ({ organization_id, bucket, path }) =>
      path.startsWith(organization_id + '/') &&
      (bucket !== 'work-accident-statements' ||
        /\/(?:paper-original-[0-9a-f]{32}|(?:signed|typed-copy|attested-original)-[0-9a-f]{8}\.pdf)$/.test(
          path
        ))
  );

async function remove(env: CleanupBindings, row: z.infer<typeof claim>) {
  const { bucket, path, object_id, object_version, claim_token } = row;
  const response = await fetch(
    `${env.SUPABASE_URL}/storage/v1/object/${bucket}/${path}?versionId=${object_version}`,
    {
      method: 'DELETE',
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

const batchSize = 10;
const batchLimit = 10;

export default {
  async scheduled(_event, env) {
    let failure: string | undefined;
    for (let batch = 0; batch < batchLimit; batch++) {
      let rows;
      try {
        const db = scopedSupabase(env, env.REMOVAL_TOKEN, 'file_removal_worker');
        rows = z
          .array(z.unknown())
          .max(batchSize)
          .parse(await db.rpc('claim_deferred_file_removals', {}));
      } catch (error) {
        console.error({
          event: 'removal_claim_failed',
          status: error instanceof BackupRequestError ? error.status : undefined,
        });
        failure = 'Removal claim failed';
        break;
      }

      for (const row of rows) {
        const parsed = claim.safeParse(row);
        try {
          if (!parsed.success) throw new Error('Invalid removal claim');
          await remove(env, parsed.data);
        } catch (error) {
          failure = 'Deferred file removal incomplete';
          console.error({
            event: 'removal_failed',
            objectId: parsed.data?.object_id,
            status: error instanceof BackupRequestError ? error.status : undefined,
          });
        }
      }
      if (rows.length < batchSize) break;
    }
    if (failure) throw new Error(failure);
  },
} satisfies ExportedHandler<CleanupBindings>;
