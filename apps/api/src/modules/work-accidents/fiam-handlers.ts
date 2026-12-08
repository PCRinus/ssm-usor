import type { RouteHandler } from '@hono/zod-openapi';
import { readWorkAccidentFiamAnswers } from '@ssm-usor/contracts/work-accident-fiam';

import { createDataClient } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { findWorkAccident } from './cases';
import { loadFiamFacts, presentFiam, saveFiamAnswers } from './fiam';
import type { getWorkAccidentFiamRoute, saveWorkAccidentFiamRoute } from './fiam-routes';

export const getWorkAccidentFiam: RouteHandler<typeof getWorkAccidentFiamRoute, ApiEnv> = async (
  c
) => {
  const { clientId, caseId, victimId } = c.req.valid('param');
  const db = createDataClient(c);
  const accident = await findWorkAccident(db, clientId, caseId);
  const facts = await loadFiamFacts(db, accident, victimId, c.get('user').id);
  return c.json(presentFiam(facts), 200);
};

export const saveWorkAccidentFiam: RouteHandler<typeof saveWorkAccidentFiamRoute, ApiEnv> = async (
  c
) => {
  const { clientId, caseId, victimId } = c.req.valid('param');
  const db = createDataClient(c);
  const accident = await findWorkAccident(db, clientId, caseId);
  await saveFiamAnswers(db, accident, victimId, readWorkAccidentFiamAnswers(c.req.valid('json')));
  const facts = await loadFiamFacts(
    db,
    await findWorkAccident(db, clientId, caseId),
    victimId,
    c.get('user').id
  );
  return c.json(presentFiam(facts), 200);
};
