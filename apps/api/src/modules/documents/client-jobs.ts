import {
  clientConflictReasons,
  type ClientDocument,
  type ClientDocumentJob,
  type ClientDocumentJobAction,
  type ClientDocumentJobItemReason,
  type DocumentSet,
  isDatedDocumentType,
  type MissingDocumentData,
  missingDocumentDataSchema,
  periodOfDay,
  previousPeriod,
  type RegenerationItemStatus,
  type StartClientDocumentJobRequest,
} from '@ssm-usor/contracts';

import type { AdminClient } from '../../lib/admin-db';
import { type DataClient, fromDatabaseError } from '../../lib/db';
import type { ApiEnv, RegenerationQueue } from '../../lib/env';
import { ApiError, errorMessage } from '../../lib/errors';
import type { FileStore } from '../../lib/files';
import { requireOffersFor } from '../../lib/offers';
import { type PdfConverter, pdfConverterFor } from '../../lib/pdf';
import { romanianDay } from '../../lib/romanian';
import { requireWritableClient } from '../clients/lookup';
import { loadDocumentFacts } from './facts';
import { regenerateDraft } from './generate';
import { inSetOrder, listClientDocuments, presentDocument } from './present';
import { issueDocument } from './revisions';
import { type Actor, draftOf, readDocument } from './rows';

const jobLifetimeMs = 60 * 60 * 1000;
const fireTypePattern = 'fire\\_%';

const knownCode = (code: string): code is MissingDocumentData =>
  missingDocumentDataSchema.safeParse(code).success;

function madeForNow(document: Pick<ClientDocument, 'typeKey' | 'period'>, today: string) {
  return (
    !isDatedDocumentType(document.typeKey) ||
    (document.period !== null && document.period >= previousPeriod(periodOfDay(today)))
  );
}

/**
 * Matches `buildPack` in the app: for a dated type (7.2), only the newest half-year counts in
 * the pack overview unless the caller asked for specific document ids.
 */
function activePackDocuments(
  documents: readonly ClientDocument[],
  notApplicable: readonly string[],
  today: string
) {
  const seenDated = new Set<string>();
  return documents.filter((document) => {
    if (!isDatedDocumentType(document.typeKey)) return true;
    if (seenDated.has(document.typeKey)) return false;
    seenDated.add(document.typeKey);
    const applies = !notApplicable.includes(document.typeKey);
    return madeForNow(document, today) || !applies;
  });
}

async function behindDocumentIdsOf(
  db: DataClient,
  organizationId: string,
  clientId: string,
  set: DocumentSet
) {
  const base = db
    .from('documents_behind')
    .select('document_id, behind_template, instruction_changes')
    .eq('organization_id', organizationId)
    .eq('client_id', clientId);
  const query =
    set === 'fire_safety'
      ? base.like('type_key', fireTypePattern)
      : base.not('type_key', 'like', fireTypePattern);
  const { data, error } = await query;
  if (error) throw fromDatabaseError(error, 'client documents behind');
  const ids = new Set<string>();
  for (const row of data) {
    const hasInstructions =
      Array.isArray(row.instruction_changes) && row.instruction_changes.length > 0;
    if (row.document_id && (row.behind_template || hasInstructions)) {
      ids.add(row.document_id);
    }
  }
  return ids;
}

const queueUnavailable = () => {
  console.error('No regeneration queue is bound to the API.');
  return new ApiError(
    'service_unavailable',
    'Operațiunea în bloc nu este disponibilă acum. Încearcă din nou mai târziu.'
  );
};

export async function startClientDocumentJob(
  db: DataClient,
  admin: AdminClient,
  queue: RegenerationQueue | undefined,
  actor: Actor,
  clientId: string,
  input: StartClientDocumentJobRequest
): Promise<ClientDocumentJob> {
  if (!queue) throw queueUnavailable();
  await requireOffersFor(db, await requireWritableClient(db, clientId));

  const set = input.set;
  const [{ items: allDocuments, notApplicable }, behindIds] = await Promise.all([
    listClientDocuments(db, actor, clientId, set),
    behindDocumentIdsOf(db, actor.organizationId, clientId, set),
  ]);

  const requestedIds = input.documentIds ? new Set(input.documentIds) : null;
  const today = romanianDay(new Date());
  const candidates = requestedIds
    ? allDocuments.filter((document) => requestedIds.has(document.id))
    : activePackDocuments(allDocuments, notApplicable, today);

  const needsUpdate = (document: ClientDocument) =>
    Boolean(document.draft?.dataChanged) || behindIds.has(document.id);

  let selected: { document: ClientDocument; expectedRevisionId: string | null }[];
  if (input.action === 'update') {
    const stale = candidates.filter(needsUpdate);
    const actionable = stale.filter((document) => !(document.draft && document.draft.editedAt));
    if (actionable.length === 0) {
      throw ApiError.conflict(
        'nothing_to_update',
        stale.length > 0
          ? 'Ciornele rămase de actualizat au modificări făcute de mână. Deschide-le din secțiunea lor.'
          : 'Nu există documente de actualizat.'
      );
    }
    selected = actionable.sort(inSetOrder(set)).map((document) => ({
      document,
      expectedRevisionId: null,
    }));
  } else {
    const eligible = candidates.filter((document) => document.draft && !needsUpdate(document));
    if (eligible.length === 0) {
      throw ApiError.conflict(
        'nothing_to_issue',
        'Nu există ciorne pregătite de emis. Actualizează mai întâi documentele cu date sau șabloane noi.'
      );
    }
    selected = eligible.sort(inSetOrder(set)).map((document) => ({
      document,
      expectedRevisionId: document.draft!.id,
    }));
  }

  const started = await admin.rpc('start_client_document_job', {
    p_organization_id: actor.organizationId,
    p_client_id: clientId,
    p_document_set: set,
    p_action: input.action,
    p_requested_by: actor.userId,
    p_document_ids: selected.map((entry) => entry.document.id),
    p_expected_revision_ids: selected.map((entry) => entry.expectedRevisionId as unknown as string),
    ...(input.sectionId ? { p_section_id: input.sectionId } : {}),
  });
  if (started.error?.code === '23505') {
    throw ApiError.conflict(
      'document_job_running',
      'O operațiune în bloc este deja în curs pentru această documentație. Așteaptă să se termine.'
    );
  }
  if (started.error) throw fromDatabaseError(started.error, 'start client document job');

  const jobId = started.data.id;
  try {
    await queue.sendBatch([
      { body: { kind: 'client_bulk', jobId, documentId: selected[0]!.document.id } },
    ]);
  } catch (error) {
    console.error(
      `Client document job ${jobId} could not be queued: ${errorMessage(error, 'unknown error')}`
    );
    const removed = await admin.from('client_document_jobs').delete().eq('id', jobId);
    if (removed.error) {
      console.error(`Client document job ${jobId} stays open: ${removed.error.code}`);
    }
    throw new ApiError('service_unavailable', 'Operațiunea nu a putut porni. Încearcă din nou.');
  }

  return readClientDocumentJob(db, clientId, jobId);
}

type JobItemRow = {
  document_id: string;
  position: number;
  type_key: string;
  title: string;
  status: string;
  reason: string | null;
  detail: string | null;
  missing: string[] | null;
};

type JobRow = {
  id: string;
  client_id: string;
  document_set: string;
  action: string;
  section_id: string | null;
  requested_by: string | null;
  requested_at: string;
  finished_at: string | null;
  total_count: number;
  done_count: number;
  skipped_count: number;
  failed_count: number;
  client_document_job_items: JobItemRow[];
};

const jobSelect =
  'id, client_id, document_set, action, section_id, requested_by, requested_at, finished_at, total_count, done_count, skipped_count, failed_count, client_document_job_items(document_id, position, type_key, title, status, reason, detail, missing)';

function toJob(row: JobRow): ClientDocumentJob {
  return {
    id: row.id,
    clientId: row.client_id,
    set: row.document_set as DocumentSet,
    action: row.action as ClientDocumentJobAction,
    sectionId: row.section_id,
    requestedBy: row.requested_by,
    requestedAt: row.requested_at,
    finishedAt: row.finished_at,
    total: row.total_count,
    done: row.done_count,
    skipped: row.skipped_count,
    failed: row.failed_count,
    items: [...row.client_document_job_items]
      .sort((a, b) => a.position - b.position)
      .map((item) => ({
        documentId: item.document_id,
        typeKey: item.type_key,
        title: item.title,
        status: item.status as RegenerationItemStatus,
        reason: item.reason as ClientDocumentJobItemReason | null,
        detail: item.detail,
        missing: (item.missing ?? []).filter(knownCode),
      })),
  };
}

export async function readClientDocumentJob(
  db: DataClient,
  clientId: string,
  jobId: string
): Promise<ClientDocumentJob> {
  const { data, error } = await db
    .from('client_document_jobs')
    .select(jobSelect)
    .eq('id', jobId)
    .eq('client_id', clientId)
    .returns<JobRow[]>()
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'read client document job');
  if (!data) throw new ApiError('not_found', 'Această operațiune nu există.');
  return toJob(data);
}

export async function readCurrentClientDocumentJob(
  db: DataClient,
  clientId: string,
  set: DocumentSet
): Promise<ClientDocumentJob | null> {
  const { data, error } = await db
    .from('client_document_jobs')
    .select(jobSelect)
    .eq('client_id', clientId)
    .eq('document_set', set)
    .is('finished_at', null)
    .gt('requested_at', new Date(Date.now() - jobLifetimeMs).toISOString())
    .order('requested_at', { ascending: false })
    .limit(1)
    .returns<JobRow[]>()
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'read current client document job');
  return data ? toJob(data) : null;
}

export type ClientDocumentJobConsumerDeps = {
  regenerate: typeof regenerateDraft;
  issue: typeof issueDocument;
  pdf: PdfConverter | null;
  queue: RegenerationQueue | undefined;
};

export function clientJobConsumerDeps(
  env: ApiEnv['Bindings'],
  overrides?: Partial<ClientDocumentJobConsumerDeps>
): ClientDocumentJobConsumerDeps {
  return {
    regenerate: overrides?.regenerate ?? regenerateDraft,
    issue: overrides?.issue ?? issueDocument,
    pdf: overrides && 'pdf' in overrides ? (overrides.pdf ?? null) : pdfConverterFor(env),
    queue: overrides && 'queue' in overrides ? overrides.queue : env.REGENERATION_QUEUE,
  };
}

const stepDetails = {
  noRequester: 'Membrul care a pornit operațiunea nu mai are cont.',
  editedDraft: 'Ciorna are modificări făcute de mână și a rămas neatinsă.',
  missingData: 'Lipsesc date necesare pentru document.',
  archived: 'Clientul a fost arhivat.',
  notFound: 'Documentul nu mai există.',
  noDraft: 'Documentul nu mai are o ciornă pregătită de emis.',
  draftChanged: 'Ciorna s-a schimbat între timp și a rămas neemisă.',
  staleDraft: 'Documentul trebuie actualizat înainte de emitere.',
  unfilledText: 'Conține „DE COMPLETAT”.',
  pdfUnavailable: 'Nu am putut face PDF-ul documentului. Încearcă din nou din pagina documentului.',
  unavailable: 'Un serviciu nu a răspuns. Încearcă din nou din pagina documentului.',
} as const;

function transient(error: unknown) {
  return !(error instanceof ApiError) || error.code === 'service_unavailable';
}

async function enqueueNext(
  admin: AdminClient,
  queue: RegenerationQueue | undefined,
  jobId: string,
  completedDocumentId: string,
  nextDocumentId: string | null
) {
  if (nextDocumentId) {
    if (!queue) {
      throw new ApiError(
        'service_unavailable',
        'No queue binding to continue client document job.'
      );
    }
    await queue.sendBatch([{ body: { kind: 'client_bulk', jobId, documentId: nextDocumentId } }]);
  }
  const marked = await admin
    .from('client_document_job_items')
    .update({ next_enqueued_at: new Date().toISOString() })
    .eq('job_id', jobId)
    .eq('document_id', completedDocumentId);
  if (marked.error) {
    // Next message is already sent; failing to stamp next_enqueued_at is non-fatal.
    console.error(
      `Could not mark next_enqueued_at for job ${jobId} item ${completedDocumentId}: ${marked.error.code}`
    );
  }
}

async function recordStep(
  admin: AdminClient,
  jobId: string,
  documentId: string,
  status: Exclude<RegenerationItemStatus, 'queued'>,
  reason: ClientDocumentJobItemReason | null,
  detail: string | null,
  missing: MissingDocumentData[] = []
): Promise<{ recorded: boolean; nextDocumentId: string | null }> {
  const { data, error } = await admin.rpc('record_client_document_job_item', {
    p_job_id: jobId,
    p_document_id: documentId,
    p_status: status,
    p_reason: reason as unknown as string,
    p_detail: detail as unknown as string,
    ...(missing.length > 0 ? { p_missing: missing } : {}),
  });
  if (error) throw fromDatabaseError(error, 'record client document job item');
  const row = Array.isArray(data) ? data[0] : data;
  return {
    recorded: Boolean(row?.recorded),
    nextDocumentId: row?.next_document_id ?? null,
  };
}

/**
 * Processes one document in a client bulk job and chains the next queued document in pack order.
 * Throws only on transient failures (before `lastAttempt`) or when queueing the next step fails.
 */
export async function consumeClientDocumentJobStep(
  admin: AdminClient,
  files: FileStore,
  { jobId, documentId }: { jobId: string; documentId: string },
  lastAttempt: boolean,
  deps: ClientDocumentJobConsumerDeps
) {
  const item = await admin
    .from('client_document_job_items')
    .select(
      'status, position, expected_revision_id, next_enqueued_at, client_document_jobs(organization_id, client_id, document_set, action, requested_by)'
    )
    .eq('job_id', jobId)
    .eq('document_id', documentId)
    .maybeSingle();
  if (item.error) throw fromDatabaseError(item.error, 'read client document job item');
  if (!item.data || !item.data.client_document_jobs) return;

  // Already recorded on a prior delivery whose follow-up enqueue threw: finish chaining once.
  if (item.data.status !== 'queued') {
    if (item.data.next_enqueued_at !== null) return;
    const next = await admin
      .from('client_document_job_items')
      .select('document_id')
      .eq('job_id', jobId)
      .eq('status', 'queued')
      .order('position', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (next.error) throw fromDatabaseError(next.error, 'read next client document job item');
    await enqueueNext(admin, deps.queue, jobId, documentId, next.data?.document_id ?? null);
    return;
  }

  const job = item.data.client_document_jobs;
  const finish = async (
    status: Exclude<RegenerationItemStatus, 'queued'>,
    reason: ClientDocumentJobItemReason | null,
    detail: string | null,
    missing?: MissingDocumentData[]
  ) => {
    const result = await recordStep(admin, jobId, documentId, status, reason, detail, missing);
    if (result.recorded) {
      await enqueueNext(admin, deps.queue, jobId, documentId, result.nextDocumentId);
    }
  };

  if (!job.requested_by) {
    return finish('failed', 'failed', stepDetails.noRequester);
  }

  const actor: Actor = {
    userId: job.requested_by,
    organizationId: job.organization_id,
    createdBy: job.requested_by,
  };

  if (job.action === 'update') {
    try {
      const current = await readDocument(admin, documentId);
      const draft = draftOf(current);
      if (draft?.edited_at) {
        return finish('skipped', 'edited_draft', stepDetails.editedDraft);
      }
      await deps.regenerate(admin, files, actor, documentId, {});
      return finish('done', null, null);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.reason === 'missing_document_data') {
          return finish('failed', 'missing_data', stepDetails.missingData, error.missing);
        }
        if (error.reason === clientConflictReasons.clientArchived) {
          return finish('skipped', 'client_archived', stepDetails.archived);
        }
        if (error.code === 'not_found') {
          return finish('skipped', 'not_applicable', stepDetails.notFound);
        }
      }
      if (transient(error) && !lastAttempt) throw error;
      return finish(
        'failed',
        'failed',
        error instanceof ApiError && error.code === 'service_unavailable'
          ? stepDetails.unavailable
          : `Actualizarea a eșuat: ${errorMessage(error, 'unknown error')}`.slice(0, 1000)
      );
    }
  }

  try {
    const current = await readDocument(admin, documentId);
    const draft = draftOf(current);
    if (!draft) {
      return finish('skipped', 'no_draft', stepDetails.noDraft);
    }
    if (item.data.expected_revision_id && draft.id !== item.data.expected_revision_id) {
      return finish('skipped', 'no_draft', stepDetails.draftChanged);
    }

    const set = job.document_set as DocumentSet;
    const behindIds = await behindDocumentIdsOf(admin, job.organization_id, job.client_id, set);
    if (behindIds.has(documentId)) {
      return finish('skipped', 'stale_draft', stepDetails.staleDraft);
    }
    if (draft.data_snapshot && draft.document_generations) {
      const facts = await loadDocumentFacts(admin, job.client_id, actor, set);
      const presented = await presentDocument(admin, current, facts);
      if (presented.draft?.dataChanged) {
        return finish('skipped', 'stale_draft', stepDetails.staleDraft);
      }
    }

    await deps.issue(
      admin,
      files,
      actor,
      documentId,
      { acceptUnfilled: false },
      deps.pdf,
      item.data.expected_revision_id ?? undefined
    );
    return finish('done', null, null);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.reason === 'unfilled_text') {
        return finish('skipped', 'unfilled_text', stepDetails.unfilledText);
      }
      if (error.reason === clientConflictReasons.clientArchived) {
        return finish('skipped', 'client_archived', stepDetails.archived);
      }
      if (error.code === 'not_found') {
        return finish('skipped', 'not_applicable', stepDetails.notFound);
      }
      if (error.code === 'conflict') {
        return finish('skipped', 'no_draft', stepDetails.draftChanged);
      }
    }
    if (transient(error) && !lastAttempt) throw error;
    const pdfFailed = error instanceof ApiError && error.reason === 'pdf_unavailable';
    return finish(
      'failed',
      pdfFailed ? 'pdf_unavailable' : 'failed',
      pdfFailed
        ? stepDetails.pdfUnavailable
        : error instanceof ApiError && error.code === 'service_unavailable'
          ? stepDetails.unavailable
          : `Emiterea a eșuat: ${errorMessage(error, 'unknown error')}`.slice(0, 1000)
    );
  }
}
