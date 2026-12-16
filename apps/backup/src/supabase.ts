import { z } from 'zod';

import type { Copier } from './copy';

export function supabase(
  env: Pick<CopierBindings, 'SUPABASE_URL' | 'SUPABASE_PUBLISHABLE_KEY'>,
  token: string
) {
  const headers = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` };
  return {
    async rpc(name: string, args: Record<string, unknown>) {
      const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
        redirect: 'manual',
      });
      if (!response.ok) throw new Error('Ledger request failed');
      return response.json();
    },
    async download(path: string) {
      const key = path.split('/').map(encodeURIComponent).join('/');
      const response = await fetch(
        `${env.SUPABASE_URL}/storage/v1/object/authenticated/documents/${key}`,
        {
          headers,
          redirect: 'manual',
        }
      );
      if (response.status !== 200 || !response.body) throw new Error('Source unavailable');
      return response.body;
    },
  };
}

const claims = z
  .array(
    z.discriminatedUnion('status', [
      z.object({ status: z.literal(['busy', 'verified']) }),
      z.object({
        status: z.literal('claimed'),
        organization_id: z.uuid(),
        claim_token: z.uuid(),
        claim_until: z.iso.datetime({ offset: true }),
        manifest: z.object({}).passthrough(),
      }),
    ])
  )
  .max(1);

export function source(env: CopierBindings): Omit<Copier, 'store'> {
  const db = supabase(env, env.COPIER_TOKEN);
  return {
    ledger: {
      async claim(versionId) {
        const [row] = claims.parse(await db.rpc('claim_file_backup', { p_version_id: versionId }));
        if (!row) return null;
        if (row.status !== 'claimed') return row.status;
        return {
          organizationId: row.organization_id,
          token: row.claim_token,
          manifest: row.manifest,
        };
      },
      async complete(versionId, token) {
        return z
          .boolean()
          .parse(
            await db.rpc('complete_file_backup', { p_version_id: versionId, p_claim_token: token })
          );
      },
    },
    openSource(manifest) {
      if (manifest.bucket !== 'documents') throw new Error('Unsupported source');
      return db.download(manifest.path);
    },
  };
}
