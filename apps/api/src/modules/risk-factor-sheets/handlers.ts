import type { RouteHandler } from '@hono/zod-openapi';
import {
  type RiskSheetAnswers,
  type RiskSheetResponse,
  settledRiskSheetAnswers,
  unansweredRiskSheetQuestions,
  type UpdateRiskSheetRequest,
} from '@ssm-usor/contracts';

import { createDataClient, type DataClient, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { requireWritableClient } from '../clients/lookup';
import { findJobPosition, noSuchJobPosition } from '../job-positions/positions';
import { bySortOrder } from '../risk-evaluations/evaluation';
import { storedRiskSheetAnswers } from './answers';
import type { getRiskFactorSheetRoute, updateRiskFactorSheetRoute } from './routes';
import { riskSheetSuggestions, type SuggestionSources } from './suggestions';

interface StoredSheet {
  answers: RiskSheetAnswers;
  // As the database wrote it: the save compares it to the microsecond.
  updatedAt: string | null;
}

const sheetColumns = 'answers, updated_at';

async function loadSheet(db: DataClient, jobPositionId: string): Promise<StoredSheet> {
  const { data, error } = await db
    .from('job_position_risk_sheets')
    .select(sheetColumns)
    .eq('job_position_id', jobPositionId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'find risk-factor sheet');
  return {
    answers: storedRiskSheetAnswers(data?.answers),
    updatedAt: data?.updated_at ?? null,
  };
}

async function loadSources(
  db: DataClient,
  clientId: string,
  jobPositionId: string
): Promise<SuggestionSources> {
  const [position, evaluation, substances] = await Promise.all([
    db.from('job_positions').select('activities').eq('id', jobPositionId).maybeSingle(),
    db
      .from('risk_evaluations')
      .select(
        'risk_factors(id, component, factor_group, description, sort_order, prevention_measures(id, kind, description, sort_order))'
      )
      .eq('client_id', clientId)
      .eq('job_position_id', jobPositionId)
      .maybeSingle(),
    db
      .from('fire_substances')
      .select('name, classification')
      .eq('client_id', clientId)
      .order('sort_order')
      .order('id'),
  ]);
  if (position.error) throw fromDatabaseError(position.error, 'find job position');
  if (evaluation.error) throw fromDatabaseError(evaluation.error, 'find risk evaluation');
  if (substances.error) throw fromDatabaseError(substances.error, 'list fire substances');
  if (!position.data) throw noSuchJobPosition();
  return {
    activities: position.data.activities,
    substances: substances.data,
    factors: [...(evaluation.data?.risk_factors ?? [])].sort(bySortOrder).map((factor) => ({
      component: factor.component,
      group: factor.factor_group,
      description: factor.description,
      measures: [...factor.prevention_measures].sort(bySortOrder),
    })),
  };
}

const toResponse = (
  jobPositionId: string,
  { answers, updatedAt }: StoredSheet,
  sources: SuggestionSources
): RiskSheetResponse => ({
  riskSheet: {
    jobPositionId,
    answers,
    unanswered: unansweredRiskSheetQuestions(answers),
    updatedAt,
  },
  suggestions: riskSheetSuggestions(answers, sources),
});

const saveAttempts = 5;

// Which follow-up answers stay depends on all the others, so each save rewrites the whole sheet,
// and only the one it read: a save that got there in between is read again and merged into.
async function saveAnswers(
  db: DataClient,
  key: { organization_id: string; client_id: string; job_position_id: string },
  body: UpdateRiskSheetRequest
): Promise<StoredSheet> {
  for (let attempt = 0; attempt < saveAttempts; attempt++) {
    const stored = await loadSheet(db, key.job_position_id);
    const answers = settledRiskSheetAnswers({ ...stored.answers, ...body });
    const table = db.from('job_position_risk_sheets');
    const { data, error } = stored.updatedAt
      ? await table
          .update({ answers })
          .eq('job_position_id', key.job_position_id)
          .eq('updated_at', stored.updatedAt)
          .select(sheetColumns)
          .maybeSingle()
      : await table
          .insert({ ...key, answers })
          .select(sheetColumns)
          .single();
    if (data) {
      return { answers: storedRiskSheetAnswers(data.answers), updatedAt: data.updated_at };
    }
    if (error && error.code !== '23505') throw fromDatabaseError(error, 'save risk-factor sheet');
  }
  throw new ApiError('conflict', 'The sheet kept changing during the save. Try again.');
}

export const getRiskFactorSheet: RouteHandler<typeof getRiskFactorSheetRoute, ApiEnv> = async (
  c
) => {
  const { clientId, jobPositionId } = c.req.valid('param');
  const db = createDataClient(c);
  await findJobPosition(db, clientId, jobPositionId);
  const [sheet, sources] = await Promise.all([
    loadSheet(db, jobPositionId),
    loadSources(db, clientId, jobPositionId),
  ]);
  return c.json(toResponse(jobPositionId, sheet, sources), 200);
};

export const updateRiskFactorSheet: RouteHandler<
  typeof updateRiskFactorSheetRoute,
  ApiEnv
> = async (c) => {
  const { clientId, jobPositionId } = c.req.valid('param');
  const db = createDataClient(c);
  await requireWritableClient(db, clientId);
  await findJobPosition(db, clientId, jobPositionId);
  const sheet = await saveAnswers(
    db,
    {
      organization_id: c.get('membership').organizationId,
      client_id: clientId,
      job_position_id: jobPositionId,
    },
    c.req.valid('json')
  );
  const sources = await loadSources(db, clientId, jobPositionId);
  return c.json(toResponse(jobPositionId, sheet, sources), 200);
};
