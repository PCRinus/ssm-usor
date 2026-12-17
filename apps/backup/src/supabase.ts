import {
  type FileBackupManifest,
  fileBackupManifestSchema,
  fileBackupRetirementSchema,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import type { Copier } from './copy';
import { utc } from './time';

// Leave thirty seconds for the last operation before the database's five-minute leases expire.
export const batchWindowMs = 270_000;
export const leaseRequestMs = 15_000;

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

export class SnapshotRegistrationRefused extends Error {}

const snapshotRefusal = z.object({
  code: z.literal('P0001'),
  message: z.enum([
    'file_backup_snapshot_stale',
    'file_backup_snapshot_object_mismatch',
    'file_backup_snapshot_measurement_mismatch',
    'file_backup_snapshot_path_conflict',
    'file_backup_snapshot_unresolved',
    'file_backup_version_mismatch',
  ]),
});

async function rejectResponse(response: Response, message: string): Promise<never> {
  await response.body?.cancel().catch(() => undefined);
  throw new BackupRequestError(message, response.status);
}

export function supabase(env: SupabaseEnv, token: string) {
  const headers = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` };
  return {
    async rpc(name: string, args: Record<string, unknown>, signal?: AbortSignal) {
      const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
        signal,
        redirect: 'manual',
      });
      if (
        (response.status === 400 || response.status === 500) &&
        !response.redirected &&
        (name === 'register_snapshot_file' || name === 'register_snapshot_sheet')
      ) {
        // PostgREST reports a NOWAIT refusal as HTTP 500. Other server errors may hide a commit.
        const error: unknown = await response.json().catch(() => null);
        if (
          response.status === 400
            ? snapshotRefusal.safeParse(error).success
            : z.object({ code: z.literal('55P03'), message: z.string() }).safeParse(error).success
        )
          throw new SnapshotRegistrationRefused();
        throw new BackupRequestError('Ledger request failed', response.status);
      }
      if (response.status !== 200 || response.redirected)
        return rejectResponse(response, 'Ledger request failed');
      return response.json();
    },
    async download(
      bucket: FileBackupManifest['bucket'],
      path: string,
      size?: number,
      requireFresh = false
    ) {
      const key = path.split('/').map(encodeURIComponent).join('/');
      const nonce = requireFresh ? '?cacheNonce=' + crypto.randomUUID() : '';
      const response = await fetch(
        `${env.SUPABASE_URL}/storage/v1/object/authenticated/${bucket}/${key}${nonce}`,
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
      const cache = response.headers.get('cf-cache-status')?.toLowerCase();
      const age = response.headers.get('age');
      const length = response.headers.get('content-length');
      if (
        response.status !== 200 ||
        response.redirected ||
        !response.body ||
        response.headers.has('content-range') ||
        (size !== undefined && length !== null && length !== String(size)) ||
        (requireFresh &&
          (/;\s*hit\b/i.test(response.headers.get('cache-status') ?? '') ||
            (age !== null && !(age === '0' && cache === 'miss')) ||
            (cache !== undefined && !/^(miss|dynamic|bypass|none)$/.test(cache)) ||
            /hit|stale/i.test(response.headers.get('x-cache') ?? '')))
      )
        return rejectResponse(response, 'Source unavailable');
      return response.body;
    },
  };
}

export const fileObligationSchema = z.strictObject({
  manifest: fileBackupManifestSchema.refine((m) => utc.safeParse(m.committedAt).success),
  verifiedAt: utc.nullable(),
  retirement: fileBackupRetirementSchema.extend({ retiredAt: utc }).nullable(),
});

type BackupRole =
  'file_backup_reconciler' | 'file_backup_copier' | 'file_removal_worker' | 'file_backup_monitor';

export function tokenExpiry(jwt: string, role: BackupRole) {
  const token = z.jwt().parse(jwt);
  const payload = token.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/');
  const { exp } = z
    .object({
      role: z.literal(role),
      exp: z
        .int()
        .gt(Date.now() / 1000)
        .max(253402300799),
    })
    .parse(JSON.parse(atob(payload)));
  return exp * 1000;
}

export function scopedSupabase(env: SupabaseEnv, jwt: string, role: BackupRole) {
  z.string().startsWith('sb_publishable_').parse(env.SUPABASE_PUBLISHABLE_KEY);
  tokenExpiry(jwt, role);
  return supabase(env, jwt);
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

export interface CopyEnv extends SupabaseEnv {
  COPIER_TOKEN: string;
}

export function copyDatabase(env: CopyEnv) {
  return scopedSupabase(env, env.COPIER_TOKEN, 'file_backup_copier');
}

export function source(env: CopyEnv): Omit<Copier, 'store'> {
  const db = copyDatabase(env);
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
