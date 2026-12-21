import { readOnlyDays } from '@ssm-usor/contracts';

import { everyRow, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { errorMessage } from '../../lib/errors';
import { failOrganizationExport } from './notifications';
import { exportQueueDeps, type OrganizationExportQueueDeps, sendExportMessages } from './queue';

export const stallWindowMs = 2 * 60 * 60 * 1000;
const dayMs = 86_400_000;
export const sweepGraceMs = dayMs;
const orgChunkSize = 100;

export type ExportCleanUpResult = {
  expired: number;
  filesRemoved: number;
  swept: number;
  errors: number;
};

export async function cleanUpOrganizationExports(
  deps: OrganizationExportQueueDeps,
  now = new Date()
): Promise<ExportCleanUpResult> {
  const result: ExportCleanUpResult = {
    expired: 0,
    filesRemoved: 0,
    swept: 0,
    errors: 0,
  };
  const nowIso = now.toISOString();
  const readOnlyDeletionCutoffIso = new Date(now.getTime() - readOnlyDays * dayMs).toISOString();
  const sweepCutoffIso = new Date(now.getTime() - sweepGraceMs).toISOString();

  const expiredByRetention = await everyRow(
    (from, to) =>
      deps.db
        .from('organization_exports')
        .select('id')
        .eq('state', 'ready')
        .lte('expires_at', nowIso)
        .order('expires_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    'expired ready organization exports'
  );

  const deletedOrgIds = (
    await everyRow(
      (from, to) =>
        deps.db
          .from('subscriptions')
          .select('organization_id')
          .lte('access_until', readOnlyDeletionCutoffIso)
          .order('organization_id', { ascending: true })
          .range(from, to),
      'subscriptions past read-only deletion'
    )
  ).map((row) => row.organization_id);

  const expiredReadyIds = new Set<string>(expiredByRetention.map((row) => row.id));

  for (let start = 0; start < deletedOrgIds.length; start += orgChunkSize) {
    const orgChunk = deletedOrgIds.slice(start, start + orgChunkSize);
    const expiredByDeletion = await everyRow(
      (from, to) =>
        deps.db
          .from('organization_exports')
          .select('id')
          .eq('state', 'ready')
          .in('organization_id', orgChunk)
          .gt('expires_at', nowIso)
          .order('expires_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      'ready exports of organizations past deletion'
    );
    for (const row of expiredByDeletion) expiredReadyIds.add(row.id);
  }

  for (const id of expiredReadyIds) {
    try {
      await deps.files.removeOrganizationExportFolder(`archives/${id}`);
      const { error } = await deps.db
        .from('organization_exports')
        .update({ state: 'expired', file_deleted_at: nowIso })
        .eq('id', id)
        .eq('state', 'ready');
      if (error) throw fromDatabaseError(error, 'mark organization export expired');
      result.expired += 1;
    } catch (error) {
      result.errors += 1;
      console.error(`Expired export ${id} was not cleaned up: ${errorMessage(error)}`);
    }
  }

  const unremovedExpired = await everyRow(
    (from, to) =>
      deps.db
        .from('organization_exports')
        .select('id')
        .eq('state', 'expired')
        .not('storage_path', 'is', null)
        .is('file_deleted_at', null)
        .order('requested_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    'expired exports with unremoved files'
  );

  for (const row of unremovedExpired) {
    try {
      await deps.files.removeOrganizationExportFolder(`archives/${row.id}`);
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

  // Sweep terminal rows after 24 hours so late chunks from duplicate deliveries and orphaned
  // uploads from lost finalizes are removed without racing any in-flight invocation.
  const [readyOrExpiredToSweep, failedToSweep] = await Promise.all([
    everyRow(
      (from, to) =>
        deps.db
          .from('organization_exports')
          .select('id, state, storage_path')
          .in('state', ['ready', 'expired'])
          .is('swept_at', null)
          .lte('ready_at', sweepCutoffIso)
          .order('ready_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      'ready and expired exports to sweep'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('organization_exports')
          .select('id, state, storage_path')
          .eq('state', 'failed')
          .is('swept_at', null)
          .lte('failed_at', sweepCutoffIso)
          .order('failed_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      'failed exports to sweep'
    ),
  ]);

  for (const row of [...readyOrExpiredToSweep, ...failedToSweep]) {
    try {
      await deps.files.removeOrganizationExportFolder(`parts/${row.id}`);
      await deps.files.removeOrganizationExportFolder(
        `archives/${row.id}`,
        row.state === 'ready' && row.storage_path ? { keep: row.storage_path } : undefined
      );
      const { error } = await deps.db
        .from('organization_exports')
        .update({ swept_at: nowIso })
        .eq('id', row.id);
      if (error) throw fromDatabaseError(error, 'mark organization export swept');
      result.swept += 1;
    } catch (error) {
      result.errors += 1;
      console.error(`Leftover objects of export ${row.id} were not swept: ${errorMessage(error)}`);
    }
  }

  return result;
}

export async function scheduledOrganizationExportCleanUp(env: ApiEnv['Bindings']) {
  try {
    const result = await cleanUpOrganizationExports(exportQueueDeps(env));
    if (result.expired || result.filesRemoved || result.swept || result.errors) {
      console.log(
        `Organization export clean-up: ${result.expired} expired, ${result.filesRemoved} files removed, ${result.swept} swept, ${result.errors} errors.`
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
  last_progressed_at: string;
  join_started_at: string | null;
  watchdog_resent_at: string | null;
};

async function resendPendingWork(
  deps: OrganizationExportQueueDeps,
  row: WatchdogRow
): Promise<void> {
  if (!deps.queue) throw new Error('EXPORT_QUEUE is not configured');

  if (row.join_started_at !== null) {
    await deps.queue.send({ type: 'join', exportId: row.id });
    return;
  }

  const pending = await everyRow(
    (from, to) =>
      deps.db
        .from('organization_export_parts')
        .select('id')
        .eq('export_id', row.id)
        .eq('state', 'pending')
        .order('part_order', { ascending: true })
        .range(from, to),
    'pending export parts for watchdog'
  );

  await sendExportMessages(
    deps.queue,
    pending.map((part) => ({ type: 'slice', exportId: row.id, partId: part.id }))
  );
}

export async function runOrganizationExportWatchdog(
  deps: OrganizationExportQueueDeps,
  now = new Date()
): Promise<ExportWatchdogResult> {
  const result: ExportWatchdogResult = { resent: 0, failed: 0, errors: 0 };
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  const rows = await everyRow(
    (from, to) =>
      deps.db
        .from('organization_exports')
        .select('id, last_progressed_at, join_started_at, watchdog_resent_at')
        .eq('state', 'preparing')
        .order('requested_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    'preparing organization exports for watchdog'
  );

  for (const row of rows) {
    try {
      const progressMs = Date.parse(row.last_progressed_at);
      if (nowMs - progressMs < stallWindowMs) continue;

      if (row.watchdog_resent_at !== null && Date.parse(row.watchdog_resent_at) >= progressMs) {
        // The stored value, not a Date: Postgres keeps microseconds that a Date would truncate.
        if (
          await failOrganizationExport(deps, row.id, 'watchdog_stalled', {
            maxLastProgressedAt: row.last_progressed_at,
          })
        ) {
          result.failed += 1;
        }
        continue;
      }

      // Recorded before sending: a send that keeps failing must still end in a failed export, or
      // it would stay in preparation and block the organization's next request.
      const { data: marked, error: markError } = await deps.db
        .from('organization_exports')
        .update({ watchdog_resent_at: nowIso })
        .eq('id', row.id)
        .eq('state', 'preparing')
        .eq('last_progressed_at', row.last_progressed_at)
        .select('id')
        .maybeSingle();
      if (markError) throw fromDatabaseError(markError, 'record stalled export resend');
      if (!marked) continue;
      await resendPendingWork(deps, row);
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
