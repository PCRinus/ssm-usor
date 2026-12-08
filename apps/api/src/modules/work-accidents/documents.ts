import {
  type WorkAccidentCaseDocument,
  type WorkAccidentCoverLetterSending,
  type WorkAccidentDocumentTypeKey,
  workAccidentDocumentTypeKeySchema,
  type WorkAccidentDocumentWarning,
} from '@ssm-usor/contracts';
import {
  buildWorkAccidentDocumentData,
  type WorkAccidentDocumentContext,
} from '@ssm-usor/document-engine';

import type { Json } from '../../database.types';
import type { DataClient } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import type { FileStore } from '../../lib/files';
import { printedNames } from '../../lib/printed-names';
import { builtInTemplates, merge } from '../../lib/templates';
import { requireWritableClient } from '../clients/lookup';
import { presentRevisions } from '../documents/present';
import { addRevision } from '../documents/revisions';
import {
  type Actor,
  documentColumns,
  type DocumentRow,
  draftOf,
  nextRevision,
} from '../documents/rows';
import { type CaseDetailRow, findWorkAccident, toWorkAccident } from './cases';
import {
  loadWorkAccidentDocumentContext,
  readAccidentStatements,
  type Statement,
} from './document-context';
import {
  documentRevisionUnavailable,
  evidenceUnavailable,
  invalidStep,
  workAccidentChanged,
  workAccidentClosed,
  workAccidentDatabaseError,
} from './errors';

export type CaseDocumentScope = {
  db: DataClient;
  files: FileStore;
  actor: Actor;
  accident: CaseDetailRow;
};

export async function assertCaseDocumentsWritable(db: DataClient, accident: CaseDetailRow) {
  await requireWritableClient(db, accident.client_id, { lead: 'refused' });
  if (accident.ending !== 'none') throw workAccidentClosed();
}

export async function withCaseDocumentWrite<Result>(
  db: DataClient,
  documentId: string,
  write: () => Promise<Result>
) {
  const token = crypto.randomUUID();
  const args = { p_document_id: documentId, p_token: token };
  const { data, error } = await db.rpc('lock_work_accident_document', args);
  if (error) throw workAccidentDatabaseError(error, 'lock accident document');
  if (!data) throw workAccidentChanged();
  try {
    return await write();
  } finally {
    const unlocked = await db.rpc('unlock_work_accident_document', args);
    if (unlocked.error) console.warn('Accident document write lease could not be released');
  }
}

export type CaseDocumentRow = DocumentRow & {
  work_accident_victim_id: string | null;
  work_accident_statement_id: string | null;
};

const caseDocuments = (db: DataClient, accident: CaseDetailRow) =>
  db
    .from('client_documents')
    .select(`${documentColumns}, work_accident_victim_id, work_accident_statement_id`)
    .eq('client_id', accident.client_id)
    .eq('work_accident_case_id', accident.id);

export async function readCaseDocuments(db: DataClient, accident: CaseDetailRow) {
  const { data, error } = await caseDocuments(db, accident)
    .order('created_at')
    .order('id')
    .returns<CaseDocumentRow[]>();
  if (error) throw workAccidentDatabaseError(error, 'list case documents');
  return data;
}

export async function readCaseDocument(
  db: DataClient,
  accident: CaseDetailRow,
  documentId: string
) {
  const { data, error } = await caseDocuments(db, accident)
    .eq('id', documentId)
    .returns<CaseDocumentRow[]>()
    .maybeSingle();
  if (error) throw workAccidentDatabaseError(error, 'read case document');
  if (!data)
    throw new ApiError('not_found', 'This document does not belong to this accident case.');
  return data;
}

export function presentCaseDocument(
  document: CaseDocumentRow,
  editable: boolean
): WorkAccidentCaseDocument {
  return {
    id: document.id,
    typeKey: workAccidentDocumentTypeKeySchema.parse(document.type_key),
    title: document.title,
    victimId: document.work_accident_victim_id,
    statementId: document.work_accident_statement_id,
    editable: editable && document.type_key !== 'accident_dossier',
    revisions: presentRevisions(document),
  };
}

export function selectedIssuedRevisions(documents: CaseDocumentRow[], ids: string[]) {
  const revisions = new Map(
    documents.flatMap((document) =>
      document.document_revisions
        .filter((revision) => revision.status !== 'draft')
        .map((revision) => [revision.id, { document, revision }] as const)
    )
  );
  return [...new Set(ids)].map((id) => {
    const selected = revisions.get(id);
    if (!selected) throw documentRevisionUnavailable();
    return selected;
  });
}

function coverLetter(
  accident: CaseDetailRow,
  documents: CaseDocumentRow[],
  sending: WorkAccidentCoverLetterSending
): NonNullable<WorkAccidentDocumentContext['letter']> {
  const recorded =
    sending.type === 'recorded'
      ? accident.work_accident_sendings.find((row) => row.id === sending.sendingId)
      : undefined;
  if (sending.type === 'recorded' && !recorded) {
    throw new ApiError('not_found', 'This sending does not belong to this accident case.');
  }
  if (
    sending.type === 'planned' &&
    !toWorkAccident(accident, new Date()).steps.some(
      (step) => step.step === sending.step && (step.victimId ?? null) === (sending.victimId ?? null)
    )
  )
    throw invalidStep();
  const documentIds =
    sending.type === 'planned'
      ? sending.documentRevisionIds
      : recorded!.work_accident_sending_documents.map((row) => row.revision_id);
  const fileIds =
    sending.type === 'planned'
      ? sending.evidenceFileIds
      : recorded!.work_accident_sending_files.map((row) => row.evidence_file_id);
  const evidence = new Map(
    accident.work_accident_evidence_files
      .filter((file) => file.ready_at && !file.deleting_at)
      .map((file) => [file.id, file])
  );
  return {
    number: null,
    date: recorded?.sent_on ?? null,
    recipient: sending.type === 'planned' ? sending.recipient : recorded!.recipient,
    recipientAddress: null,
    attention: null,
    subject: null,
    purpose: null,
    preparedBy: null,
    items: [
      ...selectedIssuedRevisions(documents, documentIds).map(({ document }) => ({
        title: document.title,
        pages: null,
      })),
      ...[...new Set(fileIds)].map((id) => {
        const file = evidence.get(id);
        if (!file) throw evidenceUnavailable();
        return { title: file.original_file_name, pages: null };
      }),
    ],
  };
}

export async function mergeCaseTemplate(
  scope: CaseDocumentScope,
  type: WorkAccidentDocumentTypeKey,
  context: WorkAccidentDocumentContext
) {
  const [template] = await builtInTemplates(scope.db, [type]);
  if (!template)
    throw new ApiError(
      'service_unavailable',
      'The accident document template is unavailable.',
      undefined,
      'template_missing'
    );
  const merged = merge(
    await scope.files.readTemplate(template.storagePath),
    buildWorkAccidentDocumentData(context),
    type,
    { printing: printedNames }
  );
  return { ...merged, title: template.title, templateVersionId: template.versionId };
}

type GeneratedCaseRevision = {
  title: string;
  bytes: Uint8Array;
  snapshot: Json;
  templateVersionId?: string;
  format?: 'pdf';
};

type CaseDocumentOwner = { victimId?: string | null; statementId?: string | null };

export async function saveGeneratedCaseRevision(
  scope: CaseDocumentScope,
  type: WorkAccidentDocumentTypeKey,
  owner: CaseDocumentOwner,
  generated: GeneratedCaseRevision
) {
  const { db, files, accident, actor } = scope;
  const { victimId = null, statementId = null } = owner;
  const current = await findWorkAccident(db, accident.client_id, accident.id);
  if (current.ending !== 'none') throw workAccidentClosed();
  if (current.updated_at !== accident.updated_at) throw workAccidentChanged();
  const documents = await readCaseDocuments(db, accident);
  let document = documents.find(
    (row) =>
      row.type_key === type &&
      row.work_accident_victim_id === victimId &&
      row.work_accident_statement_id === statementId
  );
  if (!document) {
    const { data, error } = await db
      .from('client_documents')
      .insert({
        organization_id: actor.organizationId,
        client_id: accident.client_id,
        work_accident_case_id: accident.id,
        work_accident_victim_id: victimId,
        work_accident_statement_id: statementId,
        document_group: 'other',
        type_key: type,
        title: generated.title,
        created_by: actor.createdBy,
      })
      .select('id')
      .single();
    if (error) {
      if (error.code === '23505') throw workAccidentChanged();
      throw workAccidentDatabaseError(error, 'reserve case document');
    }
    document = await readCaseDocument(db, accident, data.id);
  }

  const documentId = document.id;
  return withCaseDocumentWrite(db, documentId, async () => {
    const fields = {
      template_version_id: generated.templateVersionId ?? null,
      data_snapshot: generated.snapshot,
    };
    const latest = await readCaseDocument(db, accident, documentId);
    const draft = draftOf(latest);
    let revisionId: string;
    if (draft) {
      const path = draft.docx_path ?? draft.pdf_path;
      if (!path) throw new ApiError('internal_error', 'The case draft has no source path.');
      await files.writeDocument(path, generated.bytes, { replace: true });
      const { data, error } = await db
        .from('document_revisions')
        .update({ ...fields, edited_at: null, edited_by: null })
        .eq('id', draft.id)
        .eq('status', 'draft')
        .select('id')
        .maybeSingle();
      if (error) throw workAccidentDatabaseError(error, 'refresh case document draft');
      if (!data) throw workAccidentChanged();
      revisionId = draft.id;
    } else {
      revisionId = await addRevision(
        db,
        files,
        actor,
        { documentId, clientId: accident.client_id, revision: nextRevision(latest) },
        fields,
        generated.bytes,
        generated.format
      );
    }
    return {
      document: await readCaseDocument(db, accident, documentId),
      revisionId,
      bytes: generated.bytes,
    };
  });
}

export async function generateCaseDocument(
  scope: CaseDocumentScope,
  type: Exclude<
    WorkAccidentDocumentTypeKey,
    'accident_dossier' | 'work_accident_fiam' | 'work_accident_fiam_annex'
  >,
  options: CaseDocumentOwner & {
    sending?: WorkAccidentCoverLetterSending;
    dossier?: WorkAccidentDocumentContext['dossier'];
    statementFacts?: WorkAccidentDocumentContext['statement'];
  } = {}
) {
  const { db, accident } = scope;
  await assertCaseDocumentsWritable(db, accident);
  if (
    type === 'accident_investigation_report' &&
    (accident.route_override ?? accident.suggested_route) !== 'commission'
  ) {
    throw invalidStep();
  }
  if (type === 'accident_cover_letter' && !options.sending) {
    throw new ApiError('validation_error', 'Choose the case sending for this cover letter.');
  }
  const isStatement = type === 'accident_statement' || type === 'accident_statement_copy';
  let statement: Statement | undefined;
  if (isStatement) {
    statement = (await readAccidentStatements(db, accident)).find(
      (each) => each.id === options.statementId
    );
    if (
      !statement ||
      statement.state === 'voided' ||
      (options.victimId && options.victimId !== statement.victim_id)
    ) {
      throw new ApiError('not_found', 'This statement is unavailable in this accident case.');
    }
  } else if (options.statementId || options.victimId) {
    throw new ApiError('validation_error', 'This document belongs to the case as a whole.');
  }
  const warnings: WorkAccidentDocumentWarning[] = [];
  const context = await loadWorkAccidentDocumentContext(db, accident, statement, warnings);
  if (options.statementFacts) context.statement = options.statementFacts;
  if (options.dossier) context.dossier = options.dossier;
  if (options.sending)
    context.letter = coverLetter(accident, await readCaseDocuments(db, accident), options.sending);
  const generated = await mergeCaseTemplate(scope, type, context);
  const saved = await saveGeneratedCaseRevision(
    scope,
    type,
    {
      victimId: statement?.victim_id,
      statementId: statement?.id,
    },
    {
      ...generated,
      snapshot: generated.snapshot as Json,
    }
  );
  return { ...saved, warnings };
}
