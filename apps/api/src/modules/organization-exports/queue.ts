import { z } from 'zod';

import { adminClient } from '../../lib/admin-db';
import { alertSender } from '../../lib/alerts';
import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv, OrganizationExportMessage, OrganizationExportQueue } from '../../lib/env';
import { errorMessage } from '../../lib/errors';
import { adminFileStore } from '../../lib/files';
import { type ExportFailureDeps, failOrganizationExport } from './notifications';

export type { OrganizationExportMessage };

// Matches `max_retries: 3` in wrangler.jsonc plus the initial delivery.
export const lastDelivery = 4;
export const joinLeaseStaleMs = 2 * 60 * 1000;
const retryDelaySeconds = 30;
const queueBatchLimit = 100;

export const organizationExportMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('slice'),
    exportId: z.uuid(),
    partId: z.uuid(),
  }),
  z.object({
    type: z.literal('join'),
    exportId: z.uuid(),
    leaseHolder: z.string().min(1).max(100).optional(),
  }),
]);

export type OrganizationExportQueueMessage = {
  id: string;
  body: unknown;
  attempts: number;
  ack(): void;
  retry(options?: { delaySeconds?: number }): void;
};

export type OrganizationExportQueueDeps = ExportFailureDeps & {
  queue: OrganizationExportQueue | null;
};

export function exportQueueDeps(env: ApiEnv['Bindings']): OrganizationExportQueueDeps {
  return {
    env,
    db: adminClient(env),
    files: adminFileStore(env),
    queue: env.EXPORT_QUEUE ?? null,
    alerts: alertSender(env),
    mail: env.MAIL,
  };
}

export async function sendExportMessages(
  queue: OrganizationExportQueue,
  messages: readonly OrganizationExportMessage[]
) {
  for (let start = 0; start < messages.length; start += queueBatchLimit) {
    await queue.sendBatch(messages.slice(start, start + queueBatchLimit).map((body) => ({ body })));
  }
}

export type OrganizationExportDispatcher = (
  deps: OrganizationExportQueueDeps,
  message: OrganizationExportMessage,
  context: { messageId: string; attempts: number }
) => Promise<void>;

export const dispatchOrganizationExportMessage: OrganizationExportDispatcher = async (
  _deps,
  message
) => {
  console.log(`Organization export ${message.type} for ${message.exportId}: not built yet`);
};

async function handleTerminalExportMessage(
  deps: OrganizationExportQueueDeps,
  body: OrganizationExportMessage,
  reason: string,
  now = new Date()
) {
  if (body.type === 'slice') {
    const { data: part, error } = await deps.db
      .from('organization_export_parts')
      .select('id, state, part_order, continuation')
      .eq('id', body.partId)
      .eq('export_id', body.exportId)
      .maybeSingle();
    if (error) throw fromDatabaseError(error, 'read terminal export part');
    if (part?.state === 'done') {
      await resendNextForDonePart(deps, body.exportId, part);
      return;
    }
  } else {
    const { data: exportRow, error } = await deps.db
      .from('organization_exports')
      .select('id, state, join_lease_holder, join_lease_heartbeat_at')
      .eq('id', body.exportId)
      .maybeSingle();
    if (error) throw fromDatabaseError(error, 'read terminal export for join');
    if (!exportRow || exportRow.state !== 'preparing') return;
    const heartbeatMs = exportRow.join_lease_heartbeat_at
      ? Date.parse(exportRow.join_lease_heartbeat_at)
      : Number.NaN;
    const leaseLive =
      exportRow.join_lease_holder !== null &&
      Number.isFinite(heartbeatMs) &&
      now.getTime() - heartbeatMs < joinLeaseStaleMs;
    if (leaseLive && exportRow.join_lease_holder !== body.leaseHolder) {
      return;
    }
  }
  await failOrganizationExport(
    deps,
    body.exportId,
    reason,
    body.type === 'slice' ? { partId: body.partId, now } : { now }
  );
}

export async function consumeOrganizationExportBatch(
  batch: { messages: readonly OrganizationExportQueueMessage[] },
  env: ApiEnv['Bindings'],
  deps: OrganizationExportQueueDeps = exportQueueDeps(env),
  dispatch: OrganizationExportDispatcher = dispatchOrganizationExportMessage
) {
  for (const message of batch.messages) {
    const parsed = organizationExportMessageSchema.safeParse(message.body);
    if (!parsed.success) {
      console.error('An organization export message of no known shape was dropped.');
      message.ack();
      continue;
    }
    const body = parsed.data;
    try {
      await dispatch(deps, body, { messageId: message.id, attempts: message.attempts });
      message.ack();
    } catch (error) {
      console.error(
        `Organization export ${body.type} for ${body.exportId} failed on delivery ${message.attempts}: ${errorMessage(error)}`
      );
      if (message.attempts < lastDelivery) {
        message.retry({ delaySeconds: retryDelaySeconds * 2 ** (message.attempts - 1) });
        continue;
      }
      try {
        await handleTerminalExportMessage(deps, body, `${body.type}_failed`);
        message.ack();
      } catch (recordingError) {
        console.error(
          `Failure of export ${body.exportId} was not recorded: ${errorMessage(recordingError)}`
        );
        message.retry({ delaySeconds: retryDelaySeconds });
      }
    }
  }
}

export async function resendNextForDonePart(
  deps: OrganizationExportQueueDeps,
  exportId: string,
  part: { part_order: number; continuation: number }
): Promise<'resent_slice' | 'resent_join' | 'ignored'> {
  const { data: exportRow, error: exportError } = await deps.db
    .from('organization_exports')
    .select('id, state, join_started_at, join_lease_holder')
    .eq('id', exportId)
    .maybeSingle();
  if (exportError) throw fromDatabaseError(exportError, 'read export for done part');
  if (!exportRow || exportRow.state !== 'preparing') return 'ignored';

  const { data: successor, error: successorError } = await deps.db
    .from('organization_export_parts')
    .select('id, state, taken_at')
    .eq('export_id', exportId)
    .eq('part_order', part.part_order)
    .eq('continuation', part.continuation + 1)
    .maybeSingle();
  if (successorError) throw fromDatabaseError(successorError, 'read successor export part');

  if (successor && successor.state === 'pending' && successor.taken_at === null) {
    if (!deps.queue) throw new Error('EXPORT_QUEUE is not configured');
    await deps.queue.send({ type: 'slice', exportId, partId: successor.id });
    return 'resent_slice';
  }

  if (exportRow.join_started_at !== null && exportRow.join_lease_holder === null) {
    if (!deps.queue) throw new Error('EXPORT_QUEUE is not configured');
    await deps.queue.send({ type: 'join', exportId });
    return 'resent_join';
  }

  return 'ignored';
}

export async function consumeOrganizationExportDeadLetters(
  batch: { messages: readonly OrganizationExportQueueMessage[] },
  env: ApiEnv['Bindings'],
  deps: OrganizationExportQueueDeps = exportQueueDeps(env)
) {
  for (const message of batch.messages) {
    const parsed = organizationExportMessageSchema.safeParse(message.body);
    if (!parsed.success) {
      message.ack();
      continue;
    }
    const body = parsed.data;
    try {
      await handleTerminalExportMessage(deps, body, `dead_letter_${body.type}`);
      message.ack();
    } catch (error) {
      console.error(
        `Dead-letter export ${body.type} for ${body.exportId} was not handled: ${errorMessage(error)}`
      );
      message.retry({ delaySeconds: retryDelaySeconds });
    }
  }
}
