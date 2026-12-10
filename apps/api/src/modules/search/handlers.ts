import type { RouteHandler } from '@hono/zod-openapi';

import type { ApiEnv } from '../../lib/env';
import type { searchRoute } from './routes';

// Answers nothing until the search function of ADR 052 lands in the next pull request of the stack.
export const search: RouteHandler<typeof searchRoute, ApiEnv> = async (c) =>
  c.json(
    {
      clients: { items: [], more: false },
      offers: { items: [], more: false },
      employees: { items: [], more: false },
    },
    200
  );
