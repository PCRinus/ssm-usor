import { readOnlyDays } from '@ssm-usor/contracts';

import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv, OrganizationExportMessage } from '../../lib/env';
import { errorMessage } from '../../lib/errors';
import { failOrganizationExport } from './notifications';
import { exportQueueDeps, type OrganizationExportQueueDeps, sendExportMessages } from './queue';

export const stallWindowMs = 2 * 60 * 60 * 1000;
export const untakenFailWindowMs = 24 * 60 * 60 * 1000;
export const failedCleanupGraceMs = 15 * 60 * 1000;
const defaultPageSize = 100;
const dayMs = 86_400_000;

export type ExportCleanUpResult = {
  expired: number;
  filesRemoved: number;
  partsCleaned: number;
  errors: number;
};

async function collectPages<Row>(
  pageSize: number,
  fetchPage: (from: number, to: number) => Promise<Row[]>
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += pageSize) {
    const page = await fetchPage(from, from + pageSize - 1);
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export async function cleanUpOrganizationExports(
  deps: OrganizationExportQueueDeps,
  now = new Date(),
  options: { pageSize?: number } = {}
): Promise<ExportCleanUpResult> {
  const pageSize = options.pageSize ?? defaultPageSize;
  const result: ExportCleanUpResult = {
    expired: 0,
    filesRemoved: 0,
    partsCleaned: 0,
    errors: 0,
  };
  const nowIso = now.toISOString();
  const readOnlyDeletionCutoffIso = new Date(now.getTime() - readOnlyDays * dayMs).toISOString();
  const failedGraceCutoffIso = new Date(now.getTime() - failedCleanupGraceMs).toISOString();

  const expiredByRetention = await collectPages(pageSize, async (from, to) => {
    const { data, error } = await deps.db
      .from('organization_exports')
      .select('id, storage_path')
      .eq('state', 'ready')
      .lte('expires_at', nowIso)
      .order('expires_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to);
    if (error) throw fromDatabaseError(error, 'expired ready organization exports');
    return data;
  });

  const deletedOrgIds = await collectPages(pageSize, async (from, to) => {
    const { data, error } = await deps.db
      .from('subscriptions')
      .select('organization_id')
      .lte('access_until', readOnlyDeletionCutoffIso)
      .order('organization_id', { ascending: true })
      .range(from, to);
    if (error) throw fromDatabaseError(error, 'subscriptions past read-only deletion');
    return data.map((row) => row.organization_id);
  });

  const expiredReadyById = new Map<string, { id: string; storage_path: string | null }>();
  for (const row of expiredByRetention) expiredReadyById.set(row.id, row);

  for (let start = 0; start < deletedOrgIds.length; start += pageSize) {
    const orgChunk = deletedOrgIds.slice(start, start + pageSize);
    const expiredByDeletion = await collectPages(pageSize, async (from, to) => {
      const { data, error } = await deps.db
        .from('organization_exports')
        .select('id, storage_path')
        .eq('state', 'ready')
        .in('organization_id', orgChunk)
        .gt('expires_at', nowIso)
        .order('expires_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to);
      if (error) throw fromDatabaseError(error, 'ready exports of organizations past deletion');
      return data;
    });
    for (const row of expiredByDeletion) expiredReadyById.set(row.id, row);
  }

  for (const row of expiredReadyById.values()) {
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

  const unremovedExpired = await collectPages(pageSize, async (from, to) => {
    const { data, error } = await deps.db
      .from('organization_exports')
      .select('id, storage_path')
      .eq('state', 'expired')
      .not('storage_path', 'is', null)
      .is('file_deleted_at', null)
      .order('requested_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to);
    if (error) throw fromDatabaseError(error, 'expired exports with unremoved files');
    return data;
  });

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

  const uncleanedCompletedRows = await collectPages(pageSize, async (from, to) => {
    const { data, error } = await deps.db
      .from('organization_exports')
      .select('id')
      .in('state', ['ready', 'expired'])
      .is('parts_cleaned_at', null)
      .order('requested_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to);
    if (error) throw fromDatabaseError(error, 'completed exports with leftover parts');
    return data;
  });

  for (const row of uncleanedCompletedRows) {
    try {
      await deps.files.removeOrganizationExportFolder(`parts/${row.id}`);
      const { error } = await deps.db
        .from('organization_exports')
        .update({ parts_cleaned_at: nowIso })
        .eq('id', row.id);
      if (error) throw fromDatabaseError(error, 'mark completed export parts cleaned');
      result.partsCleaned += 1;
    } catch (error) {
      result.errors += 1;
      console.error(`Leftover parts of export ${row.id} were not deleted: ${errorMessage(error)}`);
    }
  }

  // Sweep failed rows only after the 15-minute Worker wall-time window so late chunks uploaded by
  // in-flight slice or join invocations are deleted too.
  const failedRows = await collectPages(pageSize, async (from, to) => {
    const { data, error } = await deps.db
      .from('organization_exports')
      .select('id')
      .eq('state', 'failed')
      .is('parts_cleaned_at', null)
      .lte('failed_at', failedGraceCutoffIso)
      .order('failed_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to);
    if (error) throw fromDatabaseError(error, 'failed exports with leftover parts');
    return data;
  });

  for (const row of failedRows) {
    try {
      await deps.files.removeOrganizationExportFolder(`parts/${row.id}`);
      await deps.files.removeOrganizationExportFolder(`archives/${row.id}`);
      const { error } = await deps.db
        .from('organization_exports')
        .update({ parts_cleaned_at: nowIso })
        .eq('id', row.id);
      if (error) throw fromDatabaseError(error, 'mark failed export parts cleaned');
      result.partsCleaned += 1;
    } catch (error) {
      result.errors += 1;
      console.error(
        `Leftover objects of failed export ${row.id} were not deleted: ${errorMessage(error)}`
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
  row: WatchdogRow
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

  if (pending.length === 0) return false;

  await sendExportMessages(
    deps.queue,
    pending.map((part) => ({ type: 'slice', exportId: row.id, partId: part.id }))
  );
  return true;
}

export async function runOrganizationExportWatchdog(
  deps: OrganizationExportQueueDeps,
  now = new Date()
): Promise<ExportWatchdogResult> {
  const result: ExportWatchdogResult = { resent: 0, failed: 0, errors: 0 };
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  const rows = await collectPages(defaultPageSize, async (from, to) => {
    const { data, error } = await deps.db
      .from('organization_exports')
      .select(
        'id, requested_at, first_slice_taken_at, last_progressed_at, join_started_at, join_lease_holder, join_lease_heartbeat_at, watchdog_resent_at'
      )
      .eq('state', 'preparing')
      .order('requested_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to);
    if (error) throw fromDatabaseError(error, 'preparing organization exports for watchdog');
    return data;
  });

  for (const row of rows) {
    try {
      // An export created with zero slices sets `join_started_at` immediately but stays untaken
      // until its join acquires a lease and records progress.
      const started =
        row.first_slice_taken_at !== null ||
        row.last_progressed_at !== null ||
        row.join_lease_heartbeat_at !== null;
      if (!started) {
        const ageMs = nowMs - Date.parse(row.requested_at);
        if (ageMs >= untakenFailWindowMs) {
          if (
            await failOrganizationExport(deps, row.id, 'watchdog_untaken_24h', {
              now,
              maxLastProgressedAt: null,
            })
          ) {
            result.failed += 1;
          }
          continue;
        }
        const sinceResendMs = row.watchdog_resent_at
          ? nowMs - Date.parse(row.watchdog_resent_at)
          : Infinity;
        if (ageMs >= stallWindowMs && sinceResendMs >= stallWindowMs) {
          if (await resendPendingWork(deps, row)) {
            const { error: markError } = await deps.db
              .from('organization_exports')
              .update({ watchdog_resent_at: nowIso })
              .eq('id', row.id)
              .eq('state', 'preparing');
            if (markError) throw fromDatabaseError(markError, 'record untaken export resend');
            result.resent += 1;
          }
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
        const maxLastProgressedAt =
          row.last_progressed_at === null ? null : new Date(progressMs).toISOString();
        if (
          await failOrganizationExport(deps, row.id, 'watchdog_stalled', {
            now,
            maxLastProgressedAt,
          })
        ) {
          result.failed += 1;
        }
        continue;
      }

      if (await resendPendingWork(deps, row)) {
        const { error: markError } = await deps.db
          .from('organization_exports')
          .update({ watchdog_resent_at: nowIso })
          .eq('id', row.id)
          .eq('state', 'preparing');
        if (markError) throw fromDatabaseError(markError, 'record stalled export resend');
        result.resent += 1;
      }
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
