import type { RouteHandler } from '@hono/zod-openapi';
import type { Context } from 'hono';

import { contentDisposition } from '../../lib/content-disposition';
import { createDataClient } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { createAdminFileStore, createFileStore } from '../../lib/files';
import { createPdfConverter, requirePdfConverter } from '../../lib/pdf';
import { requireClient } from '../clients/lookup';
import { documentDownloadLink, documentWordFile, printDocument } from '../documents/downloads';
import { issueDocument, saveDraftFile } from '../documents/revisions';
import { findWorkAccident } from './cases';
import {
  docxType,
  type downloadWorkAccidentDocumentRoute,
  type generateWorkAccidentDocumentRoute,
  type getWorkAccidentDocumentWordRoute,
  type issueWorkAccidentDocumentRoute,
  type listWorkAccidentDocumentsRoute,
  type printWorkAccidentDocumentRoute,
  type saveWorkAccidentDocumentWordRoute,
} from './document-routes';
import {
  assertCaseDocumentsWritable,
  type CaseDocumentScope,
  generateCaseDocument,
  presentCaseDocument,
  readCaseDocument,
  readCaseDocuments,
  withCaseDocumentWrite,
} from './documents';
import { generateNumberedDossier, loadDossierEntries, unnumberedDossierIndex } from './dossier';

async function caseScope(
  c: Context<ApiEnv>,
  ids: { clientId: string; caseId: string }
): Promise<CaseDocumentScope> {
  const db = createDataClient(c);
  return {
    db,
    files: createFileStore(c),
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
  const { db, accident } = await caseScope(c, c.req.valid('param'));
  const [client, documents] = await Promise.all([
    requireClient(db, accident.client_id),
    readCaseDocuments(db, accident),
  ]);
  return c.json(
    {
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
  const scope = await caseScope(c, params);
  await assertCaseDocumentsWritable(scope.db, scope.accident);
  const { typeKey } = params;
  const historicalRead = (path: string, limit?: number) =>
    createAdminFileStore(c).readDocument(path, limit);
  if (typeKey === 'accident_dossier') {
    const { document } = await generateNumberedDossier(
      scope,
      requirePdfConverter(c),
      historicalRead,
      request.dossierEvidence
    );
    return c.json({ document: presentCaseDocument(document, false) }, 200);
  }
  const dossier =
    typeKey === 'accident_dossier_index'
      ? unnumberedDossierIndex(
          await loadDossierEntries(scope, historicalRead, request.dossierEvidence)
        )
      : undefined;
  const { document } = await generateCaseDocument(scope, typeKey, {
    sending: request.sending,
    dossier,
  });
  return c.json({ document: presentCaseDocument(document, true) }, 200);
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
  await withCaseDocumentWrite(db, document.id, () =>
    saveDraftFile(db, files, actor, document.id, bytes, revision.id)
  );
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
  await withCaseDocumentWrite(db, document.id, () =>
    issueDocument(db, files, actor, document.id, input, createPdfConverter(c), revision.id)
  );
  return c.json(
    { document: presentCaseDocument(await readCaseDocument(db, accident, document.id), true) },
    200
  );
};
