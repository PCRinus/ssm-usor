import { createRoute, z } from '@hono/zod-openapi';
import {
  documentDownloadResponseSchema,
  generateWorkAccidentDocumentRequestSchema,
  generateWorkAccidentDocumentTypeSchema,
  issueWorkAccidentDocumentRequestSchema,
  workAccidentCaseDocumentResponseSchema,
  workAccidentCaseDocumentsResponseSchema,
} from '@ssm-usor/contracts';
import { bodyLimit } from 'hono/body-limit';

import { allowWhileReadOnly } from '../../lib/access';
import { requireAuth } from '../../lib/auth';
import { maxDocxBytes } from '../../lib/docx';
import { ApiError } from '../../lib/errors';
import { requireMembership } from '../../lib/membership';
import { bearerSecurity, clientParams, errorContent, membershipErrors } from '../../lib/openapi';

export const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const limitWord = bodyLimit({
  maxSize: maxDocxBytes,
  onError: () => {
    throw new ApiError('validation_error', 'The file is larger than 15 MB.');
  },
});
const base = '/clients/{clientId}/work-accidents/{caseId}/documents';
const revision = `${base}/{documentId}/revisions/{revisionId}` as const;
const caseParams = clientParams.extend({ caseId: z.uuid() });
const revisionParams = caseParams.extend({ documentId: z.uuid(), revisionId: z.uuid() });
const standard = { security: bearerSecurity, middleware: [requireAuth, requireMembership] };
const errors = {
  ...membershipErrors,
  400: { description: 'Invalid case document request', content: errorContent },
  404: { description: 'The case, document or revision does not exist', content: errorContent },
  409: { description: 'The case or document state prevents the action', content: errorContent },
};
const json = <Schema extends z.ZodType>(schema: Schema) => ({ 'application/json': { schema } });
const documentResponse = {
  description: 'The case document and its revisions',
  content: json(
    workAccidentCaseDocumentResponseSchema.meta({ id: 'WorkAccidentCaseDocumentResponse' })
  ),
};
const binary = z.string().openapi({ type: 'string', format: 'binary' });
const word = { [docxType]: { schema: binary } };

export const listWorkAccidentDocumentsRoute = createRoute({
  ...standard,
  method: 'get',
  path: base,
  operationId: 'listWorkAccidentDocuments',
  summary: 'List the case documents and their revisions',
  request: { params: caseParams },
  responses: {
    ...errors,
    200: {
      description: 'Documents of the accident case',
      content: json(
        workAccidentCaseDocumentsResponseSchema.meta({ id: 'WorkAccidentCaseDocumentsResponse' })
      ),
    },
  },
});

export const generateWorkAccidentDocumentRoute = createRoute({
  ...standard,
  method: 'post',
  path: `${base}/{typeKey}/generate`,
  operationId: 'generateWorkAccidentDocument',
  summary: 'Generate or regenerate a case document or the numbered dossier',
  request: {
    params: caseParams.extend({ typeKey: generateWorkAccidentDocumentTypeSchema }),
    body: {
      required: true,
      content: json(
        generateWorkAccidentDocumentRequestSchema.meta({
          id: 'GenerateWorkAccidentDocumentRequest',
        })
      ),
    },
  },
  responses: { ...errors, 200: documentResponse },
});

export const getWorkAccidentDocumentWordRoute = createRoute({
  ...standard,
  method: 'get',
  path: `${revision}/word`,
  operationId: 'getWorkAccidentDocumentWord',
  summary: 'Read the Word revision in the document editor',
  request: { params: revisionParams },
  responses: { ...errors, 200: { description: 'The DOCX file', content: word } },
});

export const saveWorkAccidentDocumentWordRoute = createRoute({
  ...standard,
  middleware: [...standard.middleware, limitWord] as const,
  method: 'put',
  path: `${revision}/word`,
  operationId: 'saveWorkAccidentDocumentWord',
  summary: 'Save the case draft from the document editor',
  request: { params: revisionParams, body: { required: true, content: word } },
  responses: { ...errors, 200: documentResponse },
});

export const printWorkAccidentDocumentRoute = createRoute({
  ...standard,
  middleware: [requireAuth, allowWhileReadOnly, requireMembership, limitWord] as const,
  method: 'post',
  path: `${revision}/print`,
  operationId: 'printWorkAccidentDocument',
  summary: 'Print the Word document as it appears in the editor',
  request: { params: revisionParams, body: { required: true, content: word } },
  responses: {
    ...errors,
    200: { description: 'The PDF file', content: { 'application/pdf': { schema: binary } } },
  },
});

export const downloadWorkAccidentDocumentRoute = createRoute({
  ...standard,
  method: 'get',
  path: `${revision}/download`,
  operationId: 'downloadWorkAccidentDocument',
  summary: 'Get a short-lived URL for the DOCX or PDF revision',
  request: {
    params: revisionParams,
    query: z.object({ format: z.enum(['docx', 'pdf']).default('docx') }),
  },
  responses: {
    ...errors,
    200: {
      description: 'The revision download link',
      content: json(documentDownloadResponseSchema),
    },
  },
});

export const issueWorkAccidentDocumentRoute = createRoute({
  ...standard,
  method: 'post',
  path: `${revision}/issue`,
  operationId: 'issueWorkAccidentDocument',
  summary: 'Issue the case draft and retain the earlier issued revision',
  request: {
    params: revisionParams,
    body: { required: false, content: json(issueWorkAccidentDocumentRequestSchema) },
  },
  responses: { ...errors, 200: documentResponse },
});

export const discardWorkAccidentDocumentDraftRoute = createRoute({
  ...standard,
  method: 'delete',
  path: revision,
  operationId: 'discardWorkAccidentDocumentDraft',
  summary: 'Discard a case document draft',
  request: { params: revisionParams },
  responses: { ...errors, 204: { description: 'The draft was discarded' } },
});

export const startWorkAccidentDocumentDraftRoute = createRoute({
  ...standard,
  method: 'post',
  path: `${revision}/draft`,
  operationId: 'startWorkAccidentDocumentDraft',
  summary: 'Start a draft from the issued case document revision',
  request: { params: revisionParams },
  responses: { ...errors, 200: documentResponse },
});
