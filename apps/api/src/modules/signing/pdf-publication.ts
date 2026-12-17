import type { PostgrestError, PostgrestSingleResponse } from '@supabase/supabase-js';

import { fromDatabaseError } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import type { EnqueueBackup } from '../../lib/file-backups';
import { evidenceRejected } from './evidence';

export async function publishPdf<
  T extends { committed: boolean; backup_version_id: string | null; sheet?: { id: string } | null },
>(
  operation: string | ((error: PostgrestError) => ApiError),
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
    throw typeof operation === 'string'
      ? fromDatabaseError(result.error, operation)
      : operation(result.error);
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
