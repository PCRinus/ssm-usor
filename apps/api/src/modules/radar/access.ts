import { radarNotInPlanReason } from '@ssm-usor/contracts';
import { createMiddleware } from 'hono/factory';

import { createDataClient, fromDatabaseError } from '../../lib/db';
import { type ApiEnv, radarEnabled } from '../../lib/env';
import { ApiError } from '../../lib/errors';

// Before authentication, so that with the switch off the routes look absent to everyone.
export const requireRadar = createMiddleware<ApiEnv>(async (c, next) => {
  if (!radarEnabled(c.env)) {
    throw new ApiError('not_found', 'The requested API route does not exist.');
  }
  await next();
});

// The public tables are read with the secret key, so the plan is checked here and nowhere else.
export const requireRadarInPlan = createMiddleware<ApiEnv>(async (c, next) => {
  const { data, error } = await createDataClient(c).rpc('current_organization_has_offers');
  if (error) throw fromDatabaseError(error, 'organization has offers');
  if (!data) {
    throw new ApiError(
      'forbidden',
      'Radar is part of the plans with offers.',
      undefined,
      radarNotInPlanReason
    );
  }
  await next();
});
