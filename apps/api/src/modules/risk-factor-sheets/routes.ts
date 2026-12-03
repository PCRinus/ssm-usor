import { createRoute } from '@hono/zod-openapi';
import { riskSheetResponseSchema, updateRiskSheetRequestSchema } from '@ssm-usor/contracts';

import { requireAuth } from '../../lib/auth';
import { requireMembership } from '../../lib/membership';
import {
  bearerSecurity,
  errorContent,
  jobPositionParams,
  membershipErrors,
} from '../../lib/openapi';

const path = '/clients/{clientId}/job-positions/{jobPositionId}/risk-factor-sheet';

const sheetContent = {
  'application/json': { schema: riskSheetResponseSchema.meta({ id: 'RiskSheetResponse' }) },
};

const noSuchJobPosition = {
  description: 'The job position does not exist under this client, or is archived',
  content: errorContent,
};

export const getRiskFactorSheetRoute = createRoute({
  method: 'get',
  path,
  operationId: 'getRiskFactorSheet',
  summary: "Read a job position's answers for its risk-factor sheet",
  description:
    'The answers of H.G. 355/2007 annex 3 (ADR 048); null is a question nobody answered, and `unanswered` lists those that block document 14. `suggestions` are read from the position’s risk evaluation and activities and the client’s dangerous substances, one per question, and are saved only by sending their `answers` as an update.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: jobPositionParams },
  responses: {
    200: { description: 'The answers and the suggestions', content: sheetContent },
    400: { description: 'Invalid path', content: errorContent },
    404: noSuchJobPosition,
    ...membershipErrors,
  },
});

export const updateRiskFactorSheetRoute = createRoute({
  method: 'patch',
  path,
  operationId: 'updateRiskFactorSheet',
  summary: "Answer questions of a job position's risk-factor sheet",
  description:
    'A question left out keeps its answer; null clears it. An answer to a follow-up question its first question does not ask for is dropped, so the two are sent together. Suggestions that name the same question are confirmed one after the other, each from the latest response.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: {
    params: jobPositionParams,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: updateRiskSheetRequestSchema.meta({ id: 'UpdateRiskSheetRequest' }),
        },
      },
    },
  },
  responses: {
    200: { description: 'The answers and the suggestions after the change', content: sheetContent },
    400: { description: 'Invalid path or request body', content: errorContent },
    404: noSuchJobPosition,
    409: {
      description:
        'The client is archived (reason `client_archived`), or the sheet kept changing during the save',
      content: errorContent,
    },
    ...membershipErrors,
  },
});
