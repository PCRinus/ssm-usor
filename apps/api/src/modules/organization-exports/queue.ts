import { z } from 'zod';

import { adminClient } from '../../lib/admin-db';
import { alertSender } from '../../lib/alerts';
import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv, OrganizationExportMessage, OrganizationExportQueue } from '../../lib/env';
import { errorMessage } from '../../lib/errors';
import { adminFileStore } from '../../lib/files';
import { runOrganizationExportJoin } from './join';
import { type ExportFailureDeps, failOrganizationExport } from './notifications';
import { runOrganizationExportSlice } from './slice';

export type { OrganizationExportMessage };

// Matches `max_retries: 3` in wrangler.jsonc plus the initial delivery.
export const lastDelivery = 4;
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

export type OrganizationExportDispatchOutcome = void | { action: 'retry'; delaySeconds: number };

export type OrganizationExportDispatcher = (
  deps: OrganizationExportQueueDeps,
  message: OrganizationExportMessage,
  context: { messageId: string; attempts: number }
) => Promise<OrganizationExportDispatchOutcome>;

export const dispatchOrganizationExportMessage: OrganizationExportDispatcher = async (
  deps,
  message
) => {
  if (message.type === 'slice') {
    await runOrganizationExportSlice(deps, message);
    return;
  }
  return runOrganizationExportJoin(deps, message);
};

async function handleTerminalExportMessage(
  deps: OrganizationExportQueueDeps,
  body: OrganizationExportMessage,
  reason: string
) {
  if (body.type === 'slice') {
    const { data: part, error } = await deps.db
      .from('organization_export_parts')
      .select('id, state')
      .eq('id', body.partId)
      .eq('export_id', body.exportId)
      .maybeSingle();
    if (error) throw fromDatabaseError(error, 'read terminal export part');
    if (part?.state === 'done') {
      await resendNextForDonePart(deps, body.exportId);
      return;
    }
    await failOrganizationExport(deps, body.exportId, reason, {
      partId: body.partId,
      pendingPartId: body.partId,
    });
    return;
  }

  // The delivery that threw has already released its lease. An empty string matches no holder
  // (length check >= 1), so the RPC refuses when another delivery holds a live one.
  await failOrganizationExport(deps, body.exportId, reason, { expectedLeaseHolder: '' });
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
      const outcome = await dispatch(deps, body, {
        messageId: message.id,
        attempts: message.attempts,
      });
      if (outcome?.action === 'retry') {
        message.retry({ delaySeconds: outcome.delaySeconds });
      } else {
        message.ack();
      }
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
  exportId: string
): Promise<'resent_join' | 'ignored'> {
  const { data: exportRow, error: exportError } = await deps.db
    .from('organization_exports')
    .select('id, state, join_started_at, join_lease_holder')
    .eq('id', exportId)
    .maybeSingle();
  if (exportError) throw fromDatabaseError(exportError, 'read export for done part');
  if (!exportRow || exportRow.state !== 'preparing') return 'ignored';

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
    // A dead join is one that found another delivery's lease each time, or crashed. It cannot tell
    // a join that is still going, or about to continue, from a lost one; the watchdog can.
    if (body.type === 'join') {
      console.error(`Dead-letter export join for ${body.exportId} was left to the watchdog.`);
      message.ack();
      continue;
    }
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
