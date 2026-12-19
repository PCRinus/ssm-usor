import { createRoute } from '@hono/zod-openapi';
import { authLimitRefusalPath, authLimitRefusalSchema } from '@ssm-usor/contracts';

import { errorContent, publicErrors } from '../../lib/openapi';

export const reportAuthLimitRefusalRoute = createRoute({
  method: 'post',
  path: authLimitRefusalPath,
  operationId: 'reportAuthLimitRefusal',
  summary: 'Report that Supabase Auth refused a request at a rate limit',
  description:
    'Public, called by the app and the portal when Supabase Auth answers 429 at a rate limit, which the portal shows as a code on its way and the app as a wait-and-retry message. Carries the kind of limit and the page only, never an address. Posts to the operators at most once an hour per kind of limit.',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: authLimitRefusalSchema.meta({ id: 'AuthLimitRefusal' }),
        },
      },
    },
  },
  responses: {
    204: { description: 'Received' },
    400: { description: 'Invalid body', content: errorContent },
    ...publicErrors,
  },
});
