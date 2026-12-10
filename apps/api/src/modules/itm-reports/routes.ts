import { createRoute, z } from '@hono/zod-openapi';
import {
  itmReportFileQuerySchema,
  itmReportListResponseSchema,
  itmReportResponseSchema,
  itmReportSemesterParamsSchema,
  itmReportSigningProposalsResponseSchema,
  markItmReportSentRequestSchema,
  startItmReportSigningRequestSchema,
  updateItmReportRequestSchema,
} from '@ssm-usor/contracts';

import { requireAuth } from '../../lib/auth';
import { requireMembership, requireOwner } from '../../lib/membership';
import { bearerSecurity, errorContent, ownerErrors } from '../../lib/openapi';

const base = '/organization/itm-reports';
const semesterPath = `${base}/{year}/{half}` as const;
const owner = {
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership, requireOwner],
};
const json = <Schema extends z.ZodType>(schema: Schema) => ({ 'application/json': { schema } });

const reportResponse = {
  description:
    'The report: its rows with each value, where it comes from and whether it is overridden',
  content: json(itmReportResponseSchema.meta({ id: 'ItmReportResponse' })),
};

const semesterParams = itmReportSemesterParamsSchema;

const invalidPath = { description: 'Invalid path', content: errorContent };

const binary = { schema: z.string().openapi({ type: 'string', format: 'binary' }) };

export const listItmReportsRoute = createRoute({
  ...owner,
  method: 'get',
  path: base,
  operationId: 'listItmReports',
  summary: 'List the semi-annual reports to the ITM',
  description:
    'Owners only (ADR 051). The latest semester that has ended, by the Romanian calendar, and every semester with a stored report, newest first, each with its deadline and whether it was marked sent.',
  responses: {
    200: {
      description: 'The semesters',
      content: json(itmReportListResponseSchema.meta({ id: 'ItmReportListResponse' })),
    },
    ...ownerErrors,
  },
});

export const getItmReportRoute = createRoute({
  ...owner,
  method: 'get',
  path: semesterPath,
  operationId: 'getItmReport',
  summary: 'Read the semi-annual report of a semester',
  description:
    "Owners only. Computed from the records each time it is read, with the owner's overrides over it; once marked sent, the values stored then. Every client that may be included is a row, those the app leaves out with `included` false. Reading stores nothing. `header.missing` lists what the header still lacks; it does not block the download.",
  request: { params: semesterParams },
  responses: { 200: reportResponse, 400: invalidPath, ...ownerErrors },
});

export const updateItmReportRoute = createRoute({
  ...owner,
  method: 'patch',
  path: semesterPath,
  operationId: 'updateItmReport',
  summary: 'Change the format, the number and date, a row or a cell of a report',
  description:
    "Owners only. The first change stores the report. A change while signing is under way voids the round, its pending requests and the signatures given, and the report follows the records again; a request that changes nothing voids nothing. `rows` include or exclude a client by hand, or return it to the app's choice; `fillColumn` overrides a column in every row included after that; `cells` set or reset one cell each, last. A cell set to null is emptied, which is an override too.",
  request: {
    params: semesterParams,
    body: {
      required: true,
      content: json(updateItmReportRequestSchema.meta({ id: 'UpdateItmReportRequest' })),
    },
  },
  responses: {
    200: reportResponse,
    400: { description: 'Invalid path or request body', content: errorContent },
    409: {
      description:
        'The report is marked sent (`itm_report_frozen`), the format is not offered to the organization (`itm_report_format_not_offered`) or no longer changes because signing has started (`itm_report_format_locked`), a client is not a row of the report (`itm_report_client_not_in_report`), or a cell is set in a column the format draws from another (`itm_report_column_derived`)',
      content: errorContent,
    },
    ...ownerErrors,
  },
});

export const markItmReportSentRoute = createRoute({
  ...owner,
  method: 'post',
  path: `${semesterPath}/sent`,
  operationId: 'markItmReportSent',
  summary: 'Mark a report as sent to the ITM',
  description:
    'Owners only. The app does not send it: the owner records the day it went, after the semester and not in the future, and the number the ITM gave it, if any. The values are stored as they stand and shown from then on. Marking it again changes only the day and the number.',
  request: {
    params: semesterParams,
    body: {
      required: true,
      content: json(markItmReportSentRequestSchema.meta({ id: 'MarkItmReportSentRequest' })),
    },
  },
  responses: {
    200: reportResponse,
    400: { description: 'Invalid path or request body', content: errorContent },
    409: {
      description: 'The semester has not ended (`itm_report_semester_not_ended`)',
      content: errorContent,
    },
    ...ownerErrors,
  },
});

export const unmarkItmReportSentRoute = createRoute({
  ...owner,
  method: 'delete',
  path: `${semesterPath}/sent`,
  operationId: 'unmarkItmReportSent',
  summary: 'Undo marking a report as sent',
  description:
    'Owners only. Clears the day and the number. The report follows the records again, unless a round of signing is under way, which keeps the values it is signing.',
  request: { params: semesterParams },
  responses: { 200: reportResponse, 400: invalidPath, ...ownerErrors },
});

export const getItmReportFileRoute = createRoute({
  ...owner,
  method: 'get',
  path: `${semesterPath}/file`,
  operationId: 'getItmReportFile',
  summary: 'Download a report in its format, or as a PDF',
  description:
    "Owners only. `output=file` gives the format's own file, Word or Excel; `output=pdf` the same pages as a PDF. The values are the ones the report shows; a header field still missing prints empty.",
  request: { params: semesterParams, query: itmReportFileQuerySchema },
  responses: {
    200: {
      description: 'The file, named in `Content-Disposition`',
      content: {
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': binary,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': binary,
        'application/pdf': binary,
      },
    },
    400: { description: 'Invalid path or query', content: errorContent },
    ...ownerErrors,
    503: {
      description: 'No converter makes the PDF here, or a dependency is unavailable',
      content: errorContent,
    },
  },
});

export const getItmReportSigningProposalsRoute = createRoute({
  ...owner,
  method: 'get',
  path: `${semesterPath}/signing/proposals`,
  operationId: 'getItmReportSigningProposals',
  summary: 'Propose who signs each slot of a report',
  description:
    "Owners only (ADR 051). The certificate holder is the one member whose name is the legal representative's; the head of the external service, the member linked to that role. A slot with nobody to propose says why (`unmatched`) and is left for paper.",
  request: { params: semesterParams },
  responses: {
    200: {
      description: 'One proposal per slot',
      content: json(
        itmReportSigningProposalsResponseSchema.meta({ id: 'ItmReportSigningProposalsResponse' })
      ),
    },
    400: invalidPath,
    ...ownerErrors,
  },
});

export const startItmReportSigningRoute = createRoute({
  ...owner,
  method: 'post',
  path: `${semesterPath}/signing`,
  operationId: 'startItmReportSigning',
  summary: 'Start signing a report',
  description:
    'Owners only. Fixes the report: its values are stored as they stand and its PDF is drawn with an empty signature field per slot. Each confirmed slot is requested of the member proposed for it, who signs from their own signatures list; a slot left out is signed on paper. The format no longer changes while the round is under way. `replacingRound` is the live round the caller saw, or null for none. A live round with nobody waiting is started again: it is voided, and the new round signs its rows with the header and the signers as the organization has them now. It is not started again while a request still waits or once both slots are signed; an edit to the report voids it then.',
  request: {
    params: semesterParams,
    body: {
      required: true,
      content: json(
        startItmReportSigningRequestSchema.meta({ id: 'StartItmReportSigningRequest' })
      ),
    },
  },
  responses: {
    200: reportResponse,
    400: { description: 'Invalid path or request body', content: errorContent },
    409: {
      description:
        'The semester has not ended (`itm_report_semester_not_ended`), the report is marked sent (`itm_report_frozen`), a request of the live round still waits (`itm_report_signing_started`), both slots are signed (`itm_report_signed`), a confirmed slot has no member to sign it (`itm_report_slot_unmatched`), or the live round is not `replacingRound` or the report changed while the PDF was being drawn (`itm_report_changed`)',
      content: errorContent,
    },
    ...ownerErrors,
    503: {
      description: 'The converter or the signing service is unavailable; nothing was started',
      content: errorContent,
    },
  },
});

export const getSignedItmReportFileRoute = createRoute({
  ...owner,
  method: 'get',
  path: `${semesterPath}/signing/file`,
  operationId: 'getSignedItmReportFile',
  summary: 'Download the PDF being signed, with the signatures given',
  description:
    "Owners only. The PDF of the round under way as it stands: every signature given so far is in it and validates there. The report's `signing` names each slot's signer and when they signed; the rest of a signature's evidence (address, code, moment, digests) stays in the database, as for a training record.",
  request: { params: semesterParams },
  responses: {
    200: {
      description: 'The PDF, named in `Content-Disposition`',
      content: { 'application/pdf': binary },
    },
    400: invalidPath,
    ...ownerErrors,
    404: {
      description: 'No round of signing is under way (`itm_report_not_signing`)',
      content: errorContent,
    },
  },
});
