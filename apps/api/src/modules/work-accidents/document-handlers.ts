import type { RouteHandler } from '@hono/zod-openapi';
import type { Context } from 'hono';

import { contentDisposition } from '../../lib/content-disposition';
import { createDataClient } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { createAdminFileStore } from '../../lib/files';
import { createPdfConverter, requirePdfConverter } from '../../lib/pdf';
import { requireClient } from '../clients/lookup';
import { documentDownloadLink, documentWordFile, printDocument } from '../documents/downloads';
import { revisionFiles } from '../documents/publication';
import {
  deleteDraft,
  issueDocument,
  saveDraftFile,
  startDraftFromIssued,
} from '../documents/revisions';
import { findWorkAccident } from './cases';
import {
  type discardWorkAccidentDocumentDraftRoute,
  docxType,
  type downloadWorkAccidentDocumentRoute,
  type generateWorkAccidentDocumentRoute,
  type getWorkAccidentDocumentWordRoute,
  type issueWorkAccidentDocumentRoute,
  type listWorkAccidentDocumentsRoute,
  type printWorkAccidentDocumentRoute,
  type saveWorkAccidentDocumentWordRoute,
  type startWorkAccidentDocumentDraftRoute,
} from './document-routes';
import {
  assertCaseDocumentsWritable,
  type CaseDocumentScope,
  coverLetterDraftVersion,
  generateCaseDocument,
  presentCaseDocument,
  readCaseDocument,
} from './documents';
import {
  caseHasDossier,
  generateNumberedDossier,
  inspectDossierIndex,
  loadDossierEntries,
  saveDossierEvidenceSections,
  unnumberedDossierIndex,
} from './dossier';
import { invalidStep, workAccidentChanged } from './errors';
import { fiamGapsOf, generateFiamDocument } from './fiam';

const historicalRead = (c: Context<ApiEnv>) => (path: string, limit?: number) =>
  createAdminFileStore(c).readDocument(path, limit);

async function caseScope(
  c: Context<ApiEnv>,
  ids: { clientId: string; caseId: string }
): Promise<CaseDocumentScope> {
  const db = createDataClient(c);
  return {
    db,
    files: revisionFiles(c),
    actor: {
      userId: c.get('membership').userId,
      organizationId: c.get('membership').organizationId,
      createdBy: c.get('user').id,
    },
    accident: await findWorkAccident(db, ids.clientId, ids.caseId),
  };
}

async function caseRevision(
  c: Context<ApiEnv>,
  ids: { clientId: string; caseId: string; documentId: string; revisionId: string }
) {
  const scope = await caseScope(c, ids);
  const document = await readCaseDocument(scope.db, scope.accident, ids.documentId);
  const revision = document.document_revisions.find((row) => row.id === ids.revisionId);
  if (!revision)
    throw new ApiError('not_found', 'This revision does not belong to this accident document.');
  return { ...scope, document, revision };
}

export const listWorkAccidentDocuments: RouteHandler<
  typeof listWorkAccidentDocumentsRoute,
  ApiEnv
> = async (c) => {
  const scope = await caseScope(c, c.req.valid('param'));
  const { db, accident } = scope;
  const [client, { documents, missingItems, dossierItems }] = await Promise.all([
    requireClient(db, accident.client_id),
    loadDossierEntries(scope, historicalRead(c)),
  ]);
  return c.json(
    {
      missingDossierItems: missingItems,
      dossierItems,
      dossierIndex: await inspectDossierIndex(scope, documents),
      documents: documents.map((document) =>
        presentCaseDocument(document, !client.archived_at && accident.ending === 'none')
      ),
    },
    200
  );
};

export const generateWorkAccidentDocument: RouteHandler<
  typeof generateWorkAccidentDocumentRoute,
  ApiEnv
> = async (c) => {
  const params = c.req.valid('param');
  const request = c.req.valid('json');
  let scope = await caseScope(c, params);
  await assertCaseDocumentsWritable(scope.db, scope.accident);
  const { typeKey } = params;
  if (typeKey === 'accident_dossier') {
    const { document, missingItems, warnings } = await generateNumberedDossier(
      scope,
      requirePdfConverter(c),
      historicalRead(c),
      request.dossierEvidence
    );
    return c.json(
      {
        document: presentCaseDocument(document, false),
        missingDossierItems: missingItems,
        warnings,
      },
      200
    );
  }
  if (typeKey === 'accident_dossier_index') {
    if (!caseHasDossier(scope.accident)) throw invalidStep();
    scope = await saveDossierEvidenceSections(scope, request.dossierEvidence);
    const { documents, entries, missingItems } = await loadDossierEntries(
      scope,
      historicalRead(c),
      request.dossierEvidence
    );
    const { document, warnings } = await generateCaseDocument(scope, typeKey, {
      dossier: unnumberedDossierIndex(entries, documents),
    });
    return c.json(
      {
        document: presentCaseDocument(document, true),
        missingDossierItems: missingItems,
        warnings,
      },
      200
    );
  }
  if (typeKey === 'work_accident_fiam' || typeKey === 'work_accident_fiam_annex') {
    const { document } = await generateFiamDocument(scope, typeKey, request.victimId);
    return c.json({ document: presentCaseDocument(document, true) }, 200);
  }
  if (request.victimId) {
    throw new ApiError('validation_error', 'This document belongs to the case as a whole.');
  }
  const { document, warnings } = await generateCaseDocument(scope, typeKey, {
    sending: request.sending,
  });
  return c.json({ document: presentCaseDocument(document, true), warnings }, 200);
};

export const getWorkAccidentDocumentWord: RouteHandler<
  typeof getWorkAccidentDocumentWordRoute,
  ApiEnv
> = async (c) => {
  const { documentId, revisionId } = c.req.valid('param');
  const { db, files, revision } = await caseRevision(c, c.req.valid('param'));
  if (!revision.docx_path) throw new ApiError('not_found', 'This revision has no Word file.');
  const file = await documentWordFile(db, files, documentId, revisionId);
  return c.body(new Uint8Array(file.bytes), 200, {
    'Content-Type': docxType,
    'Content-Disposition': contentDisposition('attachment', file.fileName),
  });
};

export const saveWorkAccidentDocumentWord: RouteHandler<
  typeof saveWorkAccidentDocumentWordRoute,
  ApiEnv
> = async (c) => {
  const { db, files, actor, accident, document, revision } = await caseRevision(
    c,
    c.req.valid('param')
  );
  await assertCaseDocumentsWritable(db, accident);
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  await saveDraftFile(db, files, actor, document.id, bytes, { document, revision });
  return c.json(
    { document: presentCaseDocument(await readCaseDocument(db, accident, document.id), true) },
    200
  );
};

export const printWorkAccidentDocument: RouteHandler<
  typeof printWorkAccidentDocumentRoute,
  ApiEnv
> = async (c) => {
  const { db, document, revision } = await caseRevision(c, c.req.valid('param'));
  if (!revision.docx_path) throw new ApiError('not_found', 'This revision has no Word file.');
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  const pdf = await printDocument(db, requirePdfConverter(c), document.id, bytes);
  return c.body(new Uint8Array(pdf), 200, { 'Content-Type': 'application/pdf' });
};

export const downloadWorkAccidentDocument: RouteHandler<
  typeof downloadWorkAccidentDocumentRoute,
  ApiEnv
> = async (c) => {
  const { db, files, document, revision } = await caseRevision(c, c.req.valid('param'));
  const { format } = c.req.valid('query');
  return c.json(await documentDownloadLink(db, files, document.id, revision.id, format), 200);
};

export const issueWorkAccidentDocument: RouteHandler<
  typeof issueWorkAccidentDocumentRoute,
  ApiEnv
> = async (c) => {
  const { db, files, actor, accident, document, revision } = await caseRevision(
    c,
    c.req.valid('param')
  );
  await assertCaseDocumentsWritable(db, accident);
  const input = c.req.valid('json') ?? {};
  if (
    !input.acceptUnfilled &&
    (document.type_key === 'work_accident_fiam' ||
      document.type_key === 'work_accident_fiam_annex') &&
    revision.status === 'draft' &&
    !revision.edited_at &&
    fiamGapsOf(revision.data_snapshot).length
  ) {
    throw ApiError.conflict(
      'unfilled_text',
      'The form still has blank fields. Fill them in, or issue it as it is with acceptUnfilled.'
    );
  }
  if (
    input.coverLetterDraftVersion &&
    coverLetterDraftVersion(document) !== input.coverLetterDraftVersion
  ) {
    throw workAccidentChanged();
  }
  await issueDocument(db, files, actor, document.id, input, createPdfConverter(c), {
    document,
    revision,
  });
  return c.json(
    { document: presentCaseDocument(await readCaseDocument(db, accident, document.id), true) },
    200
  );
};

export const discardWorkAccidentDocumentDraft: RouteHandler<
  typeof discardWorkAccidentDocumentDraftRoute,
  ApiEnv
> = async (c) => {
  const { db, files, actor, accident, document, revision } = await caseRevision(
    c,
    c.req.valid('param')
  );
  await assertCaseDocumentsWritable(db, accident);
  await deleteDraft(db, files, actor, document.id, { document, revision });
  return c.body(null, 204);
};

export const startWorkAccidentDocumentDraft: RouteHandler<
  typeof startWorkAccidentDocumentDraftRoute,
  ApiEnv
> = async (c) => {
  const { db, files, actor, accident, document, revision } = await caseRevision(
    c,
    c.req.valid('param')
  );
  await assertCaseDocumentsWritable(db, accident);
  await startDraftFromIssued(db, files, actor, document.id, { document, revision });
  return c.json(
    { document: presentCaseDocument(await readCaseDocument(db, accident, document.id), true) },
    200
  );
};
