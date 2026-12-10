import { createRoute, z } from '@hono/zod-openapi';
import {
  itmReportFileQuerySchema,
  itmReportListResponseSchema,
  itmReportResponseSchema,
  itmReportSemesterParamsSchema,
  markItmReportSentRequestSchema,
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
    "Owners only. The first change stores the report. `rows` include or exclude a client by hand, or return it to the app's choice; `fillColumn` overrides a column in every row included after that; `cells` set or reset one cell each, last. A cell set to null is emptied, which is an override too.",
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
        'The report is marked sent (`itm_report_frozen`), the format is not offered to the organization (`itm_report_format_not_offered`), a client is not a row of the report (`itm_report_client_not_in_report`), or a cell is set in a column the format draws from another (`itm_report_column_derived`)',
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
    'Owners only. Clears the day and the number, and the report follows the records again.',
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
