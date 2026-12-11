import { createRoute, z } from '@hono/zod-openapi';
import {
  clientRiskSheetCopiesQuerySchema,
  clientRiskSheetCopiesResponseSchema,
  employeeRiskSheetCopyQuerySchema,
  employeeRiskSheetCopyResponseSchema,
} from '@ssm-usor/contracts';

import { requireAuth } from '../../lib/auth';
import { requireMembership } from '../../lib/membership';
import {
  bearerSecurity,
  clientNotFoundResponse,
  clientParams,
  employeeParams,
  errorContent,
  membershipErrors,
} from '../../lib/openapi';

const noSuchEmployee = {
  description: 'The client or the employee does not exist in the organization',
  content: errorContent,
};

const refusedReasons =
  "the client is archived (`client_archived`), has no issued document 14 (`risk_sheets_not_issued`) or one issued on an earlier form of the sheet, to be regenerated and issued (`risk_sheets_form_changed`), or lacks what the copy prints of it: the registered office with its county, locality and street (`client_address_missing`), the contact phone (`client_phone_missing`) or the legal representative's name and role (`client_representative_missing`); or the download adds the exam request and the client has no CAEN code (`client_caen_missing`)";

const employeeRefused = {
  description: `There is no copy, \`reason\` being the first that stands: ${refusedReasons}; the employee has left (\`employee_terminated\`), holds a post the issued document has no sheet of (\`risk_sheet_post_not_issued\`), works at an archived workplace (\`employee_workplace_archived\`) or at one the sheet of their post does not describe, the registered office for an employee without a workplace (\`risk_sheet_workplace_not_issued\`), has no CNP (\`employee_cnp_missing\`), or nobody has said whether they commute (\`employee_commute_missing\`, 0 minutes being no commute)`,
  content: errorContent,
};

const unavailable = {
  description:
    'Supabase is unavailable, the template is not registered (reason `template_missing`), or there is no converter or it failed (reason `pdf_unavailable`)',
  content: errorContent,
};

const pdfContent = {
  'application/pdf': { schema: z.string().openapi({ type: 'string', format: 'binary' }) },
};

const copyDescription =
  "The sheet the occupational-medicine clinic examines by (H.G. 355/2007 annex 3, ADR 048): the one of the employee's post in the latest issued document 14, as that revision's snapshot keeps it, with their name, CNP and commute; then the exam request (annex 2) for `exam`, always for `hiring` and `workplace_change` and with `withRequest` for the others. A qualification or birth date the employee does not have prints as a line to fill in by hand; a commute of 0 minutes prints as „nu”. When the post has ionizing radiation, the special part prints its rubrics blank, to be filled in by hand from the dosimetry record. Nothing is stored.";

export const getEmployeeRiskSheetCopyRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/employees/{employeeId}/risk-factor-sheet',
  operationId: 'getEmployeeRiskSheetCopy',
  summary: "Whether an employee's copy of their post's risk-factor sheet can be drawn up",
  description:
    'Against the latest issued document 14 (ADR 048); a draft does not count. `reasons` holds every reason that stands in the way, `requestReasons` those that stand only when the download adds the exam request, and `issueDate` the date the issued document carries.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: employeeParams },
  responses: {
    200: {
      description: 'The readiness of the copy',
      content: {
        'application/json': {
          schema: employeeRiskSheetCopyResponseSchema.meta({ id: 'EmployeeRiskSheetCopyResponse' }),
        },
      },
    },
    400: { description: 'Invalid path', content: errorContent },
    404: noSuchEmployee,
    ...membershipErrors,
  },
});

export const getEmployeeRiskSheetCopyPdfRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/employees/{employeeId}/risk-factor-sheet/pdf',
  operationId: 'getEmployeeRiskSheetCopyPdf',
  summary: "Download an employee's copy of their post's risk-factor sheet as a PDF",
  description: copyDescription,
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: employeeParams, query: employeeRiskSheetCopyQuerySchema },
  responses: {
    200: { description: 'The copy, named in `Content-Disposition`', content: pdfContent },
    400: { description: 'Invalid path or query', content: errorContent },
    404: noSuchEmployee,
    409: employeeRefused,
    ...membershipErrors,
    // After the shared 503, which it replaces for this route.
    503: unavailable,
  },
});

export const getEmployeeRiskSheetCopyWordRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/employees/{employeeId}/risk-factor-sheet/word',
  operationId: 'getEmployeeRiskSheetCopyWord',
  summary: "Download an employee's copy of their post's risk-factor sheet as a Word file",
  description: copyDescription,
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: employeeParams, query: employeeRiskSheetCopyQuerySchema },
  responses: {
    200: {
      description: 'The copy, named in `Content-Disposition`',
      content: {
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
          schema: z.string().openapi({ type: 'string', format: 'binary' }),
        },
      },
    },
    400: { description: 'Invalid path or query', content: errorContent },
    404: noSuchEmployee,
    409: employeeRefused,
    ...membershipErrors,
    503: unavailable,
  },
});

export const getClientRiskSheetCopiesRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/risk-factor-sheet-copies',
  operationId: 'getClientRiskSheetCopies',
  summary: "Which current employees' copies of their posts' risk-factor sheets can be drawn up",
  description:
    'What the file of `GET …/risk-factor-sheet-copies/pdf` holds: `readyCount` copies, and in `leftOut` the current employees without one, each with every reason. While `reasons` is not empty, nobody has a copy and `leftOut` stays empty. `requestReasons` stand only when the file adds the exam requests.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientParams },
  responses: {
    200: {
      description: 'The readiness of the copies',
      content: {
        'application/json': {
          schema: clientRiskSheetCopiesResponseSchema.meta({ id: 'ClientRiskSheetCopiesResponse' }),
        },
      },
    },
    400: { description: 'Invalid path', content: errorContent },
    404: clientNotFoundResponse,
    ...membershipErrors,
  },
});

export const getClientRiskSheetCopiesPdfRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/risk-factor-sheet-copies/pdf',
  operationId: 'getClientRiskSheetCopiesPdf',
  summary: "Download the current employees' copies of their posts' risk-factor sheets as one PDF",
  description:
    "Every copy `GET …/risk-factor-sheet-copies` counts as ready, by name, each on pages of its own and as an employee's own download draws it, for one exam (`periodic` when left out). Nothing is stored.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientParams, query: clientRiskSheetCopiesQuerySchema },
  responses: {
    200: { description: 'The copies, named in `Content-Disposition`', content: pdfContent },
    400: { description: 'Invalid path or query', content: errorContent },
    404: clientNotFoundResponse,
    409: {
      description: `There is no copy to print: ${refusedReasons}, or every current employee is left out (\`no_risk_sheet_copies\`)`,
      content: errorContent,
    },
    ...membershipErrors,
    503: unavailable,
  },
});
