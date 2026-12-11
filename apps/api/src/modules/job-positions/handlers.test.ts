import {
  apiErrorResponseSchema,
  emptyRiskSheetAnswers,
  jobPositionListResponseSchema,
  jobPositionResponseSchema,
  riskSheetWorkKindAnswers,
  unansweredRiskSheetQuestions,
} from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { apiRequest } from '../../test/request';
import {
  callsTo,
  mockUpstream as mockSignedInUpstream,
  stubFetch,
  testEnv,
  testOrganizationId,
  testUser as user,
} from '../../test/upstream';
import { toTrainMatch } from '../employees/training-match';

const env = testEnv({ CORS_ORIGINS: 'http://localhost:5173, https://app.ssmusor.ro' });

const clientId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const welderId = '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f';
const accountantId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

const welder = {
  id: welderId,
  client_id: clientId,
  name: 'Sudor',
  staff_category: 'execution',
  work_zone: 'Atelier, teren',
  activities: 'Sudură electrică',
  training_interval_months: null as number | null,
  needs_protective_equipment: null as boolean | null,
  created_at: '2026-09-20T10:00:00+00:00',
  updated_at: '2026-09-20T10:00:00+00:00',
};
const accountant = {
  ...welder,
  id: accountantId,
  name: 'Contabil',
  staff_category: 'technical_administrative',
  work_zone: 'Birou',
  activities: null,
};

type Handler = (init?: RequestInit, url?: URL) => Response;

function mockUpstream(handlers: { clients?: Handler; positions?: Handler } = {}) {
  mockSignedInUpstream({
    '/rest/v1/clients': ({ init, url }) =>
      handlers.clients?.(init, url) ?? Response.json([{ id: clientId, archived_at: null }]),
    '/rest/v1/job_positions': ({ init, url }) => {
      const custom = handlers.positions?.(init, url);
      if (custom) return custom;
      // The count of current employees per position is a query of its own.
      if (url.searchParams.get('select')?.includes('employees(count)')) {
        return Response.json([
          {
            id: welderId,
            employees: [{ count: 3 }],
            to_train: [{ count: 2 }],
            job_position_equipment: [{ count: 2 }],
            instructions: [{ count: 1 }],
            fire_instructions: [{ count: 0 }],
            job_position_risk_sheets: [{ answers: riskSheetWorkKindAnswers.office.answers }],
          },
          {
            id: accountantId,
            employees: [{ count: 0 }],
            to_train: [{ count: 0 }],
            job_position_equipment: [{ count: 0 }],
            instructions: [{ count: 0 }],
            fire_instructions: [{ count: 0 }],
            job_position_risk_sheets: [],
          },
        ]);
      }
      return Response.json([accountant, welder]);
    },
  });
}

const request = (path: string, method = 'GET', body?: unknown) =>
  apiRequest(path, { method, body }, env);

const path = `/clients/${clientId}/job-positions`;
const duplicate = () =>
  Response.json(
    { code: '23505', message: 'duplicate key "job_positions_client_name_key"', details: null },
    { status: 409 }
  );

stubFetch();

describe('GET /clients/{clientId}/job-positions', () => {
  it('lists the positions by name with their current employees, archived ones left out', async () => {
    mockUpstream();
    const response = await request(path);
    expect(response.status).toBe(200);
    const { items } = jobPositionListResponseSchema.parse(await response.json());
    expect(items.map((item) => [item.name, item.staffCategory, item.employeeCount])).toEqual([
      ['Contabil', 'technical_administrative', 0],
      ['Sudor', 'execution', 3],
    ]);

    const [list, counts] = callsTo('/rest/v1/job_positions', 'GET').map(
      ({ url }) => url.searchParams
    );
    expect(list!.get('archived_at')).toBe('is.null');
    // People who left, and rows archived as mistakes, are not in a position any more.
    expect(counts!.get('employees.status')).toBe('neq.terminated');
    expect(counts!.get('employees.archived_at')).toBe('is.null');
    expect(counts!.get('instructions.domain')).toBe('eq.ssm');
    expect(counts!.get('fire_instructions.domain')).toBe('eq.su');
    expect(items.map((item) => [item.instructionCount, item.fireInstructionCount])).toEqual([
      [0, 0],
      [1, 0],
    ]);
  });

  it('lists the positions in Romanian order, which the database does not keep', async () => {
    const names = ['Șofer', 'Operator 10', 'Sudor', 'Operator 2', 'Îngrijitor', 'Inginer'];
    mockUpstream({
      positions: (_init, url) =>
        url?.searchParams.get('select')?.includes('employees(count)')
          ? Response.json([])
          : Response.json(
              names.map((name, index) => ({
                ...welder,
                id: `00000000-0000-4000-8000-00000000000${index}`,
                name,
              }))
            ),
    });
    const { items } = jobPositionListResponseSchema.parse(await (await request(path)).json());
    expect(items.map((item) => item.name)).toEqual([
      'Inginer',
      'Îngrijitor',
      'Operator 2',
      'Operator 10',
      'Sudor',
      'Șofer',
    ]);
  });

  it('counts the employees to train in each position as the workers list filters them', async () => {
    mockUpstream();
    const response = await request(path);
    const { items } = jobPositionListResponseSchema.parse(await response.json());
    expect(items.map((item) => [item.name, item.employeesToTrainCount])).toEqual([
      ['Contabil', 0],
      ['Sudor', 2],
    ]);

    const counts = callsTo('/rest/v1/job_positions', 'GET')[1]!.url.searchParams;
    expect(counts.get('select')).toContain('to_train:employee_list(count)');
    expect(counts.get('to_train.status')).toBe('neq.terminated');
    expect(counts.get('to_train.archived_at')).toBe('is.null');
    expect(counts.get('to_train.or')).toBe(`(${toTrainMatch})`);
  });

  it('counts the unanswered questions of each risk-factor sheet, all of them for a post without one', async () => {
    mockUpstream();
    const response = await request(path);
    const { items } = jobPositionListResponseSchema.parse(await response.json());
    expect(
      items.map((item) => [item.name, item.riskSheetUnansweredCount, item.riskSheetStarted])
    ).toEqual([
      ['Contabil', unansweredRiskSheetQuestions(emptyRiskSheetAnswers).length, false],
      ['Sudor', 1, true],
    ]);
  });

  it('counts a sheet as started when its one answer only opened a follow-up', async () => {
    mockUpstream({
      positions: (_init, url) =>
        url?.searchParams.get('select')?.includes('employees(count)')
          ? Response.json([
              {
                id: accountantId,
                employees: [{ count: 0 }],
                to_train: [{ count: 0 }],
                job_position_equipment: [{ count: 0 }],
                instructions: [{ count: 0 }],
                fire_instructions: [{ count: 0 }],
                job_position_risk_sheets: [{ answers: { noise: 'below_limit' } }],
              },
            ])
          : Response.json([accountant]),
    });
    const response = await request(path);
    const { items } = jobPositionListResponseSchema.parse(await response.json());
    expect(items.map((item) => [item.riskSheetUnansweredCount, item.riskSheetStarted])).toEqual([
      [unansweredRiskSheetQuestions(emptyRiskSheetAnswers).length, true],
    ]);
  });

  it('answers 404 for a client of another organization', async () => {
    mockUpstream({ clients: () => Response.json([]) });
    expect((await request(path)).status).toBe(404);
    expect(callsTo('/rest/v1/job_positions', 'GET')).toHaveLength(0);
  });
});

describe('POST /clients/{clientId}/job-positions', () => {
  it('creates a position for the caller, in the execution category unless told otherwise', async () => {
    mockUpstream({
      positions: (init) => (init?.method === 'POST' ? Response.json(welder) : undefined!),
    });
    const response = await request(path, 'POST', { name: '  Sudor ', workZone: 'Atelier, teren' });
    expect(response.status).toBe(201);
    expect(jobPositionResponseSchema.parse(await response.json()).jobPosition.employeeCount).toBe(
      0
    );
    expect(callsTo('/rest/v1/job_positions', 'POST')[0]!.body).toEqual({
      name: 'Sudor',
      staff_category: 'execution',
      work_zone: 'Atelier, teren',
      activities: null,
      training_interval_months: null,
      organization_id: testOrganizationId,
      client_id: clientId,
      created_by: user.id,
    });
  });

  it('names the field when the client already has a position of that name', async () => {
    mockUpstream({ positions: (init) => (init?.method === 'POST' ? duplicate() : undefined!) });
    const response = await request(path, 'POST', { name: 'sudor' });
    expect(response.status).toBe(409);
    const body = apiErrorResponseSchema.parse(await response.json());
    expect(body.reason).toBe('job_position_name_taken');
    expect(body.issues?.[0]?.path).toBe('name');
  });

  it('refuses an archived client and an invalid body', async () => {
    mockUpstream({ clients: () => Response.json([{ id: clientId, archived_at: '2026-09-01' }]) });
    const archived = await request(path, 'POST', { name: 'Sudor' });
    expect(archived.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await archived.json()).reason).toBe('client_archived');
    expect((await request(path, 'POST', { name: 'S' })).status).toBe(400);
    expect((await request(path, 'POST', { name: 'Sudor', staffCategory: 'office' })).status).toBe(
      400
    );
    // Execution staff are trained at least every 6 months; the other category may go to 12.
    expect(
      (await request(path, 'POST', { name: 'Sudor', trainingIntervalMonths: 12 })).status
    ).toBe(400);
    expect(callsTo('/rest/v1/job_positions', 'POST')).toHaveLength(0);
  });
});

describe('PUT /clients/{clientId}/job-positions/{jobPositionId}', () => {
  const update = (body: unknown) => request(`${path}/${welderId}`, 'PUT', body);

  it('replaces the position and leaves everything else to the database', async () => {
    mockUpstream({
      positions: (init) =>
        init?.method === 'PATCH'
          ? Response.json({ ...welder, name: 'Sudor autorizat' })
          : undefined!,
    });
    const response = await update({
      name: 'Sudor autorizat',
      staffCategory: 'execution',
      trainingIntervalMonths: 2,
    });
    expect(response.status).toBe(200);
    const { jobPosition } = jobPositionResponseSchema.parse(await response.json());
    expect([jobPosition.name, jobPosition.employeeCount]).toEqual(['Sudor autorizat', 3]);
    expect(callsTo('/rest/v1/job_positions', 'PATCH')[0]!.body).toEqual({
      name: 'Sudor autorizat',
      staff_category: 'execution',
      work_zone: null,
      activities: null,
      training_interval_months: 2,
    });
    const filter = callsTo('/rest/v1/job_positions', 'PATCH')[0]!.url.searchParams;
    expect([filter.get('id'), filter.get('client_id'), filter.get('archived_at')]).toEqual([
      `eq.${welderId}`,
      `eq.${clientId}`,
      'is.null',
    ]);
  });

  it('answers 404 for a position that is gone, and 409 for a name that is taken', async () => {
    mockUpstream({
      positions: (init) => (init?.method === 'PATCH' ? Response.json(null) : undefined!),
    });
    expect((await update({ name: 'Sudor' })).status).toBe(404);
    mockUpstream({ positions: (init) => (init?.method === 'PATCH' ? duplicate() : undefined!) });
    expect((await update({ name: 'Contabil' })).status).toBe(409);
  });

  it('passes on the refusal of the database for an archived client', async () => {
    mockUpstream({
      positions: (init) =>
        init?.method === 'PATCH'
          ? Response.json(
              { code: 'CLA01', message: 'An archived client is not changed.', details: null },
              { status: 400 }
            )
          : undefined!,
    });
    const response = await update({ name: 'Sudor' });
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('client_archived');
  });
});

describe('DELETE /clients/{clientId}/job-positions/{jobPositionId}', () => {
  const remove = () => request(`${path}/${welderId}`, 'DELETE');
  const pointedAt = () =>
    Response.json(
      { code: '23503', message: 'violates foreign key', details: null },
      { status: 409 }
    );
  const found = (init?: RequestInit, url?: URL) =>
    (init?.method ?? 'GET') === 'GET' && url?.searchParams.get('select') === 'id'
      ? Response.json({ id: welderId })
      : undefined;

  it('deletes a position nobody points at', async () => {
    mockUpstream({
      positions: (init, url) =>
        found(init, url) ??
        (init?.method === 'DELETE' ? new Response(null, { status: 204 }) : undefined!),
    });
    expect((await remove()).status).toBe(204);
    expect(callsTo('/rest/v1/job_positions', 'PATCH')).toHaveLength(0);
  });

  it('archives one that only people who left point at', async () => {
    mockUpstream({
      positions: (init, url) =>
        found(init, url) ??
        (init?.method === 'DELETE' ? pointedAt() : new Response(null, { status: 204 })),
    });
    expect((await remove()).status).toBe(204);
    const archived = callsTo('/rest/v1/job_positions', 'PATCH')[0]!.body as { archived_at: string };
    expect(Date.parse(archived.archived_at)).not.toBeNaN();
  });

  it('refuses while current employees are in it, and says so', async () => {
    mockUpstream({
      positions: (init, url) =>
        found(init, url) ??
        (init?.method === 'DELETE'
          ? pointedAt()
          : Response.json(
              { code: 'JOB01', message: 'Employees still hold this job position.', details: null },
              { status: 400 }
            )),
    });
    const response = await remove();
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('job_position_held');
  });

  it('answers 404 for a position that is not there', async () => {
    mockUpstream({
      positions: (init) => ((init?.method ?? 'GET') === 'GET' ? Response.json(null) : undefined!),
    });
    expect((await remove()).status).toBe(404);
    expect(callsTo('/rest/v1/job_positions', 'DELETE')).toHaveLength(0);
  });
});
