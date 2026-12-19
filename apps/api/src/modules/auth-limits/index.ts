import { later } from '../../lib/later';
import { createRouter } from '../../router';
import { reportAuthLimitRefusalRoute } from './routes';
import { authLimitWatch } from './watch';

export const authLimitsRouter = createRouter().openapi(reportAuthLimitRefusalRoute, (c) => {
  const { limit, surface } = c.req.valid('json');
  later(c, authLimitWatch(c.env).refused(limit, surface));
  return c.body(null, 204);
});
