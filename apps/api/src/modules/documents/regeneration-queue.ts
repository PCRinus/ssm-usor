import {
  clientConflictReasons,
  type MissingDocumentData,
  type RegenerationItemStatus,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import { type AdminClient, adminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv, RegenerationMessage } from '../../lib/env';
import { ApiError, errorMessage } from '../../lib/errors';
import { sendFileBackup } from '../../lib/file-backups';
import { adminFileStore, type FileStore } from '../../lib/files';
import { regenerateDraft } from './generate';
import { DraftChanged } from './publication';
import type { Actor } from './rows';

// The consumer's `max_retries` in wrangler.jsonc plus one: the delivery the queue gives up after.
export const lastDelivery = 4;
const retryDelaySeconds = 30;

const messageSchema = z.object({ jobId: z.uuid(), clientId: z.uuid() });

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
  changed: 'Documentul s-a schimbat în timpul regenerării. Regenerează-l din pagina clientului.',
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
  regenerate: typeof regenerateDraft = regenerateDraft
) {
  const admin = adminClient(env);
  const files = adminFileStore(env);
  for (const message of batch.messages) {
    const parsed = messageSchema.safeParse(message.body);
    if (!parsed.success) {
      console.error('A regeneration message without a job and a client was dropped.');
      message.ack();
      continue;
    }
    try {
      await regenerateQueuedClient(
        admin,
        files,
        parsed.data,
        message.attempts >= lastDelivery,
        regenerate,
        (id) => sendFileBackup(env, id)
      );
      message.ack();
    } catch (error) {
      console.error(
        `Regenerating client ${parsed.data.clientId} of job ${parsed.data.jobId} failed on delivery ${message.attempts}: ${errorMessage(error, 'unknown error')}`
      );
      message.retry({ delaySeconds: retryDelaySeconds });
    }
  }
}

export async function regenerateQueuedClient(
  admin: AdminClient,
  files: FileStore,
  { jobId, clientId }: RegenerationMessage,
  lastAttempt: boolean,
  regenerate: typeof regenerateDraft,
  enqueue: (id: string) => void | Promise<unknown>
) {
  const item = await admin
    .from('regeneration_job_items')
    .select('status, regeneration_jobs(organization_id, type_key, requested_by)')
    .eq('job_id', jobId)
    .eq('client_id', clientId)
    .maybeSingle();
  if (item.error) {
    if (!lastAttempt) throw fromDatabaseError(item.error, 'read regeneration item');
    // The database only records outcomes for items still queued, even after a lost response.
    return recordItem(admin, jobId, clientId, 'failed', details.unavailable);
  }
  // No item: its job was taken back because it could not be queued.
  if (!item.data || item.data.status !== 'queued' || !item.data.regeneration_jobs) return;
  const job = item.data.regeneration_jobs;
  const record = (
    status: Exclude<RegenerationItemStatus, 'queued'>,
    detail: string | null,
    missing?: MissingDocumentData[]
  ) => recordItem(admin, jobId, clientId, status, detail, missing);

  if (!job.requested_by) return record('failed', details.noRequester);

  // A prior delivery or a manual save may have changed the draft since the job was queued.
  const pendingDocument = async () => {
    const { data, error } = await admin
      .from('documents_behind')
      .select('document_id, edited_draft')
      .eq('organization_id', job.organization_id)
      .eq('client_id', clientId)
      .eq('type_key', job.type_key)
      .maybeSingle();
    if (error) {
      if (!lastAttempt) throw fromDatabaseError(error, 'document behind of a client');
      await record('failed', details.unavailable);
      return;
    }
    // Only the specialist can decide to discard a hand edit (ADR 005).
    if (!data || data.edited_draft) {
      await record('skipped', data ? details.editedDraft : details.notBehind);
      return;
    }
    return data.document_id;
  };
  const documentId = await pendingDocument();
  if (!documentId) return;

  const actor: Actor = {
    userId: job.requested_by,
    organizationId: job.organization_id,
    createdBy: job.requested_by,
  };
  try {
    await regenerate(
      admin,
      { ...files, publisher: () => ({ db: admin, storage: files, enqueue, jobId }) },
      actor,
      documentId,
      {}
    );
  } catch (error) {
    if (error instanceof DraftChanged) {
      if (!(await pendingDocument())) return;
      if (!lastAttempt) throw error;
      return record('failed', details.changed);
    }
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
    // Null where nothing needs saying; the generated type does not know a parameter can be.
    p_detail: detail as string,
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
    if (error.code === 'not_found') return 'Documentul nu mai este disponibil.';
    if (error.code === 'service_unavailable') return details.unavailable;
  }
  return `Regenerarea a eșuat: ${errorMessage(error, 'unknown error')}`.slice(0, 1000);
}

function missingOf(error: unknown) {
  return error instanceof ApiError && error.reason === 'missing_document_data'
    ? error.missing
    : undefined;
}
