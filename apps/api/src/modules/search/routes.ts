import { createRoute } from '@hono/zod-openapi';
import { searchQuerySchema, searchResponseSchema } from '@ssm-usor/contracts';

import { requireAuth } from '../../lib/auth';
import { requireMembership } from '../../lib/membership';
import { bearerSecurity, errorContent, membershipErrors } from '../../lib/openapi';

export const searchRoute = createRoute({
  method: 'get',
  path: '/search',
  operationId: 'searchRecords',
  summary: "Find the organization's clients, offers and workers by a typed term",
  description:
    'The search box of the app (ADR 052). Every term of `q` must match, ignoring case and diacritics: a client or an offer by its legal name, its CUI or its locality, legal forms and an RO before the CUI left out; a worker by name or by marcă. Letter terms also match a near spelling, so "popesku" finds Popescu; terms with digits match only as written. The best matches come first, at most five of each kind, with `more` when there are others. Offers, and the workers of an offer\'s company, are an owner\'s only: they come back empty for any other member. Archived clients and offers, former workers and the workers of an archived client are found too, and say so. The CNP, e-mail addresses, phone numbers and addresses are never matched.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { query: searchQuerySchema },
  responses: {
    200: {
      description: 'The best matches of each kind',
      content: {
        'application/json': { schema: searchResponseSchema.meta({ id: 'SearchResponse' }) },
      },
    },
    400: { description: 'Invalid query', content: errorContent },
    ...membershipErrors,
  },
});
