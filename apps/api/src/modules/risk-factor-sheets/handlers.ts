import type { RouteHandler } from '@hono/zod-openapi';
import {
  type RiskSheetAnswers,
  type RiskSheetResponse,
  settledRiskSheetAnswers,
  unansweredRiskSheetQuestions,
  type UpdateRiskSheetRequest,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';

import type { Database } from '../../database.types';
import { createDataClient, type DataClient, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { requireWritableClient } from '../clients/lookup';
import { describedWorkplaces } from '../documents/risk-factor-sheets';
import { findJobPosition, noSuchJobPosition } from '../job-positions/positions';
import { bySortOrder } from '../risk-evaluations/evaluation';
import { storedRiskSheetAnswers } from './answers';
import type {
  acceptRiskSheetSuggestionRoute,
  dismissRiskSheetSuggestionRoute,
  getRiskFactorSheetRoute,
  restoreRiskSheetSuggestionRoute,
  updateRiskFactorSheetRoute,
} from './routes';
import { riskSheetSuggestions, type SuggestionSources } from './suggestions';

interface StoredSheet {
  answers: RiskSheetAnswers;
  // When the answers changed, as the database wrote it: the save compares it to the microsecond.
  // Null without a row.
  version: string | null;
  answered: boolean;
  dismissed: string[];
}

const sheetColumns = 'answers, updated_at, dismissed_suggestions';

const toStoredSheet = (
  row: Pick<
    Database['public']['Tables']['job_position_risk_sheets']['Row'],
    'answers' | 'updated_at' | 'dismissed_suggestions'
  > | null
): StoredSheet => {
  const answers = storedRiskSheetAnswers(row?.answers);
  return {
    answers,
    version: row?.updated_at ?? null,
    // A suggestion dismissed before the first answer, or answers cleared back, leave a row with
    // none: started means an answer, as in the positions list.
    answered: Object.values(answers).some((answer) => answer !== null),
    dismissed: row?.dismissed_suggestions ?? [],
  };
};

async function loadSheet(db: DataClient, jobPositionId: string): Promise<StoredSheet> {
  const { data, error } = await db
    .from('job_position_risk_sheets')
    .select(sheetColumns)
    .eq('job_position_id', jobPositionId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'find risk-factor sheet');
  return toStoredSheet(data);
}

type Sources = SuggestionSources & { workplaceIds: string[] };

async function loadSources(
  db: DataClient,
  clientId: string,
  jobPositionId: string
): Promise<Sources> {
  const [position, evaluation, substances, workplaces, employees] = await Promise.all([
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
    db
      .from('client_workplaces')
      .select('id, is_registered_office, office_has_activity')
      .eq('client_id', clientId)
      .is('archived_at', null)
      .order('name')
      .order('id'),
    db
      .from('employees')
      .select('workplace_id')
      .eq('client_id', clientId)
      .eq('job_position_id', jobPositionId)
      .eq('status', 'active')
      .is('archived_at', null),
  ]);
  if (position.error) throw fromDatabaseError(position.error, 'find job position');
  if (workplaces.error) throw fromDatabaseError(workplaces.error, 'list workplaces');
  if (employees.error) throw fromDatabaseError(employees.error, 'list employees');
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
    workplaceIds: describedWorkplaces(
      workplaces.data.map((row) => ({
        id: row.id,
        registeredOffice: row.is_registered_office,
        officeHasActivity: row.office_has_activity,
      })),
      [...new Set(employees.data.map((employee) => employee.workplace_id))]
    ).map(({ id }) => id),
  };
}

async function toResponse(
  jobPositionId: string,
  { answers, version, answered, dismissed }: StoredSheet,
  sources: Sources
): Promise<RiskSheetResponse> {
  const suggestions = await riskSheetSuggestions(answers, sources);
  return {
    riskSheet: {
      jobPositionId,
      answers,
      unanswered: unansweredRiskSheetQuestions(answers),
      updatedAt: answered ? version : null,
    },
    suggestions: suggestions.filter(({ id }) => !dismissed.includes(id)),
    dismissedSuggestions: suggestions.filter(({ id }) => dismissed.includes(id)),
    workplaceIds: sources.workplaceIds,
  };
}

const saveAttempts = 5;

// Which follow-up answers stay depends on all the others, so each save rewrites the whole sheet,
// and only the one it read: a save that got there in between is read again and merged into.
async function saveAnswers(
  db: DataClient,
  key: { organization_id: string; client_id: string; job_position_id: string },
  changesTo: (
    saved: RiskSheetAnswers
  ) => Promise<UpdateRiskSheetRequest | undefined> | UpdateRiskSheetRequest
): Promise<StoredSheet> {
  for (let attempt = 0; attempt < saveAttempts; attempt++) {
    const stored = await loadSheet(db, key.job_position_id);
    const changes = await changesTo(stored.answers);
    if (!changes) return stored;
    const answers = settledRiskSheetAnswers({ ...stored.answers, ...changes });
    const table = db.from('job_position_risk_sheets');
    const { data, error } = stored.version
      ? await table
          .update({ answers })
          .eq('job_position_id', key.job_position_id)
          .eq('updated_at', stored.version)
          .select(sheetColumns)
          .maybeSingle()
      : await table
          .insert({ ...key, answers })
          .select(sheetColumns)
          .single();
    if (data) return toStoredSheet(data);
    if (error && error.code !== '23505') throw fromDatabaseError(error, 'save risk-factor sheet');
  }
  throw new ApiError('conflict', 'The sheet kept changing during the save. Try again.');
}

const sheetKey = (c: Context<ApiEnv>, clientId: string, jobPositionId: string) => ({
  organization_id: c.get('membership').organizationId,
  client_id: clientId,
  job_position_id: jobPositionId,
});

async function writableSheets(c: Context<ApiEnv>, clientId: string, jobPositionId: string) {
  const db = createDataClient(c);
  await requireWritableClient(db, clientId);
  await findJobPosition(db, clientId, jobPositionId);
  return db;
}

async function currentResponse(db: DataClient, clientId: string, jobPositionId: string) {
  const [sheet, sources] = await Promise.all([
    loadSheet(db, jobPositionId),
    loadSources(db, clientId, jobPositionId),
  ]);
  return toResponse(jobPositionId, sheet, sources);
}

export const getRiskFactorSheet: RouteHandler<typeof getRiskFactorSheetRoute, ApiEnv> = async (
  c
) => {
  const { clientId, jobPositionId } = c.req.valid('param');
  const db = createDataClient(c);
  await findJobPosition(db, clientId, jobPositionId);
  return c.json(await currentResponse(db, clientId, jobPositionId), 200);
};

export const updateRiskFactorSheet: RouteHandler<
  typeof updateRiskFactorSheetRoute,
  ApiEnv
> = async (c) => {
  const { clientId, jobPositionId } = c.req.valid('param');
  const body = c.req.valid('json');
  const db = await writableSheets(c, clientId, jobPositionId);
  const sheet = await saveAnswers(db, sheetKey(c, clientId, jobPositionId), () => body);
  const sources = await loadSources(db, clientId, jobPositionId);
  return c.json(await toResponse(jobPositionId, sheet, sources), 200);
};

export const acceptRiskSheetSuggestion: RouteHandler<
  typeof acceptRiskSheetSuggestionRoute,
  ApiEnv
> = async (c) => {
  const { clientId, jobPositionId, suggestionId } = c.req.valid('param');
  const db = await writableSheets(c, clientId, jobPositionId);
  const sources = await loadSources(db, clientId, jobPositionId);
  const sheet = await saveAnswers(
    db,
    sheetKey(c, clientId, jobPositionId),
    async (saved) =>
      (await riskSheetSuggestions(saved, sources)).find(({ id }) => id === suggestionId)?.answers
  );
  return c.json(await toResponse(jobPositionId, sheet, sources), 200);
};

export const dismissRiskSheetSuggestion: RouteHandler<
  typeof dismissRiskSheetSuggestionRoute,
  ApiEnv
> = async (c) => {
  const { clientId, jobPositionId, suggestionId } = c.req.valid('param');
  const db = await writableSheets(c, clientId, jobPositionId);
  const [stored, sources] = await Promise.all([
    loadSheet(db, jobPositionId),
    loadSources(db, clientId, jobPositionId),
  ]);
  const offered = await riskSheetSuggestions(stored.answers, sources);
  // Like accepting, an id no longer offered changes nothing, so no id is kept that nothing reads.
  if (!offered.some(({ id }) => id === suggestionId)) {
    return c.json(await toResponse(jobPositionId, stored, sources), 200);
  }
  const { error } = await db.rpc('dismiss_risk_sheet_suggestion', {
    p_job_position_id: jobPositionId,
    p_suggestion_id: suggestionId,
  });
  if (error) throw fromDatabaseError(error, 'dismiss risk-factor sheet suggestion');
  return c.json(await toResponse(jobPositionId, await loadSheet(db, jobPositionId), sources), 200);
};

export const restoreRiskSheetSuggestion: RouteHandler<
  typeof restoreRiskSheetSuggestionRoute,
  ApiEnv
> = async (c) => {
  const { clientId, jobPositionId, suggestionId } = c.req.valid('param');
  const db = await writableSheets(c, clientId, jobPositionId);
  const { error } = await db.rpc('restore_risk_sheet_suggestion', {
    p_job_position_id: jobPositionId,
    p_suggestion_id: suggestionId,
  });
  if (error) throw fromDatabaseError(error, 'restore risk-factor sheet suggestion');
  return c.json(await currentResponse(db, clientId, jobPositionId), 200);
};
