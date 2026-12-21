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

import { type AdminClient, adminClient } from '../../lib/admin-db';
import { type DataClient, fromDatabaseError } from '../../lib/db';
import type { ApiEnv, RegenerationQueue } from '../../lib/env';
import { ApiError, errorMessage } from '../../lib/errors';
import type { FileStore } from '../../lib/files';
import { requireOffersFor } from '../../lib/offers';
import { type PdfConverter, pdfConverterFor } from '../../lib/pdf';
import { romanianDay } from '../../lib/romanian';
import { requireWritableClient } from '../clients/lookup';
import { loadDocumentFacts } from './facts';
import { EditedDraftConflictError, regenerateDraft } from './generate';
import { inSetOrder, listClientDocuments, presentDocument } from './present';
import { DraftChangedConflictError, issueQueuedDocument } from './revisions';
import { type Actor, draftOf, readDocument } from './rows';

export const jobLifetimeMs = 60 * 60 * 1000;
const recentJobWindowMs = 24 * 60 * 60 * 1000;
const defaultInvocationBudgetMs = 20_000;
const leaseSeconds = 120;
const maxItemAttempts = 4;
const fireTypePattern = 'fire\\_%';

const dependentThemes: Partial<Record<string, string>> = {
  own_instructions: 'training_themes',
  fire_own_instructions: 'fire_training_themes',
};

const knownCode = (code: string): code is MissingDocumentData =>
  missingDocumentDataSchema.safeParse(code).success;

function madeForNow(document: Pick<ClientDocument, 'typeKey' | 'period'>, today: string) {
  return (
    !isDatedDocumentType(document.typeKey) ||
    (document.period !== null && document.period >= previousPeriod(periodOfDay(today)))
  );
}

// Matches `buildPack` in the app: for a dated type (7.2), only the newest half-year counts in
// the pack overview unless the caller asked for specific document ids.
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

  let selected: ClientDocument[];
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
    // Updating own instructions creates a new revision id that a themes draft cites, so pull an
    // unedited themes draft into the same ordered run rather than leaving it stale right after.
    const included = new Map(actionable.map((document) => [document.id, document]));
    for (const document of actionable) {
      const themesKey = dependentThemes[document.typeKey];
      if (!themesKey) continue;
      const themes = allDocuments.find(
        (each) => each.typeKey === themesKey && each.draft && !each.draft.editedAt
      );
      if (themes && !included.has(themes.id)) {
        included.set(themes.id, themes);
      }
    }
    selected = [...included.values()].sort(inSetOrder(set));
  } else {
    let eligible = candidates.filter((document) => document.draft && !needsUpdate(document));
    // 7.2 prints every other SU document's status, so issuing other SU docs makes 7.2 stale.
    if (
      set === 'fire_safety' &&
      eligible.some((document) => document.typeKey !== 'fire_annual_report')
    ) {
      eligible = eligible.filter((document) => document.typeKey !== 'fire_annual_report');
    }
    if (eligible.length === 0) {
      throw ApiError.conflict(
        'nothing_to_issue',
        'Nu există ciorne pregătite de emis. Actualizează mai întâi documentele cu date sau șabloane noi.'
      );
    }
    selected = eligible.sort(inSetOrder(set));
  }

  const started = await admin.rpc('start_client_document_job', {
    p_organization_id: actor.organizationId,
    p_client_id: clientId,
    p_document_set: set,
    p_action: input.action,
    p_requested_by: actor.userId,
    p_created_by: actor.createdBy,
    p_document_ids: selected.map((document) => document.id),
    ...(input.sectionId ? { p_section_id: input.sectionId } : {}),
  });
  if (started.error?.code === '23505') {
    throw ApiError.conflict(
      'document_job_running',
      'O operațiune în bloc este deja în curs pentru această documentație. Așteaptă să se termine.'
    );
  }
  if (started.error?.code === 'DOC04') {
    throw ApiError.conflict(
      input.action === 'update' ? 'nothing_to_update' : 'nothing_to_issue',
      input.action === 'update'
        ? 'Nu există documente de actualizat.'
        : 'Nu există ciorne pregătite de emis.'
    );
  }
  if (started.error) throw fromDatabaseError(started.error, 'start client document job');

  const jobId = started.data.id;
  try {
    await queue.sendBatch([{ body: { kind: 'client_bulk', jobId } }]);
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

const expiredDetail = 'Operațiunea nu s-a încheiat într-o oră.';

function toJob(row: JobRow, nowMs = Date.now()): ClientDocumentJob {
  const requestedMs = Date.parse(row.requested_at);
  const expired = row.finished_at === null && nowMs - requestedMs >= jobLifetimeMs;
  const items = [...row.client_document_job_items]
    .sort((a, b) => a.position - b.position)
    .map((item) => {
      if (expired && item.status === 'queued') {
        return {
          documentId: item.document_id,
          typeKey: item.type_key,
          title: item.title,
          status: 'failed' as RegenerationItemStatus,
          reason: 'failed' as ClientDocumentJobItemReason,
          detail: expiredDetail,
          missing: [] as MissingDocumentData[],
        };
      }
      return {
        documentId: item.document_id,
        typeKey: item.type_key,
        title: item.title,
        status: item.status as RegenerationItemStatus,
        reason: item.reason as ClientDocumentJobItemReason | null,
        detail: item.detail,
        missing: (item.missing ?? []).filter(knownCode),
      };
    });
  const expiredQueued = expired
    ? row.client_document_job_items.filter((item) => item.status === 'queued').length
    : 0;
  return {
    id: row.id,
    clientId: row.client_id,
    set: row.document_set as DocumentSet,
    action: row.action as ClientDocumentJobAction,
    sectionId: row.section_id,
    requestedBy: row.requested_by,
    requestedAt: row.requested_at,
    finishedAt: expired ? new Date(requestedMs + jobLifetimeMs).toISOString() : row.finished_at,
    total: row.total_count,
    done: row.done_count,
    skipped: row.skipped_count,
    failed: row.failed_count + expiredQueued,
    items,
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

// Returns the active job for this client and set, or the newest finished job from the last 24h
// so a returning user, colleague, or tab still sees skipped items and links.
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
    .gt('requested_at', new Date(Date.now() - recentJobWindowMs).toISOString())
    .order('requested_at', { ascending: false })
    .limit(1)
    .returns<JobRow[]>()
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'read current client document job');
  return data ? toJob(data) : null;
}

export type ClientDocumentJobConsumerDeps = {
  regenerate: typeof regenerateDraft;
  issueQueued: typeof issueQueuedDocument;
  pdf: PdfConverter | null;
  queue: RegenerationQueue | undefined;
  budgetMs: number;
  holder: () => string;
  adminForActor: (
    env: ApiEnv['Bindings'],
    actor: { id: string; platformAdmin: boolean } | undefined
  ) => AdminClient;
};

export function clientJobConsumerDeps(
  env: ApiEnv['Bindings'],
  overrides?: Partial<ClientDocumentJobConsumerDeps>
): ClientDocumentJobConsumerDeps {
  return {
    regenerate: overrides?.regenerate ?? regenerateDraft,
    issueQueued: overrides?.issueQueued ?? issueQueuedDocument,
    pdf: overrides && 'pdf' in overrides ? (overrides.pdf ?? null) : pdfConverterFor(env),
    queue: overrides && 'queue' in overrides ? overrides.queue : env.REGENERATION_QUEUE,
    budgetMs: overrides?.budgetMs ?? defaultInvocationBudgetMs,
    holder: overrides?.holder ?? (() => crypto.randomUUID()),
    adminForActor:
      overrides?.adminForActor ?? ((bindings, actor) => adminClient(bindings, undefined, actor)),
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
  annexMissing: 'O anexă nu mai există în bibliotecă; generează documentul din nou.',
  unfilledText: 'Conține „DE COMPLETAT”.',
  pdfUnavailable: 'Nu am putut face PDF-ul documentului. Încearcă din nou din pagina documentului.',
  unavailable: 'Un serviciu nu a răspuns. Încearcă din nou din pagina documentului.',
} as const;

function transient(error: unknown) {
  return !(error instanceof ApiError) || error.code === 'service_unavailable';
}

async function recordItem(
  admin: AdminClient,
  jobId: string,
  documentId: string,
  status: Exclude<RegenerationItemStatus, 'queued'>,
  reason: ClientDocumentJobItemReason | null,
  detail: string | null,
  missing: MissingDocumentData[] = []
) {
  const { error } = await admin.rpc('record_client_document_job_item', {
    p_job_id: jobId,
    p_document_id: documentId,
    p_status: status,
    p_reason: reason as unknown as string,
    p_detail: detail as unknown as string,
    ...(missing.length > 0 ? { p_missing: missing } : {}),
  });
  if (error) throw fromDatabaseError(error, 'record client document job item');
}

type QueuedItemRow = {
  document_id: string;
  position: number;
  expected_revision_id: string | null;
  expected_edited_at: string | null;
  expected_generation_id: string | null;
};

export class RetryJobError extends Error {
  constructor(
    readonly delaySeconds: number,
    message = 'Job lease held by another worker.'
  ) {
    super(message);
    this.name = 'RetryJobError';
  }
}

export async function consumeClientDocumentJob(
  admin: AdminClient,
  files: FileStore,
  env: ApiEnv['Bindings'],
  jobId: string,
  lastAttempt: boolean,
  deps: ClientDocumentJobConsumerDeps
) {
  const holder = deps.holder();
  const claimed = await admin.rpc('claim_client_document_job', {
    p_job_id: jobId,
    p_holder: holder,
    p_lease_seconds: leaseSeconds,
  });
  if (claimed.error) throw fromDatabaseError(claimed.error, 'claim client document job');
  const claim = Array.isArray(claimed.data) ? claimed.data[0] : claimed.data;
  if (!claim || claim.outcome === 'done') return;
  if (claim.outcome === 'held') {
    const remaining = claim.lease_until
      ? Math.ceil((Date.parse(claim.lease_until) - Date.now()) / 1000) + 5
      : 30;
    const delaySeconds = Math.min(130, Math.max(10, remaining));
    if (lastAttempt && deps.queue) {
      await deps.queue.sendBatch([{ body: { kind: 'client_bulk', jobId }, delaySeconds }]);
      return;
    }
    throw new RetryJobError(delaySeconds);
  }
  const job = claim;
  if (!job.id || !job.organization_id || !job.client_id || !job.document_set || !job.action) {
    return;
  }

  const auditUserId = job.created_by ?? job.requested_by;
  const actingAdmin = auditUserId
    ? deps.adminForActor(env, {
        id: auditUserId,
        platformAdmin: Boolean(
          job.created_by && job.requested_by && job.created_by !== job.requested_by
        ),
      })
    : admin;

  const startedAt = Date.now();
  let releaseOnExit = true;

  try {
    const queued = await actingAdmin
      .from('client_document_job_items')
      .select(
        'document_id, position, expected_revision_id, expected_edited_at, expected_generation_id'
      )
      .eq('job_id', jobId)
      .eq('status', 'queued')
      .order('position', { ascending: true })
      .returns<QueuedItemRow[]>();
    if (queued.error)
      throw fromDatabaseError(queued.error, 'list queued client document job items');

    const items = queued.data;
    if (items.length === 0) return;

    const set = job.document_set as DocumentSet;
    const action = job.action as ClientDocumentJobAction;

    for (let index = 0; index < items.length; index += 1) {
      if (index > 0 && Date.now() - startedAt >= deps.budgetMs) {
        await admin.rpc('release_client_document_job', { p_job_id: jobId, p_holder: holder });
        releaseOnExit = false;
        if (deps.queue) {
          await deps.queue.sendBatch([{ body: { kind: 'client_bulk', jobId } }]);
        }
        return;
      }

      const item = items[index]!;
      const documentId = item.document_id;

      if (!job.requested_by) {
        await recordItem(
          actingAdmin,
          jobId,
          documentId,
          'failed',
          'failed',
          stepDetails.noRequester
        );
        continue;
      }

      const actor: Actor = {
        userId: job.requested_by,
        organizationId: job.organization_id,
        createdBy: job.created_by ?? job.requested_by,
      };

      try {
        if (action === 'update') {
          await processUpdateItem(actingAdmin, files, actor, jobId, documentId, deps);
        } else {
          await processIssueItem(actingAdmin, files, actor, jobId, job.client_id, set, item, deps);
        }
      } catch (error) {
        if (!transient(error)) {
          await recordItem(
            actingAdmin,
            jobId,
            documentId,
            'failed',
            'failed',
            `${action === 'update' ? 'Actualizarea' : 'Emiterea'} a eșuat: ${errorMessage(error, 'unknown error')}`.slice(
              0,
              1000
            )
          );
          continue;
        }
        const bumped = await actingAdmin.rpc('bump_client_document_job_item_attempt', {
          p_job_id: jobId,
          p_document_id: documentId,
        });
        if (bumped.error) {
          throw fromDatabaseError(bumped.error, 'bump client document job item attempt');
        }
        const attempts = bumped.data ?? maxItemAttempts;
        if (attempts < maxItemAttempts) {
          // A single message carries the whole job, so when this delivery is the queue's last,
          // re-enqueue a fresh delayed message so later items keep their full retry budget.
          if (lastAttempt && deps.queue) {
            await admin.rpc('release_client_document_job', { p_job_id: jobId, p_holder: holder });
            releaseOnExit = false;
            await deps.queue.sendBatch([
              { body: { kind: 'client_bulk', jobId }, delaySeconds: 30 },
            ]);
            return;
          }
          throw error;
        }
        const pdfFailed = error instanceof ApiError && error.reason === 'pdf_unavailable';
        await recordItem(
          actingAdmin,
          jobId,
          documentId,
          'failed',
          pdfFailed ? 'pdf_unavailable' : 'failed',
          pdfFailed ? stepDetails.pdfUnavailable : stepDetails.unavailable
        );
      }
    }
  } finally {
    if (releaseOnExit) {
      await admin.rpc('release_client_document_job', { p_job_id: jobId, p_holder: holder });
    }
  }
}

async function processUpdateItem(
  admin: AdminClient,
  files: FileStore,
  actor: Actor,
  jobId: string,
  documentId: string,
  deps: ClientDocumentJobConsumerDeps
) {
  try {
    await deps.regenerate(admin, files, actor, documentId, {}, { skipIfEdited: true });
    await recordItem(admin, jobId, documentId, 'done', null, null);
  } catch (error) {
    if (error instanceof EditedDraftConflictError) {
      await recordItem(
        admin,
        jobId,
        documentId,
        'skipped',
        'edited_draft',
        stepDetails.editedDraft
      );
      return;
    }
    if (error instanceof ApiError) {
      if (error.reason === 'missing_document_data') {
        await recordItem(
          admin,
          jobId,
          documentId,
          'failed',
          'missing_data',
          stepDetails.missingData,
          error.missing
        );
        return;
      }
      if (error.reason === clientConflictReasons.clientArchived) {
        await recordItem(
          admin,
          jobId,
          documentId,
          'skipped',
          'client_archived',
          stepDetails.archived
        );
        return;
      }
      if (error.code === 'not_found') {
        await recordItem(
          admin,
          jobId,
          documentId,
          'skipped',
          'not_applicable',
          stepDetails.notFound
        );
        return;
      }
    }
    throw error;
  }
}

async function processIssueItem(
  admin: AdminClient,
  files: FileStore,
  actor: Actor,
  jobId: string,
  clientId: string,
  set: DocumentSet,
  item: QueuedItemRow,
  deps: ClientDocumentJobConsumerDeps
) {
  const documentId = item.document_id;
  if (!item.expected_revision_id) {
    await recordItem(admin, jobId, documentId, 'skipped', 'no_draft', stepDetails.noDraft);
    return;
  }
  try {
    const current = await readDocument(admin, documentId);
    // A prior delivery may have issued this exact revision and failed before recording the item.
    if (
      current.document_revisions.some(
        (revision) => revision.id === item.expected_revision_id && revision.status === 'issued'
      )
    ) {
      await recordItem(admin, jobId, documentId, 'done', null, null);
      return;
    }

    const draft = draftOf(current);
    if (!draft) {
      await recordItem(admin, jobId, documentId, 'skipped', 'no_draft', stepDetails.noDraft);
      return;
    }
    if (
      draft.id !== item.expected_revision_id ||
      (draft.edited_at ?? null) !== item.expected_edited_at ||
      (draft.generation_id ?? null) !== item.expected_generation_id
    ) {
      await recordItem(admin, jobId, documentId, 'skipped', 'no_draft', stepDetails.draftChanged);
      return;
    }

    const behindIds = await behindDocumentIdsOf(admin, actor.organizationId, clientId, set);
    if (behindIds.has(documentId)) {
      await recordItem(admin, jobId, documentId, 'skipped', 'stale_draft', stepDetails.staleDraft);
      return;
    }
    if (draft.data_snapshot && draft.document_generations) {
      const facts = await loadDocumentFacts(admin, clientId, actor, set);
      const presented = await presentDocument(admin, current, facts);
      if (presented.draft?.dataChanged) {
        await recordItem(
          admin,
          jobId,
          documentId,
          'skipped',
          'stale_draft',
          stepDetails.staleDraft
        );
        return;
      }
    }

    await deps.issueQueued(admin, files, actor, documentId, deps.pdf, {
      revisionId: item.expected_revision_id,
      editedAt: item.expected_edited_at,
      generationId: item.expected_generation_id,
    });
    await recordItem(admin, jobId, documentId, 'done', null, null);
  } catch (error) {
    if (error instanceof DraftChangedConflictError) {
      await recordItem(admin, jobId, documentId, 'skipped', 'no_draft', stepDetails.draftChanged);
      return;
    }
    if (error instanceof ApiError) {
      if (error.reason === 'unfilled_text') {
        await recordItem(
          admin,
          jobId,
          documentId,
          'skipped',
          'unfilled_text',
          stepDetails.unfilledText
        );
        return;
      }
      if (error.reason === 'annex_not_in_library') {
        await recordItem(
          admin,
          jobId,
          documentId,
          'failed',
          'stale_draft',
          stepDetails.annexMissing
        );
        return;
      }
      if (error.reason === clientConflictReasons.clientArchived) {
        await recordItem(
          admin,
          jobId,
          documentId,
          'skipped',
          'client_archived',
          stepDetails.archived
        );
        return;
      }
      if (error.code === 'not_found') {
        await recordItem(
          admin,
          jobId,
          documentId,
          'skipped',
          'not_applicable',
          stepDetails.notFound
        );
        return;
      }
    }
    throw error;
  }
}

export async function scheduledClientDocumentJobWatchdog(env: ApiEnv['Bindings']) {
  const admin = adminClient(env);
  const expired = await admin.rpc('expire_stale_client_document_jobs');
  if (expired.error) {
    console.error(`Could not expire stale client document jobs: ${expired.error.code}`);
  }
  if (!env.REGENERATION_QUEUE) return;
  const staleLeaseCutoff = new Date(Date.now() - leaseSeconds * 1000).toISOString();
  const stuck = await admin
    .from('client_document_jobs')
    .select('id, lease_until')
    .is('finished_at', null)
    .gt('requested_at', new Date(Date.now() - jobLifetimeMs).toISOString())
    .or(`lease_until.is.null,lease_until.lt.${staleLeaseCutoff}`);
  if (stuck.error) {
    console.error(`Could not list stalled client document jobs: ${stuck.error.code}`);
    return;
  }
  if (stuck.data.length === 0) return;
  await env.REGENERATION_QUEUE.sendBatch(
    stuck.data.map((row) => ({ body: { kind: 'client_bulk' as const, jobId: row.id } }))
  );
}
