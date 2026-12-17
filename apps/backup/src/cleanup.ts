import { z } from 'zod';

import { scopedSupabase, type SupabaseEnv } from './supabase';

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

async function remove(env: CleanupBindings, row: unknown) {
  const { bucket, path, object_id, object_version, claim_token } = claim.parse(row);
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
  if (response.status !== 200 || response.redirected) throw new Error('Removal refused');
}

export default {
  async scheduled(_event, env) {
    let rows;
    try {
      const db = scopedSupabase(env, env.REMOVAL_TOKEN, 'file_removal_worker');
      rows = z
        .array(z.unknown())
        .max(10)
        .parse(await db.rpc('claim_deferred_file_removals', {}));
    } catch {
      throw new Error('Removal claim failed');
    }

    const results = await Promise.allSettled(rows.map((row) => remove(env, row)));
    if (results.some((result) => result.status === 'rejected'))
      throw new Error('Deferred file removal incomplete');
  },
} satisfies ExportedHandler<CleanupBindings>;
