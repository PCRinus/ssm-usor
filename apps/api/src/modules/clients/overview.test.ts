import {
  apiErrorResponseSchema,
  clientOverviewResponseSchema,
  type DocumentReadinessResponse,
  type DocumentSet,
} from '@ssm-usor/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiRequest, testAccessToken } from '../../test/request';
import {
  callsTo,
  membershipRow,
  mockUpstream,
  stubFetch,
  testEnv,
  type UpstreamRoutes,
} from '../../test/upstream';
import { loadRiskZones } from '../risk-zones/zones';

const readiness = vi.hoisted(() => ({
  bySet: {} as Partial<Record<DocumentSet, Partial<DocumentReadinessResponse>>>,
}));

vi.mock('../documents/facts', () => ({
  loadFactsOfBothSets: vi.fn(async () => [
    { set: 'occupational_safety' },
    { set: 'fire_safety', ...fireFacts },
  ]),
}));

vi.mock('../documents/readiness', () => ({
  readinessOf: vi.fn(({ set }: { set: DocumentSet }) => ({
    ready: true,
    missing: [],
    hints: [],
    currentEmployeeCount: 0,
    workersRepresentativeClash: null,
    undecidedJobPositions: [],
    incompleteRiskEvaluations: [],
    waitingDocuments: [],
    incompleteFireSubstances: [],
    ...readiness.bySet[set],
  })),
}));

vi.mock('../risk-zones/zones', () => ({
  loadRiskZones: vi.fn(async () => ({ suggestions: [{}, {}, {}] })),
}));

const clientId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const positionId = '5c1d1b8e-2f4f-4d5c-8b8a-7d0f8f0c1a21';
const evaluationId = '9e8d7c6b-5a49-4382-a716-1f2e3d4c5b6a';
const importId = '0d9c8b7a-6f5e-4d3c-9b2a-1f0e9d8c7b6a';
const workshop = '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';
const office = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5e';
const closed = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6f';

const paperOnly = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';

const fireFacts = {
  workplaces: [
    { id: workshop, name: 'Atelier', officeHasActivity: true },
    { id: office, name: 'Sediu social', officeHasActivity: true },
    { id: paperOnly, name: 'Sediu fără activitate', officeHasActivity: false },
  ],
  fireSafety: {
    equipment: [
      { workplaceId: office, nextServiceOn: '2026-11-01' },
      { workplaceId: workshop, nextServiceOn: '2026-11-20' },
      { workplaceId: workshop, nextServiceOn: '2027-04-01' },
      { workplaceId: workshop, nextServiceOn: null },
      { workplaceId: closed, nextServiceOn: '2026-01-01' },
      { workplaceId: paperOnly, nextServiceOn: '2026-01-02' },
    ],
    installations: [
      { workplaceId: workshop, nextCheckOn: '2026-11-15' },
      { workplaceId: office, nextCheckOn: '2027-02-01' },
    ],
  },
};

const clientListRow = {
  stage: 'client',
  current_employee_count: 12,
  contract_ending_within_60_days: true,
  client_since: '2026-09-17T10:00:00+00:00',
  documentation_issued_count: 18,
  documentation_total_count: 22,
  documentation_state: 'in_progress',
  documentation_last_generated_at: '2026-09-20T10:00:00+00:00',
  fire_safety_issued_count: 0,
  fire_safety_total_count: 30,
  fire_safety_state: 'none',
  fire_safety_last_generated_at: null,
  training_employee_count: 12,
  training_untrained_count: 2,
  training_overdue_count: 1,
  training_due_count: 3,
  training_attention_count: 3,
  next_training_due_on: '2027-01-20',
};

const counted = (count: number) =>
  new Response(null, { headers: { 'Content-Range': `*/${count}` } });

function routes(overrides: UpstreamRoutes = {}): UpstreamRoutes {
  return {
    '/rest/v1/rpc/current_membership': () => [membershipRow({ role: 'owner' })],
    '/rest/v1/client_list': () => [clientListRow],
    '/rest/v1/client_documents': () => [],
    '/rest/v1/rpc/documents_behind_counts': () => ({ occupational_safety: 2, fire_safety: 1 }),
    '/rest/v1/trainings': () => [{ held_on: '2026-11-12' }],
    '/rest/v1/work_accident_cases': () => [],
    '/rest/v1/signature_requests': () => counted(4),
    '/rest/v1/client_files': () => counted(5),
    '/rest/v1/document_revisions': () => [
      {
        status: 'issued',
        issued_at: '2026-10-01T10:00:00+00:00',
        service_contract_sends: [{ sent_at: '2026-10-02T10:00:00+00:00' }],
        document_signed_copies: {
          uploaded_at: '2026-10-05T10:00:00+00:00',
          confirmed_at: '2026-10-06T10:00:00+00:00',
        },
      },
    ],
    '/rest/v1/imports': () => [
      {
        id: importId,
        status: 'confirmed',
        updated_at: '2026-12-01T10:00:00+00:00',
        confirmed_at: '2026-12-01T10:00:00+00:00',
        last_file: [],
        import_library_parts: [{ status: 'ready' }, { status: 'confirmed' }, { status: 'failed' }],
      },
    ],
    ...overrides,
  };
}

const request = (path: string) =>
  apiRequest(path, { token: testAccessToken }, testEnv({ CORS_ORIGINS: 'http://localhost:5173' }));

stubFetch();

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  readiness.bySet = {};
});

describe('GET /clients/{clientId}/overview', () => {
  it('counts where each part of the client stands', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-06T10:00:00Z'), toFake: ['Date'] });
    readiness.bySet = {
      occupational_safety: {
        missing: [
          'client.representativeName',
          'responsible.first_aid',
          'positions.equipment',
          'positions.risk_evaluation',
        ],
        undecidedJobPositions: [
          { id: positionId, name: 'Sudor', undecided: ['equipment', 'instructions'] },
        ],
        incompleteRiskEvaluations: [
          {
            evaluationId,
            kind: 'job_position',
            jobPositionId: positionId,
            name: 'Sudor',
            missing: ['factors'],
          },
        ],
      },
      fire_safety: {
        missing: ['client.representativeName', 'fire.workplaces', 'fire.equipment'],
      },
    };
    mockUpstream(
      routes({
        '/rest/v1/work_accident_cases': () => [
          {
            kind: 'accident',
            start: 'event',
            occurred_at: '2026-12-05T09:00:00Z',
            suggested_route: 'commission',
            route_override: null,
            ending: 'none',
            scene_changed: false,
            minor_statements_taken: false,
            minor_dossier_requested: false,
            missing_person_court_ruled: false,
            investigation_ended_on: null,
            dossier_returned_on: null,
            itm_approval_received_on: null,
            itm_report_received_on: null,
            work_accident_steps: [],
            work_accident_victims: [],
          },
        ],
      })
    );

    const response = await request(`/clients/${clientId}/overview`);

    expect(response.status).toBe(200);
    expect(
      callsTo('/rest/v1/document_revisions')[0]!.url.searchParams.get(
        'client_documents.work_accident_case_id'
      )
    ).toBe('is.null');
    expect(clientOverviewResponseSchema.parse(await response.json())).toEqual({
      overview: {
        currentEmployeeCount: 12,
        training: {
          employeeCount: 12,
          untrainedCount: 2,
          overdueCount: 1,
          dueCount: 3,
          attentionCount: 3,
          nextDueOn: '2027-01-20',
        },
        lastTrainingHeldOn: '2026-11-12',
        workAccidents: {
          openCount: 1,
          nearest: {
            step: 'communication',
            dueOn: '2026-12-06',
            dueAt: '2026-12-06T09:00:00.000Z',
            overdue: true,
          },
        },
        pendingSignatureCount: 4,
        documentation: {
          occupationalSafety: {
            state: 'in_progress',
            issuedCount: 18,
            totalCount: 22,
            missingDataCount: 4,
            waitingDataCount: 0,
            behindCount: 2,
          },
          fireSafety: {
            state: 'none',
            issuedCount: 0,
            totalCount: 30,
            missingDataCount: 3,
            waitingDataCount: 0,
            behindCount: 1,
          },
        },
        missingData: {
          organization: 0,
          profile: 0,
          company: 1,
          workplaces: 1,
          fireSafetyMeans: 1,
          training: 1,
          jobPositions: 1,
          riskEvaluations: 1,
          documents: 0,
          fireSafetyDocuments: 0,
        },
        fireChecks: {
          overdue: {
            equipmentCount: 2,
            installationCount: 1,
            since: '2026-11-01',
            workplaceName: 'Sediu social',
          },
          nextOn: '2027-02-01',
        },
        riskZoneSuggestionCount: 3,
        fileCount: 5,
        contract: { state: 'signed', endingWithin60Days: true },
        import: {
          id: importId,
          status: 'confirmed',
          openPartCount: 2,
          expiresAt: '2026-12-15T10:00:00.000Z',
        },
      },
    });
    const [files] = callsTo('/rest/v1/client_files');
    expect(files!.url.searchParams.get('client_id')).toBe(`eq.${clientId}`);
    expect(files!.url.searchParams.get('employee_id')).toBe('is.null');
    expect(callsTo('/rest/v1/rpc/documents_behind_counts').map((call) => call.body)).toEqual([
      { p_organization_id: membershipRow().organization_id, p_client_id: clientId },
    ]);
  });

  it('includes unresolved waiting documents (9.2 and 14) in counts and skips already generated ones', async () => {
    readiness.bySet = {
      occupational_safety: {
        missing: [],
        waitingDocuments: [
          { typeKey: 'risk_zones_record', missing: ['risk_zones.decided'] },
          {
            typeKey: 'risk_factor_sheets',
            missing: [
              'client.phone',
              'risk_factor_sheets.workplaces',
              'risk_factor_sheets.positions',
            ],
          },
        ],
        unansweredRiskSheets: {
          positions: [{ id: positionId, name: 'Sudor' }],
          workplaces: [{ id: workshop, name: 'Atelier' }],
        },
      },
      fire_safety: { missing: [] },
    };
    mockUpstream(routes());
    const first = clientOverviewResponseSchema.parse(
      await (await request(`/clients/${clientId}/overview`)).json()
    );
    expect(first.overview.documentation.occupationalSafety.missingDataCount).toBe(0);
    expect(first.overview.documentation.occupationalSafety.waitingDataCount).toBe(4);
    expect(first.overview.missingData).toMatchObject({
      company: 1,
      workplaces: 1,
      jobPositions: 1,
      riskEvaluations: 1,
    });

    mockUpstream(
      routes({
        '/rest/v1/client_documents': () => [
          { type_key: 'risk_zones_record', document_revisions: [{ status: 'issued' }] },
        ],
      })
    );
    const second = clientOverviewResponseSchema.parse(
      await (await request(`/clients/${clientId}/overview`)).json()
    );
    expect(second.overview.documentation.occupationalSafety.waitingDataCount).toBe(3);
    expect(second.overview.missingData).toMatchObject({
      company: 1,
      workplaces: 1,
      jobPositions: 1,
      riskEvaluations: 0,
    });
  });

  it('gives an import ready for review with its deadline', async () => {
    mockUpstream(
      routes({
        '/rest/v1/imports': () => [
          {
            id: importId,
            status: 'ready',
            updated_at: '2026-12-01T10:00:00+00:00',
            confirmed_at: null,
            last_file: [{ updated_at: '2026-12-02T10:00:00+00:00' }],
            import_library_parts: [],
          },
        ],
      })
    );
    const response = await request(`/clients/${clientId}/overview`);
    const { overview } = clientOverviewResponseSchema.parse(await response.json());
    expect(overview.import).toEqual({
      id: importId,
      status: 'ready',
      openPartCount: 0,
      expiresAt: '2026-12-16T10:00:00.000Z',
    });
  });

  it('counts no zone suggestions once "no zones" is declared or the client is archived', async () => {
    vi.mocked(loadRiskZones).mockResolvedValueOnce({
      state: 'none',
      suggestions: [{}, {}],
    } as never);
    mockUpstream(routes());
    const declared = clientOverviewResponseSchema.parse(
      await (await request(`/clients/${clientId}/overview`)).json()
    );
    expect(declared.overview.riskZoneSuggestionCount).toBe(0);

    mockUpstream(
      routes({
        '/rest/v1/client_list': () => [
          { ...clientListRow, archived_at: '2026-12-01T10:00:00+00:00' },
        ],
      })
    );
    const archived = clientOverviewResponseSchema.parse(
      await (await request(`/clients/${clientId}/overview`)).json()
    );
    expect(archived.overview.riskZoneSuggestionCount).toBe(0);
  });

  it('leaves the contract out for a member who is not an owner, without reading it', async () => {
    mockUpstream(
      routes({
        '/rest/v1/rpc/current_membership': () => [membershipRow({ role: 'specialist' })],
      })
    );
    const response = await request(`/clients/${clientId}/overview`);
    expect(response.status).toBe(200);
    expect(clientOverviewResponseSchema.parse(await response.json()).overview.contract).toBeNull();
    expect(callsTo('/rest/v1/document_revisions')).toEqual([]);
  });

  it('answers 404 for a client of another organization', async () => {
    mockUpstream(routes({ '/rest/v1/client_list': () => [] }));
    const response = await request(`/clients/${clientId}/overview`);
    expect(response.status).toBe(404);
    expect(apiErrorResponseSchema.parse(await response.json()).error).toBe('not_found');
  });

  it('refuses a lead', async () => {
    mockUpstream(routes({ '/rest/v1/client_list': () => [{ ...clientListRow, stage: 'lead' }] }));
    const response = await request(`/clients/${clientId}/overview`);
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('client_is_lead');
  });
});
