import { createRoute, z } from '@hono/zod-openapi';
import {
  clientFileErrorReasons,
  maxWorkAccidentPaperOriginalBytes,
  paperWorkAccidentStatementSchema,
  requestWorkAccidentStatementsResponseSchema,
  requestWorkAccidentStatementsSchema,
  uploadPaperOriginalQuerySchema,
  voidWorkAccidentStatementSchema,
  workAccidentStatementFileKindSchema,
  workAccidentStatementLinkSchema,
  workAccidentStatementsResponseSchema,
} from '@ssm-usor/contracts';
import { bodyLimit } from 'hono/body-limit';

import { requireAuth } from '../../lib/auth';
import { ApiError } from '../../lib/errors';
import { requireMembership } from '../../lib/membership';
import { bearerSecurity, clientParams, errorContent, membershipErrors } from '../../lib/openapi';

const base = '/clients/{clientId}/work-accidents/{caseId}/statements';
const one = `${base}/{statementId}` as const;
const caseParams = clientParams.extend({ caseId: z.uuid() });
const statementParams = caseParams.extend({ statementId: z.uuid() });
const standard = { security: bearerSecurity, middleware: [requireAuth, requireMembership] };
const errors = {
  ...membershipErrors,
  400: { description: 'Invalid path, query, or request body', content: errorContent },
  404: { description: 'The client, case or statement was not found', content: errorContent },
  409: {
    description:
      'The case is closed or the client archived, or the statement is not in a state that allows this',
    content: errorContent,
  },
};
const json = <Schema extends z.ZodType>(schema: Schema) => ({ 'application/json': { schema } });
const body = <Schema extends z.ZodType>(schema: Schema) => ({
  required: true,
  content: json(schema),
});
const statementsResponse = (description: string) => ({
  description,
  content: json(
    workAccidentStatementsResponseSchema.meta({ id: 'WorkAccidentStatementsResponse' })
  ),
});

const limitPaper = bodyLimit({
  maxSize: maxWorkAccidentPaperOriginalBytes,
  onError: () => {
    throw new ApiError(
      'validation_error',
      'The file is larger than 25 MiB.',
      undefined,
      clientFileErrorReasons.tooLarge
    );
  },
});

export const listWorkAccidentStatementsRoute = createRoute({
  ...standard,
  method: 'get',
  path: base,
  operationId: 'listWorkAccidentStatements',
  summary: 'List the statements of an accident case, with the workers who can be asked',
  request: { params: caseParams },
  responses: { ...errors, 200: statementsResponse('The statements, oldest request first') },
});

export const requestWorkAccidentStatementsRoute = createRoute({
  ...standard,
  method: 'post',
  path: base,
  operationId: 'requestWorkAccidentStatements',
  summary: 'Ask workers for statements in the portal',
  description:
    'A worker in the portal gets a message; a worker who is not yet is invited to it. Requests that reached nobody are listed under `unreached`, including those refused by the trial SMS policy, which also appear under `smsTrialRefused`.',
  request: {
    params: caseParams,
    body: body(
      requestWorkAccidentStatementsSchema.meta({ id: 'RequestWorkAccidentStatementsRequest' })
    ),
  },
  responses: {
    ...errors,
    201: {
      description: 'The statements after the requests',
      content: json(
        requestWorkAccidentStatementsResponseSchema.meta({
          id: 'RequestWorkAccidentStatementsResponse',
        })
      ),
    },
  },
});

export const resendWorkAccidentStatementRoute = createRoute({
  ...standard,
  method: 'post',
  path: `${one}/resend`,
  operationId: 'resendWorkAccidentStatement',
  summary: 'Send the request for a statement again',
  request: { params: statementParams },
  responses: { ...errors, 200: statementsResponse('The statements after the resend') },
});

export const voidWorkAccidentStatementRoute = createRoute({
  ...standard,
  method: 'post',
  path: `${one}/void`,
  operationId: 'voidWorkAccidentStatement',
  summary: 'Void a statement, and optionally ask the same person again',
  request: {
    params: statementParams,
    body: body(voidWorkAccidentStatementSchema.meta({ id: 'VoidWorkAccidentStatementRequest' })),
  },
  responses: { ...errors, 200: statementsResponse('The statements after the void') },
});

export const recordPaperWorkAccidentStatementRoute = createRoute({
  ...standard,
  method: 'post',
  path: `${base}/paper`,
  operationId: 'recordPaperWorkAccidentStatement',
  summary: 'Record a statement given on paper, with its typed text',
  request: {
    params: caseParams,
    body: body(paperWorkAccidentStatementSchema.meta({ id: 'PaperWorkAccidentStatementRequest' })),
  },
  responses: { ...errors, 201: statementsResponse('The statements with the paper one') },
});

export const uploadPaperOriginalRoute = createRoute({
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership, limitPaper],
  method: 'put',
  path: `${one}/paper-original`,
  operationId: 'uploadWorkAccidentStatementPaperOriginal',
  summary: 'Upload the scan of a statement given on paper',
  request: {
    params: statementParams,
    query: uploadPaperOriginalQuerySchema,
    body: {
      required: true,
      content: {
        'application/octet-stream': {
          schema: z.string().openapi({ type: 'string', format: 'binary' }),
        },
      },
    },
  },
  responses: { ...errors, 200: statementsResponse('The statements with the scan') },
});

export const getWorkAccidentStatementFileRoute = createRoute({
  ...standard,
  method: 'get',
  path: `${one}/files/{kind}`,
  operationId: 'getWorkAccidentStatementFileLink',
  summary: 'A short-lived download link to a file of a statement',
  description: 'The ID photo is readable only by members on the case commission.',
  request: { params: statementParams.extend({ kind: workAccidentStatementFileKindSchema }) },
  responses: {
    ...errors,
    200: {
      description: 'The link',
      content: json(
        workAccidentStatementLinkSchema.meta({ id: 'WorkAccidentStatementLinkResponse' })
      ),
    },
  },
});
