import type { PostgrestSingleResponse } from '@supabase/supabase-js';
import type { Context } from 'hono';

import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { sendFileBackup } from '../../lib/file-backups';
import { later } from '../../lib/later';
import { evidenceRejected } from './evidence';

export type EnqueueBackup = (versionId: string) => void;

export function backupProducer(c: Context<ApiEnv>): EnqueueBackup {
  return (versionId) => later(c, sendFileBackup(c.env, versionId));
}

export async function publishPdf<
  T extends { committed: boolean; backup_version_id: string | null; sheet?: { id: string } | null },
>(
  operation: string,
  publish: () => PromiseLike<PostgrestSingleResponse<T>>,
  enqueue?: EnqueueBackup,
  discard?: () => Promise<void>,
  sheetId?: string
) {
  const valid = (row: T | null): row is T =>
    typeof row?.committed === 'boolean' &&
    (!row.committed || sheetId === undefined || row.sheet?.id === sheetId);
  let result = await publish();
  const uncertain =
    result.status === 0 ||
    result.status === 408 ||
    result.status >= 500 ||
    (!result.error && !valid(result.data));
  if (uncertain) result = await publish();
  if (result.error) {
    if (!uncertain && evidenceRejected(result.status, result.error.code)) {
      await discard?.().catch(() => undefined);
    }
    throw fromDatabaseError(result.error, operation);
  }
  // A later sheet revision can hide a successful unsigned write when recording is off.
  // Signature evidence survives that race, so a negative finalization replay is conclusive.
  const row = result.data;
  if (!valid(row) || (uncertain && sheetId !== undefined && !row.committed)) {
    throw new ApiError('service_unavailable');
  }
  if (!row.committed) return null;
  if (row.backup_version_id) enqueue?.(row.backup_version_id);
  return row;
}
