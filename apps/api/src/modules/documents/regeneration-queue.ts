import {
  clientConflictReasons,
  type MissingDocumentData,
  type RegenerationItemStatus,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import { type AdminClient, adminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError, errorMessage } from '../../lib/errors';
import { adminFileStore, type FileStore } from '../../lib/files';
import {
  consumeAfterSave,
  signatureNoticeSchema,
  trainingSheetRowSchema,
} from '../signing/after-save';
import {
  type ClientDocumentJobConsumerDeps,
  clientJobConsumerDeps,
  consumeClientDocumentJob,
  RetryJobError,
} from './client-jobs';
import { EditedDraftConflictError, regenerateDraft } from './generate';
import type { Actor } from './rows';

// The consumer's `max_retries` in wrangler.jsonc plus one: the delivery the queue gives up after.
export const lastDelivery = 4;
const retryDelaySeconds = 30;

const messageSchema = z.union([
  z.object({ kind: z.literal('client_bulk'), jobId: z.uuid() }),
  signatureNoticeSchema,
  trainingSheetRowSchema,
  z.object({ jobId: z.uuid(), clientId: z.uuid() }),
]);

export type QueueMessage = {
  body: unknown;
  attempts: number;
  ack(): void;
  retry(options?: { delaySeconds?: number }): void;
};

const details = {
  notBehind: 'Documentul nu mai este în urmă.',
  editedDraft:
    'Ciorna are modificări făcute de mână, pe care regenerarea le-ar pierde. Regenerează documentul din pagina clientului.',
  noRequester: 'Membrul care a pornit regenerarea nu mai are cont.',
  // The page shows the codes as rows instead, when the item has them.
  missingData:
    'Lipsesc date de care documentul are nevoie. Completează-le pe pagina clientului, apoi regenerează documentul.',
  archived: 'Clientul a fost arhivat.',
  unavailable: 'Un serviciu nu a răspuns. Regenerează documentul din pagina clientului.',
} as const;

export async function consumeRegenerationBatch(
  batch: { messages: readonly QueueMessage[] },
  env: ApiEnv['Bindings'],
  regenerate: typeof regenerateDraft = regenerateDraft,
  clientJobDeps?: Partial<ClientDocumentJobConsumerDeps>
) {
  const admin = adminClient(env);
  const files = adminFileStore(env);
  const resolvedClientDeps = clientJobConsumerDeps(env, {
    regenerate,
    ...clientJobDeps,
  });
  for (const message of batch.messages) {
    const parsed = messageSchema.safeParse(message.body);
    if (!parsed.success) {
      console.error('A regeneration message without a known shape was dropped.');
      message.ack();
      continue;
    }
    try {
      if (!('jobId' in parsed.data)) {
        await consumeAfterSave(env, parsed.data);
      } else if ('kind' in parsed.data) {
        await consumeClientDocumentJob(
          admin,
          files,
          env,
          parsed.data.jobId,
          message.attempts >= lastDelivery,
          resolvedClientDeps
        );
      } else {
        await regenerateQueuedClient(
          admin,
          files,
          parsed.data,
          message.attempts >= lastDelivery,
          regenerate
        );
      }
      message.ack();
    } catch (error) {
      if (error instanceof RetryJobError) {
        message.retry({ delaySeconds: error.delaySeconds });
        continue;
      }
      const label = labelOf(parsed.data);
      console.error(
        `Processing ${label} failed on delivery ${message.attempts}: ${errorMessage(error, 'unknown error')}`
      );
      message.retry({ delaySeconds: retryDelaySeconds });
    }
  }
}

function labelOf(message: z.infer<typeof messageSchema>) {
  if (!('kind' in message)) return `client ${message.clientId} of job ${message.jobId}`;
  switch (message.kind) {
    case 'client_bulk':
      return `client job ${message.jobId}`;
    case 'signature_notice':
      return `a notice of ${message.requestIds.length} signature requests`;
    case 'training_sheet_row':
      return `the sheet row of training record ${message.recordId}`;
  }
}

/**
 * Throws only for what another delivery may get past; everything else ends as the item's
 * status. On the last delivery nothing is left to get past, so that ends as `failed` too.
 */
export async function regenerateQueuedClient(
  admin: AdminClient,
  files: FileStore,
  { jobId, clientId }: { jobId: string; clientId: string },
  lastAttempt: boolean,
  regenerate: typeof regenerateDraft = regenerateDraft
) {
  const item = await admin
    .from('regeneration_job_items')
    .select('status, regeneration_jobs(organization_id, type_key, requested_by)')
    .eq('job_id', jobId)
    .eq('client_id', clientId)
    .maybeSingle();
  if (item.error) throw fromDatabaseError(item.error, 'read regeneration item');
  // No item: its job was taken back because it could not be queued.
  if (!item.data || item.data.status !== 'queued' || !item.data.regeneration_jobs) return;
  const job = item.data.regeneration_jobs;
  const record = (
    status: Exclude<RegenerationItemStatus, 'queued'>,
    detail: string | null,
    missing?: MissingDocumentData[]
  ) => recordItem(admin, jobId, clientId, status, detail, missing);

  if (!job.requested_by) return record('failed', details.noRequester);

  // Asked again at delivery, so a document regenerated since, by hand or by an earlier delivery
  // of this same message, is left as it is.
  const behind = await admin
    .from('documents_behind')
    .select('document_id, edited_draft')
    .eq('organization_id', job.organization_id)
    .eq('client_id', clientId)
    .eq('type_key', job.type_key)
    .maybeSingle();
  if (behind.error) throw fromDatabaseError(behind.error, 'document behind of a client');
  if (!behind.data) return record('skipped', details.notBehind);
  // Regenerating overwrites a draft, hand edits included (ADR 005); that stays a decision made
  // for one client at a time. An issued revision has nothing to lose: it gets a new draft and
  // stays in force until someone issues that one.
  if (behind.data.edited_draft) return record('skipped', details.editedDraft);

  const actor: Actor = {
    userId: job.requested_by,
    organizationId: job.organization_id,
    createdBy: job.requested_by,
  };
  try {
    await regenerate(admin, files, actor, behind.data.document_id!, {}, { skipIfEdited: true });
  } catch (error) {
    if (error instanceof EditedDraftConflictError) return record('skipped', details.editedDraft);
    if (transient(error) && !lastAttempt) throw error;
    return record('failed', failureDetail(error), missingOf(error));
  }
  return record('done', null);
}

async function recordItem(
  admin: AdminClient,
  jobId: string,
  clientId: string,
  status: Exclude<RegenerationItemStatus, 'queued'>,
  detail: string | null,
  missing: MissingDocumentData[] = []
) {
  const { error } = await admin.rpc('record_regeneration_item', {
    p_job_id: jobId,
    p_client_id: clientId,
    p_status: status,
    p_detail: detail,
    ...(missing.length > 0 ? { p_missing: missing } : {}),
  });
  if (error) throw fromDatabaseError(error, 'record regeneration item');
}

// An unreachable database or Storage, or anything that is not the API's own answer, may pass
// on the next delivery; missing data or a refused document will not.
function transient(error: unknown) {
  return !(error instanceof ApiError) || error.code === 'service_unavailable';
}

function failureDetail(error: unknown) {
  if (error instanceof ApiError) {
    if (error.reason === 'missing_document_data') return details.missingData;
    if (error.reason === clientConflictReasons.clientArchived) return details.archived;
    if (error.code === 'service_unavailable') return details.unavailable;
  }
  return `Regenerarea a eșuat: ${errorMessage(error, 'unknown error')}`.slice(0, 1000);
}

function missingOf(error: unknown) {
  return error instanceof ApiError && error.reason === 'missing_document_data'
    ? error.missing
    : undefined;
}
