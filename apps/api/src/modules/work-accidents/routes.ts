import { createRoute, z } from '@hono/zod-openapi';
import {
  clientFileErrorReasons,
  closeWorkAccidentRequestSchema,
  createWorkAccidentRequestSchema,
  createWorkAccidentSendingRequestSchema,
  maxWorkAccidentEvidenceBytes,
  replaceWorkAccidentCommissionRequestSchema,
  updateWorkAccidentRequestSchema,
  updateWorkAccidentSendingRequestSchema,
  updateWorkAccidentStepRequestSchema,
  updateWorkAccidentTriggersRequestSchema,
  uploadWorkAccidentEvidenceQuerySchema,
  workAccidentCaseResponseSchema,
  workAccidentEvidenceLinkResponseSchema,
  workAccidentEvidenceResponseSchema,
  workAccidentListResponseSchema,
  workAccidentSendingResponseSchema,
  workAccidentStepKeySchema,
} from '@ssm-usor/contracts';
import { bodyLimit } from 'hono/body-limit';

import { requireAuth } from '../../lib/auth';
import { ApiError } from '../../lib/errors';
import { requireMembership, requireOwner } from '../../lib/membership';
import { bearerSecurity, clientParams, errorContent, membershipErrors } from '../../lib/openapi';

const limitEvidence = bodyLimit({
  maxSize: maxWorkAccidentEvidenceBytes,
  onError: () => {
    throw new ApiError(
      'validation_error',
      'The file is larger than 25 MiB.',
      undefined,
      clientFileErrorReasons.tooLarge
    );
  },
});
const base = '/clients/{clientId}/work-accidents';
const one = `${base}/{caseId}` as const;
const files = `${one}/evidence` as const;
const caseParams = clientParams.extend({ caseId: z.uuid() });
const fileParams = caseParams.extend({ fileId: z.uuid() });
const standard = { security: bearerSecurity, middleware: [requireAuth, requireMembership] };
const errors = {
  ...membershipErrors,
  400: { description: 'Invalid path, query, or request body', content: errorContent },
  404: {
    description: 'The client or the requested case record was not found',
    content: errorContent,
  },
  409: {
    description:
      'The case or client is read-only, the record changed, or the action conflicts with the current state',
    content: errorContent,
  },
};

const json = <Schema extends z.ZodType>(schema: Schema) => ({ 'application/json': { schema } });
const body = <Schema extends z.ZodType>(schema: Schema) => ({
  required: true,
  content: json(schema),
});
const caseResponse = {
  description: 'The accident case',
  content: json(workAccidentCaseResponseSchema.meta({ id: 'WorkAccidentCaseResponse' })),
};
const evidenceBody = {
  required: true,
  content: {
    'application/octet-stream': {
      schema: z.string().openapi({ type: 'string', format: 'binary' }),
    },
  },
};
const upload = {
  middleware: [requireAuth, requireMembership, limitEvidence],
  responses: {
    ...errors,
    201: {
      description: 'The uploaded evidence',
      content: json(
        workAccidentEvidenceResponseSchema.meta({ id: 'WorkAccidentEvidenceResponse' })
      ),
    },
  },
};

export const listWorkAccidentsRoute = createRoute({
  ...standard,
  method: 'get',
  path: base,
  operationId: 'listWorkAccidents',
  summary: 'List accident cases at a client',
  request: { params: clientParams },
  responses: {
    ...errors,
    200: {
      description: 'The cases, newest event first',
      content: json(workAccidentListResponseSchema.meta({ id: 'WorkAccidentListResponse' })),
    },
  },
});
export const createWorkAccidentRoute = createRoute({
  ...standard,
  method: 'post',
  path: base,
  operationId: 'createWorkAccident',
  summary: 'Record an event or medical certificate',
  request: {
    params: clientParams,
    body: body(createWorkAccidentRequestSchema.meta({ id: 'CreateWorkAccidentRequest' })),
  },
  responses: { ...errors, 201: caseResponse },
});
export const getWorkAccidentRoute = createRoute({
  ...standard,
  method: 'get',
  path: one,
  operationId: 'getWorkAccident',
  summary: 'Read an accident case',
  request: { params: caseParams },
  responses: { ...errors, 200: caseResponse },
});
export const updateWorkAccidentRoute = createRoute({
  ...standard,
  method: 'patch',
  path: one,
  operationId: 'updateWorkAccident',
  summary: 'Update the case facts, route override, or victims',
  description:
    'When supplied, victims is the whole list. Keep the existing victim IDs to update those victims and preserve their related records.',
  request: {
    params: caseParams,
    body: body(updateWorkAccidentRequestSchema.meta({ id: 'UpdateWorkAccidentRequest' })),
  },
  responses: { ...errors, 200: caseResponse },
});
export const replaceWorkAccidentCommissionRoute = createRoute({
  ...standard,
  method: 'put',
  path: `${one}/commission`,
  operationId: 'replaceWorkAccidentCommission',
  summary: 'Replace the case commission in the supplied order',
  request: {
    params: caseParams,
    body: body(
      replaceWorkAccidentCommissionRequestSchema.meta({
        id: 'ReplaceWorkAccidentCommissionRequest',
      })
    ),
  },
  responses: { ...errors, 200: caseResponse },
});
export const updateWorkAccidentStepRoute = createRoute({
  ...standard,
  method: 'patch',
  path: `${one}/steps/{step}`,
  operationId: 'updateWorkAccidentStep',
  summary: 'Complete or reopen a step, add a note, or record the investigation extension',
  request: {
    params: caseParams.extend({ step: workAccidentStepKeySchema }),
    body: body(updateWorkAccidentStepRequestSchema.meta({ id: 'UpdateWorkAccidentStepRequest' })),
  },
  responses: { ...errors, 200: caseResponse },
});
export const updateWorkAccidentTriggersRoute = createRoute({
  ...standard,
  method: 'patch',
  path: `${one}/triggers`,
  operationId: 'updateWorkAccidentTriggers',
  summary: 'Record dates that start employer deadlines',
  request: {
    params: caseParams,
    body: body(
      updateWorkAccidentTriggersRequestSchema.meta({ id: 'UpdateWorkAccidentTriggersRequest' })
    ),
  },
  responses: { ...errors, 200: caseResponse },
});
export const createWorkAccidentSendingRoute = createRoute({
  ...standard,
  method: 'post',
  path: `${one}/sendings`,
  operationId: 'createWorkAccidentSending',
  summary: 'Record a sending and lock the evidence it includes',
  request: {
    params: caseParams,
    body: body(
      createWorkAccidentSendingRequestSchema.meta({ id: 'CreateWorkAccidentSendingRequest' })
    ),
  },
  responses: {
    ...errors,
    201: {
      description: 'The sending',
      content: json(workAccidentSendingResponseSchema.meta({ id: 'WorkAccidentSendingResponse' })),
    },
  },
});
export const updateWorkAccidentSendingRoute = createRoute({
  ...standard,
  method: 'patch',
  path: `${one}/sendings/{sendingId}`,
  operationId: 'updateWorkAccidentSending',
  summary: 'Record the registration number or answer received for a sending',
  request: {
    params: caseParams.extend({ sendingId: z.uuid() }),
    body: body(
      updateWorkAccidentSendingRequestSchema.meta({ id: 'UpdateWorkAccidentSendingRequest' })
    ),
  },
  responses: {
    ...errors,
    200: {
      description: 'The sending',
      content: json(workAccidentSendingResponseSchema.meta({ id: 'WorkAccidentSendingResponse' })),
    },
  },
});
export const uploadWorkAccidentEvidenceRoute = createRoute({
  ...standard,
  ...upload,
  method: 'post',
  path: files,
  operationId: 'uploadWorkAccidentEvidence',
  summary: 'Upload evidence to an accident case',
  request: { params: caseParams, query: uploadWorkAccidentEvidenceQuerySchema, body: evidenceBody },
});
export const replaceWorkAccidentEvidenceRoute = createRoute({
  ...standard,
  ...upload,
  method: 'post',
  path: `${files}/{fileId}/replacement`,
  operationId: 'replaceWorkAccidentEvidence',
  summary: 'Upload a replacement and keep the previous version',
  request: { params: fileParams, query: uploadWorkAccidentEvidenceQuerySchema, body: evidenceBody },
});
export const downloadWorkAccidentEvidenceRoute = createRoute({
  ...standard,
  method: 'get',
  path: `${files}/{fileId}/download`,
  operationId: 'downloadWorkAccidentEvidence',
  summary: 'Get a short-lived evidence download URL',
  request: { params: fileParams },
  responses: {
    ...errors,
    200: {
      description: 'The signed download URL',
      content: json(
        workAccidentEvidenceLinkResponseSchema.meta({ id: 'WorkAccidentEvidenceLinkResponse' })
      ),
    },
  },
});
export const deleteWorkAccidentEvidenceRoute = createRoute({
  ...standard,
  method: 'delete',
  path: `${files}/{fileId}`,
  operationId: 'deleteWorkAccidentEvidence',
  summary: 'Delete evidence before it has been sent',
  request: { params: fileParams },
  responses: { ...errors, 204: { description: 'The file is deleted' } },
});
export const closeWorkAccidentRoute = createRoute({
  ...standard,
  method: 'put',
  path: `${one}/ending`,
  operationId: 'closeWorkAccident',
  summary: 'Record the ending of an accident case',
  request: {
    params: caseParams,
    body: body(closeWorkAccidentRequestSchema.meta({ id: 'CloseWorkAccidentRequest' })),
  },
  responses: { ...errors, 200: caseResponse },
});
export const reopenWorkAccidentRoute = createRoute({
  ...standard,
  method: 'delete',
  path: `${one}/ending`,
  operationId: 'reopenWorkAccident',
  summary: 'Reopen a closed accident case',
  request: { params: caseParams },
  responses: { ...errors, 200: caseResponse },
});
export const deleteWorkAccidentRoute = createRoute({
  ...standard,
  middleware: [requireAuth, requireMembership, requireOwner] as const,
  method: 'delete',
  path: one,
  operationId: 'deleteWorkAccident',
  summary: 'Delete a case before its communication',
  request: { params: caseParams },
  responses: { ...errors, 204: { description: 'The case is deleted' } },
});
