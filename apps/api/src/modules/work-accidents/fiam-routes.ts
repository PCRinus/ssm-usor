import { createRoute, z } from '@hono/zod-openapi';
import {
  saveWorkAccidentFiamRequestSchema,
  workAccidentFiamResponseSchema,
} from '@ssm-usor/contracts/work-accident-fiam';

import { requireAuth } from '../../lib/auth';
import { requireMembership } from '../../lib/membership';
import { bearerSecurity, clientParams, errorContent, membershipErrors } from '../../lib/openapi';

const path = '/clients/{clientId}/work-accidents/{caseId}/victims/{victimId}/fiam';
const params = clientParams.extend({ caseId: z.uuid(), victimId: z.uuid() });
const standard = { security: bearerSecurity, middleware: [requireAuth, requireMembership] };
const errors = {
  ...membershipErrors,
  400: { description: 'An answer is not a code of its list', content: errorContent },
  404: { description: 'The case or the person does not exist', content: errorContent },
  409: {
    description: 'The case changed or the case or client is read-only',
    content: errorContent,
  },
};
const fiamResponse = {
  description: 'The FIAM answers, what the app reads elsewhere, and what the forms still lack',
  content: {
    'application/json': {
      schema: workAccidentFiamResponseSchema.meta({ id: 'WorkAccidentFiamResponse' }),
    },
  },
};

export const getWorkAccidentFiamRoute = createRoute({
  ...standard,
  method: 'get',
  path,
  operationId: 'getWorkAccidentFiam',
  summary: "Read a person's FIAM answers and the gaps of the FIAM and its annex",
  request: { params },
  responses: { ...errors, 200: fiamResponse },
});

export const saveWorkAccidentFiamRoute = createRoute({
  ...standard,
  method: 'put',
  path,
  operationId: 'saveWorkAccidentFiam',
  summary: 'Save the case or individual FIAM answers',
  description:
    'Every code is checked against its list of Ordinul 3/2007 annex 3. Only a person the client registers, with a FIAM step, has answers.',
  request: {
    params,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: saveWorkAccidentFiamRequestSchema.meta({ id: 'SaveWorkAccidentFiamRequest' }),
        },
      },
    },
  },
  responses: { ...errors, 200: fiamResponse },
});
