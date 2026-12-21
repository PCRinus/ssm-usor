import type { RouteHandler } from '@hono/zod-openapi';

import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { participantEmployee } from '../../lib/participant';
import type { getPortalEmployeeArchiveRoute } from './archive-routes';

export const getPortalEmployeeArchive: RouteHandler<
  typeof getPortalEmployeeArchiveRoute,
  ApiEnv
> = (c) => {
  participantEmployee(c, c.req.valid('param').participantId);
  throw new ApiError('not_implemented', undefined, undefined, 'not_implemented');
};
