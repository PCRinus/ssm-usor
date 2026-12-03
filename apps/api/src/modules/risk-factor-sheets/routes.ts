import { createRoute } from '@hono/zod-openapi';
import {
  riskSheetResponseSchema,
  riskSheetSuggestionIdSchema,
  updateRiskSheetRequestSchema,
} from '@ssm-usor/contracts';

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

const changeRefused = {
  description:
    'The client is archived (reason `client_archived`), or the sheet kept changing during the save',
  content: errorContent,
};

export const getRiskFactorSheetRoute = createRoute({
  method: 'get',
  path,
  operationId: 'getRiskFactorSheet',
  summary: "Read a job position's answers for its risk-factor sheet",
  description:
    'The answers of H.G. 355/2007 annex 3 (ADR 048); null is a question nobody answered, and `unanswered` lists those that block document 14. `suggestions` are read from the position’s risk evaluation and activities and the client’s dangerous substances, one value of one question each, and nothing is saved until one is accepted. `dismissedSuggestions` are those set aside.',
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
    'A question left out keeps its answer; null clears it. An answer to a follow-up question its first question does not ask for is dropped, so the two are sent together.',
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
    409: changeRefused,
    ...membershipErrors,
  },
});

const suggestionRoute = <Action extends 'accept' | 'dismiss' | 'restore', Id extends string>(
  action: Action,
  operationId: Id,
  summary: string,
  description: string
) =>
  createRoute({
    method: 'post',
    path: `${path}/suggestions/{suggestionId}/${action}` as const,
    operationId,
    summary,
    description,
    security: bearerSecurity,
    middleware: [requireAuth, requireMembership] as const,
    request: { params: jobPositionParams.extend({ suggestionId: riskSheetSuggestionIdSchema }) },
    responses: {
      200: {
        description: 'The answers and the suggestions after the change',
        content: sheetContent,
      },
      400: { description: 'Invalid path', content: errorContent },
      404: noSuchJobPosition,
      409: changeRefused,
      ...membershipErrors,
    },
  });

export const acceptRiskSheetSuggestionRoute = suggestionRoute(
  'accept',
  'acceptRiskSheetSuggestion',
  'Save a suggested answer',
  'Adds the suggested value to the answers saved at that moment, so suggestions accepted one right after the other are all kept. One that is no longer offered, because it is saved already or its source was reworded, changes nothing.'
);

export const dismissRiskSheetSuggestionRoute = suggestionRoute(
  'dismiss',
  'dismissRiskSheetSuggestion',
  'Set a suggested answer aside',
  'Keeps it out of `suggestions` until it is restored or the wording it was read from changes. The answers and their `updatedAt` stay as they are.'
);

export const restoreRiskSheetSuggestionRoute = suggestionRoute(
  'restore',
  'restoreRiskSheetSuggestion',
  'Offer a dismissed suggestion again',
  'One that was not dismissed is left as it is.'
);
