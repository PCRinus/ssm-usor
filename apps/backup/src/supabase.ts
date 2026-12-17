import type { FileBackupManifest } from '@ssm-usor/contracts';
import { z } from 'zod';

import type { Copier } from './copy';

export interface SupabaseEnv {
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
}

export class BackupRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function rejectResponse(response: Response, message: string): Promise<never> {
  await response.body?.cancel().catch(() => undefined);
  throw new BackupRequestError(message, response.status);
}

export function supabase(env: SupabaseEnv, token: string) {
  const headers = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` };
  return {
    async rpc(name: string, args: Record<string, unknown>) {
      const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
        redirect: 'manual',
      });
      if (response.status !== 200 || response.redirected)
        return rejectResponse(response, 'Ledger request failed');
      return response.json();
    },
    async download(bucket: FileBackupManifest['bucket'], path: string, size?: number) {
      const key = path.split('/').map(encodeURIComponent).join('/');
      const response = await fetch(
        `${env.SUPABASE_URL}/storage/v1/object/authenticated/${bucket}/${key}`,
        {
          headers: {
            ...headers,
            'Cache-Control': 'no-cache, no-store',
            'Accept-Encoding': 'identity',
          },
          redirect: 'manual',
          cache: 'no-store',
        }
      );
      const cache = response.headers.get('cf-cache-status');
      const length = response.headers.get('content-length');
      if (
        response.status !== 200 ||
        response.redirected ||
        !response.body ||
        response.headers.has('content-range') ||
        (size !== undefined && length !== null && length !== String(size)) ||
        /;\s*hit\b/i.test(response.headers.get('cache-status') ?? '') ||
        response.headers.has('age') ||
        (cache !== null && !/^(miss|dynamic|bypass|none)$/i.test(cache)) ||
        /hit|stale/i.test(response.headers.get('x-cache') ?? '')
      )
        return rejectResponse(response, 'Source unavailable');
      return response.body;
    },
  };
}

export const utc = z.iso
  .datetime({ offset: true })
  .regex(/T\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)$/);

export function scopedSupabase(
  env: SupabaseEnv,
  jwt: string,
  role: 'file_backup_reconciler' | 'file_backup_retirement_writer'
) {
  z.string().startsWith('sb_publishable_').parse(env.SUPABASE_PUBLISHABLE_KEY);
  const token = z.jwt().parse(jwt);
  const payload = token.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/');
  z.object({
    role: z.literal(role),
    exp: z.int().gt(Date.now() / 1000),
  }).parse(JSON.parse(atob(payload)));
  return supabase(env, token);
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
        manifest: z.unknown(),
      }),
    ])
  )
  .max(1);

export function source(env: SupabaseEnv & { COPIER_TOKEN: string }): Omit<Copier, 'store'> {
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
      return db.download(manifest.bucket, manifest.path, manifest.sizeBytes);
    },
  };
}
