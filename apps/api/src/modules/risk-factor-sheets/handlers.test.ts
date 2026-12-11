import {
  apiErrorResponseSchema,
  emptyRiskSheetAnswers,
  riskSheetResponseSchema,
  unansweredRiskSheetQuestions,
} from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { apiRequest } from '../../test/request';
import {
  callsTo,
  databaseError,
  membershipRow,
  mockUpstream,
  stubFetch,
  testEnv,
  testOrganizationId,
  type UpstreamRoutes,
} from '../../test/upstream';

const clientId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const jobPositionId = '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f';
const path = `/clients/${clientId}/job-positions/${jobPositionId}/risk-factor-sheet`;
const table = '/rest/v1/job_position_risk_sheets';

const clientRow = { id: clientId, stage: 'client', archived_at: null };

// Answers as the table does: an update matches the version it names, and an insert only no row.
function sheetTable(
  initial: Record<string, unknown> | null = null,
  beforeWrite: (save: (answers: Record<string, unknown>) => void, write: number) => void = () => {},
  dismissed: string[] = []
) {
  let version = 0;
  let writes = 0;
  let row: { answers: unknown; updated_at: string; dismissed_suggestions: string[] } | null = null;
  const save = (answers: unknown) => {
    version += 1;
    row = {
      answers,
      updated_at: `2026-12-04T10:00:00.${String(version).padStart(6, '0')}+00:00`,
      dismissed_suggestions: dismissed,
    };
  };
  if (initial) save(initial);
  const routes: UpstreamRoutes = {
    [`GET ${table}`]: () => (row ? [row] : []),
    [`POST ${table}`]: ({ body }) => {
      beforeWrite(save, writes++);
      if (row) return databaseError('23505', 'duplicate key', 409);
      save((body as { answers: unknown }).answers);
      return [row];
    },
    [`PATCH ${table}`]: ({ body, url }) => {
      beforeWrite(save, writes++);
      if (url.searchParams.get('updated_at') !== `eq.${row?.updated_at}`) return [];
      save((body as { answers: unknown }).answers);
      return [row];
    },
  };
  return { routes, saved: () => row?.answers };
}

function mock(...layers: UpstreamRoutes[]) {
  mockUpstream(...layers, sheetTable().routes, {
    '/rest/v1/clients': () => [clientRow],
    '/rest/v1/job_positions': () => [
      { id: jobPositionId, needs_protective_equipment: null, activities: 'Sudură electrică' },
    ],
    '/rest/v1/risk_evaluations': () => [],
    '/rest/v1/fire_substances': () => [],
    '/rest/v1/client_workplaces': () => [],
    '/rest/v1/employees': () => [],
  });
}

const request = (method = 'GET', body?: unknown) => apiRequest(path, { method, body }, testEnv());
const read = async (response: Response) => riskSheetResponseSchema.parse(await response.json());

stubFetch();

describe('GET …/risk-factor-sheet', () => {
  it('answers every question as unanswered for a post without a sheet', async () => {
    mock();
    const response = await request();
    expect(response.status).toBe(200);
    expect((await read(response)).riskSheet).toEqual({
      jobPositionId,
      answers: emptyRiskSheetAnswers,
      unanswered: unansweredRiskSheetQuestions(emptyRiskSheetAnswers),
      updatedAt: null,
    });
  });

  it('calls a sheet whose answers were all cleared back not started', async () => {
    mock(sheetTable({ teamWork: null, hoursPerDay: null, aQuestionOfAnOlderForm: 'da' }).routes);
    expect((await read(await request())).riskSheet.updatedAt).toBeNull();
  });

  it('reads a sheet saved before a question was added or after one was dropped', async () => {
    mock(sheetTable({ teamWork: false, aQuestionOfAnOlderForm: 'da' }).routes);
    const { riskSheet } = await read(await request());
    expect(riskSheet.answers).toEqual({ ...emptyRiskSheetAnswers, teamWork: false });
  });

  it('suggests answers from the post, its evaluation and the substances of the client', async () => {
    mock({
      '/rest/v1/risk_evaluations': () => [
        {
          risk_factors: [
            {
              id: jobPositionId,
              component: 'work_environment',
              factor_group: 'Factori de risc fizic',
              description: 'Zgomot în hală',
              sort_order: 0,
              prevention_measures: [],
            },
          ],
        },
      ],
      '/rest/v1/fire_substances': () => [{ name: 'Acetonă', classification: null }],
    });
    const { suggestions } = await read(await request());
    expect(suggestions.map(({ basis }) => basis)).toEqual([
      'risk_factors',
      'activities',
      'fire_substances',
    ]);
    expect(callsTo('/rest/v1/risk_evaluations')[0]!.url.searchParams.get('job_position_id')).toBe(
      `eq.${jobPositionId}`
    );
  });

  it('names the workplaces the sheet describes, the office for a worker without one', async () => {
    const office = 'b0b0b0b0-0000-4000-8000-000000000001';
    const shop = 'b0b0b0b0-0000-4000-8000-000000000002';
    const depot = 'b0b0b0b0-0000-4000-8000-000000000003';
    mock({
      '/rest/v1/client_workplaces': () => [
        { id: depot, is_registered_office: false, office_has_activity: true },
        { id: shop, is_registered_office: false, office_has_activity: true },
        { id: office, is_registered_office: true, office_has_activity: true },
      ],
      '/rest/v1/employees': () => [{ workplace_id: shop }, { workplace_id: null }],
    });
    expect((await read(await request())).workplaceIds).toEqual([shop, office]);
    const employees = callsTo('/rest/v1/employees')[0]!.url.searchParams;
    expect(employees.get('job_position_id')).toBe(`eq.${jobPositionId}`);
    expect(employees.get('status')).toBe('eq.active');
  });

  it('answers 404 for a post that is archived or of another client', async () => {
    mock({ '/rest/v1/job_positions': () => [] });
    expect((await request()).status).toBe(404);
    expect(callsTo('/rest/v1/job_positions')[0]!.url.searchParams.get('archived_at')).toBe(
      'is.null'
    );
  });
});

describe('PATCH …/risk-factor-sheet', () => {
  it('creates the sheet with the first answer', async () => {
    mock();
    const response = await request('PATCH', { teamWork: true });
    expect(response.status).toBe(200);
    expect((await read(response)).riskSheet.answers.teamWork).toBe(true);
    expect(callsTo(table, 'POST')[0]!.body).toEqual({
      organization_id: testOrganizationId,
      client_id: clientId,
      job_position_id: jobPositionId,
      answers: { ...emptyRiskSheetAnswers, teamWork: true },
    });
  });

  it('keeps what was not sent, clears what was sent as null and drops what is no longer asked', async () => {
    const sheet = sheetTable({
      teamWork: true,
      nightShift: false,
      fieldTrips: true,
      fieldTripsDescription: 'livrări',
    });
    mock(sheet.routes);
    expect((await request('PATCH', { nightShift: null, fieldTrips: false })).status).toBe(200);
    expect(sheet.saved()).toEqual({ ...emptyRiskSheetAnswers, teamWork: true, fieldTrips: false });
  });

  it.each([
    ['the first save of the sheet', null],
    ['a change of it', { shifts: 1 }],
  ])('keeps the answer another save wrote during %s', async (_name, initial) => {
    const sheet = sheetTable(initial, (save, write) => {
      if (write === 0) save({ ...initial, nightShift: true });
    });
    mock(sheet.routes);
    expect((await request('PATCH', { teamWork: true })).status).toBe(200);
    expect(sheet.saved()).toMatchObject({ ...initial, nightShift: true, teamWork: true });
  });

  it('gives up with 409 on a sheet that changes before every attempt', async () => {
    mock(sheetTable({ shifts: 1 }, (save) => save({ shifts: 2 })).routes);
    expect((await request('PATCH', { teamWork: true })).status).toBe(409);
  });

  it('refuses an archived client, an archived post, a read-only organization and an empty body', async () => {
    mock({ '/rest/v1/clients': () => [{ ...clientRow, archived_at: '2026-12-01' }] });
    const archived = await request('PATCH', { teamWork: true });
    expect(archived.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await archived.json()).reason).toBe('client_archived');

    mock({ '/rest/v1/clients': () => [] });
    expect((await request('PATCH', { teamWork: true })).status).toBe(404);

    mock({ '/rest/v1/job_positions': () => [] });
    expect((await request('PATCH', { teamWork: true })).status).toBe(404);

    mock({
      '/rest/v1/rpc/current_membership': () => [membershipRow({ access: 'read_only' })],
    });
    const readOnly = await request('PATCH', { teamWork: true });
    expect(readOnly.status).toBe(403);
    expect(apiErrorResponseSchema.parse(await readOnly.json()).reason).toBe('read_only');

    mock();
    expect((await request('PATCH', {})).status).toBe(400);
    expect([...callsTo(table, 'POST'), ...callsTo(table, 'PATCH')]).toHaveLength(0);
  });
});

describe('POST …/risk-factor-sheet/suggestions/{suggestionId}', () => {
  const evaluation: UpstreamRoutes = {
    '/rest/v1/risk_evaluations': () => [
      {
        risk_factors: ['Tăiere cu cuțitul', 'Lovire de rafturi'].map((description, sort_order) => ({
          id: jobPositionId,
          component: 'means_of_production',
          factor_group: 'Factori de risc mecanic',
          description,
          sort_order,
          prevention_measures: [],
        })),
      },
    ],
  };
  const act = (id: string, action: string) =>
    apiRequest(`${path}/suggestions/${id}/${action}`, { method: 'POST' }, testEnv());
  const offered = async () =>
    (await read(await request())).suggestions.filter(({ question }) => question === 'risks');

  it('accepts two suggestions of one response, over what was answered since', async () => {
    const sheet = sheetTable({ risks: ['burn'] });
    mock(evaluation, sheet.routes);
    const [impact, cut] = await offered();
    expect((await request('PATCH', { risks: ['burn', 'scald'] })).status).toBe(200);
    expect((await act(impact!.id, 'accept')).status).toBe(200);
    const { riskSheet, suggestions } = await read(await act(cut!.id, 'accept'));
    expect(riskSheet.answers.risks).toEqual(['impact', 'cut', 'burn', 'scald']);
    expect(suggestions.some(({ question }) => question === 'risks')).toBe(false);
  });

  it('changes nothing for one that is no longer offered', async () => {
    const sheet = sheetTable({ risks: ['burn'] });
    mock(evaluation, sheet.routes);
    expect((await act('0123456789abcdef', 'accept')).status).toBe(200);
    expect(sheet.saved()).toEqual({ risks: ['burn'] });
  });

  it('sets the dismissed ones apart, on a post with no answers too', async () => {
    mock(evaluation);
    const [impact, cut] = await offered();
    mock(
      evaluation,
      { '/rest/v1/rpc/dismiss_risk_sheet_suggestion': () => new Response(null, { status: 204 }) },
      sheetTable({}, () => {}, [cut!.id]).routes
    );
    const response = await read(await act(cut!.id, 'dismiss'));
    expect(callsTo('/rest/v1/rpc/dismiss_risk_sheet_suggestion')[0]!.body).toEqual({
      p_job_position_id: jobPositionId,
      p_suggestion_id: cut!.id,
    });
    expect(response.dismissedSuggestions).toEqual([cut]);
    expect(response.suggestions).toContainEqual(impact);
    expect(response.suggestions).not.toContainEqual(cut);
    expect(response.riskSheet).toMatchObject({ answers: emptyRiskSheetAnswers, updatedAt: null });
  });

  it('dismisses nothing it does not offer', async () => {
    mock(evaluation, {
      '/rest/v1/rpc/dismiss_risk_sheet_suggestion': () => new Response(null, { status: 204 }),
    });
    expect((await act('0123456789abcdef', 'dismiss')).status).toBe(200);
    expect(callsTo('/rest/v1/rpc/dismiss_risk_sheet_suggestion')).toEqual([]);
  });

  it('restores one', async () => {
    mock(evaluation, {
      '/rest/v1/rpc/restore_risk_sheet_suggestion': () => new Response(null, { status: 204 }),
    });
    expect((await act('0123456789abcdef', 'restore')).status).toBe(200);
    expect(callsTo('/rest/v1/rpc/restore_risk_sheet_suggestion')[0]!.body).toEqual({
      p_job_position_id: jobPositionId,
      p_suggestion_id: '0123456789abcdef',
    });
  });

  it.each(['accept', 'dismiss', 'restore'])(
    'refuses to %s under an archived client or post, and an id of another shape',
    async (action) => {
      mock({ '/rest/v1/clients': () => [{ ...clientRow, archived_at: '2026-12-01' }] });
      expect((await act('0123456789abcdef', action)).status).toBe(409);
      mock({ '/rest/v1/job_positions': () => [] });
      expect((await act('0123456789abcdef', action)).status).toBe(404);
      mock();
      expect((await act('tăiere', action)).status).toBe(400);
    }
  );
});
