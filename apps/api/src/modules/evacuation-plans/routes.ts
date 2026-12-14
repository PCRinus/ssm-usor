import { createRoute, z } from '@hono/zod-openapi';
import {
  evacuationPlanListResponseSchema,
  evacuationPlanResponseSchema,
  saveEvacuationPlanRequestSchema,
} from '@ssm-usor/contracts';
import { bodyLimit } from 'hono/body-limit';

import { requireAuth } from '../../lib/auth';
import { ApiError } from '../../lib/errors';
import { requireMembership } from '../../lib/membership';
import { bearerSecurity, errorContent, membershipErrors } from '../../lib/openapi';

const auth = { security: bearerSecurity, middleware: [requireAuth, requireMembership] };
const params = z.object({ planId: z.uuid() });
const path = '/evacuation-plans/{planId}';
const errors = {
  ...membershipErrors,
  400: { description: 'Invalid request', content: errorContent },
  404: { description: 'Unknown evacuation plan or workplace', content: errorContent },
};
const conflict = {
  description: 'The version changed or the client or workplace cannot be edited',
  content: errorContent,
};
const plan = {
  description: 'Drawing and current version',
  content: {
    'application/json': {
      schema: evacuationPlanResponseSchema.meta({ id: 'EvacuationPlanResponse' }),
    },
  },
};
export const listEvacuationPlansRoute = createRoute({
  ...auth,
  method: 'get',
  path: '/evacuation-plans',
  operationId: 'listEvacuationPlans',
  summary: 'List evacuation plans across the organization or for one client',
  request: { query: z.object({ clientId: z.uuid().optional() }) },
  responses: {
    200: {
      description: 'Plans, newest change first',
      content: {
        'application/json': {
          schema: evacuationPlanListResponseSchema.meta({ id: 'EvacuationPlanListResponse' }),
        },
      },
    },
    ...errors,
  },
});
export const getEvacuationPlanRoute = createRoute({
  ...auth,
  method: 'get',
  path,
  operationId: 'getEvacuationPlan',
  summary: 'Open an evacuation plan',
  request: { params },
  responses: { 200: plan, ...errors },
});
export const saveEvacuationPlanRoute = createRoute({
  ...auth,
  method: 'put',
  path,
  operationId: 'saveEvacuationPlan',
  summary: 'Save a drawing with its matching PDF. Version zero creates a plan.',
  middleware: [
    ...auth.middleware,
    bodyLimit({
      maxSize: 12_000_000,
      onError: () => {
        throw new ApiError('validation_error');
      },
    }),
  ] as const,
  request: {
    params,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: saveEvacuationPlanRequestSchema.meta({ id: 'SaveEvacuationPlanRequest' }),
        },
      },
    },
  },
  responses: { 200: plan, ...errors, 409: conflict },
});
export const deleteEvacuationPlanRoute = createRoute({
  ...auth,
  method: 'delete',
  path,
  operationId: 'deleteEvacuationPlan',
  summary: 'Delete an evacuation plan and its PDF',
  request: { params, query: z.object({ version: z.coerce.number().int().positive() }) },
  responses: { 204: { description: 'Plan deleted' }, ...errors, 409: conflict },
});
export const getEvacuationPlanPdfRoute = createRoute({
  ...auth,
  method: 'get',
  path: '/evacuation-plans/{planId}/pdf',
  operationId: 'getEvacuationPlanPdf',
  summary: 'Download the saved evacuation posters',
  request: { params },
  responses: {
    200: {
      description: 'Printable posters',
      content: {
        'application/pdf': { schema: z.string().openapi({ type: 'string', format: 'binary' }) },
      },
    },
    ...errors,
  },
});
