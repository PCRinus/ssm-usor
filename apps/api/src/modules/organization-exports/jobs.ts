import type { OrganizationExportKind } from '@ssm-usor/contracts';

import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv, OrganizationExportMessage } from '../../lib/env';
import { errorMessage } from '../../lib/errors';
import { accessAt, deletionDateOf, effectiveExpiresAt, isExpiredAt } from './expiry';
import { failOrganizationExport } from './notifications';
import { createPlannedExportParts } from './planning';
import { exportQueueDeps, type OrganizationExportQueueDeps, sendExportMessages } from './queue';

export const stallWindowMs = 2 * 60 * 60 * 1000;
export const untakenFailWindowMs = 24 * 60 * 60 * 1000;
const jobBatchLimit = 100;

export type ExportCleanUpResult = {
  expired: number;
  filesRemoved: number;
  partsCleaned: number;
  errors: number;
};

export async function cleanUpOrganizationExports(
  deps: OrganizationExportQueueDeps,
  now = new Date()
): Promise<ExportCleanUpResult> {
  const result: ExportCleanUpResult = {
    expired: 0,
    filesRemoved: 0,
    partsCleaned: 0,
    errors: 0,
  };
  const nowIso = now.toISOString();

  const { data: readyRows, error: readyError } = await deps.db
    .from('organization_exports')
    .select('id, organization_id, ready_at, expires_at, storage_path')
    .eq('state', 'ready')
    .limit(jobBatchLimit);
  if (readyError) throw fromDatabaseError(readyError, 'ready organization exports for clean-up');

  const readyOrgIds = [...new Set(readyRows.map((row) => row.organization_id))];
  const accessUntilByOrg = new Map<string, string | null>();
  if (readyOrgIds.length > 0) {
    const { data: subscriptions, error: subError } = await deps.db
      .from('subscriptions')
      .select('organization_id, access_until')
      .in('organization_id', readyOrgIds);
    if (subError) throw fromDatabaseError(subError, 'subscriptions for export clean-up');
    for (const sub of subscriptions) {
      accessUntilByOrg.set(sub.organization_id, sub.access_until);
    }
  }

  for (const row of readyRows) {
    if (!row.ready_at) continue;
    const accessUntil = accessUntilByOrg.get(row.organization_id) ?? null;
    const deletesAt = deletionDateOf(accessUntil, accessAt(accessUntil, now));
    const expiresAt = effectiveExpiresAt(row.ready_at, row.expires_at, deletesAt);
    if (!isExpiredAt(expiresAt, now)) continue;
    try {
      if (row.storage_path) {
        await deps.files.removeOrganizationExportObjects([row.storage_path]);
      }
      const { error } = await deps.db
        .from('organization_exports')
        .update({ state: 'expired', file_deleted_at: nowIso })
        .eq('id', row.id)
        .eq('state', 'ready');
      if (error) throw fromDatabaseError(error, 'mark organization export expired');
      result.expired += 1;
    } catch (error) {
      result.errors += 1;
      console.error(`Expired export ${row.id} was not cleaned up: ${errorMessage(error)}`);
    }
  }

  const { data: unremovedExpired, error: expiredError } = await deps.db
    .from('organization_exports')
    .select('id, storage_path')
    .eq('state', 'expired')
    .not('storage_path', 'is', null)
    .is('file_deleted_at', null)
    .limit(jobBatchLimit);
  if (expiredError) throw fromDatabaseError(expiredError, 'expired exports with unremoved files');

  for (const row of unremovedExpired) {
    if (!row.storage_path) continue;
    try {
      await deps.files.removeOrganizationExportObjects([row.storage_path]);
      const { error } = await deps.db
        .from('organization_exports')
        .update({ file_deleted_at: nowIso })
        .eq('id', row.id);
      if (error) throw fromDatabaseError(error, 'mark expired export file deleted');
      result.filesRemoved += 1;
    } catch (error) {
      result.errors += 1;
      console.error(`Expired export ${row.id} file was not deleted: ${errorMessage(error)}`);
    }
  }

  const { data: failedRows, error: failedError } = await deps.db
    .from('organization_exports')
    .select('id')
    .eq('state', 'failed')
    .is('parts_cleaned_at', null)
    .limit(jobBatchLimit);
  if (failedError) throw fromDatabaseError(failedError, 'failed exports with leftover parts');

  for (const row of failedRows) {
    try {
      await deps.files.removeOrganizationExportFolder(`parts/${row.id}`);
      const { error } = await deps.db
        .from('organization_exports')
        .update({ parts_cleaned_at: nowIso })
        .eq('id', row.id);
      if (error) throw fromDatabaseError(error, 'mark failed export parts cleaned');
      result.partsCleaned += 1;
    } catch (error) {
      result.errors += 1;
      console.error(
        `Leftover parts of failed export ${row.id} were not deleted: ${errorMessage(error)}`
      );
    }
  }

  return result;
}

export async function scheduledOrganizationExportCleanUp(env: ApiEnv['Bindings']) {
  try {
    const result = await cleanUpOrganizationExports(exportQueueDeps(env));
    if (result.expired || result.filesRemoved || result.partsCleaned || result.errors) {
      console.log(
        `Organization export clean-up: ${result.expired} expired, ${result.filesRemoved} files removed, ${result.partsCleaned} failed parts cleaned, ${result.errors} errors.`
      );
    }
  } catch (error) {
    console.error(`Organization export clean-up failed: ${errorMessage(error)}`);
  }
}

export type ExportWatchdogResult = {
  resent: number;
  failed: number;
  errors: number;
};

type WatchdogRow = {
  id: string;
  organization_id: string;
  kinds: string[];
  include_archived: boolean;
  requested_at: string;
  first_slice_taken_at: string | null;
  last_progressed_at: string | null;
  join_started_at: string | null;
  join_lease_holder: string | null;
  join_lease_heartbeat_at: string | null;
  watchdog_resent_at: string | null;
};

async function resendPendingWork(
  deps: OrganizationExportQueueDeps,
  row: WatchdogRow,
  now: Date
): Promise<boolean> {
  if (!deps.queue) throw new Error('EXPORT_QUEUE is not configured');

  if (row.join_started_at !== null) {
    const message: OrganizationExportMessage = row.join_lease_holder
      ? { type: 'join', exportId: row.id, leaseHolder: row.join_lease_holder }
      : { type: 'join', exportId: row.id };
    await deps.queue.send(message);
    return true;
  }

  const { data: pending, error: pendingError } = await deps.db
    .from('organization_export_parts')
    .select('id')
    .eq('export_id', row.id)
    .eq('state', 'pending')
    .order('part_order', { ascending: true })
    .order('continuation', { ascending: true });
  if (pendingError) throw fromDatabaseError(pendingError, 'pending export parts for watchdog');

  if (pending.length > 0) {
    await sendExportMessages(
      deps.queue,
      pending.map((part) => ({ type: 'slice', exportId: row.id, partId: part.id }))
    );
    return true;
  }

  const { count, error: countError } = await deps.db
    .from('organization_export_parts')
    .select('id', { count: 'exact', head: true })
    .eq('export_id', row.id);
  if (countError) throw fromDatabaseError(countError, 'count export parts for watchdog');

  if ((count ?? 0) === 0) {
    const planned = await createPlannedExportParts(
      deps.db,
      row.id,
      row.organization_id,
      row.kinds as OrganizationExportKind[],
      row.include_archived
    );
    if (planned.length > 0) {
      await sendExportMessages(
        deps.queue,
        planned.map((part) => ({ type: 'slice', exportId: row.id, partId: part.id }))
      );
      return true;
    }
  }

  const { error: startJoinError } = await deps.db
    .from('organization_exports')
    .update({ join_started_at: now.toISOString(), last_progressed_at: now.toISOString() })
    .eq('id', row.id)
    .eq('state', 'preparing')
    .is('join_started_at', null);
  if (startJoinError) throw fromDatabaseError(startJoinError, 'start join from watchdog');
  await deps.queue.send({ type: 'join', exportId: row.id });
  return true;
}

export async function runOrganizationExportWatchdog(
  deps: OrganizationExportQueueDeps,
  now = new Date()
): Promise<ExportWatchdogResult> {
  const result: ExportWatchdogResult = { resent: 0, failed: 0, errors: 0 };
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  const { data: rows, error } = await deps.db
    .from('organization_exports')
    .select(
      'id, organization_id, kinds, include_archived, requested_at, first_slice_taken_at, last_progressed_at, join_started_at, join_lease_holder, join_lease_heartbeat_at, watchdog_resent_at'
    )
    .eq('state', 'preparing')
    .order('requested_at', { ascending: true })
    .limit(jobBatchLimit);
  if (error) throw fromDatabaseError(error, 'preparing organization exports for watchdog');

  for (const row of rows) {
    try {
      const started = row.first_slice_taken_at !== null || row.join_started_at !== null;
      if (!started) {
        const ageMs = nowMs - Date.parse(row.requested_at);
        if (ageMs >= untakenFailWindowMs) {
          if (await failOrganizationExport(deps, row.id, 'watchdog_untaken_24h', { now })) {
            result.failed += 1;
          }
          continue;
        }
        const sinceResendMs = row.watchdog_resent_at
          ? nowMs - Date.parse(row.watchdog_resent_at)
          : Infinity;
        if (ageMs >= stallWindowMs && sinceResendMs >= stallWindowMs) {
          await resendPendingWork(deps, row, now);
          const { error: markError } = await deps.db
            .from('organization_exports')
            .update({ watchdog_resent_at: nowIso })
            .eq('id', row.id)
            .eq('state', 'preparing');
          if (markError) throw fromDatabaseError(markError, 'record untaken export resend');
          result.resent += 1;
        }
        continue;
      }

      const progressMs = Math.max(
        row.first_slice_taken_at ? Date.parse(row.first_slice_taken_at) : 0,
        row.last_progressed_at ? Date.parse(row.last_progressed_at) : 0,
        row.join_started_at ? Date.parse(row.join_started_at) : 0,
        row.join_lease_heartbeat_at ? Date.parse(row.join_lease_heartbeat_at) : 0
      );
      if (nowMs - progressMs < stallWindowMs) continue;

      if (row.watchdog_resent_at !== null && Date.parse(row.watchdog_resent_at) >= progressMs) {
        if (await failOrganizationExport(deps, row.id, 'watchdog_stalled', { now })) {
          result.failed += 1;
        }
        continue;
      }

      await resendPendingWork(deps, row, now);
      const { error: markError } = await deps.db
        .from('organization_exports')
        .update({ watchdog_resent_at: nowIso })
        .eq('id', row.id)
        .eq('state', 'preparing');
      if (markError) throw fromDatabaseError(markError, 'record stalled export resend');
      result.resent += 1;
    } catch (rowError) {
      result.errors += 1;
      console.error(`Watchdog check for export ${row.id} failed: ${errorMessage(rowError)}`);
    }
  }

  return result;
}

export async function scheduledOrganizationExportWatchdog(env: ApiEnv['Bindings']) {
  try {
    const result = await runOrganizationExportWatchdog(exportQueueDeps(env));
    if (result.resent || result.failed || result.errors) {
      console.log(
        `Organization export watchdog: ${result.resent} resent, ${result.failed} failed, ${result.errors} errors.`
      );
    }
  } catch (error) {
    console.error(`Organization export watchdog failed: ${errorMessage(error)}`);
  }
}
