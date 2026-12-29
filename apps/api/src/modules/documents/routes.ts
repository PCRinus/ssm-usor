import { createRoute, z } from '@hono/zod-openapi';
import {
  clientDocumentJobResponseSchema,
  clientDocumentListResponseSchema,
  clientDocumentResponseSchema,
  currentClientDocumentJobResponseSchema,
  documentArchiveQuerySchema,
  documentDownloadQuerySchema,
  documentDownloadResponseSchema,
  documentReadinessResponseSchema,
  documentsBehindResponseSchema,
  documentsBehindSummarySchema,
  documentSetQuerySchema,
  generateDocumentsRequestSchema,
  generateDocumentsResponseSchema,
  issueDocumentRequestSchema,
  regenerateDocumentRequestSchema,
  regenerationJobResponseSchema,
  setRegenerationResponseSchema,
  startClientDocumentJobRequestSchema,
  startRegenerationRequestSchema,
  startSetRegenerationRequestSchema,
} from '@ssm-usor/contracts';
import { bodyLimit } from 'hono/body-limit';

import { allowWhileReadOnly } from '../../lib/access';
import { requireAuth } from '../../lib/auth';
import { maxDocxBytes } from '../../lib/docx';
import { ApiError } from '../../lib/errors';
import { requireMembership } from '../../lib/membership';
import {
  bearerSecurity,
  clientNotFoundResponse,
  clientParams,
  errorContent,
  membershipErrors,
} from '../../lib/openapi';

const documentParams = z.object({ documentId: z.uuid() });
const revisionParams = z.object({ documentId: z.uuid(), revisionId: z.uuid() });
const jobParams = z.object({ jobId: z.uuid() });

const documentWithinLimit = bodyLimit({
  maxSize: maxDocxBytes,
  onError: () => {
    throw new ApiError('validation_error', 'The file is larger than 15 MB.');
  },
});

export const getDocumentReadinessRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/documents/readiness',
  operationId: 'getDocumentReadiness',
  summary: "Whether one of a client's documentation sets can be generated, and what is missing",
  description:
    "Documents never leave a data field blank, so generating is refused until the list is empty. `set` picks the documentation set, the occupational safety one when left out; each set asks only what its own documents print, so one set's gaps never block the other. The specialist is the caller: their name and professional title come from their profile.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientParams, query: documentSetQuerySchema },
  responses: {
    200: {
      description: 'What is missing, by where it is filled in',
      content: {
        'application/json': {
          schema: documentReadinessResponseSchema.meta({ id: 'DocumentReadinessResponse' }),
        },
      },
    },
    400: { description: 'Invalid path', content: errorContent },
    404: clientNotFoundResponse,
    ...membershipErrors,
  },
});

export const listClientDocumentsRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/documents',
  operationId: 'listClientDocuments',
  summary:
    "List the documents of one of a client's documentation sets, with their current draft and issued revisions",
  description:
    'The documents of the set named by `set`, the occupational safety one when left out, in its order. `dataChanged` on a draft says that the stored facts would now print differently from what it was generated from. `editable` is false for documents 13 and 14, which are only regenerated: they take no edit in the app and no draft started from their issued revision.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientParams, query: documentSetQuerySchema },
  responses: {
    200: {
      description: 'The documents',
      content: {
        'application/json': {
          schema: clientDocumentListResponseSchema.meta({ id: 'ClientDocumentListResponse' }),
        },
      },
    },
    400: { description: 'Invalid path', content: errorContent },
    404: clientNotFoundResponse,
    ...membershipErrors,
  },
});

export const generateClientDocumentsRoute = createRoute({
  method: 'post',
  path: '/clients/{clientId}/documents/generate',
  operationId: 'generateClientDocuments',
  summary: "Generate the documents one of a client's documentation sets does not have yet",
  description:
    "Every built-in document type of the set named by `set` (the occupational safety one when left out) that the client lacks is merged from its template and stored as revision 1, in draft. Documents that exist are left as they are and listed under `skipped`; the other set is never touched. Refused with the reason `missing_document_data` while the set's readiness list is not empty, which `missing` repeats. `firstDecisionNumber` numbers the decisions of a set in which none has a revision, and is ignored once one has, so a decision made later follows the numbering of the others: left out for a first decision, the occupational safety set starts from 1, and the fire-safety set is refused with `validation_error`; each fire-safety decision prints the first number plus its place in the binder minus one. `period` is the half-year the set's dated types report on (ADR 020), written as the year followed by the half (20261 for January to June 2026, 20262 for July to December), the current half-year in Romania when left out: a dated type is generated once per period, so another half-year makes another document of it beside the earlier ones, merged after the rest of the run so that it reads the set as the run leaves it.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: {
    params: clientParams,
    query: documentSetQuerySchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: generateDocumentsRequestSchema.meta({ id: 'GenerateDocumentsRequest' }),
        },
      },
    },
  },
  responses: {
    201: {
      description: 'The documents that were created',
      content: {
        'application/json': {
          schema: generateDocumentsResponseSchema.meta({ id: 'GenerateDocumentsResponse' }),
        },
      },
    },
    400: { description: 'Invalid path or body', content: errorContent },
    404: clientNotFoundResponse,
    409: {
      description: 'Data is missing, or the client is archived (reason `client_archived`)',
      content: errorContent,
    },
    ...membershipErrors,
  },
});

export const getDocumentDownloadRoute = createRoute({
  method: 'get',
  path: '/documents/{documentId}/revisions/{revisionId}/download',
  operationId: 'getDocumentDownload',
  summary: "Get a short-lived link to a revision's Word file, or to its PDF",
  description:
    '`format=pdf` links to the PDF made when the revision was issued. A draft has none, and neither has a revision issued where no converter was configured: `404`.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: revisionParams, query: documentDownloadQuerySchema },
  responses: {
    200: {
      description: 'The link',
      content: {
        'application/json': {
          schema: documentDownloadResponseSchema.meta({ id: 'DocumentDownloadResponse' }),
        },
      },
    },
    400: { description: 'Invalid path or format', content: errorContent },
    404: {
      description: 'The revision does not exist in the organization, or has no PDF',
      content: errorContent,
    },
    ...membershipErrors,
  },
});

const docxContent = {
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
    schema: z.string().openapi({ type: 'string', format: 'binary' }),
  },
};

export const getDocumentWordRoute = createRoute({
  method: 'get',
  path: '/documents/{documentId}/revisions/{revisionId}/word',
  operationId: 'getDocumentWord',
  summary: "Download a revision's Word file with its annexes",
  description:
    "The revision's Word file, followed for either set's own instructions by each annexed instruction module as a section of its own, rendered from the version the revision annexed (ADR 034), as the PDF holds them. The draft the editor opens stays the common part alone. `409` with the reason `annex_not_in_library` when an annexed version no longer exists: the draft is generated again.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: revisionParams },
  responses: {
    200: { description: 'The Word file, named in `Content-Disposition`', content: docxContent },
    400: { description: 'Invalid path', content: errorContent },
    404: {
      description: 'The revision does not exist in the organization',
      content: errorContent,
    },
    409: { description: 'An annexed version no longer exists', content: errorContent },
    ...membershipErrors,
  },
});

export const getDocumentAnnexRoute = createRoute({
  method: 'get',
  path: '/documents/{documentId}/revisions/{revisionId}/annexes/{number}',
  operationId: 'getDocumentAnnex',
  summary: 'Download one annex of a revision as a Word file',
  description:
    "The annex numbered `number` of either set's own instructions, as the binder prints it: its title page and its text under the header of the client's own instructions, rendered from the version the revision annexed.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: {
    params: revisionParams.extend({ number: z.coerce.number().int().min(1) }),
  },
  responses: {
    200: { description: 'The Word file, named in `Content-Disposition`', content: docxContent },
    400: { description: 'Invalid path', content: errorContent },
    404: {
      description: 'The revision does not exist in the organization, or has no such annex',
      content: errorContent,
    },
    409: { description: 'The annexed version no longer exists', content: errorContent },
    ...membershipErrors,
  },
});

export const getDocumentArchiveRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/documents/archive',
  operationId: 'getDocumentArchive',
  summary: "Download one of a client's documentation sets as a zip archive",
  description:
    "Every document of the set named by `set`, numbered in the set's order. `format=docx` takes each document's issued Word file, or its draft while nothing is issued, the own instructions with their annexes appended as sections of their own. `format=pdf` takes the PDFs made at issuing, which hold the annexes, and leaves out documents that have none. The SU PDF archive also includes saved evacuation plans, even when no document has been issued. `409` with the reason `nothing_to_archive` when no document qualifies.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientParams, query: documentArchiveQuerySchema },
  responses: {
    200: {
      description: 'The archive, named in `Content-Disposition`',
      content: {
        'application/zip': { schema: z.string().openapi({ type: 'string', format: 'binary' }) },
      },
    },
    400: { description: 'Invalid path, set or format', content: errorContent },
    404: clientNotFoundResponse,
    409: { description: 'No document has a file in this format', content: errorContent },
    ...membershipErrors,
  },
});

const documentContent = {
  'application/json': {
    schema: clientDocumentResponseSchema.meta({ id: 'ClientDocumentResponse' }),
  },
};
const noSuchDocument = {
  description: 'The document does not exist in the organization',
  content: errorContent,
};

export const regenerateDocumentRoute = createRoute({
  method: 'post',
  path: '/documents/{documentId}/regenerate',
  operationId: 'regenerateDocument',
  summary: 'Merge one document again from the stored facts',
  description:
    'A draft is overwritten, hand edits included. An issued document gets a new draft revision and stays in force until that one is issued. A decision keeps its number. Refused with the reason `missing_document_data`, the codes listed under `missing`, only for missing data its template prints: what the rest of the set lacks does not stop it.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: {
    params: documentParams,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: regenerateDocumentRequestSchema.meta({ id: 'RegenerateDocumentRequest' }),
        },
      },
    },
  },
  responses: {
    200: { description: 'The document with its new draft', content: documentContent },
    400: { description: 'Invalid path or body', content: errorContent },
    404: noSuchDocument,
    409: {
      description:
        'Data is missing, the client is archived (reason `client_archived`), or the type has no template',
      content: errorContent,
    },
    ...membershipErrors,
  },
});

export const issueDocumentRoute = createRoute({
  method: 'post',
  path: '/documents/{documentId}/issue',
  operationId: 'issueDocument',
  summary: 'Issue the draft of a document',
  description:
    'Locks the draft with the hash of its file and supersedes the revision issued before, which stays downloadable. An issued revision never changes; a correction is a new draft. Where a converter is configured, the PDF of the file is made and stored first, and issuing locks both. A draft whose file still reads "DE COMPLETAT" is refused with the reason `unfilled_text` unless `acceptUnfilled` is set.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: {
    params: documentParams,
    body: {
      // Optional, so issuing without a body keeps working.
      required: false,
      content: {
        'application/json': {
          schema: issueDocumentRequestSchema.meta({ id: 'IssueDocumentRequest' }),
        },
      },
    },
  },
  responses: {
    200: { description: 'The document with its issued revision', content: documentContent },
    400: { description: 'Invalid path or body', content: errorContent },
    404: noSuchDocument,
    409: {
      description: 'The document has no draft, or its file still has text to fill in',
      content: errorContent,
    },
    ...membershipErrors,
    // After the shared 503, which it replaces for this route.
    503: {
      description:
        'Supabase is unavailable, or the PDF could not be made (reason `pdf_unavailable`); nothing was issued',
      content: errorContent,
    },
  },
});

export const startDocumentDraftRoute = createRoute({
  method: 'post',
  path: '/documents/{documentId}/draft',
  operationId: 'startDocumentDraft',
  summary: 'Start a draft from the issued revision of a document',
  description:
    'The new draft is a copy of the issued file, hand edits included, and the issued revision stays in force until the draft is issued. Regenerating is the way to a draft from the template and the facts of today.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: documentParams },
  responses: {
    200: { description: 'The document with its new draft', content: documentContent },
    400: { description: 'Invalid path', content: errorContent },
    404: noSuchDocument,
    409: {
      description:
        'The document already has a draft (`draft_exists`), has nothing issued, its client is archived (reason `client_archived`), or it is built from the data alone and only regenerated (reason `document_not_editable`, documents 13 and 14)',
      content: errorContent,
    },
    ...membershipErrors,
  },
});

export const deleteDocumentDraftRoute = createRoute({
  method: 'delete',
  path: '/documents/{documentId}/draft',
  operationId: 'deleteDocumentDraft',
  summary: 'Delete the draft of a document, with its file',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: documentParams },
  responses: {
    204: { description: 'The draft is gone; issued revisions are untouched' },
    400: { description: 'Invalid path', content: errorContent },
    404: noSuchDocument,
    409: { description: 'The document has no draft', content: errorContent },
    ...membershipErrors,
  },
});

export const saveDocumentDraftFileRoute = createRoute({
  method: 'put',
  path: '/documents/{documentId}/draft/file',
  operationId: 'saveDocumentDraftFile',
  summary: "Replace the Word file of a document's draft",
  description:
    'Takes the bytes of a `.docx`, as the in-app editor saves them, up to 15 MB. The draft is marked as edited. An issued revision has no file that can be written.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership, documentWithinLimit] as const,
  request: {
    params: documentParams,
    body: {
      required: true,
      content: {
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
          schema: z.string().openapi({ type: 'string', format: 'binary' }),
        },
      },
    },
  },
  responses: {
    200: { description: 'The document with its edited draft', content: documentContent },
    400: { description: 'Invalid path, or not a Word document', content: errorContent },
    404: noSuchDocument,
    409: {
      description:
        'The document has no draft, or it is built from the data alone and only regenerated (reason `document_not_editable`, documents 13 and 14)',
      content: errorContent,
    },
    ...membershipErrors,
  },
});

export const printDocumentRoute = createRoute({
  method: 'post',
  path: '/documents/{documentId}/print',
  operationId: 'printDocument',
  summary: 'Make a PDF of a Word file of the document, to print it',
  description:
    'Takes the bytes of a `.docx`, up to 15 MB, as the editor shows it, unsaved edits included, and answers with its PDF, made by the converter that makes the PDF at issuing. Nothing is stored. The PDF made at issuing is at the download link of the revision.',
  security: bearerSecurity,
  middleware: [requireAuth, allowWhileReadOnly, requireMembership, documentWithinLimit] as const,
  request: {
    params: documentParams,
    body: {
      required: true,
      content: {
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
          schema: z.string().openapi({ type: 'string', format: 'binary' }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'The PDF',
      content: {
        'application/pdf': { schema: z.string().openapi({ type: 'string', format: 'binary' }) },
      },
    },
    400: { description: 'Invalid path, or not a Word document', content: errorContent },
    404: noSuchDocument,
    ...membershipErrors,
    // After the shared 503, which it replaces for this route.
    503: {
      description:
        'Supabase is unavailable, or there is no converter or it failed (reason `pdf_unavailable`)',
      content: errorContent,
    },
  },
});

export const attachDocumentSignedCopyRoute = createRoute({
  method: 'put',
  path: '/documents/{documentId}/signed-copy',
  operationId: 'attachDocumentSignedCopy',
  summary: 'Attach the signed copy of the issued revision, or replace it',
  description:
    "Takes the bytes of a PDF, up to 15 MB: a scan of the signed paper, or the file signed with the signer's own certificate. It is kept beside the issued revision with its hash. The app records that a file was attached, not that it is signed. A revision that is later superseded keeps its copy.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership, documentWithinLimit] as const,
  request: {
    params: documentParams,
    body: {
      required: true,
      content: {
        'application/pdf': { schema: z.string().openapi({ type: 'string', format: 'binary' }) },
      },
    },
  },
  responses: {
    200: {
      description: 'The document, whose issued revision has a signed copy',
      content: documentContent,
    },
    400: { description: 'Invalid path, or not a PDF', content: errorContent },
    404: noSuchDocument,
    409: {
      description:
        'Nothing is issued (`not_issued`), or the client is archived (reason `client_archived`)',
      content: errorContent,
    },
    ...membershipErrors,
  },
});

export const confirmDocumentSignedCopyRoute = createRoute({
  method: 'post',
  path: '/documents/{documentId}/signed-copy/confirm',
  operationId: 'confirmDocumentSignedCopy',
  summary: 'Accept the copy received through the return link as the signed copy',
  description:
    'A copy the client uploaded through the return link is a received copy until an owner opens it and confirms it here; only then is the contract signed and the link closed.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: documentParams },
  responses: {
    200: {
      description: 'The document, whose issued revision has a confirmed signed copy',
      content: documentContent,
    },
    400: { description: 'Invalid path', content: errorContent },
    404: noSuchDocument,
    409: {
      description:
        'There is no received copy (`no_received_copy`), or the client is archived (reason `client_archived`)',
      content: errorContent,
    },
    ...membershipErrors,
  },
});

export const removeDocumentSignedCopyRoute = createRoute({
  method: 'delete',
  path: '/documents/{documentId}/signed-copy',
  operationId: 'removeDocumentSignedCopy',
  summary: 'Remove the signed copy of the issued revision, with its file',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: documentParams },
  responses: {
    204: { description: 'The signed copy is gone; the revision is untouched' },
    400: { description: 'Invalid path', content: errorContent },
    404: noSuchDocument,
    409: {
      description: 'There is no signed copy, or the client is archived (reason `client_archived`)',
      content: errorContent,
    },
    ...membershipErrors,
  },
});

export const listDocumentsBehindRoute = createRoute({
  method: 'get',
  path: '/documents/behind',
  operationId: 'listDocumentsBehind',
  summary:
    "List the organization's documents behind their template or their instructions, by document type",
  description:
    "A document is behind when its newest revision was generated from a template version older than a `legal` or `correction` version of the same template (ADR 017); a `layout` version alone prompts nothing, and an uploaded file is never behind. The own instructions and the training themes of either set are also behind when the library holds a newer version of an instruction module they were built from, or when the client's current positions apply another set of modules than they cite (ADR 012, ADR 014): an issued revision is frozen, so only regenerating brings the change in. Only active clients count, and the service contract, regenerated from its own page, never does. Per type: its set, the template's newest version, every version newer than the oldest one a client's document came from (newest first, each with the legal changes it answers and the act's name, so a client's reason to regenerate is read from the versions newer than its own), the regeneration under way if there is one, and the clients behind, each with the version their newest revision came from, whether that revision is a `draft` or `issued` and the date it carries, whether it is a draft edited by hand, `behindTemplate`, and the `instructionChanges` per module (`module_version` with the date of the library's newest version, `module_added`, `module_removed`). Types with nobody behind are left out.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  responses: {
    200: {
      description: 'The documents behind, by type',
      content: {
        'application/json': {
          schema: documentsBehindResponseSchema.meta({ id: 'DocumentsBehindResponse' }),
        },
      },
    },
    ...membershipErrors,
  },
});

const regenerationJobContent = {
  'application/json': {
    schema: regenerationJobResponseSchema.meta({ id: 'RegenerationJobResponse' }),
  },
};

export const startDocumentRegenerationRoute = createRoute({
  method: 'post',
  path: '/documents/behind/regenerate',
  operationId: 'startDocumentRegeneration',
  summary: 'Regenerate one document type for every client behind it',
  description:
    'Starts a regeneration job with one queued item per client behind, each regenerated in the background as `POST /documents/{documentId}/regenerate` would, with the caller as the specialist. A draft edited by hand is left out, since regenerating would discard the edits, and skipped should it be edited before its turn; an issued document gets a new draft, and issuing stays per client. Follow the progress with `GET /documents/regeneration-jobs/{jobId}`. `409` with the reason `nothing_behind` when no client is behind or every one behind is a draft edited by hand, and `regeneration_running` while a job of the same type is under way.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: startRegenerationRequestSchema.meta({ id: 'StartRegenerationRequest' }),
        },
      },
    },
  },
  responses: {
    201: { description: 'The job, with every client queued', content: regenerationJobContent },
    400: { description: 'Invalid body', content: errorContent },
    409: {
      description: 'No client is behind, or a job of the same type is under way',
      content: errorContent,
    },
    ...membershipErrors,
  },
});

export const getDocumentsBehindSummaryRoute = createRoute({
  method: 'get',
  path: '/documents/behind/summary',
  operationId: 'getDocumentsBehindSummary',
  summary: 'Count the documents behind per set, and list the regenerations under way',
  description:
    "What the navigation and the dashboard show on every page, without the list: the count per set of the rows `GET /documents/behind` lists (one per client and document type, drafts edited by hand included), and the organization's unfinished regeneration jobs of the last hour, each with its type, its set, the member who started it and its counts, so a page can follow every job with this one request.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  responses: {
    200: {
      description: 'The counts and the jobs under way',
      content: {
        'application/json': {
          schema: documentsBehindSummarySchema.meta({ id: 'DocumentsBehindSummary' }),
        },
      },
    },
    ...membershipErrors,
  },
});

export const startSetRegenerationRoute = createRoute({
  method: 'post',
  path: '/documents/behind/regenerate-all',
  operationId: 'startSetRegeneration',
  summary: 'Regenerate every document type of a set for every client behind it',
  description:
    'Starts one job per document type of the set with a client to regenerate, as `POST /documents/behind/regenerate` does for one type; a type already regenerating keeps its job. Answers every job of the set under way afterwards, with its counts, and in `notStarted` the types that did not start because the queue failed after some jobs had; those stay behind. A job unfinished after an hour no longer counts as under way: starting closes it, as `start_regeneration_job` does. `409` with the reason `nothing_behind` when nothing in the set can be regenerated, only drafts edited by hand, and `regeneration_running` when every type that could be is already regenerating; `503` when no job could be queued.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: startSetRegenerationRequestSchema.meta({ id: 'StartSetRegenerationRequest' }),
        },
      },
    },
  },
  responses: {
    201: {
      description: 'The jobs of the set under way',
      content: {
        'application/json': {
          schema: setRegenerationResponseSchema.meta({ id: 'SetRegenerationResponse' }),
        },
      },
    },
    400: { description: 'Invalid body', content: errorContent },
    409: {
      description: 'Nothing to regenerate, or every type is already regenerating',
      content: errorContent,
    },
    ...membershipErrors,
    // After the shared 503, which it replaces for this route.
    503: { description: 'No job could be queued', content: errorContent },
  },
});

export const getRegenerationJobRoute = createRoute({
  method: 'get',
  path: '/documents/regeneration-jobs/{jobId}',
  operationId: 'getRegenerationJob',
  summary: 'Get a regeneration job, with its counts and what became of each client',
  description:
    'Each client is `queued`, `done`, `skipped` or `failed`, with a `detail` in Romanian for the last two. `finishedAt` is set once no client is queued.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: jobParams },
  responses: {
    200: { description: 'The job', content: regenerationJobContent },
    400: { description: 'Invalid path', content: errorContent },
    404: {
      description: 'The job does not exist in the organization',
      content: errorContent,
    },
    ...membershipErrors,
  },
});

const clientJobParams = clientParams.extend({ jobId: z.uuid() });

const clientDocumentJobContent = {
  'application/json': {
    schema: clientDocumentJobResponseSchema.meta({ id: 'ClientDocumentJobResponse' }),
  },
};

export const startClientDocumentJobRoute = createRoute({
  method: 'post',
  path: '/clients/{clientId}/documents/jobs',
  operationId: 'startClientDocumentJob',
  summary:
    "Start a background bulk update or bulk issue job on one of a client's documentation sets",
  description:
    'Runs sequentially in pack order through the queue so own instructions regenerate before training themes and the half-yearly evaluation report runs last. `update` regenerates stale drafts and creates fresh drafts for behind issued documents while leaving hand-edited drafts untouched. `issue` issues non-stale drafts without `acceptUnfilled`, leaving drafts with `DE COMPLETAT` skipped. `409` with `document_job_running` while another job is active for the same client and set, `nothing_to_update` or `nothing_to_issue` when nothing qualifies, or `client_archived`.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: {
    params: clientParams,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: startClientDocumentJobRequestSchema.meta({
            id: 'StartClientDocumentJobRequest',
          }),
        },
      },
    },
  },
  responses: {
    201: { description: 'The job, with its documents queued', content: clientDocumentJobContent },
    400: { description: 'Invalid path or body', content: errorContent },
    404: clientNotFoundResponse,
    409: {
      description: 'Nothing qualifies, another job is running, or the client is archived',
      content: errorContent,
    },
    ...membershipErrors,
    503: { description: 'The job could not be queued', content: errorContent },
  },
});

export const getCurrentClientDocumentJobRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/documents/jobs/current',
  operationId: 'getCurrentClientDocumentJob',
  summary: "Get the running or most recent bulk job for one of a client's documentation sets",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientParams, query: documentSetQuerySchema },
  responses: {
    200: {
      description: 'The active job, the newest finished job from the last 24 hours, or null',
      content: {
        'application/json': {
          schema: currentClientDocumentJobResponseSchema.meta({
            id: 'CurrentClientDocumentJobResponse',
          }),
        },
      },
    },
    400: { description: 'Invalid path or query', content: errorContent },
    ...membershipErrors,
  },
});

export const getClientDocumentJobRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/documents/jobs/{jobId}',
  operationId: 'getClientDocumentJob',
  summary: 'Get a client bulk document job with its progress and per-document results',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientJobParams },
  responses: {
    200: { description: 'The job', content: clientDocumentJobContent },
    400: { description: 'Invalid path', content: errorContent },
    404: {
      description: 'The job does not exist for this client',
      content: errorContent,
    },
    ...membershipErrors,
  },
});
