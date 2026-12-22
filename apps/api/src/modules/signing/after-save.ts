import type { Context } from 'hono';
import { z } from 'zod';

import { type AdminClient, adminClient, type AuditActor, auditActorOf } from '../../lib/admin-db';
import { everyRowOf, idBatches } from '../../lib/db';
import type { ApiEnv, RegenerationMessage } from '../../lib/env';
import { ApiError, failureLabel } from '../../lib/errors';
import { signedSheetContextFor, syncRecordRow } from '../signed-sheets/signed-sheets';
import { smsSenderFor } from '../sms-usage/sender';
import { notifySigner } from './notify';
import { backupProducerFor } from './pdf-publication';
import { signerContact } from './signers';

const actorSchema = z.object({ id: z.uuid(), platformAdmin: z.boolean() });

export const signatureNoticeSchema = z.object({
  kind: z.literal('signature_notice'),
  accountId: z.uuid(),
  place: z.enum(['portal', 'app']),
  requestIds: z.array(z.uuid()).min(1),
  actor: actorSchema,
});

export const trainingSheetRowSchema = z.object({
  kind: z.literal('training_sheet_row'),
  recordId: z.uuid(),
  actor: actorSchema,
});

type AfterSaveMessage = Extract<RegenerationMessage, { actor: AuditActor }>;
type SignatureNotice = Extract<AfterSaveMessage, { kind: 'signature_notice' }>;
type TrainingSheetRow = Extract<AfterSaveMessage, { kind: 'training_sheet_row' }>;
type Unaddressed<Message> = Message extends unknown ? Omit<Message, 'actor'> : never;

const sendBatchSize = 100;

export async function sendAfterSave(c: Context<ApiEnv>, messages: Unaddressed<AfterSaveMessage>[]) {
  if (messages.length === 0) return;
  const queue = c.env.REGENERATION_QUEUE;
  if (!queue) throw new Error('REGENERATION_QUEUE is not configured');
  const actor = auditActorOf(c)!;
  const batches: Promise<unknown>[] = [];
  for (let start = 0; start < messages.length; start += sendBatchSize) {
    batches.push(
      queue.sendBatch(
        messages
          .slice(start, start + sendBatchSize)
          .map((message) => ({ body: { ...message, actor } }))
      )
    );
  }
  const failed = (await Promise.allSettled(batches)).find(({ status }) => status === 'rejected');
  if (failed) throw (failed as PromiseRejectedResult).reason;
}

/** Throws only for what another delivery may get past. */
export async function consumeAfterSave(env: ApiEnv['Bindings'], message: AfterSaveMessage) {
  const admin = adminClient(env, undefined, message.actor);
  const background: Promise<unknown>[] = [];
  const later = (work: Promise<unknown>) => void background.push(work);
  try {
    if (message.kind === 'signature_notice') await sendNotice(env, admin, message, later);
    else await syncRow(env, admin, message, later);
  } finally {
    await Promise.allSettled(background);
  }
}

// Only the requests still pending and untold count: a queue may deliver twice, and a later save
// may have voided some.
async function sendNotice(
  env: ApiEnv['Bindings'],
  admin: AdminClient,
  { accountId, place, requestIds }: SignatureNotice,
  later: (work: Promise<unknown>) => void
) {
  const requests = await everyRowOf(
    requestIds,
    (batch, from, to) =>
      admin
        .from('signature_requests')
        .select('id, client_id, organization_id, organizations(name)')
        .in('id', batch)
        .eq('signer_account_id', accountId)
        .eq('state', 'pending')
        .is('notified_at', null)
        .order('id')
        .range(from, to),
    'signature requests to notify'
  );
  const [first] = requests;
  if (!first) return;
  const contact = await signerContact(admin, {
    accountId,
    clientId: first.client_id ?? '',
    place,
  });
  if (!contact) return;
  const outcome = await notifySigner(
    { env, sms: smsSenderFor(env, later) },
    { contact, place },
    {
      count: requests.length,
      organizationId: first.organization_id,
      organizationName: first.organizations.name,
    }
  );
  if (!outcome.sent) {
    console.warn(`Signature request SMS skipped: ${outcome.reason}`);
    return;
  }

  // The message has left, so a stamp that fails is logged: another delivery would send it again.
  const notifiedAt = new Date().toISOString();
  await Promise.all(
    idBatches(requests.map(({ id }) => id)).map(async (batch) => {
      const { error } = await admin
        .from('signature_requests')
        .update({ notified_at: notifiedAt })
        .in('id', batch);
      if (error) {
        console.error(`Signature requests notified_at failed: ${error.code ?? 'no code'}`);
      }
    })
  );
}

async function syncRow(
  env: ApiEnv['Bindings'],
  admin: AdminClient,
  { recordId }: TrainingSheetRow,
  later: (work: Promise<unknown>) => void
) {
  const ctx = signedSheetContextFor(env, admin, backupProducerFor(env, later));
  try {
    await syncRecordRow(ctx, recordId, { create: false });
  } catch (error) {
    const passing =
      !(error instanceof ApiError) ||
      error.code === 'service_unavailable' ||
      error.code === 'internal_error' ||
      error.reason === 'sheet_busy';
    if (passing) throw error;
    console.error(`Signed sheet row of ${recordId} not brought up to date: ${failureLabel(error)}`);
  }
}
