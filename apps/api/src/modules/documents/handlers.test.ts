import {
  apiErrorResponseSchema,
  clientDocumentListResponseSchema,
  clientDocumentResponseSchema,
  documentDownloadResponseSchema,
  documentReadinessResponseSchema,
  fireSafetyDocumentTypeKeys,
  generateDocumentsResponseSchema,
  periodOfDay,
  riskSheetWorkKindAnswers,
  ssmDutiesFingerprintsSchema,
} from '@ssm-usor/contracts';
import { unzipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ApiEnv } from '../../lib/env';
import { apiRequest } from '../../test/request';
import {
  callsTo,
  fetchMock,
  membershipRow,
  mockUpstream as mockSignedInUpstream,
  stubFetch,
  testEnv,
  testOrganizationId as organizationId,
  testUser as user,
  type UpstreamCall,
  upstreamCalls,
} from '../../test/upstream';
import { registerCaseFixture } from '../work-accidents/registers.fixture';
import { buildDocumentContext } from './context';
import { bankQuestions, facts as contextFacts } from './context.fixture';
import { buildFireSafetyContext, fireSafetyDocumentData } from './fire-safety';
import { printedTest } from './knowledge-tests';
import { sensitiveGroupsEvaluation, workshopEvaluation } from './risk-evaluations.fixture';

// The engine is tested in its own package, against the real templates. Here it prints the
// client, a decision's number, and the training themes whenever there are any; a template's
// file is its type key, and some types print more, as their real templates do. A name it prints
// that the data lacks is refused, as the engine does. A file's text is its bytes read as text. A
// rendered annex is its data as JSON, with its set and its text; a Word file with annexes is
// the common part's text and the annexes, as JSON.
vi.mock('@ssm-usor/document-engine', async (importOriginal) => {
  const engine = await importOriginal<typeof import('@ssm-usor/document-engine')>();
  const printedBy: Record<string, string[]> = {
    cover_decisions: ['branding', 'provider', 'workersRepresentativeDecision'],
    decision_training: ['training', 'workplaceManagers'],
    decision_workers_representative: ['workersRepresentatives'],
    general_training_material: ['riskAssessment', 'unitRisks'],
    own_instructions: ['positions'],
    training_themes: ['themes'],
    protective_equipment_list: ['positions', 'equippedPositions', 'unequippedPositionsText'],
    risk_assessment: ['positions', 'riskAssessment'],
    prevention_plan: ['riskAssessment'],
    risk_zones_record: ['riskZones'],
    ssm_duties: ['dutyAnnexes'],
    risk_factor_sheets: ['riskFactorSheets'],
    fire_cover_registers: ['provider', 'fireSafetyTechnician', 'branding', 'installationRegister'],
    fire_extinguisher_register: ['extinguisherRegister'],
    fire_registers: ['branding'],
    fire_decision_waste: ['fire'],
    fire_substances_list: ['fire'],
    fire_annual_report: ['fire'],
    fire_own_instructions: ['annexes', 'noAnnexes'],
    fire_training_themes: ['fire', 'fireThemes'],
    event_registers: ['branding', 'eventRegisters'],
  };
  const requiredPathsBy: Record<string, string[]> = {
    decision_training: ['training.periodicDuration', 'training.dayTo', 'workplaceManagers'],
    fire_cover_registers: ['provider.legalName', 'fireSafetyTechnician.name'],
    fire_decision_waste: [
      'decisionNumber',
      'fire.representativeRoleRunOn',
      'fire.designated',
      'fire.waste',
    ],
    fire_substances_list: ['fire.substances.entries'],
    fire_annual_report: ['fire.annualReport'],
    fire_training_themes: ['fireThemes'],
  };
  const hasPath = (data: Record<string, unknown>, path: string) => {
    let current: unknown = data;
    for (const segment of path.split('.')) {
      if (current === null || typeof current !== 'object' || !(segment in current)) return false;
      current = (current as Record<string, unknown>)[segment];
    }
    return current !== undefined;
  };
  class TemplateError extends Error {
    constructor(
      message: string,
      readonly missing: string[] = [],
      readonly missingPaths: string[] = missing
    ) {
      super(message);
    }
  }
  const renderMockAnnex = (
    domain: string,
    body: { blocks: { kind: string; text?: string; paragraphs?: string[] }[] },
    data: Record<string, unknown>
  ) =>
    new TextEncoder().encode(
      JSON.stringify({
        page: domain,
        ...data,
        text: body.blocks.map((block) => block.text ?? block.paragraphs!.join(' ')).join(' | '),
      })
    );
  return {
    ...engine,
    TemplateError,
    SigningAgreementDataError: class SigningAgreementDataError extends Error {},
    renderAnnex: renderMockAnnex,
    renderAnnexZip: renderMockAnnex,
    appendAnnexes: (common: Uint8Array, annexes: Uint8Array[]) =>
      new TextEncoder().encode(
        JSON.stringify({
          common: new TextDecoder().decode(common),
          annexes: annexes.map((annex) => JSON.parse(new TextDecoder().decode(annex)) as unknown),
        })
      ),
    documentText: (bytes: Uint8Array) => new TextDecoder().decode(bytes),
    printableDocx: (bytes: Uint8Array) => bytes,
    renderTemplate: (template: Uint8Array, data: Record<string, unknown>) => {
      const typeKey = new TextDecoder().decode(template);
      const printed = [
        ...new Set([
          'client',
          ...('decisionNumber' in data ? ['decisionNumber'] : []),
          ...('themes' in data ? ['themes'] : []),
          ...(printedBy[typeKey] ?? []),
        ]),
      ];
      const required = [
        ...new Set([
          'client.legalName',
          ...(typeKey.startsWith('fire_')
            ? []
            : ['client.representativeName', 'client.representativeRole']),
          ...(requiredPathsBy[typeKey] ?? printedBy[typeKey] ?? []),
        ]),
      ];
      const absent = required.filter((path) => !hasPath(data, path));
      if (absent.length > 0) {
        throw new TemplateError(`No value for ${absent.join(', ')}.`, absent, absent);
      }
      return {
        document: new Uint8Array([80, 75, 3, 4]),
        usedNames: printed,
        reads: printed.map((name) => ({ path: [name], kind: 'value' as const })),
      };
    },
  };
});

const env = testEnv({ CORS_ORIGINS: 'http://localhost:5173, https://app.ssmusor.ro' });
const clientId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

const organizationRow = {
  legal_name: 'S.C. SAFETY S.R.L.',
  legal_representative_name: 'Maria POPESCU',
  legal_representative_role: 'Administrator',
  fire_safety_technician_name: 'Radu STAN',
  fire_safety_technician_certificate: 'CT 1234/2024',
  fire_safety_authorization: null,
  risk_evaluator_name: null,
  risk_evaluator_title: null,
  risk_evaluator_certificate: null,
  phone: null,
};
const clientRow = {
  legal_name: 'S.C. PIPETECH S.R.L.',
  legal_representative_name: 'Florin TALOȘ',
  legal_representative_role: 'Administrator',
  periodic_training_minutes: 120,
  administrative_training_interval_months: 6,
  administrative_training_not_applicable: false,
  worker_training_interval_months: 3,
  worker_training_not_applicable: false,
  training_first_month: 2,
  training_day_from: 2,
  training_day_to: 7,
  caen_code: null,
  cui: '14399840',
  trade_register_number: null,
  county_code: 'TM',
  locality: 'Timișoara',
  address_line: 'Str. Lungă 5',
  contact_name: null,
  contact_phone: '0722 111 222',
  contact_email: null,
  archived_at: null,
  sensitive_groups_state: 'evaluated',
  risk_zones_state: 'none',
};
const profileRow = {
  full_name: 'Maria POPESCU',
  professional_title: 'Evaluator de risc SSM',
};
const personRow = {
  full_name: 'Florin TALOȘ',
  job_title: 'Administrator',
  roles: [
    'workplace_manager',
    'first_aid',
    'risk_evaluation_team',
    'imminent_danger',
    'fire_safety_coordinator',
    'fire_intervention_leader',
  ],
  workplace_id: null,
};

const documentId = '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f';
const revisionId = '9b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d';
const generationId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const printedClient = {
  legalName: 'S.C. PIPETECH S.R.L.',
  representativeName: 'Florin TALOȘ',
  representativeRole: 'Administrator',
};
const revisionRow = {
  id: revisionId,
  revision: 1,
  status: 'draft',
  docx_path: `${organizationId}/${clientId}/${documentId}/1.docx`,
  data_snapshot: { client: printedClient, decisionNumber: 3 },
  edited_at: null,
  issued_at: null,
  pdf_path: null,
  created_at: '2026-09-19T10:00:00+00:00',
  document_generations: { issue_date: '2026-01-19' },
  document_template_versions: {
    version: 2,
    kind: 'correction',
    note: 'Clientul este numit „unitatea”, nu „societatea”.',
  },
};
const riskSheetAnswers = {
  ...riskSheetWorkKindAnswers.office.answers,
  collectiveProtection: 'nu este cazul',
};
const positionRow = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  name: 'Sudor',
  staff_category: 'execution',
  work_zone: 'Atelier',
  activities: null,
  training_interval_months: null,
  needs_protective_equipment: true,
  needs_instructions: true,
  needs_fire_instructions: true,
  employees: [{ id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e', workplace_id: null }],
  job_position_instructions: [
    {
      module_id: 'a0a0a0a0-0000-4000-8000-000000000001',
      domain: 'ssm',
      instruction_modules: {
        title: 'Scări metalice',
        module_group: 'work_equipment',
        instruction_module_versions: [
          {
            id: 'b0b0b0b0-0000-4000-8000-000000000001',
            number: 2,
            created_at: '2026-09-26T10:00:00+00:00',
          },
        ],
      },
    },
  ],
  job_position_equipment: [
    {
      id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
      risk: 'Lovituri',
      item: 'Cască',
      quantity: 1,
      duration_months: 24,
      allocation: 'personal_inventory',
      created_at: '2026-09-24T10:00:00+00:00',
    },
  ],
};
const workplaceRow = {
  id: 'c3d4e5f6-a7b8-4c9d-8e0f-1a2b3c4d5e6f',
  name: 'Sediul social',
  is_registered_office: true,
  office_has_activity: true,
  county_code: 'TM',
  locality: 'Timișoara',
  address_line: 'Str. Lungă 5',
  activity: 'Gelaterie',
  kind: 'fixed_space',
  floor_area_m2: 120,
  extinguisher_norm: 'commercial_200',
  assembly_point: 'Parcarea din spate',
  combustible_materials: 'Cartoane',
  ignition_sources: 'Instalația electrică',
  fire_risk_equipment: 'Vitrine frigorifice',
  specific_measures: null,
  sanitary_facilities: ['toilet'] as string[] | null,
  other_sanitary_facilities: null,
  sufficient_lighting: true,
  lighting_kind: 'natural',
  room_size_varies: true,
  room_length_m: null,
  room_width_m: null,
  room_height_m: null,
  employees: [{ count: 0 }],
};
const fireSafetyRow = {
  periodic_training_hours: 2,
  administrative_training_interval_months: 3,
  worker_training_interval_months: 3,
  training_first_month: 2,
  training_day_from: 2,
  training_day_to: 7,
  smoking_policy: 'forbidden_everywhere',
  smoking_place: null,
  waste_kinds: ['deșeuri de carton, hârtie, plastic'],
  waste_contractor: null,
  waste_collectors: null,
  has_third_parties: false,
  substances_state: 'none',
};
const fireSubstanceRow = {
  id: '6c4e2a10-0000-4000-8000-000000000001',
  name: 'Propan',
  classification: 'Flam. Gas 1, H220',
  quantity: '2 butelii de 11 kg',
  physical_chemical_properties: null,
  identification_codes: null,
  health_environment_risks: null,
  protection_means: null,
  intervention_measures: null,
  extinguishing_agents: null,
  storage_place: 'Cușca metalică din curte',
  handling: null,
};
const fireEquipmentRow = {
  workplace_id: workplaceRow.id,
  kind: 'extinguisher',
  agent: 'powder',
  capacity: 6,
  wheeled: false,
  label: null,
  location: null,
  manufactured_year: null,
  last_service_on: null,
  next_service_on: null,
  maintainer: null,
};

const evaluationRow = (
  id: string,
  kind: string,
  jobPositionId: string | null,
  fixture: typeof workshopEvaluation & { workTask?: string; exposedPersons?: string }
) => ({
  id,
  kind,
  job_position_id: jobPositionId,
  name: null,
  means_of_production: fixture.meansOfProduction,
  work_environment: fixture.workEnvironment,
  exposure: fixture.exposure,
  work_task: fixture.workTask ?? null,
  exposed_persons: fixture.exposedPersons ?? null,
  // Stored out of order: the facts sort by `sort_order`.
  risk_factors: fixture.factors
    .map((factor, index) => ({
      id: `factor-${index}`,
      component: factor.component,
      factor_group: factor.group,
      description: factor.description,
      gravity_class: factor.gravityClass,
      probability_class: factor.probabilityClass,
      actions: factor.actions,
      deadline: factor.deadline,
      responsible_person: factor.responsiblePerson,
      observations: factor.observations,
      sort_order: index,
      prevention_measures: factor.measures.map((measure, order) => ({
        id: `measure-${index}-${order}`,
        ...measure,
        sort_order: order,
      })),
    }))
    .reverse(),
});
const evaluationRows = [
  evaluationRow(
    'e0e0e0e0-0000-4000-8000-000000000100',
    'sensitive_groups',
    null,
    sensitiveGroupsEvaluation
  ),
  evaluationRow(
    'e0e0e0e0-0000-4000-8000-000000000200',
    'job_position',
    positionRow.id,
    workshopEvaluation
  ),
];

const documentRow = {
  id: documentId,
  client_id: clientId,
  type_key: 'decision_first_aid',
  title: 'Decizia privind responsabilii cu primul ajutor',
  decision_number: 3,
  period: null,
  document_group: 'documentation_set',
  document_revisions: [revisionRow],
};
const templateRows = [
  {
    type_key: 'decision_first_aid',
    title: 'Decizia privind responsabilii cu primul ajutor',
    document_template_versions: [
      { id: 'v1', version: 1, storage_path: 'built-in/decision_first_aid/old.docx' },
      { id: 'v2', version: 2, storage_path: 'built-in/decision_first_aid/new.docx' },
    ],
  },
  {
    type_key: 'control_report',
    title: 'Referat de control',
    document_template_versions: [
      { id: 'v3', version: 1, storage_path: 'built-in/control_report/one.docx' },
    ],
  },
];

type Handler = (init?: RequestInit, url?: URL) => Response;

const currentEmployees =
  (total: number): Handler =>
  () =>
    new Response(null, { headers: { 'content-range': `*/${total}` } });
type Upstream =
  | 'organizations'
  | 'clients'
  | 'profile'
  | 'membership'
  | 'persons'
  | 'employees'
  | 'positions'
  | 'documents'
  | 'conditionalDocuments'
  | 'generations'
  | 'templates'
  | 'revisions'
  | 'issue'
  | 'file'
  | 'upload'
  | 'signedCopies'
  | 'moduleVersions'
  | 'ownInstructions'
  | 'fireOwnInstructions'
  | 'workplaces'
  | 'riskEvaluations'
  | 'riskZones'
  | 'eventRegisters'
  | 'riskSheets'
  | 'fireSafety'
  | 'fireEquipment'
  | 'fireInstallations'
  | 'fireSubstances'
  | 'fireMaintenanceItems'
  | 'fireBuildings'
  | 'participants'
  | 'testQuestions'
  | 'trainingRecords'
  | 'testResults'
  | 'offers';

const confirmedCopy = {
  revision_id: revisionId,
  source: 'owner',
  confirmed_at: '2026-09-21T11:00:00+00:00',
  uploaded_at: '2026-09-21T11:00:00+00:00',
};

function mockUpstream(handlers: Partial<Record<Upstream, Handler>> = {}) {
  const signedLink = ({ url }: UpstreamCall) =>
    Response.json({ signedURL: `${url.pathname.slice('/storage/v1'.length)}?token=t` });
  mockSignedInUpstream({
    '/rest/v1/rpc/current_membership': () => Response.json([membershipRow({ role: 'owner' })]),
    'POST /storage/v1/object/sign/*': signedLink,
    'POST /storage/v1/object/sign/document-templates/*': signedLink,
    // Files are read through the link just signed.
    '/storage/v1/object/sign/document-templates/*': ({ url }) =>
      new Response(new TextEncoder().encode(url.pathname.split('/').at(-2)!)),
    '/storage/v1/object/sign/*': ({ init, url }) =>
      handlers.file?.(init, url) ?? new Response(new Uint8Array([1, 2, 3])),
    'DELETE /storage/v1/object/documents*': () => Response.json([]),
    '/storage/v1/object/documents*': ({ init, url }) =>
      handlers.upload?.(init, url) ?? Response.json({ Key: 'documents/x' }),
    '/rest/v1/rpc/current_organization_has_offers': () =>
      handlers.offers?.() ?? Response.json(true),
    '/rest/v1/rpc/active_test_questions': ({ init, url }) =>
      handlers.testQuestions?.(init, url) ?? Response.json(bankQuestions('muncă', 10)),
    '/rest/v1/organizations': () => handlers.organizations?.() ?? Response.json(organizationRow),
    '/rest/v1/clients': () => handlers.clients?.() ?? Response.json(clientRow),
    '/rest/v1/organization_members': () =>
      handlers.membership?.() ?? Response.json({ user_id: user.id }),
    '/rest/v1/profiles': () => handlers.profile?.() ?? Response.json(profileRow),
    '/rest/v1/client_responsible_persons': () => handlers.persons?.() ?? Response.json([personRow]),
    '/rest/v1/client_participants': ({ init, url }) =>
      handlers.participants?.(init, url) ??
      new Response(null, { headers: { 'content-range': '*/0' } }),
    '/rest/v1/participant_invitations': () =>
      new Response(null, { headers: { 'content-range': '*/0' } }),
    '/rest/v1/employees': ({ init, url }) =>
      handlers.employees?.(init, url) ?? currentEmployees(1)(init, url),
    '/rest/v1/job_positions': ({ init, url }) =>
      handlers.positions?.(init, url) ?? Response.json([positionRow]),
    '/rest/v1/client_workplaces': ({ init, url }) =>
      handlers.workplaces?.(init, url) ?? Response.json([workplaceRow]),
    '/rest/v1/risk_evaluations': () =>
      handlers.riskEvaluations?.() ?? Response.json(evaluationRows),
    '/rest/v1/work_accident_cases': () => handlers.eventRegisters?.() ?? Response.json([]),
    '/rest/v1/risk_zones': () => handlers.riskZones?.() ?? Response.json([]),
    '/rest/v1/job_position_risk_sheets': () =>
      handlers.riskSheets?.() ??
      Response.json([{ job_position_id: positionRow.id, answers: riskSheetAnswers }]),
    '/rest/v1/client_fire_safety': () => handlers.fireSafety?.() ?? Response.json(fireSafetyRow),
    '/rest/v1/fire_equipment': ({ init, url }) =>
      handlers.fireEquipment?.(init, url) ?? Response.json([fireEquipmentRow]),
    '/rest/v1/fire_installations': () => handlers.fireInstallations?.() ?? Response.json([]),
    '/rest/v1/fire_substances': () => handlers.fireSubstances?.() ?? Response.json([]),
    '/rest/v1/fire_maintenance_items': () => handlers.fireMaintenanceItems?.() ?? Response.json([]),
    '/rest/v1/fire_buildings': () => handlers.fireBuildings?.() ?? Response.json([]),
    '/rest/v1/training_records': ({ init, url }) =>
      handlers.trainingRecords?.(init, url) ?? Response.json([]),
    '/rest/v1/test_results': ({ init, url }) =>
      handlers.testResults?.(init, url) ?? Response.json([]),
    '/rest/v1/document_generations': ({ init, url, method }) =>
      handlers.generations?.(init, url) ??
      (method === 'POST'
        ? Response.json({ id: generationId })
        : Response.json({ issue_date: '2026-01-19', first_decision_number: 3 })),
    '/rest/v1/instruction_module_versions': ({ init, url }) =>
      handlers.moduleVersions?.(init, url) ?? Response.json([]),
    '/rest/v1/document_signed_copies': ({ init, url }) =>
      handlers.signedCopies?.(init, url) ?? new Response(null, { status: 201 }),
    '/rest/v1/rpc/issue_document_revision': ({ init, url }) =>
      handlers.issue?.(init, url) ?? new Response(null, { status: 204 }),
    '/rest/v1/client_documents': ({ init, url, method }) => {
      if (method === 'GET' && isConditionalDocumentsRead(url)) {
        return handlers.conditionalDocuments?.() ?? Response.json([]);
      }
      return (
        handlers.documents?.(init, url) ??
        (method === 'POST' ? Response.json({ id: documentId }) : Response.json([documentRow]))
      );
    },
    '/rest/v1/document_templates': async ({ url }) => {
      const response = handlers.templates?.() ?? Response.json(templateRows);
      // Only the types asked for, as PostgREST answers `type_key=in.(…)`.
      const asked = url.searchParams
        .get('type_key')
        ?.match(/^in\.\((.*)\)$/)?.[1]
        ?.split(',');
      if (!asked || !response.ok) return response;
      const rows = (await response.json()) as { type_key: string }[];
      return Response.json(rows.filter((row) => asked.includes(row.type_key)));
    },
    '/rest/v1/document_revisions': ({ init, url, method }) => {
      if (method === 'GET' && url.searchParams.has('client_documents.type_key')) {
        return url.searchParams.get('client_documents.type_key') === 'eq.fire_own_instructions'
          ? (handlers.fireOwnInstructions?.() ?? Response.json([]))
          : (handlers.ownInstructions?.() ?? Response.json([]));
      }
      return (
        handlers.revisions?.(init, url) ??
        (method === 'POST'
          ? Response.json({ id: revisionId })
          : method === 'PATCH' && url.searchParams.has('select')
            ? Response.json({ id: revisionId })
            : method === 'DELETE' || method === 'PATCH'
              ? new Response(null, { status: 204 })
              : Response.json({
                  docx_path: `${organizationId}/${clientId}/${documentId}/1.docx`,
                  revision: 1,
                  client_documents: {
                    title: 'Copertă – Deciziile interne',
                    type_key: 'cover_decisions',
                  },
                }))
      );
    },
  });
}

// Gaps in what the set prints, none of them in what the decisions' cover prints.
const gapsOutsideTheCover: Partial<Record<Upstream, Handler>> = {
  clients: () => Response.json({ ...clientRow, training_day_to: null }),
  persons: () => Response.json([]),
  positions: () =>
    Response.json([
      {
        ...positionRow,
        needs_protective_equipment: null,
        needs_instructions: null,
        job_position_equipment: [],
        job_position_instructions: [],
      },
    ]),
  riskEvaluations: () => Response.json([]),
};

// Not the facts' read of which conditional documents exist, which every listing makes first.
const isConditionalDocumentsRead = (url: URL) =>
  url.pathname === '/rest/v1/client_documents' &&
  Boolean(url.searchParams.get('type_key')?.startsWith('in.'));

const calls = (pathname: string, method = 'GET') =>
  upstreamCalls().filter(
    (call) =>
      call.url.pathname.startsWith(pathname) &&
      call.method === method &&
      !isConditionalDocumentsRead(call.url)
  );

const sentBody = (pathname: string, index = 0, method = 'POST') =>
  calls(pathname, method)[index]!.body as Record<string, unknown>;

const request = (path: string, method = 'GET', body?: unknown) =>
  apiRequest(path, { method, body }, env);

stubFetch();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /clients/{clientId}/documents/readiness', () => {
  it('is ready when nothing is missing', async () => {
    mockUpstream();
    const response = await request(`/clients/${clientId}/documents/readiness`);
    expect(response.status).toBe(200);
    expect(documentReadinessResponseSchema.parse(await response.json())).toEqual({
      ready: true,
      missing: [],
      currentEmployeeCount: 1,
      hints: ['provider.riskEvaluator'],
      workersRepresentativeClash: null,
      undecidedJobPositions: [],
      incompleteRiskEvaluations: [],
      incompleteFireSubstances: [],
      workplacesWithoutExtinguisher: [],
      waitingDocuments: [],
      unansweredRiskSheets: { positions: [], workplaces: [] },
    });
    const positions = upstreamCalls()
      .map(({ url }) => url)
      .find((url) => url.pathname === '/rest/v1/job_positions')!;
    expect(positions.searchParams.get('archived_at')).toBe('is.null');
    expect(positions.searchParams.get('order')).toBe('name.asc,id.asc');
    expect(positions.searchParams.get('employees.status')).toBe('eq.active');
    expect(positions.searchParams.get('employees.archived_at')).toBe('is.null');
    const evaluations = upstreamCalls()
      .map(({ url }) => url)
      .find((url) => url.pathname === '/rest/v1/risk_evaluations')!;
    expect(evaluations.searchParams.get('client_id')).toBe(`eq.${clientId}`);
    const persons = upstreamCalls()
      .map(({ url }) => url)
      .find((url) => url.pathname === '/rest/v1/client_responsible_persons')!;
    expect(persons.searchParams.get('client_id')).toBe(`eq.${clientId}`);
    expect(persons.searchParams.get('archived_at')).toBe('is.null');
    const read = (pathname: string) =>
      upstreamCalls()
        .map(({ url }) => url)
        .find((url) => url.pathname === pathname)!;
    expect(read('/rest/v1/organizations').searchParams.get('id')).toBe(`eq.${organizationId}`);
    const specialist = read('/rest/v1/organization_members').searchParams;
    expect(specialist.get('organization_id')).toBe(`eq.${organizationId}`);
    expect(specialist.get('user_id')).toBe(`eq.${user.id}`);
  });

  it('waits only for 9.2 while the client neither lists risk zones nor declares none', async () => {
    mockUpstream({ clients: () => Response.json({ ...clientRow, risk_zones_state: 'undecided' }) });
    const response = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await response.json())).toMatchObject({
      ready: true,
      missing: [],
      waitingDocuments: [{ typeKey: 'risk_zones_record', missing: ['risk_zones.decided'] }],
    });
    const zones = upstreamCalls()
      .map(({ url }) => url)
      .find((url) => url.pathname === '/rest/v1/risk_zones')!;
    expect(zones.searchParams.get('client_id')).toBe(`eq.${clientId}`);
    expect(zones.searchParams.get('order')).toBe('created_at.asc,id.asc');
  });

  it('waits only for 14 while its sheets have questions, and names where', async () => {
    mockUpstream({
      riskSheets: () => Response.json([]),
      workplaces: () => Response.json([{ ...workplaceRow, sanitary_facilities: null }]),
    });
    const response = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await response.json())).toMatchObject({
      ready: true,
      missing: [],
      waitingDocuments: [
        {
          typeKey: 'risk_factor_sheets',
          missing: ['risk_factor_sheets.positions', 'risk_factor_sheets.workplaces'],
        },
      ],
      unansweredRiskSheets: {
        positions: [{ id: positionRow.id, name: 'Sudor' }],
        workplaces: [{ id: workplaceRow.id, name: 'Sediul social' }],
      },
    });
  });

  it('waits for the measures of a zone that would print none', async () => {
    const zone = (
      factorEvaluationId: string,
      measures: string | null,
      factorMeasures: string[] = []
    ) => ({
      name: 'Tabloul electric',
      location: null,
      measures,
      client_workplaces: null,
      risk_zone_factors: [
        {
          risk_factors: {
            id: 'f0f0f0f0-0000-4000-8000-000000000001',
            evaluation_id: factorEvaluationId,
            description: 'Electrocutare',
            gravity_class: 5,
            probability_class: 3,
            sort_order: 0,
            prevention_measures: factorMeasures.map((description, index) => ({
              id: `a0a0a0a0-0000-4000-8000-00000000000${index}`,
              kind: 'technical',
              description,
              sort_order: index,
            })),
          },
        },
      ],
    });
    const readinessWith = async (row: ReturnType<typeof zone>) => {
      mockUpstream({
        clients: () => Response.json({ ...clientRow, risk_zones_state: 'listed' }),
        riskZones: () => Response.json([row]),
      });
      const response = await request(`/clients/${clientId}/documents/readiness`);
      return documentReadinessResponseSchema.parse(await response.json()).waitingDocuments;
    };
    const archived = 'e0e0e0e0-0000-4000-8000-000000000999';
    expect(await readinessWith(zone(archived, null))).toEqual([
      { typeKey: 'risk_zones_record', missing: ['risk_zones.measures'] },
    ]);
    expect(await readinessWith(zone(archived, 'Ușa ținută încuiată.'))).toEqual([]);
    expect(await readinessWith(zone(evaluationRows[1]!.id, null))).toEqual([
      { typeKey: 'risk_zones_record', missing: ['risk_zones.measures'] },
    ]);
    expect(await readinessWith(zone(evaluationRows[1]!.id, null, ['Împământare.']))).toEqual([]);
  });

  it('drops the hint about the risk evaluator once the organization names one', async () => {
    mockUpstream({
      organizations: () =>
        Response.json({
          ...organizationRow,
          risk_evaluator_name: 'Ing. Maria IONESCU',
          risk_evaluator_title: 'evaluator de riscuri atestat',
        }),
    });
    const response = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await response.json())).toMatchObject({
      ready: true,
      hints: [],
    });
  });

  it('has no specialist when the preparer is not a member of the organization', async () => {
    mockUpstream({ membership: () => Response.json([]) });
    const response = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await response.json()).missing).toEqual([
      'specialist.name',
      'specialist.professionalTitle',
    ]);
  });

  it('lists what is missing, from each place it is filled in', async () => {
    mockUpstream({
      organizations: () => Response.json({ ...organizationRow, legal_name: null }),
      clients: () => Response.json({ ...clientRow, training_first_month: null }),
      profile: () => Response.json({ ...profileRow, professional_title: null }),
      persons: () => Response.json([{ ...personRow, roles: ['first_aid'] }]),
    });
    const response = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await response.json())).toEqual({
      ready: false,
      missing: [
        'provider.legalName',
        'specialist.professionalTitle',
        'client.trainingSchedule',
        'responsible.workplace_manager',
        'responsible.risk_evaluation_team',
        'responsible.imminent_danger',
      ],
      currentEmployeeCount: 1,
      hints: ['provider.riskEvaluator'],
      workersRepresentativeClash: null,
      undecidedJobPositions: [],
      incompleteRiskEvaluations: [],
      incompleteFireSubstances: [],
      workplacesWithoutExtinguisher: [],
      waitingDocuments: [],
      unansweredRiskSheets: { positions: [], workplaces: [] },
    });
  });

  it('names the positions whose equipment is undecided, and needs at least one position', async () => {
    mockUpstream({
      positions: () =>
        Response.json([
          positionRow,
          {
            ...positionRow,
            id: '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
            name: 'Zidar',
            needs_protective_equipment: null,
            needs_instructions: null,
            job_position_instructions: [],
            job_position_equipment: [],
          },
        ]),
    });
    const response = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await response.json())).toMatchObject({
      ready: false,
      missing: ['positions.equipment', 'positions.instructions', 'positions.risk_evaluation'],
      undecidedJobPositions: [
        {
          id: '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
          name: 'Zidar',
          undecided: ['equipment', 'instructions'],
        },
      ],
    });
    mockUpstream({ positions: () => Response.json([]) });
    const none = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await none.json()).missing).toEqual([
      'positions.any',
    ]);
  });

  it('names the evaluations that are missing or incomplete', async () => {
    const [groups, sudor] = evaluationRows;
    mockUpstream({
      riskEvaluations: () =>
        Response.json([
          {
            ...sudor,
            risk_factors: sudor!.risk_factors.map((factor) => ({
              ...factor,
              responsible_person: null,
              prevention_measures: [],
            })),
          },
        ]),
    });
    const response = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await response.json())).toMatchObject({
      ready: false,
      missing: ['risk_evaluations.sensitive_groups', 'risk_evaluations.measures'],
      incompleteRiskEvaluations: [
        {
          evaluationId: sudor!.id,
          kind: 'job_position',
          jobPositionId: positionRow.id,
          name: 'Sudor',
          missing: ['measures'],
        },
        {
          evaluationId: null,
          kind: 'sensitive_groups',
          jobPositionId: null,
          name: 'Grupuri sensibile la riscuri specifice',
          missing: ['factors'],
        },
      ],
    });
    mockUpstream({
      clients: () => Response.json({ ...clientRow, sensitive_groups_state: 'none' }),
      riskEvaluations: () =>
        Response.json([
          {
            ...sudor,
            risk_factors: sudor!.risk_factors.map((factor) => ({
              ...factor,
              prevention_measures: [],
            })),
          },
        ]),
    });
    const declared = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await declared.json())).toMatchObject({
      missing: ['risk_evaluations.measures'],
      incompleteRiskEvaluations: [{ evaluationId: sudor!.id, missing: ['measures'] }],
    });
    mockUpstream({ riskEvaluations: () => Response.json([groups]) });
    const unevaluated = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await unevaluated.json())).toMatchObject({
      missing: ['positions.risk_evaluation'],
      incompleteRiskEvaluations: [
        { evaluationId: null, jobPositionId: positionRow.id, missing: ['factors'] },
      ],
    });
  });

  it("names the workers' representative who has the legal representative's name", async () => {
    mockUpstream({
      persons: () =>
        Response.json([
          personRow,
          {
            full_name: 'Talos Florin',
            job_title: 'Vânzător',
            roles: ['workers_representative'],
            employees: { status: 'active', archived_at: null },
          },
        ]),
      employees: currentEmployees(12),
    });
    const response = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await response.json())).toMatchObject({
      missing: ['responsible.workers_representative_is_legal_representative'],
      hints: ['provider.riskEvaluator'],
      workersRepresentativeClash: {
        representativeName: 'Talos Florin',
        legalRepresentativeName: 'Florin TALOȘ',
      },
    });
  });

  it('counts the current employees in the database, all of them and per workplace', async () => {
    mockUpstream({ employees: currentEmployees(1500) });
    const response = await request(`/clients/${clientId}/documents/readiness?set=fire_safety`);
    expect(documentReadinessResponseSchema.parse(await response.json()).currentEmployeeCount).toBe(
      1500
    );
    expect(calls('/rest/v1/employees', 'GET')).toHaveLength(0);
    const [workplaces] = calls('/rest/v1/client_workplaces', 'GET');
    expect(workplaces!.url.searchParams.get('select')).toContain('employees(count)');
    expect(workplaces!.url.searchParams.get('employees.status')).toBe('eq.active');
    expect(workplaces!.url.searchParams.get('employees.archived_at')).toBe('is.null');
  });

  it('answers 404 for a client of another organization', async () => {
    mockUpstream({ clients: () => Response.json(null) });
    const response = await request(`/clients/${clientId}/documents/readiness`);
    expect(response.status).toBe(404);
    expect(apiErrorResponseSchema.parse(await response.json()).error).toBe('not_found');
  });
});

describe('GET /clients/{clientId}/documents', () => {
  it('lists the documents with their current revisions and the last generation', async () => {
    mockUpstream();
    const response = await request(`/clients/${clientId}/documents`);
    expect(response.status).toBe(200);
    const body = clientDocumentListResponseSchema.parse(await response.json());
    expect(body.lastGeneration).toEqual({ issueDate: '2026-01-19' });
    expect(body.items).toHaveLength(1);
    expect(body.currentEmployeeCount).toBe(1);
    expect(body.notApplicable).toEqual([
      'decision_workers_representative',
      'signing_regulation_annex',
    ]);
    // The documentation set only: the service contract has its own routes.
    expect(calls('/rest/v1/client_documents')[0]!.url.searchParams.get('document_group')).toBe(
      'eq.documentation_set'
    );
    const documentReads = upstreamCalls().filter(
      ({ method, url }) => method === 'GET' && url.pathname === '/rest/v1/client_documents'
    );
    expect(documentReads.some(({ url }) => isConditionalDocumentsRead(url))).toBe(true);
    for (const { url } of documentReads) {
      expect(url.searchParams.get('work_accident_case_id')).toBe('is.null');
    }
    const ownInstructions = calls('/rest/v1/document_revisions');
    expect(ownInstructions.length).toBeGreaterThan(0);
    for (const { url } of ownInstructions) {
      expect(url.searchParams.get('client_documents.work_accident_case_id')).toBe('is.null');
    }
    expect(body.items[0]).toMatchObject({
      typeKey: 'decision_first_aid',
      decisionNumber: 3,
      issued: null,
      draft: { id: revisionId, status: 'draft', issueDate: '2026-01-19', dataChanged: false },
    });
  });

  it('says documents 13 and 14 are not editable, being only regenerated', async () => {
    mockUpstream({
      documents: () =>
        Response.json([
          documentRow,
          { ...documentRow, id: revisionId, type_key: 'ssm_duties', decision_number: null },
          { ...documentRow, id: clientId, type_key: 'risk_factor_sheets', decision_number: null },
        ]),
    });
    const body = clientDocumentListResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents`)).json()
    );
    expect(body.items.map((item) => [item.typeKey, item.editable])).toEqual([
      ['decision_first_aid', true],
      ['ssm_duties', false],
      ['risk_factor_sheets', false],
    ]);
  });

  it('names the module versions the own instructions annex, and a newer one in the library', async () => {
    const moduleId = 'c1c1c1c1-0000-4000-8000-000000000001';
    const annexed = {
      id: 'c1c1c1c1-0000-4000-8000-000000000011',
      module_id: moduleId,
      number: 1,
      created_at: '2026-09-26T10:00:00+00:00',
    };
    const current = {
      ...annexed,
      id: 'c1c1c1c1-0000-4000-8000-000000000012',
      number: 2,
      created_at: '2026-10-02T10:00:00+00:00',
    };
    const snapshot = {
      annexes: [
        { number: 1, title: 'Scări metalice', versionId: annexed.id, versionDate: '26.09.2026' },
      ],
    };
    mockUpstream({
      documents: () =>
        Response.json([
          {
            ...documentRow,
            type_key: 'own_instructions',
            decision_number: null,
            period: null,
            document_revisions: [{ ...revisionRow, data_snapshot: snapshot }],
          },
        ]),
      moduleVersions: (_init, url) =>
        Response.json(url?.searchParams.get('module_id') ? [current, annexed] : [annexed]),
    });
    const body = clientDocumentListResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents`)).json()
    );
    expect(body.items[0]!.draft!.annexes).toEqual([
      {
        number: 1,
        title: 'Scări metalice',
        moduleId,
        version: { id: annexed.id, number: 1, createdAt: annexed.created_at },
        newerVersion: { number: 2, createdAt: current.created_at },
      },
    ]);
    expect(calls('/rest/v1/instruction_module_versions')[0]!.url.searchParams.get('id')).toBe(
      `in.(${annexed.id})`
    );
  });

  it('looks up no module versions when nothing is annexed', async () => {
    mockUpstream();
    const body = clientDocumentListResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents`)).json()
    );
    expect(body.items[0]!.draft!.annexes).toEqual([]);
    expect(calls('/rest/v1/instruction_module_versions')).toHaveLength(0);
  });

  it('says which template version a revision was generated from, and none for an uploaded file', async () => {
    mockUpstream();
    const generated = clientDocumentListResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents`)).json()
    );
    expect(generated.items[0]!.draft!.templateVersion).toEqual({
      version: 2,
      kind: 'correction',
      note: 'Clientul este numit „unitatea”, nu „societatea”.',
    });
    expect(calls('/rest/v1/client_documents')[0]!.url.searchParams.get('select')).toContain(
      'document_template_versions(version,kind,note)'
    );

    mockUpstream({
      documents: () =>
        Response.json([
          {
            ...documentRow,
            document_revisions: [
              { ...revisionRow, document_generations: null, document_template_versions: null },
            ],
          },
        ]),
    });
    const uploaded = clientDocumentListResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents`)).json()
    );
    expect(uploaded.items[0]!.draft!.templateVersion).toBeNull();
  });

  it('marks a draft whose printed data has changed since', async () => {
    mockUpstream({
      clients: () => Response.json({ ...clientRow, legal_representative_name: 'Alt NUME' }),
    });
    const body = clientDocumentListResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents`)).json()
    );
    expect(body.items[0]!.draft!.dataChanged).toBe(true);
  });

  it('marks a draft of the record of risk zones changed by a zone, or by the zones left undecided', async () => {
    const zoneRow = (name: string) => ({
      name,
      location: null,
      measures: 'Ușa ținută încuiată.',
      client_workplaces: null,
      risk_zone_factors: [],
    });
    const listed = async (snapshot: unknown, state: string, rows: ReturnType<typeof zoneRow>[]) => {
      mockUpstream({
        clients: () => Response.json({ ...clientRow, risk_zones_state: state }),
        riskZones: () => Response.json(rows),
        documents: () =>
          Response.json([
            {
              ...documentRow,
              type_key: 'risk_zones_record',
              title: 'Evidența zonelor cu risc ridicat și specific',
              decision_number: null,
              document_revisions: [{ ...revisionRow, data_snapshot: { riskZones: snapshot } }],
            },
          ]),
      });
      return clientDocumentListResponseSchema.parse(
        await (await request(`/clients/${clientId}/documents`)).json()
      ).items[0]!.draft!.dataChanged;
    };
    const printed = {
      state: 'listed',
      listed: true,
      none: false,
      zones: [
        {
          name: 'Tabloul electric',
          workplace: null,
          location: null,
          place: '—',
          risks: [],
          risksText: '—',
          measures: ['Ușa ținută încuiată.'],
          measuresText: 'Ușa ținută încuiată.',
        },
      ],
    };
    expect(await listed(printed, 'listed', [zoneRow('Tabloul electric')])).toBe(false);
    expect(await listed(printed, 'listed', [zoneRow('Tabloul electric general')])).toBe(true);
    expect(await listed(printed, 'undecided', [])).toBe(true);
  });

  describe('a test drafted from the question bank', () => {
    const testDraft = (questions: unknown) => () =>
      Response.json([
        {
          ...documentRow,
          type_key: 'test_hiring',
          title: 'Test de verificare a cunoștințelor la angajare',
          decision_number: null,
          document_revisions: [{ ...revisionRow, data_snapshot: { questions } }],
        },
      ]);
    const printed = printedTest('test_hiring', bankQuestions('muncă', 10)).questions;
    const listed = async () =>
      clientDocumentListResponseSchema.parse(
        await (await request(`/clients/${clientId}/documents`)).json()
      ).items[0]!.draft!.dataChanged;

    it('is unchanged while the bank prints the same questions', async () => {
      mockUpstream({ documents: testDraft(printed) });
      expect(await listed()).toBe(false);
    });

    it('is changed by an edited, hidden or new question', async () => {
      const bank = bankQuestions('muncă', 10);
      for (const changed of [
        bank.map((question, index) =>
          index === 4 ? { ...question, text: 'Un text corectat?' } : question
        ),
        bank.slice(1),
        [...bank, ...bankQuestions('incendii', 1)],
      ]) {
        mockUpstream({
          documents: testDraft(printed),
          testQuestions: () => Response.json(changed),
        });
        expect(await listed()).toBe(true);
      }
    });

    it("asks the bank of each of the set's tests for the organization", async () => {
      const asked = () =>
        calls('/rest/v1/rpc/active_test_questions', 'POST').map(({ init }) =>
          JSON.parse(String(init?.body))
        );
      mockUpstream({ documents: testDraft(printed) });
      await listed();
      expect(asked()).toEqual([
        { p_organization_id: organizationId, p_domain: 'ssm', p_test: 'hiring' },
      ]);
      fetchMock.mockClear();
      expect((await request(`/clients/${clientId}/documents?set=fire_safety`)).status).toBe(200);
      expect(asked()).toEqual([
        { p_organization_id: organizationId, p_domain: 'su', p_test: 'hiring' },
        { p_organization_id: organizationId, p_domain: 'su', p_test: 'annual' },
      ]);
    });
  });

  it('ignores data the document did not print, and the key order of jsonb', async () => {
    mockUpstream({
      persons: () => Response.json([personRow, { ...personRow, full_name: 'Ioana PETRE' }]),
      documents: () =>
        Response.json([
          {
            ...documentRow,
            document_revisions: [
              {
                ...revisionRow,
                data_snapshot: {
                  decisionNumber: 3,
                  client: {
                    representativeRole: 'Administrator',
                    representativeName: 'Florin TALOȘ',
                    legalName: 'S.C. PIPETECH S.R.L.',
                  },
                },
              },
            ],
          },
        ]),
    });
    const body = clientDocumentListResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents`)).json()
    );
    expect(body.items[0]!.draft!.dataChanged).toBe(false);
  });

  it('puts the documents in the order of the pack', async () => {
    mockUpstream({
      documents: () =>
        Response.json([
          { ...documentRow, id: crypto.randomUUID(), type_key: 'control_regulation' },
          { ...documentRow, id: crypto.randomUUID(), type_key: 'cover_decisions' },
          documentRow,
        ]),
    });
    const body = clientDocumentListResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents`)).json()
    );
    expect(body.items.map((item) => item.typeKey)).toEqual([
      'cover_decisions',
      'decision_first_aid',
      'control_regulation',
    ]);
  });
});

// In Romanian order: a letter with a diacritic after its plain letter, numbers by value.
const postNames = [
  'Inginer',
  'Îngrijitor',
  'Manager',
  'Măcelar',
  'Operator 2',
  'Operator 10',
  'Sudor',
  'Șofer',
  'Tapițer',
  'Tâmplar',
  'Țesător',
];
const shuffledPositions = () =>
  [...postNames].reverse().map((name, index) => ({
    ...positionRow,
    id: `a0000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    name,
  }));
const evaluationsOf = (positions: readonly { id: string }[]) => [
  evaluationRows[0],
  ...positions.map((position, index) =>
    evaluationRow(
      `e0e0e0e0-0000-4000-8000-${String(300 + index).padStart(12, '0')}`,
      'job_position',
      position.id,
      workshopEvaluation
    )
  ),
];
// The order in which a document's data names the posts above, each once.
const printedOrder = (data: unknown) => {
  const printed = JSON.stringify(data);
  return postNames
    .map((name) => ({ name, at: printed.search(new RegExp(`"${name}"`)) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at)
    .map(({ name }) => name);
};

describe('POST /clients/{clientId}/documents/generate', () => {
  const generate = (body: unknown = { issueDate: '2026-01-19', firstDecisionNumber: 3 }) =>
    request(`/clients/${clientId}/documents/generate`, 'POST', body);

  it('lists the posts in Romanian order, diacritics after their letter and numbers by value', async () => {
    const shuffled = shuffledPositions();
    const types = [
      'protective_equipment_list',
      'risk_assessment',
      'prevention_plan',
      'own_instructions',
    ];
    mockUpstream({
      templates: () =>
        Response.json(
          types.map((typeKey) => ({
            type_key: typeKey,
            title: typeKey,
            document_template_versions: [
              { id: typeKey, version: 1, storage_path: `built-in/${typeKey}/one.docx` },
            ],
          }))
        ),
      documents: (init) =>
        init?.method === 'POST' ? Response.json({ id: documentId }) : Response.json([]),
      positions: () => Response.json(shuffled),
      riskEvaluations: () => Response.json(evaluationsOf(shuffled)),
    });
    const merged: Record<string, unknown>[] = [];
    const engine = await import('@ssm-usor/document-engine');
    vi.spyOn(engine, 'renderTemplate').mockImplementation((_template, data) => {
      merged.push(data);
      return { document: new Uint8Array([80, 75, 3, 4]), usedNames: [], reads: [] };
    });
    expect((await generate()).status).toBe(201);
    expect(merged).toHaveLength(types.length);
    for (const data of merged) expect(printedOrder(data)).toEqual(postNames);
  });

  it('prints a name with its legal form kept on one line, and keeps the name as stored in the snapshot', async () => {
    mockUpstream({
      documents: (init) =>
        init?.method === 'POST' ? Response.json({ id: documentId }) : Response.json([]),
    });
    const merged: Record<string, unknown>[] = [];
    const engine = await import('@ssm-usor/document-engine');
    vi.spyOn(engine, 'renderTemplate').mockImplementation((_template, data) => {
      merged.push(data);
      return {
        document: new Uint8Array([80, 75, 3, 4]),
        usedNames: ['client'],
        reads: [{ path: ['client'], kind: 'value' as const }],
      };
    });
    expect((await generate()).status).toBe(201);
    expect(merged[0]?.client).toMatchObject({ legalName: 'S.C.\u00a0PIPETECH\u00a0S.R.L.' });
    expect(sentBody('/rest/v1/document_revisions', 0).data_snapshot).toEqual({
      client: printedClient,
    });
  });

  it('creates what the client lacks from the newest template versions', async () => {
    let listed = 0;
    mockUpstream({
      documents: (init) => {
        if (init?.method === 'POST') return Response.json({ id: documentId });
        listed += 1;
        // Nothing before, the new document after.
        return Response.json(listed === 1 ? [] : [documentRow]);
      },
    });
    const response = await generate();
    expect(response.status).toBe(201);
    const body = generateDocumentsResponseSchema.parse(await response.json());
    expect(body.skipped).toEqual([]);
    expect(body.created.map((item) => item.typeKey)).toEqual(['decision_first_aid']);

    expect(sentBody('/rest/v1/document_generations')).toMatchObject({
      organization_id: organizationId,
      client_id: clientId,
      issue_date: '2026-01-19',
      first_decision_number: 3,
      created_by: user.id,
    });
    // Training is 3, the evaluation team 4, first aid 5; the report form has no number.
    const documents = [0, 1].map((index) => sentBody('/rest/v1/client_documents', index));
    expect(documents).toContainEqual(
      expect.objectContaining({ type_key: 'decision_first_aid', decision_number: 5 })
    );
    expect(documents).toContainEqual(
      expect.objectContaining({ type_key: 'control_report', decision_number: null })
    );
    const revisions = [0, 1].map((index) => sentBody('/rest/v1/document_revisions', index));
    expect(revisions).toContainEqual(
      expect.objectContaining({
        template_version_id: 'v2',
        generation_id: generationId,
        revision: 1,
        docx_path: `${organizationId}/${clientId}/${documentId}/1.docx`,
        data_snapshot: { client: printedClient, decisionNumber: 5 },
      })
    );
    expect(
      calls(
        '/storage/v1/object/sign/document-templates/built-in/decision_first_aid/new.docx',
        'POST'
      )
    ).toHaveLength(1);
    expect(calls('/storage/v1/object/documents/', 'POST')).toHaveLength(2);
  });

  it('leaves out decision 1.5 under 10 current employees', async () => {
    const workersRepresentativeTemplate = {
      type_key: 'decision_workers_representative',
      title: 'Decizia privind reprezentanții lucrătorilor',
      document_template_versions: [
        {
          id: 'v4',
          version: 1,
          storage_path: 'built-in/decision_workers_representative/one.docx',
        },
      ],
    };
    mockUpstream({
      templates: () => Response.json([workersRepresentativeTemplate, templateRows[1]]),
      documents: (init) =>
        init?.method === 'POST' ? Response.json({ id: documentId }) : Response.json([]),
    });
    expect((await generate()).status).toBe(201);
    expect(sentBody('/rest/v1/client_documents')).toMatchObject({ type_key: 'control_report' });
    expect(calls('/rest/v1/client_documents', 'POST')).toHaveLength(1);
    expect(
      calls(
        '/storage/v1/object/document-templates/built-in/decision_workers_representative/one.docx'
      )
    ).toHaveLength(0);
  });

  it('makes the annex on the electronic signature only for a client with participants', async () => {
    const annexTemplate = {
      type_key: 'signing_regulation_annex',
      title:
        'Anexă la Regulamentul intern privind semnarea electronică a fișelor de instruire și a declarațiilor din cercetarea evenimentelor',
      document_template_versions: [
        { id: 'v5', version: 1, storage_path: 'built-in/signing_regulation_annex/one.docx' },
      ],
    };
    const generateWith = async (participants: number) => {
      fetchMock.mockReset();
      mockUpstream({
        templates: () => Response.json([annexTemplate, templateRows[1]]),
        documents: (init) =>
          init?.method === 'POST' ? Response.json({ id: documentId }) : Response.json([]),
        participants: () =>
          new Response(null, { headers: { 'content-range': `*/${participants}` } }),
      });
      expect((await generate()).status).toBe(201);
      return calls('/rest/v1/client_documents', 'POST').map(
        ({ init }) => (JSON.parse(String(init?.body)) as { type_key: string }).type_key
      );
    };
    expect(await generateWith(0)).toEqual(['control_report']);
    expect(await generateWith(1)).toContain('signing_regulation_annex');
  });

  it('makes the record of risk zones only once the client lists them or declares none', async () => {
    const recordTemplate = {
      type_key: 'risk_zones_record',
      title: 'Evidența zonelor cu risc ridicat și specific',
      document_template_versions: [
        { id: 'v6', version: 1, storage_path: 'built-in/risk_zones_record/one.docx' },
      ],
    };
    const generateWith = async (state: string) => {
      fetchMock.mockReset();
      mockUpstream({
        templates: () => Response.json([recordTemplate, templateRows[1]]),
        documents: (init) =>
          init?.method === 'POST' ? Response.json({ id: documentId }) : Response.json([]),
        clients: () => Response.json({ ...clientRow, risk_zones_state: state }),
      });
      expect((await generate()).status).toBe(201);
      return calls('/rest/v1/client_documents', 'POST').map(
        ({ init }) => (JSON.parse(String(init?.body)) as { type_key: string }).type_key
      );
    };
    expect(await generateWith('undecided')).toEqual(['control_report']);
    expect(await generateWith('none')).toContain('risk_zones_record');
    expect(
      calls('/rest/v1/document_revisions', 'POST').map(
        ({ body }) => (body as { data_snapshot: Record<string, unknown> }).data_snapshot.riskZones
      )
    ).toContainEqual({ state: 'none', listed: false, none: true, zones: [] });
  });

  it("keeps with document 14 each post's sheet, and marks the draft once an answer changes", async () => {
    mockUpstream({
      templates: () =>
        Response.json([
          {
            type_key: 'risk_factor_sheets',
            title: 'Lista locurilor de muncă cu riscuri profesionale',
            document_template_versions: [
              { id: 'v8', version: 1, storage_path: 'built-in/risk_factor_sheets/one.docx' },
            ],
          },
        ]),
      documents: (init) =>
        init?.method === 'POST' ? Response.json({ id: documentId }) : Response.json([]),
    });
    expect((await generate()).status).toBe(201);
    const { data_snapshot } = sentBody('/rest/v1/document_revisions', 0, 'POST') as {
      data_snapshot: { riskFactorSheets: { sheets: { positionId: string }[] } };
    };
    expect(data_snapshot.riskFactorSheets.sheets.map((sheet) => sheet.positionId)).toEqual([
      positionRow.id,
    ]);

    const changedWith = async (answers: object) => {
      mockUpstream({
        riskSheets: () => Response.json([{ job_position_id: positionRow.id, answers }]),
        documents: () =>
          Response.json([
            {
              ...documentRow,
              type_key: 'risk_factor_sheets',
              decision_number: null,
              document_revisions: [{ ...revisionRow, data_snapshot }],
            },
          ]),
      });
      return clientDocumentListResponseSchema.parse(
        await (await request(`/clients/${clientId}/documents`)).json()
      ).items[0]!.draft!.dataChanged;
    };
    expect(await changedWith(riskSheetAnswers)).toBe(false);
    expect(await changedWith({ ...riskSheetAnswers, remarks: 'Lucru la fereastră' })).toBe(true);
    expect(await changedWith({ ...riskSheetAnswers, noise: null })).toBe(true);
  });

  it('records a fingerprint of each post and role with document 13, and none with the others', async () => {
    mockUpstream({
      templates: () =>
        Response.json([
          {
            type_key: 'ssm_duties',
            title: 'Atribuții și răspunderi în domeniul securității și sănătății în muncă',
            document_template_versions: [
              { id: 'v7', version: 1, storage_path: 'built-in/ssm_duties/one.docx' },
            ],
          },
          templateRows[1],
        ]),
      documents: (init) =>
        init?.method === 'POST' ? Response.json({ id: documentId }) : Response.json([]),
    });
    expect((await generate()).status).toBe(201);
    const revisions = calls('/rest/v1/document_revisions', 'POST').map(
      ({ body }) =>
        body as {
          data_snapshot: { dutyAnnexes?: { positionId: string }[] };
          duty_fingerprints: unknown;
        }
    );
    const duties = revisions.find((revision) => revision.data_snapshot.dutyAnnexes)!;
    expect(ssmDutiesFingerprintsSchema.parse(duties.duty_fingerprints)).toMatchObject({
      annexes: duties.data_snapshot.dutyAnnexes!.map(({ positionId }) => ({ positionId })),
      roles: [
        { role: 'workplace_manager' },
        { role: 'first_aid' },
        { role: 'imminent_danger' },
        { role: 'workers_representative' },
      ],
    });
    expect(revisions.filter((revision) => revision.duty_fingerprints === null)).toHaveLength(1);
  });

  it('leaves the documents the client already has', async () => {
    mockUpstream({ templates: () => Response.json([templateRows[0]]) });
    const response = await generate();
    expect(response.status).toBe(201);
    expect(generateDocumentsResponseSchema.parse(await response.json())).toEqual({
      created: [],
      skipped: ['decision_first_aid'],
    });
    expect(calls('/rest/v1/document_generations', 'POST')).toHaveLength(0);
  });

  it('refuses while data is missing, with a reason the app can act on', async () => {
    mockUpstream({ persons: () => Response.json([]) });
    const response = await generate();
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
      'missing_document_data'
    );
    expect(calls('/rest/v1/document_generations', 'POST')).toHaveLength(0);
  });

  it.each([
    {
      posts: 'only administrative posts',
      positions: [{ ...positionRow, staff_category: 'technical_administrative' }],
      readiness: {
        ready: true,
        missing: [],
        currentEmployeeCount: 1,
        hints: ['provider.riskEvaluator'],
        workersRepresentativeClash: null,
        undecidedJobPositions: [],
        incompleteRiskEvaluations: [],
        incompleteFireSubstances: [],
        workplacesWithoutExtinguisher: [],
      },
      status: 201,
    },
    {
      posts: 'execution posts',
      positions: null,
      readiness: { ready: false, missing: ['client.trainingSchedule'] },
      status: 409,
    },
  ])(
    'needs the interval of a category only where it has posts, though marked not applicable: $posts',
    async ({ positions, readiness, status }) => {
      let created = false;
      mockUpstream({
        clients: () =>
          Response.json({
            ...clientRow,
            worker_training_interval_months: null,
            worker_training_not_applicable: true,
          }),
        ...(positions && {
          positions: () => Response.json(positions),
          employees: currentEmployees(1),
        }),
        documents: (init) => {
          if (init?.method === 'POST') {
            created = true;
            return Response.json({ id: documentId });
          }
          return Response.json(created ? [documentRow] : []);
        },
        templates: () => Response.json([templateRows[0]]),
      });

      const ready = await request(`/clients/${clientId}/documents/readiness`);
      expect(documentReadinessResponseSchema.parse(await ready.json())).toMatchObject(readiness);

      const response = await generate();
      expect(response.status).toBe(status);
      if (status === 201) {
        expect(generateDocumentsResponseSchema.parse(await response.json()).created).toHaveLength(
          1
        );
      } else {
        expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
          'missing_document_data'
        );
        expect(calls('/rest/v1/document_generations', 'POST')).toHaveLength(0);
      }
    }
  );

  it('refuses an archived client', async () => {
    mockUpstream({
      clients: () => Response.json({ ...clientRow, archived_at: '2026-09-01T00:00:00+00:00' }),
    });
    const response = await generate();
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('client_archived');
  });

  it('says so when no template is registered', async () => {
    mockUpstream({ templates: () => Response.json([]) });
    expect((await generate()).status).toBe(503);
  });

  it('takes the revision back when its file cannot be stored', async () => {
    mockUpstream({
      documents: (init) =>
        init?.method === 'POST' ? Response.json({ id: documentId }) : Response.json([]),
      templates: () => Response.json([templateRows[1]]),
      upload: () => Response.json({ statusCode: '500', message: 'down' }, { status: 500 }),
    });
    const response = await generate();
    expect(response.status).toBe(503);
    expect(calls('/rest/v1/document_revisions', 'DELETE')).toHaveLength(1);
  });

  it('validates the date and the first number', async () => {
    mockUpstream();
    expect((await generate({ issueDate: '19.01.2026' })).status).toBe(400);
    expect((await generate({ issueDate: '2026-01-19', firstDecisionNumber: 9997 })).status).toBe(
      400
    );
  });
});

describe('GET /documents/{documentId}/revisions/{revisionId}/download', () => {
  it('signs a link to the file and names it for the download', async () => {
    mockUpstream();
    const response = await request(`/documents/${documentId}/revisions/${revisionId}/download`);
    expect(response.status).toBe(200);
    const body = documentDownloadResponseSchema.parse(await response.json());
    expect(body.fileName).toBe('1.0 Copertă - Deciziile interne - rev. 1.docx');
    expect(body.expiresInSeconds).toBe(60);
    expect(body.url).toContain('https://example.supabase.co/storage/v1/object/sign/documents/');
    // The name travels in the answer; the API's download route puts it in the header.
    expect(body.url).not.toContain('download=');
  });

  it('links to the PDF of an issued revision, and says when there is none', async () => {
    const path = `${organizationId}/${clientId}/${documentId}/1`;
    const revision = (pdf_path: string | null) => () =>
      Response.json({
        docx_path: `${path}.docx`,
        pdf_path,
        revision: 1,
        client_documents: { title: 'Copertă – Deciziile interne', type_key: 'cover_decisions' },
      });
    const url = `/documents/${documentId}/revisions/${revisionId}/download?format=pdf`;

    mockUpstream({ revisions: revision(`${path}.pdf`) });
    const response = await request(url);
    expect(response.status).toBe(200);
    expect(documentDownloadResponseSchema.parse(await response.json()).fileName).toBe(
      '1.0 Copertă - Deciziile interne - rev. 1.pdf'
    );
    expect(String(calls('/storage/v1/object/sign/documents/', 'POST')[0]!.url)).toContain('1.pdf');

    mockUpstream({ revisions: revision(null) });
    expect((await request(url)).status).toBe(404);
    expect((await request(url.replace('pdf', 'odt'))).status).toBe(400);
  });

  it('answers 404 for a revision of another organization', async () => {
    mockUpstream({ revisions: () => Response.json(null) });
    const response = await request(`/documents/${documentId}/revisions/${revisionId}/download`);
    expect(response.status).toBe(404);
  });
});

const issuedRevision = {
  ...revisionRow,
  status: 'issued',
  issued_at: '2026-09-19T11:00:00+00:00',
};

const printedProvider = {
  legalName: 'S.C. SAFETY S.R.L.',
  representativeName: 'Maria POPESCU',
  representativeRole: 'Administrator',
};
const ownInstructionsSnapshot = {
  branding: true,
  issueDate: '19.01.2026',
  provider: printedProvider,
  client: printedClient,
  annexes: [
    { number: 1, title: 'Scări metalice', versionId: 'v-ladders', versionDate: '26.09.2026' },
    { number: 2, title: 'Birouri', versionId: 'v-offices', versionDate: '28.09.2026' },
  ],
  noAnnexes: false,
};
const annexedBodies: Record<string, { blocks: object[] }> = {
  'v-ladders': {
    blocks: [{ kind: 'article', paragraphs: ['Scara se verifică.', 'a) treptele;'] }],
  },
  'v-offices': {
    blocks: [
      { kind: 'heading', text: 'În timpul lucrului' },
      { kind: 'article', paragraphs: ['Ecranul se așază la nivelul ochilor.'] },
    ],
  },
};
const annexedModuleVersions = () =>
  Response.json([
    { id: 'v-offices', body: annexedBodies['v-offices'] },
    { id: 'v-ladders', body: annexedBodies['v-ladders'] },
  ]);
const annexTexts = [
  'Scara se verifică. a) treptele;',
  'În timpul lucrului | Ecranul se așază la nivelul ochilor.',
];
const annexData = (index: number) => {
  const { number, title, versionDate } = ownInstructionsSnapshot.annexes[index]!;
  return {
    page: 'ssm',
    branding: true,
    issueDate: '19.01.2026',
    provider: { ...printedProvider, legalName: 'S.C.\u00a0SAFETY\u00a0S.R.L.' },
    client: { ...printedClient, legalName: 'S.C.\u00a0PIPETECH\u00a0S.R.L.' },
    number,
    title,
    versionDate,
    text: annexTexts[index],
  };
};
const convertedFiles = (files: ArrayBuffer[]) =>
  files.map((file) => {
    const text = new TextDecoder().decode(file);
    return text.startsWith('{') ? (JSON.parse(text) as unknown) : text;
  });

describe('GET /clients/{clientId}/documents/archive', () => {
  const path = (id: string, revision: number) => `${organizationId}/${clientId}/${id}/${revision}`;
  const revision = (id: string, number: number, status: 'draft' | 'issued', pdf = false) => ({
    ...revisionRow,
    data_snapshot: revisionRow.data_snapshot as object,
    id: `${id}-r${number}`,
    revision: number,
    status,
    docx_path: `${path(id, number)}.docx`,
    pdf_path: pdf ? `${path(id, number)}.pdf` : null,
  });
  const archivedDocument = (
    id: string,
    type_key: string,
    title: string,
    document_revisions: ReturnType<typeof revision>[]
  ) => ({ ...documentRow, id, type_key, title, decision_number: null, document_revisions });
  const documents = [
    archivedDocument('own', 'own_instructions', 'Instrucțiuni proprii SSM', [
      { ...revision('own', 1, 'issued', true), data_snapshot: ownInstructionsSnapshot },
    ]),
    archivedDocument('aid', 'decision_first_aid', 'Decizia privind primul ajutor', [
      revision('aid', 1, 'draft'),
    ]),
    archivedDocument('cover', 'cover_decisions', 'Copertă – Deciziile interne', [
      revision('cover', 2, 'draft'),
      revision('cover', 1, 'issued', true),
    ]),
  ];
  const archive = (handlers: Partial<Record<Upstream, Handler>> = {}) =>
    mockUpstream({
      documents: () => Response.json(documents),
      moduleVersions: annexedModuleVersions,
      file: (_init, url) =>
        new Response(
          new TextEncoder().encode(url!.pathname.slice('/storage/v1/object/sign/documents/'.length))
        ),
      ...handlers,
    });
  const filesOf = async (response: Response) =>
    Object.fromEntries(
      Object.entries(unzipSync(new Uint8Array(await response.arrayBuffer()))).map(
        ([name, bytes]) => [name, new TextDecoder().decode(bytes)]
      )
    );

  it("holds each document's issued Word file, or its draft, in the set's order, the own instructions with their annexes", async () => {
    archive();
    const response = await request(`/clients/${clientId}/documents/archive`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/zip');
    expect(response.headers.get('Content-Disposition')).toContain(
      `filename*=UTF-8''${encodeURIComponent('S.C. PIPETECH S.R.L. - documentația SSM - Word.zip')}`
    );
    expect(await filesOf(response)).toEqual({
      '1.0 Copertă - Deciziile interne - rev. 1.docx': `${path('cover', 1)}.docx`,
      '1.3 Decizia privind primul ajutor - rev. 1 - ciornă.docx': `${path('aid', 1)}.docx`,
      '3.1 Instrucțiuni proprii SSM - rev. 1.docx': JSON.stringify({
        common: `${path('own', 1)}.docx`,
        annexes: [annexData(0), annexData(1)],
      }),
    });
    expect(calls('/rest/v1/client_documents')[0]!.url.searchParams.get('document_group')).toBe(
      'eq.documentation_set'
    );
  });

  it('holds the PDFs made at issuing, which already hold the annexes, and nothing else', async () => {
    archive();
    const response = await request(`/clients/${clientId}/documents/archive?format=pdf`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Disposition')).toContain('documentatia SSM - PDF.zip');
    expect(await filesOf(response)).toEqual({
      '1.0 Copertă - Deciziile interne - rev. 1.pdf': `${path('cover', 1)}.pdf`,
      '3.1 Instrucțiuni proprii SSM - rev. 1.pdf': `${path('own', 1)}.pdf`,
    });
    expect(calls('/rest/v1/instruction_module_versions')).toHaveLength(0);
  });

  it('takes the set asked for', async () => {
    archive({
      documents: () =>
        Response.json([
          archivedDocument('regs', 'fire_registers', 'Registre SU', [revision('regs', 1, 'draft')]),
        ]),
    });
    const response = await request(`/clients/${clientId}/documents/archive?set=fire_safety`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Disposition')).toContain('documentatia SU - Word.zip');
    expect(Object.keys(await filesOf(response))).toEqual([
      '6.1 Registre SU - rev. 1 - ciornă.docx',
    ]);
    expect(calls('/rest/v1/client_documents')[0]!.url.searchParams.get('document_group')).toBe(
      'eq.fire_safety_set'
    );
  });

  it('says when no document has a file in the format', async () => {
    archive({ documents: () => Response.json([documents[1]]) });
    const pdf = await request(`/clients/${clientId}/documents/archive?format=pdf`);
    expect(pdf.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await pdf.json()).reason).toBe('nothing_to_archive');

    archive({ documents: () => Response.json([]) });
    expect((await request(`/clients/${clientId}/documents/archive`)).status).toBe(409);
    expect((await request(`/clients/${clientId}/documents/archive?format=odt`)).status).toBe(400);
  });

  it('answers 404 for a client of another organization', async () => {
    archive({ clients: () => Response.json(null) });
    const response = await request(`/clients/${clientId}/documents/archive`);
    expect(response.status).toBe(404);
    expect(apiErrorResponseSchema.parse(await response.json()).message).toBe(
      'This client does not exist in your organization.'
    );
    expect(calls('/rest/v1/client_documents')).toHaveLength(0);
  });
});

describe('the Word files of a revision with its annexes', () => {
  const ownRevision =
    (snapshot: unknown, typeKey = 'own_instructions', title = 'Instrucțiuni proprii SSM') =>
    () =>
      Response.json({
        docx_path: `${organizationId}/${clientId}/${documentId}/1.docx`,
        data_snapshot: snapshot,
        revision: 1,
        client_documents: {
          title,
          period: null,
          type_key: typeKey,
        },
      });
  const mockOwn = (snapshot: unknown = ownInstructionsSnapshot) =>
    mockUpstream({
      revisions: ownRevision(snapshot),
      moduleVersions: annexedModuleVersions,
      file: () => new Response(new TextEncoder().encode('common part')),
    });

  it('gives the own instructions with each annex appended, named for the download', async () => {
    mockOwn();
    const response = await request(`/documents/${documentId}/revisions/${revisionId}/word`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Disposition')).toContain(
      encodeURIComponent('3.1 Instrucțiuni proprii SSM - rev. 1.docx')
    );
    expect(JSON.parse(await response.text())).toEqual({
      common: 'common part',
      annexes: [annexData(0), annexData(1)],
    });
  });

  it('keeps legal forms together in the annexes appended to the fire-safety instructions', async () => {
    const fireSafetyTechnician = { name: 'Radu STAN', certificate: 'CT 1234/2024' };
    mockUpstream({
      revisions: ownRevision(
        { ...ownInstructionsSnapshot, fireSafetyTechnician },
        'fire_own_instructions',
        'Instrucțiuni proprii SU'
      ),
      moduleVersions: annexedModuleVersions,
      file: () => new Response(new TextEncoder().encode('common part')),
    });
    const response = await request(`/documents/${documentId}/revisions/${revisionId}/word`);
    expect(response.status).toBe(200);
    expect(JSON.parse(await response.text())).toEqual({
      common: 'common part',
      annexes: [0, 1].map((index) => ({ ...annexData(index), page: 'su', fireSafetyTechnician })),
    });
  });

  it('gives a document that annexes nothing as its file', async () => {
    mockOwn({ ...ownInstructionsSnapshot, annexes: [], noAnnexes: true });
    const response = await request(`/documents/${documentId}/revisions/${revisionId}/word`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('common part');
    expect(calls('/rest/v1/instruction_module_versions')).toHaveLength(0);
  });

  it('gives one annex as the binder prints it, and 404 for a number it does not have', async () => {
    mockOwn();
    const response = await request(`/documents/${documentId}/revisions/${revisionId}/annexes/2`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Disposition')).toContain(
      encodeURIComponent(
        '3.1 Instrucțiuni proprii SSM - rev. 1 - Anexa 2 - I.P.S.S.M. Birouri.docx'
      )
    );
    expect(JSON.parse(await response.text())).toEqual(annexData(1));
    expect(
      (await request(`/documents/${documentId}/revisions/${revisionId}/annexes/3`)).status
    ).toBe(404);
  });

  it('answers 404 for a revision of another organization', async () => {
    mockUpstream({ revisions: () => Response.json(null) });
    const response = await request(`/documents/${documentId}/revisions/${revisionId}/word`);
    expect(response.status).toBe(404);
  });
});

describe('POST /documents/{documentId}/regenerate', () => {
  const regenerate = (body: unknown = {}) =>
    request(`/documents/${documentId}/regenerate`, 'POST', body);
  // The handlers read one document with maybeSingle, which takes an object.
  const oneDocument = (revisions: unknown[]) => () =>
    Response.json({ ...documentRow, document_revisions: revisions });

  it('overwrites the draft in place, keeping the date and the decision number', async () => {
    mockUpstream({ documents: oneDocument([revisionRow]) });
    const response = await regenerate();
    expect(response.status).toBe(200);
    expect(clientDocumentResponseSchema.parse(await response.json()).document.id).toBe(documentId);
    expect(sentBody('/rest/v1/document_generations')).toMatchObject({
      issue_date: '2026-01-19',
      first_decision_number: 3,
    });
    expect(calls('/rest/v1/document_revisions', 'POST')).toHaveLength(0);
    expect(sentBody('/rest/v1/document_revisions', 0, 'PATCH')).toMatchObject({
      docx_path: expect.stringMatching(new RegExp(`${documentId}/1-[0-9a-f-]+\\.docx$`)),
      template_version_id: 'v2',
      generation_id: generationId,
      data_snapshot: { client: printedClient, decisionNumber: 3 },
      duty_fingerprints: null,
      edited_at: null,
      edited_by: null,
    });
    const [upload] = calls('/storage/v1/object/documents/', 'POST');
    expect(upload!.url.pathname).toMatch(new RegExp(`${documentId}/1-[0-9a-f-]+\\.docx$`));
    expect(upload!.headers.get('x-upsert')).toBe('true');
  });

  it('starts revision 2 next to an issued revision, with a new date when given', async () => {
    mockUpstream({ documents: oneDocument([issuedRevision]) });
    const response = await regenerate({ issueDate: '2026-03-01' });
    expect(response.status).toBe(200);
    expect(sentBody('/rest/v1/document_generations')).toMatchObject({ issue_date: '2026-03-01' });
    expect(sentBody('/rest/v1/document_revisions')).toMatchObject({
      revision: 2,
      docx_path: `${organizationId}/${clientId}/${documentId}/2.docx`,
    });
    expect(calls('/rest/v1/document_revisions', 'PATCH')).toHaveLength(0);
  });

  it('takes the new revision back when its file cannot be stored', async () => {
    mockUpstream({
      documents: oneDocument([issuedRevision]),
      upload: () => Response.json({ message: 'down' }, { status: 500 }),
    });
    expect((await regenerate()).status).toBeGreaterThanOrEqual(500);
    expect(calls('/rest/v1/document_revisions', 'DELETE')).toHaveLength(1);
  });

  it('asks for a date when the document was never generated', async () => {
    mockUpstream({
      documents: oneDocument([{ ...revisionRow, document_generations: null, data_snapshot: null }]),
    });
    const response = await regenerate();
    expect(response.status).toBe(400);
    expect(apiErrorResponseSchema.parse(await response.json()).issues?.[0]?.path).toBe('issueDate');
  });

  it('refuses while data it prints is missing, naming it, and a type without a template', async () => {
    mockUpstream({
      documents: oneDocument([revisionRow]),
      clients: () => Response.json({ ...clientRow, legal_representative_role: null }),
    });
    const missing = await regenerate();
    expect(missing.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await missing.json())).toEqual({
      error: 'conflict',
      message: 'Data the documents print is missing: client.representativeRole.',
      reason: 'missing_document_data',
      missing: ['client.representativeRole'],
    });

    mockUpstream({ documents: oneDocument([revisionRow]), templates: () => Response.json([]) });
    expect((await regenerate()).status).toBe(409);
  });

  it('refuses an archived client, with the reason', async () => {
    mockUpstream({
      documents: oneDocument([revisionRow]),
      clients: () => Response.json({ ...clientRow, archived_at: '2026-09-01T00:00:00+00:00' }),
    });
    const response = await regenerate();
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('client_archived');
  });

  const ofType = (typeKey: string) => ({
    documents: () =>
      Response.json({
        ...documentRow,
        type_key: typeKey,
        decision_number: typeKey.startsWith('decision_') ? 3 : null,
        period: null,
      }),
    templates: () =>
      Response.json([
        {
          type_key: typeKey,
          title: typeKey,
          document_template_versions: [
            { id: 'v9', version: 1, storage_path: `built-in/${typeKey}/one.docx` },
          ],
        },
      ]),
  });

  it('generates the cover again while the set lacks only what the cover does not print', async () => {
    mockUpstream(gapsOutsideTheCover);
    const readiness = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await readiness.json()).missing).toEqual([
      'client.trainingSchedule',
      'responsible.workplace_manager',
      'responsible.first_aid',
      'responsible.risk_evaluation_team',
      'responsible.imminent_danger',
      'positions.equipment',
      'positions.instructions',
      'positions.risk_evaluation',
      'risk_evaluations.sensitive_groups',
    ]);

    mockUpstream({ ...gapsOutsideTheCover, ...ofType('cover_decisions') });
    const response = await regenerate();
    expect(response.status).toBe(200);
    expect(sentBody('/rest/v1/document_revisions', 0, 'PATCH').data_snapshot).toEqual({
      branding: true,
      client: printedClient,
      provider: {
        legalName: 'S.C. SAFETY S.R.L.',
        representativeName: 'Maria POPESCU',
        representativeRole: 'Administrator',
      },
      workersRepresentativeDecision: false,
    });
  });

  it('prints no SSM Ușor line for an organization that hides it', async () => {
    mockUpstream({
      ...ofType('cover_decisions'),
      organizations: () => Response.json({ ...organizationRow, prints_branding: false }),
    });
    expect((await regenerate()).status).toBe(200);
    expect(sentBody('/rest/v1/document_revisions', 0, 'PATCH').data_snapshot).toMatchObject({
      branding: false,
    });
  });

  it('refuses a document for the gaps it prints, and names only those', async () => {
    mockUpstream({ ...gapsOutsideTheCover, ...ofType('decision_training') });
    const response = await regenerate();
    expect(response.status).toBe(409);
    const body = apiErrorResponseSchema.parse(await response.json());
    expect(body.reason).toBe('missing_document_data');
    expect(body.missing).toEqual(['client.trainingSchedule', 'responsible.workplace_manager']);
    expect(calls('/rest/v1/document_generations', 'POST')).toHaveLength(0);
    expect(calls('/rest/v1/document_revisions', 'PATCH')).toHaveLength(0);
  });

  it('refuses the record of risk zones while the client has not decided, and nothing else', async () => {
    mockUpstream({
      ...ofType('risk_zones_record'),
      clients: () => Response.json({ ...clientRow, risk_zones_state: 'undecided' }),
    });
    const refused = await regenerate();
    expect(refused.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await refused.json()).missing).toEqual([
      'risk_zones.decided',
    ]);

    mockUpstream({
      ...ofType('prevention_plan'),
      clients: () => Response.json({ ...clientRow, risk_zones_state: 'undecided' }),
    });
    expect((await regenerate()).status).toBe(200);
  });

  it('refuses document 14 while a sheet has an unanswered question, and nothing else', async () => {
    const riskSheets = () =>
      Response.json([
        { job_position_id: positionRow.id, answers: { ...riskSheetAnswers, noise: null } },
      ]);
    mockUpstream({ ...ofType('risk_factor_sheets'), riskSheets });
    const refused = await regenerate();
    expect(refused.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await refused.json()).missing).toEqual([
      'risk_factor_sheets.positions',
    ]);

    mockUpstream({ ...ofType('ssm_duties'), riskSheets });
    expect((await regenerate()).status).toBe(200);
  });

  it('refuses a decision 1.5 kept under 10 employees once nobody represents the workers', async () => {
    mockUpstream(ofType('decision_workers_representative'));
    const response = await regenerate();
    expect(response.status).toBe(409);
    const body = apiErrorResponseSchema.parse(await response.json());
    expect(body.reason).toBe('missing_document_data');
    expect(body.missing).toEqual(['responsible.workers_representative']);
  });

  it('refuses the extinguisher register while a workplace has no extinguisher, as the set is refused', async () => {
    const register = {
      ...ofType('fire_extinguisher_register'),
      documents: () =>
        Response.json({
          ...documentRow,
          type_key: 'fire_extinguisher_register',
          document_group: 'fire_safety_set',
          decision_number: null,
        }),
    };
    mockUpstream({ ...register, fireEquipment: () => Response.json([]) });
    const readiness = documentReadinessResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents/readiness?set=fire_safety`)).json()
    );
    expect(readiness.missing).toContain('fire.equipment');
    const refused = await regenerate();
    expect(refused.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await refused.json()).missing).toEqual(['fire.equipment']);
    expect(calls('/rest/v1/document_revisions', 'PATCH')).toHaveLength(0);

    mockUpstream(register);
    expect((await regenerate()).status).toBe(200);
  });

  it('leaves a document that is not of the documentation set to its own page', async () => {
    mockUpstream({
      documents: () =>
        Response.json({ ...documentRow, type_key: 'service_contract', document_group: 'other' }),
    });
    expect((await regenerate()).status).toBe(409);
    expect(calls('/rest/v1/document_templates')).toHaveLength(0);
  });

  it('answers 404 for a document of another organization', async () => {
    mockUpstream({ documents: () => Response.json(null) });
    expect((await regenerate()).status).toBe(404);
  });
});

describe('the risk evaluations', () => {
  const materialId = 'f2f2f2f2-0000-4000-8000-000000000001';
  const materialTemplate = {
    type_key: 'general_training_material',
    title: 'Material de instruire introductiv-generală',
    document_template_versions: [
      { id: 'v7', version: 1, storage_path: 'built-in/general_training_material/one.docx' },
    ],
  };
  const materialDocument = (snapshot: unknown) => ({
    ...documentRow,
    id: materialId,
    type_key: 'general_training_material',
    title: materialTemplate.title,
    decision_number: null,
    period: null,
    document_revisions: [{ ...revisionRow, data_snapshot: snapshot }],
  });

  it('are recorded whole in the snapshot, so that a changed factor marks the document', async () => {
    mockUpstream({
      templates: () => Response.json([materialTemplate]),
      documents: () => Response.json(materialDocument(null)),
    });
    expect((await request(`/documents/${materialId}/regenerate`, 'POST', {})).status).toBe(200);
    const snapshot = sentBody('/rest/v1/document_revisions', 0, 'PATCH').data_snapshot as {
      riskAssessment: { evaluations: { name: string; factorCount: number }[] };
      unitRisks: { risk: string }[];
    };
    expect(
      snapshot.riskAssessment.evaluations.map((evaluation) => [
        evaluation.name,
        evaluation.factorCount,
      ])
    ).toEqual([
      ['Sudor', 12],
      ['Grupuri sensibile la riscuri specifice', 7],
    ]);
    expect(snapshot.unitRisks.map((risk) => risk.risk.slice(0, 20))).toEqual([
      'Prinderea mâinilor s',
      'Proiectarea de așchi',
      'Electrocutare prin a',
      'Ridicarea și transpo',
      'Executarea de către ',
      'Ridicarea și transpo',
    ]);

    const [groups, sudor] = evaluationRows;
    const dataChanged = async (changes: Partial<Record<Upstream, Handler>>) => {
      mockUpstream({ documents: () => Response.json([materialDocument(snapshot)]), ...changes });
      const body = clientDocumentListResponseSchema.parse(
        await (await request(`/clients/${clientId}/documents`)).json()
      );
      return body.items[0]!.draft!.dataChanged;
    };
    expect(await dataChanged({})).toBe(false);
    expect(
      await dataChanged({
        riskEvaluations: () =>
          Response.json([
            groups,
            {
              ...sudor,
              risk_factors: sudor!.risk_factors.map((factor) =>
                factor.sort_order === 11 ? { ...factor, probability_class: 1 } : factor
              ),
            },
          ]),
      })
    ).toBe(true);
    expect(await dataChanged({ workplaces: () => Response.json([]) })).toBe(true);
  });
});

describe('"Date modificate"', () => {
  it('does not mark the drafts made before the choice as out of date', async () => {
    const draft = {
      ...documentRow,
      type_key: 'event_registers',
      document_revisions: [
        { ...documentRow.document_revisions[0]!, data_snapshot: { branding: true } },
      ],
    };
    mockUpstream({
      organizations: () => Response.json({ ...organizationRow, prints_branding: false }),
      documents: () => Response.json([draft]),
    });
    const body = clientDocumentListResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents`)).json()
    );
    expect(body.items[0]!.draft!.dataChanged).toBe(false);
  });

  const draftOf = (typeKey: string, snapshot: unknown, index = 0) => ({
    ...documentRow,
    id: `d0d0d0d0-0000-4000-8000-00000000000${index}`,
    type_key: typeKey,
    title: typeKey,
    decision_number: null,
    period: null,
    document_revisions: [{ ...revisionRow, data_snapshot: snapshot }],
  });
  const snapshotOf = async (typeKey: string) => {
    mockUpstream({
      templates: () =>
        Response.json([
          {
            type_key: typeKey,
            title: typeKey,
            document_template_versions: [
              { id: 'v1', version: 1, storage_path: `built-in/${typeKey}/one.docx` },
            ],
          },
        ]),
      documents: () => Response.json(draftOf(typeKey, null)),
    });
    expect((await request(`/documents/${documentId}/regenerate`, 'POST', {})).status).toBe(200);
    return sentBody(
      '/rest/v1/document_revisions',
      calls('/rest/v1/document_revisions', 'PATCH').length - 1,
      'PATCH'
    ).data_snapshot;
  };
  const dataChanged = async (
    typeKeys: string[],
    changes: Partial<Record<Upstream, Handler>>
  ): Promise<Record<string, boolean>> => {
    const snapshots: unknown[] = [];
    for (const typeKey of typeKeys) snapshots.push(await snapshotOf(typeKey));
    mockUpstream({
      documents: () =>
        Response.json(typeKeys.map((typeKey, index) => draftOf(typeKey, snapshots[index], index))),
      ...changes,
    });
    const body = clientDocumentListResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents`)).json()
    );
    return Object.fromEntries(body.items.map((item) => [item.typeKey, item.draft!.dataChanged]));
  };

  it('marks the equipment list for an equipment item, and not the documents that print the posts', async () => {
    const renamed = {
      ...positionRow,
      job_position_equipment: [{ ...positionRow.job_position_equipment[0]!, item: 'Cască nouă' }],
    };
    expect(
      await dataChanged(['own_instructions', 'protective_equipment_list', 'risk_assessment'], {
        positions: () => Response.json([renamed]),
      })
    ).toEqual({
      own_instructions: false,
      protective_equipment_list: true,
      risk_assessment: false,
    });
  });

  it('marks what a missing evaluation concerns, and not the covers', async () => {
    const [groups] = evaluationRows;
    expect(
      await dataChanged(
        [
          'cover_decisions',
          'general_training_material',
          'own_instructions',
          'risk_assessment',
          'prevention_plan',
        ],
        { riskEvaluations: () => Response.json([groups]) }
      )
    ).toEqual({
      cover_decisions: false,
      general_training_material: true,
      own_instructions: false,
      risk_assessment: true,
      prevention_plan: true,
    });
  });

  it('marks generated 7.1 drafts as out of date when a case first enters the registers', async () => {
    const eventRegisters = () => Response.json([registerCaseFixture()]);
    expect(
      await dataChanged(['cover_event_registers', 'event_registers'], { eventRegisters })
    ).toEqual({ cover_event_registers: false, event_registers: true });
    mockUpstream({
      eventRegisters,
      documents: () =>
        Response.json([draftOf('event_registers', { client: printedClient, branding: true })]),
    });
    const list = clientDocumentListResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents`)).json()
    );
    expect(list.items[0]?.draft?.dataChanged).toBe(true);
  });

  it('marks a draft for a gap in a name it printed, and not one that printed none of it', async () => {
    expect(
      await dataChanged(['cover_decisions', 'event_registers'], {
        organizations: () => Response.json({ ...organizationRow, legal_name: null }),
      })
    ).toEqual({ cover_decisions: true, event_registers: false });
  });

  it('agrees with generating again: gaps elsewhere leave the rest of a draft to compare', async () => {
    expect(
      await dataChanged(['cover_decisions', 'decision_training'], gapsOutsideTheCover)
    ).toEqual({ cover_decisions: false, decision_training: true });
    expect(
      await dataChanged(['cover_decisions'], {
        ...gapsOutsideTheCover,
        clients: () =>
          Response.json({
            ...clientRow,
            training_day_to: null,
            legal_name: 'S.C. PIPETECH NOU S.R.L.',
          }),
      })
    ).toEqual({ cover_decisions: true });
  });
});

describe('the training themes', () => {
  const themesDocumentId = 'f1f1f1f1-0000-4000-8000-000000000001';
  const ownInstructionsRevision = {
    id: 'e1e1e1e1-0000-4000-8000-000000000001',
    revision: 1,
    data_snapshot: {
      annexes: [
        {
          number: 1,
          title: 'Scări metalice',
          versionId: 'b0b0b0b0-0000-4000-8000-000000000001',
          versionDate: '26.09.2026',
        },
      ],
    },
    client_documents: { client_id: clientId, type_key: 'own_instructions' },
  };
  const annexedVersion = {
    id: 'b0b0b0b0-0000-4000-8000-000000000001',
    module_id: 'a0a0a0a0-0000-4000-8000-000000000001',
    article_count: 14,
  };
  const themesTemplate = {
    type_key: 'training_themes',
    title: 'Tematica și programul de instruire',
    document_template_versions: [
      { id: 'v5', version: 1, storage_path: 'built-in/training_themes/one.docx' },
    ],
  };
  const ownInstructionsTemplate = {
    type_key: 'own_instructions',
    title: 'Instrucțiuni proprii de securitate și sănătate în muncă',
    document_template_versions: [
      { id: 'v6', version: 1, storage_path: 'built-in/own_instructions/one.docx' },
    ],
  };
  const themesDocument = (snapshot: unknown) => ({
    ...documentRow,
    id: themesDocumentId,
    type_key: 'training_themes',
    title: themesTemplate.title,
    decision_number: null,
    period: null,
    document_revisions: [{ ...revisionRow, data_snapshot: snapshot }],
  });
  const withOwnInstructions = {
    ownInstructions: () => Response.json([ownInstructionsRevision]),
    moduleVersions: () => Response.json([annexedVersion]),
    templates: () => Response.json([themesTemplate]),
  };
  const regenerate = () => request(`/documents/${themesDocumentId}/regenerate`, 'POST', {});

  it('are not generated again while the client has no own instructions revision', async () => {
    mockUpstream({
      documents: () => Response.json(themesDocument(null)),
      templates: () => Response.json([themesTemplate]),
    });
    const response = await regenerate();
    expect(response.status).toBe(409);
    const body = apiErrorResponseSchema.parse(await response.json());
    expect(body.reason).toBe('missing_document_data');
    expect(body.missing).toEqual(['documents.own_instructions']);
    expect(calls('/rest/v1/document_generations', 'POST')).toHaveLength(0);
  });

  it('list the posts in Romanian order', async () => {
    mockUpstream({
      ...withOwnInstructions,
      documents: () => Response.json(themesDocument(null)),
      positions: () => Response.json(shuffledPositions()),
      riskEvaluations: () => Response.json(evaluationsOf(shuffledPositions())),
    });
    expect((await regenerate()).status).toBe(200);
    const { themes } = sentBody('/rest/v1/document_revisions', 0, 'PATCH').data_snapshot as {
      themes: { positions: { name: string }[] };
    };
    expect(themes.positions.map((position) => position.name)).toEqual(postNames);
  });

  it("cite the newest own instructions revision, with the modules it annexes at their versions' counts", async () => {
    mockUpstream({ ...withOwnInstructions, documents: () => Response.json(themesDocument(null)) });
    expect((await regenerate()).status).toBe(200);

    const [ownInstructionsCall] = calls('/rest/v1/document_revisions');
    const query = ownInstructionsCall!.url.searchParams;
    expect(query.get('client_documents.client_id')).toBe(`eq.${clientId}`);
    expect(query.get('client_documents.type_key')).toBe('eq.own_instructions');
    expect(query.get('order')).toBe('revision.desc');
    expect(calls('/rest/v1/instruction_module_versions')[0]!.url.searchParams.get('id')).toBe(
      `in.(${annexedVersion.id})`
    );

    const { themes } = sentBody('/rest/v1/document_revisions', 0, 'PATCH').data_snapshot as {
      themes: Record<string, unknown>;
    };
    expect(themes).toEqual({
      ownInstructionsRevision: {
        id: ownInstructionsRevision.id,
        number: 1,
        versionIds: [annexedVersion.id],
      },
      annexTitles: 'I.P.S.S.M. Scări metalice',
      hasAnnexes: true,
      positions: [
        {
          name: 'Sudor',
          workZone: 'Atelier',
          trainer: 'Florin TALOȘ – conducătorul locului\u00a0de\u00a0muncă',
          modules: [{ citation: 'I.P.S.S.M. Scări metalice, Art.\u00a01\u00a0–\u00a014' }],
          intervalLabel: '3 luni',
          sessions: [
            [
              'FEBRUARIE',
              'I.P.S.S.M. Art.\u00a01\u00a0–\u00a095; I.P.S.S.M. Scări metalice, Art.\u00a01\u00a0–\u00a014',
            ],
            [
              'MAI',
              'I.P.S.S.M. Art.\u00a096\u00a0–\u00a0159; I.P.S.S.M. Scări metalice, Art.\u00a01\u00a0–\u00a014',
            ],
            [
              'AUGUST',
              'I.P.S.S.M. Art.\u00a0160\u00a0–\u00a0235; I.P.S.S.M. Scări metalice, Art.\u00a01\u00a0–\u00a014',
            ],
            [
              'NOIEMBRIE',
              'I.P.S.S.M. Art.\u00a0236\u00a0–\u00a0290; I.P.S.S.M. Scări metalice, Art.\u00a01\u00a0–\u00a014',
            ],
          ].map(([month, content]) => ({ month, content, duration: '120 min' })),
        },
      ],
    });
  });

  it('are out of date once the own instructions, a position or the schedule change', async () => {
    mockUpstream({ ...withOwnInstructions, documents: () => Response.json(themesDocument(null)) });
    await regenerate();
    const snapshot = sentBody('/rest/v1/document_revisions', 0, 'PATCH').data_snapshot;

    const dataChanged = async (changes: Partial<Record<Upstream, Handler>>) => {
      mockUpstream({
        ...withOwnInstructions,
        documents: () => Response.json([themesDocument(snapshot)]),
        ...changes,
      });
      const body = clientDocumentListResponseSchema.parse(
        await (await request(`/clients/${clientId}/documents`)).json()
      );
      return body.items[0]!.draft!.dataChanged;
    };
    expect(await dataChanged({})).toBe(false);
    expect(
      await dataChanged({
        ownInstructions: () =>
          Response.json([
            {
              ...ownInstructionsRevision,
              id: 'e1e1e1e1-0000-4000-8000-000000000002',
              revision: 2,
            },
          ]),
      })
    ).toBe(true);
    expect(await dataChanged({ ownInstructions: () => Response.json([]) })).toBe(true);
    const newerVersion = { ...annexedVersion, id: 'b0b0b0b0-0000-4000-8000-000000000002' };
    expect(
      await dataChanged({
        ownInstructions: () =>
          Response.json([
            {
              ...ownInstructionsRevision,
              data_snapshot: {
                annexes: [
                  {
                    ...ownInstructionsRevision.data_snapshot.annexes[0],
                    versionId: newerVersion.id,
                  },
                ],
              },
            },
          ]),
        moduleVersions: () => Response.json([newerVersion]),
      })
    ).toBe(true);
    expect(
      await dataChanged({
        positions: () => Response.json([{ ...positionRow, name: 'Sudor autogen' }]),
      })
    ).toBe(true);
    expect(
      await dataChanged({
        positions: () => Response.json([{ ...positionRow, job_position_instructions: [] }]),
      })
    ).toBe(true);
    expect(
      await dataChanged({
        moduleVersions: () => Response.json([{ ...annexedVersion, article_count: 15 }]),
      })
    ).toBe(true);
    expect(
      await dataChanged({ clients: () => Response.json({ ...clientRow, training_first_month: 3 }) })
    ).toBe(true);
    expect(
      await dataChanged({
        clients: () => Response.json({ ...clientRow, periodic_training_minutes: 90 }),
      })
    ).toBe(true);
  });

  it('are generated last, citing the own instructions revision made in the same run', async () => {
    let reads = 0;
    mockUpstream({
      templates: () => Response.json([themesTemplate, ownInstructionsTemplate, templateRows[1]]),
      documents: (init) =>
        init?.method === 'POST' ? Response.json({ id: documentId }) : Response.json([]),
      ownInstructions: () => {
        reads += 1;
        return Response.json(reads === 1 ? [] : [ownInstructionsRevision]);
      },
      moduleVersions: () => Response.json([annexedVersion]),
    });
    expect(
      (
        await request(`/clients/${clientId}/documents/generate`, 'POST', {
          issueDate: '2026-01-19',
        })
      ).status
    ).toBe(201);
    expect(reads).toBe(2);
    const created = [0, 1, 2].map((index) => sentBody('/rest/v1/client_documents', index).type_key);
    expect(created.slice(0, 2).sort()).toEqual(['control_report', 'own_instructions']);
    expect(created[2]).toBe('training_themes');
    const snapshots = [0, 1, 2].map(
      (index) =>
        sentBody('/rest/v1/document_revisions', index).data_snapshot as { themes?: unknown }
    );
    expect(snapshots.slice(0, 2).map((snapshot) => snapshot.themes)).toEqual([
      undefined,
      undefined,
    ]);
    expect(snapshots[2]!.themes).toMatchObject({
      ownInstructionsRevision: { id: ownInstructionsRevision.id, number: 1 },
    });
  });

  it('are left out of a generation when the own instructions are an uploaded file', async () => {
    mockUpstream({
      templates: () => Response.json([themesTemplate, templateRows[1]]),
      documents: (init) =>
        init?.method === 'POST' ? Response.json({ id: documentId }) : Response.json([]),
      ownInstructions: () => Response.json([{ ...ownInstructionsRevision, data_snapshot: null }]),
    });
    expect(
      (
        await request(`/clients/${clientId}/documents/generate`, 'POST', {
          issueDate: '2026-01-19',
        })
      ).status
    ).toBe(201);
    expect(calls('/rest/v1/client_documents', 'POST')).toHaveLength(1);
    expect(sentBody('/rest/v1/client_documents')).toMatchObject({ type_key: 'control_report' });
  });
});

describe('POST /documents/{documentId}/issue', () => {
  const issue = (body?: unknown) => request(`/documents/${documentId}/issue`, 'POST', body);

  it('issues the draft with the hash of its file', async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [revisionRow] }),
    });
    const response = await issue();
    expect(response.status).toBe(200);
    expect(sentBody('/rest/v1/rpc/issue_document_revision')).toEqual({
      p_revision_id: revisionId,
      // sha256 of the three bytes the storage mock serves.
      p_docx_sha256: '039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81',
      p_expected_docx_path: `${organizationId}/${clientId}/${documentId}/1.docx`,
    });
  });

  it('issues nothing for an archived client, before reading the file', async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [revisionRow] }),
      clients: () => Response.json({ ...clientRow, archived_at: '2026-09-01T00:00:00+00:00' }),
    });
    const response = await issue();
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('client_archived');
    expect(calls('/storage/v1/object/sign/documents/', 'POST')).toHaveLength(0);
    expect(calls('/rest/v1/rpc/issue_document_revision')).toHaveLength(0);
  });

  it("issues nothing for a lead's contract on a plan without offers, before reading the file", async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [revisionRow] }),
      clients: () => Response.json({ ...clientRow, stage: 'lead' }),
      offers: () => Response.json(false),
    });
    const response = await issue();
    expect(response.status).toBe(403);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('offers_not_in_plan');
    expect(calls('/storage/v1/object/sign/documents/', 'POST')).toHaveLength(0);
    expect(calls('/rest/v1/rpc/issue_document_revision')).toHaveLength(0);
  });

  it("issues a lead's contract where the plan has offers", async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [revisionRow] }),
      clients: () => Response.json({ ...clientRow, stage: 'lead' }),
    });
    expect((await issue()).status).toBe(200);
  });

  // The converter is apps/pdf behind a service binding, switched on by the deployment.
  const pdfBytes = new TextEncoder().encode('%PDF-1.7 converted');
  const issueWith = (
    convertDocx: (docx: ArrayBuffer) => Promise<ArrayBuffer>,
    convertDocuments: (files: ArrayBuffer[]) => Promise<ArrayBuffer> = (files) =>
      convertDocx(files[0]!)
  ) =>
    apiRequest(
      `/documents/${documentId}/issue`,
      { method: 'POST' },
      {
        ...env,
        PDF_CONVERSION: 'service',
        PDF: {
          convertDocx,
          convertDocuments,
          convertForm: convertDocx,
          mergePdfs: convertDocuments,
          convertXlsx: convertDocx,
        },
      }
    );

  it('makes the PDF first, stores it beside the Word file, and issues both', async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [revisionRow] }),
    });
    const convertDocx = vi.fn(async (docx: ArrayBuffer) => {
      void docx;
      return pdfBytes.slice().buffer;
    });
    expect((await issueWith(convertDocx)).status).toBe(200);

    expect(new Uint8Array(convertDocx.mock.calls[0]![0])).toEqual(new Uint8Array([1, 2, 3]));
    const [stored] = calls('/storage/v1/object/documents/', 'POST');
    expect(stored!.url.pathname).toContain(`${documentId}/1.pdf`);
    expect(stored!.headers.get('content-type')).toContain('application/pdf');
    const sent = sentBody('/rest/v1/rpc/issue_document_revision');
    expect(sent.p_pdf_path).toBe(`${organizationId}/${clientId}/${documentId}/1.pdf`);
    expect(sent.p_pdf_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(sent.p_pdf_sha256).not.toBe(sent.p_docx_sha256);
  });

  it('renders each module version the snapshot names as an annex of its own, in one PDF', async () => {
    mockUpstream({
      documents: () =>
        Response.json({
          ...documentRow,
          type_key: 'own_instructions',
          document_revisions: [{ ...revisionRow, data_snapshot: ownInstructionsSnapshot }],
        }),
      moduleVersions: annexedModuleVersions,
    });
    const convertDocx = vi.fn();
    const convertDocuments = vi.fn(async (files: ArrayBuffer[]) => {
      void files;
      return pdfBytes.slice().buffer;
    });
    expect((await issueWith(convertDocx, convertDocuments)).status).toBe(200);
    expect(convertDocx).not.toHaveBeenCalled();
    expect(convertedFiles(convertDocuments.mock.calls[0]![0])).toEqual([
      '\u0001\u0002\u0003',
      annexData(0),
      annexData(1),
    ]);
    expect(calls('/rest/v1/instruction_module_versions')[0]!.url.searchParams.get('id')).toBe(
      'in.(v-ladders,v-offices)'
    );
  });

  it('refuses to issue a draft whose annexed version is gone, and asks for it again', async () => {
    mockUpstream({
      documents: () =>
        Response.json({
          ...documentRow,
          type_key: 'own_instructions',
          document_revisions: [{ ...revisionRow, data_snapshot: ownInstructionsSnapshot }],
        }),
      moduleVersions: () => Response.json([{ id: 'v-ladders', body: annexedBodies['v-ladders'] }]),
    });
    const convertDocuments = vi.fn();
    const response = await issueWith(vi.fn(), convertDocuments);
    expect(response.status).toBe(409);
    expect(((await response.json()) as { reason: string }).reason).toBe('annex_not_in_library');
    expect(convertDocuments).not.toHaveBeenCalled();
    expect(calls('/rest/v1/rpc/issue_document_revision')).toHaveLength(0);
  });

  it('renders the fire-safety modules of the IPSU as fire-safety annexes', async () => {
    const technician = {
      name: 'Dan POP',
      certificate: 'seria A nr. 1234/2024',
      authorization: null,
    };
    mockUpstream({
      documents: () =>
        Response.json({
          ...documentRow,
          type_key: 'fire_own_instructions',
          document_group: 'fire_safety_set',
          document_revisions: [
            {
              ...revisionRow,
              data_snapshot: {
                branding: true,
                issueDate: '19.01.2026',
                provider: printedProvider,
                client: printedClient,
                fireSafetyTechnician: technician,
                annexes: [ownInstructionsSnapshot.annexes[0]],
                noAnnexes: false,
              },
            },
          ],
        }),
      moduleVersions: annexedModuleVersions,
    });
    const convertDocuments = vi.fn(async (files: ArrayBuffer[]) => {
      void files;
      return pdfBytes.slice().buffer;
    });
    expect((await issueWith(vi.fn(), convertDocuments)).status).toBe(200);
    expect(convertedFiles(convertDocuments.mock.calls[0]![0])).toEqual([
      '\u0001\u0002\u0003',
      {
        ...annexData(0),
        page: 'su',
        fireSafetyTechnician: technician,
      },
    ]);
  });

  it('annexes nothing to a document that is not one of the own instructions', async () => {
    mockUpstream({
      documents: () =>
        Response.json({
          ...documentRow,
          type_key: 'training_themes',
          document_revisions: [{ ...revisionRow, data_snapshot: ownInstructionsSnapshot }],
        }),
      moduleVersions: annexedModuleVersions,
    });
    const convertDocx = vi.fn(async () => pdfBytes.slice().buffer);
    const convertDocuments = vi.fn();
    expect((await issueWith(convertDocx, convertDocuments)).status).toBe(200);
    expect(convertDocx).toHaveBeenCalledTimes(1);
    expect(convertDocuments).not.toHaveBeenCalled();
    expect(calls('/rest/v1/instruction_module_versions', 'GET')).toHaveLength(0);
  });

  it('issues nothing when the PDF cannot be made, and ignores the binding unless switched on', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [revisionRow] }),
    });
    const failing = await issueWith(async () => Promise.reject(new Error('pdf_conversion_failed')));
    expect(failing.status).toBe(503);
    expect(apiErrorResponseSchema.parse(await failing.json()).reason).toBe('pdf_unavailable');
    expect(calls('/rest/v1/rpc/issue_document_revision', 'POST')).toHaveLength(0);

    // `wrangler dev` has the binding too, with nothing behind it.
    const convertDocx = vi.fn();
    const local = await apiRequest(
      `/documents/${documentId}/issue`,
      { method: 'POST' },
      {
        ...env,
        PDF: {
          convertDocx,
          convertDocuments: convertDocx,
          convertForm: convertDocx,
          mergePdfs: convertDocx,
          convertXlsx: convertDocx,
        },
      }
    );
    expect(local.status).toBe(200);
    expect(convertDocx).not.toHaveBeenCalled();
    expect(sentBody('/rest/v1/rpc/issue_document_revision').p_pdf_path).toBeUndefined();
  });

  it('asks before issuing a file that still has text to fill in', async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [revisionRow] }),
      file: () => new Response('Riscuri specifice: DE COMPLETAT'),
    });
    const refused = await issue();
    expect(refused.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await refused.json()).reason).toBe('unfilled_text');
    expect(calls('/rest/v1/rpc/issue_document_revision', 'POST')).toHaveLength(0);

    expect((await issue({ acceptUnfilled: false })).status).toBe(409);
    expect((await issue({ acceptUnfilled: true })).status).toBe(200);
    expect(calls('/rest/v1/rpc/issue_document_revision', 'POST')).toHaveLength(1);
    expect((await issue({ acceptUnfilled: 'yes' })).status).toBe(400);
  });

  it('refuses a document without a draft, and a draft someone else just issued', async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [issuedRevision] }),
    });
    expect((await issue()).status).toBe(409);
    expect(calls('/rest/v1/rpc/issue_document_revision', 'POST')).toHaveLength(0);

    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [revisionRow] }),
      issue: () =>
        Response.json(
          { code: 'DOC02', message: 'Only a draft can be issued.', details: null, hint: null },
          { status: 400 }
        ),
    });
    expect((await issue()).status).toBe(409);
  });
});

describe('POST /documents/{documentId}/draft', () => {
  const start = () => request(`/documents/${documentId}/draft`, 'POST');
  const issued = { ...issuedRevision, generation_id: generationId };
  const editedAt = '2026-09-19T10:30:00+00:00';
  const dutyFingerprints = {
    annexes: [{ positionId: 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e', fingerprint: 'ab' }],
    roles: [{ role: 'first_aid', fingerprint: 'cd' }],
  };
  const revisions: Handler = (init) =>
    init?.method === 'POST'
      ? Response.json({ id: revisionId })
      : init?.method === 'DELETE'
        ? new Response(null, { status: 204 })
        : Response.json({
            template_version_id: 'v2',
            edited_at: editedAt,
            edited_by: user.id,
            duty_fingerprints: dutyFingerprints,
          });
  const issuedDocument = () => Response.json({ ...documentRow, document_revisions: [issued] });

  it('copies the issued file into revision 2, with where it came from', async () => {
    const file = new Uint8Array([80, 75, 3, 4, 9, 9]);
    mockUpstream({ documents: issuedDocument, revisions, file: () => new Response(file) });
    const response = await start();
    expect(response.status).toBe(200);
    clientDocumentResponseSchema.parse(await response.json());

    expect(sentBody('/rest/v1/document_revisions')).toMatchObject({
      revision: 2,
      docx_path: `${organizationId}/${clientId}/${documentId}/2.docx`,
      template_version_id: 'v2',
      generation_id: generationId,
      data_snapshot: issued.data_snapshot,
      duty_fingerprints: dutyFingerprints,
      edited_at: editedAt,
      edited_by: user.id,
    });
    const [read] = calls('/storage/v1/object/sign/documents/', 'POST');
    expect(String(read!.url)).toContain(issued.docx_path);
    const [written] = calls('/storage/v1/object/documents/', 'POST');
    expect(String(written!.url)).toContain('/2.docx');
    expect(new Uint8Array(await new Response(written!.init?.body).arrayBuffer())).toEqual(file);
    expect(calls('/rest/v1/document_generations', 'POST')).toHaveLength(0);
  });

  it('refuses a document that has a draft, and one with nothing issued', async () => {
    mockUpstream({
      documents: () =>
        Response.json({
          ...documentRow,
          document_revisions: [issued, { ...revisionRow, revision: 2 }],
        }),
    });
    const taken = await start();
    expect(taken.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await taken.json()).reason).toBe('draft_exists');

    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [] }),
    });
    expect((await start()).status).toBe(409);
    expect(calls('/rest/v1/document_revisions', 'POST')).toHaveLength(0);
  });

  it('starts nothing for an archived client, before reading the file', async () => {
    mockUpstream({
      documents: issuedDocument,
      clients: () => Response.json({ ...clientRow, archived_at: '2026-09-01T00:00:00+00:00' }),
    });
    expect((await start()).status).toBe(409);
    expect(calls('/storage/v1/object/sign/documents/', 'POST')).toHaveLength(0);
    expect(calls('/rest/v1/document_revisions', 'POST')).toHaveLength(0);
  });

  it('refuses document 13, which is only regenerated', async () => {
    mockUpstream({
      documents: () =>
        Response.json({ ...documentRow, type_key: 'ssm_duties', document_revisions: [issued] }),
      revisions,
    });
    const response = await start();
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
      'document_not_editable'
    );
    expect(calls('/rest/v1/document_revisions', 'POST')).toHaveLength(0);
  });

  it('removes the revision again when the file cannot be stored', async () => {
    mockUpstream({
      documents: issuedDocument,
      revisions,
      upload: () => Response.json({ message: 'down' }, { status: 500 }),
    });
    expect((await start()).status).toBeGreaterThanOrEqual(500);
    expect(calls('/rest/v1/document_revisions', 'DELETE')).toHaveLength(1);
  });
});

describe('the copy received through the return link', () => {
  const receivedCopy = {
    revision_id: revisionId,
    source: 'client',
    confirmed_at: null,
    uploaded_at: '2026-09-22T09:00:00+00:00',
  };
  const confirm = () => request(`/documents/${documentId}/signed-copy/confirm`, 'POST');

  it('is reported as received, not signed, until an owner confirms it', async () => {
    let confirmed = false;
    mockUpstream({
      documents: (_init, url) => {
        const document = {
          ...documentRow,
          document_revisions: [
            {
              ...issuedRevision,
              document_signed_copies: confirmed
                ? { ...receivedCopy, confirmed_at: '2026-09-23T09:00:00+00:00' }
                : receivedCopy,
            },
          ],
        };
        // The list, or the one document read before confirming.
        return Response.json(url?.searchParams.has('id') ? document : [document]);
      },
      signedCopies: (init) => {
        expect(init?.method).toBe('PATCH');
        expect(JSON.parse(String(init?.body))).toMatchObject({
          confirmed_at: expect.any(String),
          confirmed_by: user.id,
        });
        confirmed = true;
        return new Response(null, { status: 204 });
      },
    });
    const listed = await request(`/clients/${clientId}/documents`);
    const before = clientDocumentListResponseSchema.parse(await listed.json());
    expect(before.items[0]!.issued).toMatchObject({
      hasSignedCopy: false,
      receivedCopy: { uploadedAt: '2026-09-22T09:00:00+00:00' },
    });

    const response = await confirm();
    expect(response.status).toBe(200);
    const { document } = clientDocumentResponseSchema.parse(await response.json());
    expect(document.issued).toMatchObject({ hasSignedCopy: true, receivedCopy: null });
  });

  it('cannot be confirmed twice, nor where nothing was received', async () => {
    mockUpstream({
      documents: () =>
        Response.json({
          ...documentRow,
          document_revisions: [{ ...issuedRevision, document_signed_copies: confirmedCopy }],
        }),
    });
    const response = await confirm();
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('no_received_copy');
    expect(calls('/rest/v1/document_signed_copies', 'PATCH')).toHaveLength(0);
  });
});

describe('the signed copy of an issued revision', () => {
  const pdf = new Uint8Array([...new TextEncoder().encode('%PDF-1.7 signed'), 1, 2, 3]);
  const attach = (body: Uint8Array = pdf) =>
    apiRequest(
      `/documents/${documentId}/signed-copy`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/pdf' },
        body: new Uint8Array(body),
      },
      env
    );
  const issuedDocument = () =>
    Response.json({ ...documentRow, document_revisions: [issuedRevision] });
  const signedPath = `${organizationId}/${clientId}/${documentId}/1.signed.pdf`;

  it('records the copy with its hash beside the issued revision, then stores the file', async () => {
    mockUpstream({ documents: issuedDocument });
    const response = await attach();
    expect(response.status).toBe(200);
    clientDocumentResponseSchema.parse(await response.json());

    const { url: input, init } = calls('/rest/v1/document_signed_copies', 'POST')[0]!;
    expect(input.searchParams.get('on_conflict')).toBe('revision_id');
    const row = JSON.parse(String(init?.body));
    expect(row).toMatchObject({
      revision_id: revisionId,
      organization_id: organizationId,
      document_id: documentId,
      storage_path: signedPath,
      uploaded_by: user.id,
    });
    expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
    const [written] = calls('/storage/v1/object/documents/', 'POST');
    expect(String(written!.url)).toContain('/1.signed.pdf');
    // The row is written before the file: the policies let a file in only where a row says.
    const order = fetchMock.mock.calls.map(([call]) => new URL(String(call)).pathname);
    expect(order.indexOf('/rest/v1/document_signed_copies')).toBeLessThan(
      order.findIndex((path) => path.endsWith('/1.signed.pdf'))
    );
  });

  it('says that a revision has one, and links to it under a name that says what it is', async () => {
    mockUpstream({
      documents: () =>
        Response.json([
          {
            ...documentRow,
            document_revisions: [{ ...issuedRevision, document_signed_copies: confirmedCopy }],
          },
        ]),
      revisions: () =>
        Response.json({
          docx_path: issuedRevision.docx_path,
          pdf_path: null,
          revision: 1,
          client_documents: {
            title: 'Contract de prestări servicii',
            type_key: 'service_contract',
          },
          document_signed_copies: { storage_path: signedPath },
        }),
    });
    const list = clientDocumentListResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents`)).json()
    );
    expect(list.items[0]!.issued?.hasSignedCopy).toBe(true);

    const link = documentDownloadResponseSchema.parse(
      await (
        await request(`/documents/${documentId}/revisions/${revisionId}/download?format=signed`)
      ).json()
    );
    expect(link.fileName).toBe('Contract de prestări servicii - rev. 1 - semnat.pdf');
  });

  it('answers 404 for the signed copy of a revision that has none', async () => {
    mockUpstream({});
    const response = await request(
      `/documents/${documentId}/revisions/${revisionId}/download?format=signed`
    );
    expect(response.status).toBe(404);
  });

  it('takes the first copy back when its file cannot be stored, and keeps an earlier one', async () => {
    mockUpstream({
      documents: issuedDocument,
      upload: () => Response.json({ message: 'down' }, { status: 500 }),
    });
    expect((await attach()).status).toBeGreaterThanOrEqual(500);
    const [recorded] = calls('/rest/v1/document_signed_copies', 'POST');
    const { uploaded_at: uploadedAt } = recorded!.body as {
      uploaded_at: string;
    };
    const [removed] = calls('/rest/v1/document_signed_copies', 'DELETE');
    const removedWhere = removed!.url.searchParams;
    expect(removedWhere.get('revision_id')).toBe(`eq.${revisionId}`);
    // A copy that came through the return link meanwhile is newer than this try, and stays.
    expect(removedWhere.get('uploaded_at')).toBe(`eq.${uploadedAt}`);

    fetchMock.mockClear();
    mockUpstream({
      documents: () =>
        Response.json({
          ...documentRow,
          document_revisions: [{ ...issuedRevision, document_signed_copies: confirmedCopy }],
        }),
      upload: () => Response.json({ message: 'down' }, { status: 500 }),
    });
    expect((await attach()).status).toBeGreaterThanOrEqual(500);
    expect(calls('/rest/v1/document_signed_copies', 'DELETE')).toHaveLength(0);
  });

  it('refuses what is not a PDF, a document with nothing issued, and an archived client', async () => {
    mockUpstream({ documents: issuedDocument });
    expect((await attach(new Uint8Array([80, 75, 3, 4]))).status).toBe(400);

    mockUpstream({});
    const draftOnly = await attach();
    expect(draftOnly.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await draftOnly.json()).reason).toBe('not_issued');

    mockUpstream({
      documents: issuedDocument,
      clients: () => Response.json({ ...clientRow, archived_at: '2026-09-01T00:00:00+00:00' }),
    });
    expect((await attach()).status).toBe(409);
    expect(calls('/rest/v1/document_signed_copies', 'POST')).toHaveLength(0);
  });

  it('removes the file, then the row, and refuses when there is none', async () => {
    mockUpstream({
      documents: () =>
        Response.json({
          ...documentRow,
          document_revisions: [{ ...issuedRevision, document_signed_copies: confirmedCopy }],
        }),
    });
    expect((await request(`/documents/${documentId}/signed-copy`, 'DELETE')).status).toBe(204);
    const [file] = calls('/storage/v1/object/documents', 'DELETE');
    expect(file!.body).toEqual({ prefixes: [signedPath] });
    expect(calls('/rest/v1/document_signed_copies', 'DELETE')).toHaveLength(1);

    mockUpstream({ documents: issuedDocument });
    expect((await request(`/documents/${documentId}/signed-copy`, 'DELETE')).status).toBe(409);
  });
});

describe('DELETE /documents/{documentId}/draft', () => {
  const remove = () => request(`/documents/${documentId}/draft`, 'DELETE');

  it('keeps the draft of an archived client, file and row', async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [revisionRow] }),
      clients: () => Response.json({ ...clientRow, archived_at: '2026-09-01T00:00:00+00:00' }),
    });
    expect((await remove()).status).toBe(409);
    expect(calls('/storage/v1/object/documents', 'DELETE')).toHaveLength(0);
    expect(calls('/rest/v1/document_revisions', 'DELETE')).toHaveLength(0);
  });

  it('removes the file, then the row', async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [revisionRow] }),
    });
    const response = await remove();
    expect(response.status).toBe(204);
    const [file] = calls('/storage/v1/object/documents', 'DELETE');
    expect(file!.body).toEqual({ prefixes: [revisionRow.docx_path] });
    const [row] = calls('/rest/v1/document_revisions', 'DELETE');
    expect(row!.url.searchParams.get('id')).toBe(`eq.${revisionId}`);
  });

  it('refuses when there is no draft, so an issued revision is never touched', async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [issuedRevision] }),
    });
    expect((await remove()).status).toBe(409);
    expect(calls('/storage/v1/object/documents', 'DELETE')).toHaveLength(0);
    expect(calls('/rest/v1/document_revisions', 'DELETE')).toHaveLength(0);
  });
});

describe('PUT /documents/{documentId}/draft/file', () => {
  const docx = new Uint8Array([
    0x50,
    0x4b,
    0x03,
    0x04,
    ...new TextEncoder().encode('…word/document.xml…'),
  ]);
  const save = (body: Uint8Array) =>
    apiRequest(
      `/documents/${documentId}/draft/file`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        },
        // A copy with a plain ArrayBuffer behind it, which is what a request body is typed to take.
        body: new Uint8Array(body),
      },
      env
    );
  const withDraft = () => Response.json({ ...documentRow, document_revisions: [revisionRow] });

  it('writes the bytes over the draft and marks it as edited by the caller', async () => {
    mockUpstream({ documents: withDraft });
    const response = await save(docx);
    expect(response.status).toBe(200);
    expect(clientDocumentResponseSchema.parse(await response.json()).document.id).toBe(documentId);

    const [upload] = calls('/storage/v1/object/documents/', 'POST');
    expect(upload!.url.pathname).toMatch(new RegExp(`${documentId}/1-[0-9a-f-]+\\.docx$`));
    expect(upload!.headers.get('x-upsert')).toBe('true');
    const patch = sentBody('/rest/v1/document_revisions', 0, 'PATCH');
    expect(patch.edited_by).toBe(user.id);
    expect(Date.parse(String(patch.edited_at))).not.toBeNaN();
    expect(String(patch.docx_path)).toMatch(new RegExp(`${documentId}/1-[0-9a-f-]+\\.docx$`));
    expect(Object.keys(patch).sort()).toEqual(['docx_path', 'edited_at', 'edited_by']);
  });

  it('writes nothing over the draft of an archived client', async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [revisionRow] }),
      clients: () => Response.json({ ...clientRow, archived_at: '2026-09-01T00:00:00+00:00' }),
    });
    expect((await save(docx)).status).toBe(409);
    expect(calls('/storage/v1/object/documents')).toHaveLength(0);
    expect(calls('/rest/v1/document_revisions', 'PATCH')).toHaveLength(0);
  });

  it('refuses what is not a Word document, before touching anything', async () => {
    mockUpstream({ documents: withDraft });
    for (const body of [
      new Uint8Array(),
      new TextEncoder().encode('%PDF-1.7 word/document.xml'),
      new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]),
    ]) {
      expect((await save(body)).status).toBe(400);
    }
    expect(calls('/storage/v1/object/documents/', 'POST')).toHaveLength(0);
    expect(calls('/rest/v1/document_revisions', 'PATCH')).toHaveLength(0);
  });

  it("refuses the editor's changes to document 13, which is only regenerated", async () => {
    mockUpstream({
      documents: () =>
        Response.json({
          ...documentRow,
          type_key: 'ssm_duties',
          document_revisions: [revisionRow],
        }),
    });
    const response = await save(docx);
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
      'document_not_editable'
    );
    expect(calls('/storage/v1/object/documents/', 'POST')).toHaveLength(0);
  });

  it('refuses a document without a draft, so an issued file is never written', async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [issuedRevision] }),
    });
    expect((await save(docx)).status).toBe(409);
    expect(calls('/storage/v1/object/documents/', 'POST')).toHaveLength(0);
  });
});

describe('POST /documents/{documentId}/print', () => {
  const docx = new Uint8Array([
    0x50,
    0x4b,
    0x03,
    0x04,
    ...new TextEncoder().encode('…word/document.xml…'),
  ]);
  const pdfBytes = new TextEncoder().encode('%PDF-1.7 printed');
  const print = (body: Uint8Array, bindings: Partial<ApiEnv['Bindings']> = {}) =>
    apiRequest(
      `/documents/${documentId}/print`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        },
        body: new Uint8Array(body),
      },
      { ...env, ...bindings }
    );
  const converter = () =>
    vi.fn(async (source: ArrayBuffer) => {
      void source;
      return pdfBytes.slice().buffer;
    });
  const service = (convertDocx: (source: ArrayBuffer) => Promise<ArrayBuffer>) => ({
    convertDocx,
    convertDocuments: (files: ArrayBuffer[]) => convertDocx(files[0]!),
    convertForm: convertDocx,
    mergePdfs: (files: ArrayBuffer[]) => convertDocx(files[0]!),
    convertXlsx: convertDocx,
  });

  it('answers with the PDF of the file it is sent, and stores nothing', async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [issuedRevision] }),
    });
    const convertDocx = converter();
    const response = await print(docx, { PDF_CONVERSION: 'service', PDF: service(convertDocx) });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(pdfBytes);
    expect(new Uint8Array(convertDocx.mock.calls[0]![0])).toEqual(docx);
    expect(calls('/storage/v1/object/documents/', 'POST')).toHaveLength(0);
  });

  it('prints the own instructions with each annexed module as an annex of its own', async () => {
    const ownInstructions = (snapshot: unknown) => () =>
      Response.json({
        ...documentRow,
        type_key: 'own_instructions',
        document_revisions: [{ ...revisionRow, data_snapshot: snapshot }],
      });
    const convertDocuments = vi.fn(async (files: ArrayBuffer[]) => {
      void files;
      return pdfBytes.slice().buffer;
    });
    const convertDocx = converter();
    const bindings = {
      PDF_CONVERSION: 'service',
      PDF: {
        convertDocx,
        convertDocuments,
        convertForm: convertDocx,
        mergePdfs: convertDocuments,
        convertXlsx: convertDocx,
      },
    } as const;

    mockUpstream({
      documents: ownInstructions(ownInstructionsSnapshot),
      moduleVersions: annexedModuleVersions,
    });
    expect((await print(docx, bindings)).status).toBe(200);
    expect(convertedFiles(convertDocuments.mock.calls[0]![0])).toEqual([
      new TextDecoder().decode(docx),
      annexData(0),
      annexData(1),
    ]);

    mockUpstream({
      documents: ownInstructions({ ...ownInstructionsSnapshot, annexes: [], noAnnexes: true }),
    });
    expect((await print(docx, bindings)).status).toBe(200);
    expect(convertDocuments).toHaveBeenCalledTimes(1);
    expect(new Uint8Array(convertDocx.mock.calls[0]![0])).toEqual(docx);
  });

  it('refuses what is not a Word document, before converting anything', async () => {
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [revisionRow] }),
    });
    const convertDocx = converter();
    const bindings = { PDF_CONVERSION: 'service', PDF: service(convertDocx) } as const;
    expect((await print(new TextEncoder().encode('%PDF-1.7'), bindings)).status).toBe(400);
    expect(convertDocx).not.toHaveBeenCalled();
  });

  it('says why when there is no converter, or it fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockUpstream({
      documents: () => Response.json({ ...documentRow, document_revisions: [revisionRow] }),
    });
    for (const bindings of [
      {},
      {
        PDF_CONVERSION: 'service',
        PDF: service(async () => Promise.reject(new Error('pdf_conversion_failed'))),
      },
    ]) {
      const response = await print(docx, bindings);
      expect(response.status).toBe(503);
      expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('pdf_unavailable');
    }
  });

  it('answers 404 for a document of another organization', async () => {
    mockUpstream({ documents: () => Response.json(null) });
    const convertDocx = converter();
    const response = await print(docx, { PDF_CONVERSION: 'service', PDF: service(convertDocx) });
    expect(response.status).toBe(404);
    expect(convertDocx).not.toHaveBeenCalled();
  });
});

describe('the fire-safety set', () => {
  const fireTemplateRows = [
    {
      type_key: 'fire_registers',
      title: 'Registre SU',
      document_template_versions: [
        { id: 'f2', version: 1, storage_path: 'built-in/fire_registers/one.docx' },
      ],
    },
    {
      type_key: 'fire_cover_registers',
      title: 'Copertă – Registre SU',
      document_template_versions: [
        { id: 'f1', version: 1, storage_path: 'built-in/fire_cover_registers/one.docx' },
      ],
    },
  ];
  const fireDocumentId = '6e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b';
  const printedFireSafety = {
    client: printedClient,
    provider: printedProvider,
    fireSafetyTechnician: {
      name: 'Radu STAN',
      certificate: 'CT 1234/2024',
      authorization: null,
    },
    branding: true,
    installationRegister: false,
  };
  const fireDocumentRow = {
    ...documentRow,
    id: fireDocumentId,
    type_key: 'fire_cover_registers',
    title: 'Copertă – Registre SU',
    decision_number: null,
    period: null,
    document_group: 'fire_safety_set',
    document_revisions: [
      {
        ...revisionRow,
        docx_path: `${organizationId}/${clientId}/${fireDocumentId}/1.docx`,
        data_snapshot: printedFireSafety,
      },
    ],
  };
  // The occupational safety set could not be generated from these: nobody gives first aid, the
  // position has decided nothing, and nothing is evaluated.
  const occupationalGaps: Partial<Record<Upstream, Handler>> = {
    persons: () =>
      Response.json([
        {
          ...personRow,
          roles: ['workplace_manager', 'fire_safety_coordinator', 'fire_intervention_leader'],
        },
      ]),
    positions: () =>
      Response.json([
        { ...positionRow, needs_protective_equipment: null, needs_instructions: null },
      ]),
    riskEvaluations: () => Response.json([]),
  };
  const withoutTechnician = () =>
    Response.json({ ...organizationRow, fire_safety_technician_name: '  ' });
  const generate = (
    set?: string,
    body: unknown = { issueDate: '2026-10-01', firstDecisionNumber: 4 }
  ) => request(`/clients/${clientId}/documents/generate${set ? `?set=${set}` : ''}`, 'POST', body);
  const searchParam = (pathname: string, name: string, index = 0, method = 'GET') =>
    calls(pathname, method)[index]!.url.searchParams.get(name);

  it('is ready on what its documents print, whatever the occupational safety set lacks', async () => {
    mockUpstream(occupationalGaps);
    const response = await request(`/clients/${clientId}/documents/readiness?set=fire_safety`);
    expect(response.status).toBe(200);
    expect(documentReadinessResponseSchema.parse(await response.json())).toEqual({
      ready: true,
      missing: [],
      currentEmployeeCount: 1,
      hints: [],
      workersRepresentativeClash: null,
      undecidedJobPositions: [],
      incompleteRiskEvaluations: [],
      incompleteFireSubstances: [],
      workplacesWithoutExtinguisher: [],
      waitingDocuments: [],
      unansweredRiskSheets: { positions: [], workplaces: [] },
    });
  });

  it('waits for every position to decide about the fire-safety modules, which the other set never asks', async () => {
    mockUpstream({
      positions: () => Response.json([{ ...positionRow, needs_fire_instructions: null }]),
    });
    const fire = await request(`/clients/${clientId}/documents/readiness?set=fire_safety`);
    expect(documentReadinessResponseSchema.parse(await fire.json())).toMatchObject({
      ready: false,
      missing: ['fire.instructions'],
      undecidedJobPositions: [
        { id: positionRow.id, name: 'Sudor', undecided: ['fire_instructions'] },
      ],
    });
    const occupational = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await occupational.json()).missing).not.toContain(
      'fire.instructions'
    );
  });

  it('is the only set a missing technician blocks', async () => {
    mockUpstream({
      organizations: withoutTechnician,
      clients: () => Response.json({ ...clientRow, legal_representative_role: null }),
    });
    const fire = await request(`/clients/${clientId}/documents/readiness?set=fire_safety`);
    expect(documentReadinessResponseSchema.parse(await fire.json())).toMatchObject({
      ready: false,
      missing: ['provider.fireSafetyTechnician', 'client.representativeRole'],
    });
    const occupational = await request(`/clients/${clientId}/documents/readiness`);
    expect(documentReadinessResponseSchema.parse(await occupational.json()).missing).toEqual([
      'client.representativeRole',
    ]);

    mockUpstream({ organizations: withoutTechnician });
    const refused = await generate('fire_safety');
    expect(refused.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await refused.json()).reason).toBe('missing_document_data');
    expect(calls('/rest/v1/document_generations', 'POST')).toHaveLength(0);

    mockUpstream({ organizations: withoutTechnician });
    expect((await generate(undefined, { issueDate: '2026-10-01' })).status).toBe(201);
  });

  it('lists its own documents in the order of the binder, with its own last generation', async () => {
    mockUpstream({
      documents: () =>
        Response.json([
          { ...fireDocumentRow, id: crypto.randomUUID(), type_key: 'fire_registers' },
          fireDocumentRow,
        ]),
      generations: () => Response.json({ issue_date: '2026-10-01', first_decision_number: null }),
      employees: currentEmployees(0),
    });
    const response = await request(`/clients/${clientId}/documents?set=fire_safety`);
    expect(response.status).toBe(200);
    const body = clientDocumentListResponseSchema.parse(await response.json());
    expect(body.items.map((item) => item.typeKey)).toEqual([
      'fire_cover_registers',
      'fire_registers',
    ]);
    expect(body.lastGeneration).toEqual({ issueDate: '2026-10-01' });
    expect(body.notApplicable).toEqual([
      'fire_decision_seasons',
      'fire_decision_control',
      'fire_installation_register',
      'fire_site_sheet',
    ]);
    expect(searchParam('/rest/v1/client_documents', 'document_group')).toBe('eq.fire_safety_set');
    expect(searchParam('/rest/v1/document_generations', 'document_group')).toBe(
      'eq.fire_safety_set'
    );

    fetchMock.mockClear();
    mockUpstream();
    await request(`/clients/${clientId}/documents`);
    expect(searchParam('/rest/v1/document_generations', 'document_group')).toBe(
      'eq.documentation_set'
    );
  });

  it('refuses a set it does not know', async () => {
    mockUpstream();
    expect((await request(`/clients/${clientId}/documents?set=other`)).status).toBe(400);
    expect((await request(`/clients/${clientId}/documents/readiness?set=su`)).status).toBe(400);
    expect((await generate('documentation_set')).status).toBe(400);
  });

  it('is generated with the occupational safety set incomplete, and only its own templates', async () => {
    let listed = 0;
    mockUpstream({
      ...occupationalGaps,
      templates: () => Response.json([...templateRows, ...fireTemplateRows]),
      documents: (init) => {
        if (init?.method === 'POST') return Response.json({ id: fireDocumentId });
        listed += 1;
        return Response.json(listed === 1 ? [] : [fireDocumentRow]);
      },
    });
    const response = await generate('fire_safety');
    expect(response.status).toBe(201);
    expect(
      generateDocumentsResponseSchema
        .parse(await response.json())
        .created.map((item) => item.typeKey)
    ).toEqual(['fire_cover_registers']);

    expect(searchParam('/rest/v1/document_templates', 'type_key')).toBe(
      `in.(${fireSafetyDocumentTypeKeys.join(',')})`
    );
    expect(sentBody('/rest/v1/document_generations')).toMatchObject({
      document_group: 'fire_safety_set',
      issue_date: '2026-10-01',
      first_decision_number: 4,
    });
    const documents = [0, 1].map((index) => sentBody('/rest/v1/client_documents', index));
    expect(documents.map((document) => document.type_key).sort()).toEqual([
      'fire_cover_registers',
      'fire_registers',
    ]);
    for (const document of documents) {
      expect(document).toMatchObject({ document_group: 'fire_safety_set', decision_number: null });
    }
    const snapshots = [0, 1].map(
      (index) => sentBody('/rest/v1/document_revisions', index).data_snapshot
    );
    expect(snapshots).toContainEqual(printedFireSafety);
    expect(snapshots).toContainEqual({ client: printedClient, branding: true });
  });

  it('merges a context of its own, which holds nothing of the occupational safety set', async () => {
    mockUpstream({
      templates: () => Response.json(fireTemplateRows),
      documents: (init) =>
        init?.method === 'POST' ? Response.json({ id: fireDocumentId }) : Response.json([]),
    });
    const merged: Record<string, unknown>[] = [];
    const engine = await import('@ssm-usor/document-engine');
    const render = vi.spyOn(engine, 'renderTemplate');
    render.mockImplementation((_template, data) => {
      merged.push(data);
      return { document: new Uint8Array([80, 75, 3, 4]), usedNames: [], reads: [] };
    });
    expect((await generate('fire_safety')).status).toBe(201);
    expect(merged).toHaveLength(2);
    const shared = [
      'annexes',
      'branding',
      'client',
      'issueDate',
      'knowledgeTests',
      'noAnnexes',
      'provider',
    ];
    const occupational = Object.keys(buildDocumentContext(contextFacts)).filter(
      (name) => !shared.includes(name)
    );
    expect(occupational).toContain('positions');
    for (const name of occupational) expect(merged[0]).not.toHaveProperty(name);
    const ownKeys = Object.keys(
      fireSafetyDocumentData(
        buildFireSafetyContext({ ...contextFacts, fireOwnInstructions: null }),
        'fire_registers',
        null
      )
    );
    expect(Object.keys(merged[0]!).sort()).toEqual(ownKeys.sort());
    expect(merged[0]).toMatchObject({ annexes: [], noAnnexes: true });
    expect(merged[0]).toMatchObject({
      issueDate: '01.10.2026',
      ...printedFireSafety,
      client: { legalName: 'S.C.\u00a0PIPETECH\u00a0S.R.L.' },
      provider: { legalName: 'S.C.\u00a0SAFETY\u00a0S.R.L.' },
    });
  });

  it('prints how many employees work in each building', async () => {
    mockUpstream({
      employees: currentEmployees(12),
      workplaces: () => Response.json([{ ...workplaceRow, employees: [{ count: 12 }] }]),
      templates: () => Response.json([{ ...fireTemplateRows[0]!, type_key: 'fire_site_sheet' }]),
      documents: (init) =>
        init?.method === 'POST' ? Response.json({ id: fireDocumentId }) : Response.json([]),
    });
    const engine = await import('@ssm-usor/document-engine');
    const render = vi
      .spyOn(engine, 'renderTemplate')
      .mockReturnValue({ document: new Uint8Array([80, 75, 3, 4]), usedNames: [], reads: [] });
    expect((await generate('fire_safety')).status).toBe(201);
    expect(JSON.stringify(render.mock.calls[0]![1])).toContain('Clădirea 1 (Sediul social) – 12');
  });

  it('does not touch the other set when one is generated', async () => {
    mockUpstream({
      templates: () => Response.json([...templateRows, ...fireTemplateRows]),
      documents: (init) =>
        init?.method === 'POST' ? Response.json({ id: documentId }) : Response.json([]),
    });
    expect((await generate(undefined, { issueDate: '2026-10-01' })).status).toBe(201);
    expect(searchParam('/rest/v1/document_templates', 'type_key')).not.toContain('fire_');
    expect(searchParam('/rest/v1/client_documents', 'document_group')).toBe('eq.documentation_set');
    const documents = calls('/rest/v1/client_documents', 'POST').map((_, index) =>
      sentBody('/rest/v1/client_documents', index)
    );
    expect(documents.map((document) => document.type_key).sort()).toEqual([
      'control_report',
      'decision_first_aid',
    ]);
    for (const document of documents) {
      expect(document.document_group).toBe('documentation_set');
    }
    expect(sentBody('/rest/v1/document_generations')).toMatchObject({
      document_group: 'documentation_set',
      first_decision_number: 1,
    });
  });

  it('is refused without the first decision number, which numbers its decisions', async () => {
    mockUpstream({ documents: () => Response.json([]) });
    for (const body of [
      { issueDate: '2026-10-01' },
      { issueDate: '2026-10-01', firstDecisionNumber: 9992 },
    ]) {
      const refused = await generate('fire_safety', body);
      expect(refused.status).toBe(400);
      expect(apiErrorResponseSchema.parse(await refused.json())).toMatchObject({
        error: 'validation_error',
        issues: [{ path: 'firstDecisionNumber' }],
      });
    }
    expect(calls('/rest/v1/document_generations', 'POST')).toHaveLength(0);
  });

  it('numbers each decision by its place in the binder', async () => {
    const decisionTemplates = ['fire_decision_organization', 'fire_decision_waste'].map(
      (typeKey) => ({
        type_key: typeKey,
        title: typeKey,
        document_template_versions: [
          { id: typeKey, version: 1, storage_path: `built-in/${typeKey}/one.docx` },
        ],
      })
    );
    mockUpstream({
      templates: () => Response.json([...fireTemplateRows, ...decisionTemplates]),
      documents: (init) =>
        init?.method === 'POST' ? Response.json({ id: fireDocumentId }) : Response.json([]),
    });
    const merged: Record<string, unknown>[] = [];
    const engine = await import('@ssm-usor/document-engine');
    vi.spyOn(engine, 'renderTemplate').mockImplementation((_template, data) => {
      merged.push(data);
      return {
        document: new Uint8Array([80, 75, 3, 4]),
        usedNames: ['fire'],
        reads: [{ path: ['fire'], kind: 'value' as const }],
      };
    });
    expect((await generate('fire_safety')).status).toBe(201);
    const numbers = Object.fromEntries(
      calls('/rest/v1/client_documents', 'POST').map((_, index) => {
        const document = sentBody('/rest/v1/client_documents', index);
        return [document.type_key, document.decision_number];
      })
    );
    expect(numbers).toEqual({
      fire_cover_registers: null,
      fire_registers: null,
      fire_decision_organization: 4,
      fire_decision_waste: 10,
    });
    expect(merged.map((data) => data.decisionNumber).sort()).toEqual([10, 4, undefined, undefined]);
  });

  it('numbers a decision made later from the decisions the client has, whatever first number is asked', async () => {
    const seasons = 'fire_decision_seasons';
    const made = {
      ...wasteDecisionRow,
      id: fireDocumentId,
      type_key: seasons,
      decision_number: 12,
    };
    let lists = 0;
    mockUpstream({
      employees: currentEmployees(10),
      templates: () =>
        Response.json([
          {
            type_key: seasons,
            title: seasons,
            document_template_versions: [
              { id: 'f8', version: 1, storage_path: `built-in/${seasons}/one.docx` },
            ],
          },
        ]),
      documents: (init) => {
        if (init?.method === 'POST') return Response.json({ id: fireDocumentId });
        lists += 1;
        return Response.json(lists === 1 ? [wasteDecisionRow] : [wasteDecisionRow, made]);
      },
    });
    const response = await generate('fire_safety', {
      issueDate: '2026-10-01',
      firstDecisionNumber: 40,
    });
    expect(response.status).toBe(201);
    expect(sentBody('/rest/v1/client_documents')).toMatchObject({
      type_key: seasons,
      decision_number: 12,
    });
    expect(sentBody('/rest/v1/document_generations')).toMatchObject({ first_decision_number: 5 });

    fetchMock.mockClear();
    mockUpstream({
      documents: () => Response.json([wasteDecisionRow]),
      generations: () => Response.json({ issue_date: '2026-10-01', first_decision_number: 5 }),
    });
    const listed = await request(`/clients/${clientId}/documents?set=fire_safety`);
    expect(clientDocumentListResponseSchema.parse(await listed.json())).toMatchObject({
      firstDecisionNumber: 5,
      lastGeneration: { issueDate: '2026-10-01' },
    });
  });

  it('asks the first number again once the decisions have no revision, and renumbers the rows left', async () => {
    const seasons = 'fire_decision_seasons';
    const emptied = {
      ...wasteDecisionRow,
      id: fireDocumentId,
      type_key: seasons,
      decision_number: 47,
      document_revisions: [],
    };
    mockUpstream({ documents: () => Response.json([emptied]) });
    const listed = await request(`/clients/${clientId}/documents?set=fire_safety`);
    expect(clientDocumentListResponseSchema.parse(await listed.json())).toMatchObject({
      items: [],
      firstDecisionNumber: null,
    });

    fetchMock.mockClear();
    mockUpstream({
      employees: currentEmployees(10),
      templates: () =>
        Response.json([
          {
            type_key: seasons,
            title: seasons,
            document_template_versions: [
              { id: 'f8', version: 1, storage_path: `built-in/${seasons}/one.docx` },
            ],
          },
        ]),
      documents: (init) =>
        Response.json(init?.method === 'PATCH' ? { id: fireDocumentId } : [emptied]),
    });
    const response = await generate('fire_safety', {
      issueDate: '2026-10-01',
      firstDecisionNumber: 4,
    });
    expect(response.status).toBe(201);
    expect(sentBody('/rest/v1/client_documents', 0, 'PATCH')).toEqual({ decision_number: 11 });
  });

  it('generates the documents required from ten employees only from ten, the schedules always and the installation register with an installation it keeps, and the cover lists them then', async () => {
    const fromTenTemplates = [
      'fire_decision_control',
      'fire_maintenance_schedules',
      'fire_installation_register',
      'fire_site_sheet',
    ].map((typeKey) => ({
      type_key: typeKey,
      title: typeKey,
      document_template_versions: [
        { id: typeKey, version: 1, storage_path: `built-in/${typeKey}/one.docx` },
      ],
    }));
    const generated = async (employees: number, installationKind?: string) => {
      fetchMock.mockClear();
      mockUpstream({
        templates: () => Response.json([...fireTemplateRows, ...fromTenTemplates]),
        documents: (init) =>
          init?.method === 'POST' ? Response.json({ id: fireDocumentId }) : Response.json([]),
        employees: currentEmployees(employees),
        fireInstallations: () =>
          Response.json(
            installationKind
              ? [
                  {
                    workplace_id: workplaceRow.id,
                    kind: installationKind,
                    description: null,
                    maintainer: null,
                    last_check_on: null,
                    next_check_on: null,
                  },
                ]
              : []
          ),
      });
      expect((await generate('fire_safety')).status).toBe(201);
      const documents = calls('/rest/v1/client_documents', 'POST').map((_, index) =>
        sentBody('/rest/v1/client_documents', index)
      );
      const cover = calls('/rest/v1/document_revisions', 'POST')
        .map((_, index) => sentBody('/rest/v1/document_revisions', index).data_snapshot)
        .find(
          (snapshot) =>
            snapshot && typeof snapshot === 'object' && 'installationRegister' in snapshot
        );
      return {
        typeKeys: documents.map((document) => document.type_key).sort(),
        listed: (cover as { installationRegister: boolean }).installationRegister,
      };
    };
    expect(await generated(9)).toEqual({
      typeKeys: ['fire_cover_registers', 'fire_maintenance_schedules', 'fire_registers'],
      listed: false,
    });
    expect(await generated(9, 'sprinklers')).toEqual({
      typeKeys: [
        'fire_cover_registers',
        'fire_installation_register',
        'fire_maintenance_schedules',
        'fire_registers',
      ],
      listed: true,
    });
    expect(await generated(10)).toEqual({
      typeKeys: [
        'fire_cover_registers',
        'fire_decision_control',
        'fire_installation_register',
        'fire_maintenance_schedules',
        'fire_registers',
        'fire_site_sheet',
      ],
      listed: true,
    });
  });

  it('keeps listing a document required from ten employees that exists when the client has fewer', async () => {
    const register = {
      ...fireDocumentRow,
      id: crypto.randomUUID(),
      type_key: 'fire_installation_register',
      title: 'Registru de control pentru instalații',
    };
    mockUpstream({
      documents: () => Response.json([fireDocumentRow, register]),
      conditionalDocuments: () =>
        Response.json([
          {
            type_key: 'fire_installation_register',
            document_revisions: [
              { revision: 1, status: 'draft', issued_at: null, document_generations: null },
            ],
          },
        ]),
    });
    const body = clientDocumentListResponseSchema.parse(
      await (await request(`/clients/${clientId}/documents?set=fire_safety`)).json()
    );
    expect(body.currentEmployeeCount).toBe(1);
    expect(body.items.map((item) => item.typeKey)).toEqual([
      'fire_cover_registers',
      'fire_installation_register',
    ]);
    expect(body.notApplicable).toEqual([
      'fire_decision_seasons',
      'fire_decision_control',
      'fire_site_sheet',
    ]);
    expect(body.items[0]!.draft!.dataChanged).toBe(true);
  });

  it('lists the installation register under ten employees once the client has an installation it keeps', async () => {
    const notApplicableWith = async (kind: string) => {
      mockUpstream({
        fireInstallations: () =>
          Response.json([
            {
              workplace_id: workplaceRow.id,
              kind,
              description: null,
              maintainer: null,
              last_check_on: null,
              next_check_on: null,
            },
          ]),
      });
      const body = clientDocumentListResponseSchema.parse(
        await (await request(`/clients/${clientId}/documents?set=fire_safety`)).json()
      );
      expect(body.currentEmployeeCount).toBe(1);
      return body.notApplicable;
    };
    expect(await notApplicableWith('interior_hydrants')).toEqual([
      'fire_decision_seasons',
      'fire_decision_control',
      'fire_site_sheet',
    ]);
    expect(await notApplicableWith('emergency_lighting')).toContain('fire_installation_register');
  });

  it('asks for the fire-safety data of the client, its workplaces and its people', async () => {
    mockUpstream({
      fireSafety: () => Response.json(null),
      fireEquipment: () => Response.json([{ ...fireEquipmentRow, kind: 'sand_box' }]),
      workplaces: () => Response.json([{ ...workplaceRow, assembly_point: null }]),
      persons: () => Response.json([{ ...personRow, roles: ['workplace_manager'] }]),
    });
    const response = await request(`/clients/${clientId}/documents/readiness?set=fire_safety`);
    expect(documentReadinessResponseSchema.parse(await response.json()).missing).toEqual([
      'fire.trainingSchedule',
      'fire.smokingPolicy',
      'fire.waste',
      'responsible.fire_safety_coordinator',
      'responsible.fire_intervention_leader',
      'fire.workplaces',
      'fire.equipment',
      'fire.substances',
    ]);
    expect(searchParam('/rest/v1/fire_equipment', 'client_id')).toBe(`eq.${clientId}`);
  });

  it('reads the workplaces and the extinguishers past the thousand rows one request answers', async () => {
    const last = {
      ...workplaceRow,
      id: 'd4e5f6a7-b8c9-4d0e-8f1a-2b3c4d5e6f7a',
      name: 'Gelaterie Iosefin',
      is_registered_office: false,
    };
    const afterThousand =
      (row: unknown, rest: unknown[]): Handler =>
      (_init, url) =>
        Response.json(
          Number(url!.searchParams.get('offset') ?? 0) === 0
            ? Array.from({ length: 1000 }, () => row)
            : rest
        );
    const withoutExtinguisher = async (rest: unknown[]) => {
      mockUpstream({
        workplaces: afterThousand(workplaceRow, [last]),
        fireEquipment: afterThousand(fireEquipmentRow, rest),
      });
      const response = await request(`/clients/${clientId}/documents/readiness?set=fire_safety`);
      return documentReadinessResponseSchema.parse(await response.json())
        .workplacesWithoutExtinguisher;
    };
    expect(await withoutExtinguisher([])).toEqual([{ id: last.id, name: last.name }]);
    expect(await withoutExtinguisher([{ ...fireEquipmentRow, workplace_id: last.id }])).toEqual([]);
  });

  it('asks nothing of a registered office where no activity takes place (ADR 041)', async () => {
    const pointOfWork = {
      ...workplaceRow,
      id: 'd4e5f6a7-b8c9-4d0e-8f1a-2b3c4d5e6f7a',
      name: 'Gelaterie Iosefin',
      is_registered_office: false,
    };
    const fireEquipment = () =>
      Response.json([{ ...fireEquipmentRow, workplace_id: pointOfWork.id }]);
    const missing = async (office: Record<string, unknown>) => {
      mockUpstream({
        workplaces: () =>
          Response.json([{ ...workplaceRow, office_has_activity: false, ...office }, pointOfWork]),
        fireEquipment,
      });
      const response = await request(`/clients/${clientId}/documents/readiness?set=fire_safety`);
      const body = documentReadinessResponseSchema.parse(await response.json());
      expect(body.workplacesWithoutExtinguisher).toEqual(
        body.missing.includes('fire.equipment')
          ? [{ id: workplaceRow.id, name: workplaceRow.name }]
          : []
      );
      return body.missing;
    };
    expect(await missing({})).toEqual([]);
    expect(
      await missing({
        activity: null,
        floor_area_m2: null,
        extinguisher_norm: null,
        assembly_point: null,
        combustible_materials: null,
        ignition_sources: null,
        fire_risk_equipment: null,
      })
    ).toEqual([]);
    expect(await missing({ office_has_activity: true })).toEqual(['fire.equipment']);
  });

  it('compares a fire-safety decision with what it printed under its own number', async () => {
    const decision = {
      ...fireDocumentRow,
      type_key: 'fire_decision_waste',
      decision_number: 10,
      period: null,
      document_revisions: [{ ...fireDocumentRow.document_revisions[0]! }],
    };
    mockUpstream({
      templates: () => Response.json(fireTemplateRows),
      documents: (init) =>
        init?.method === 'POST' ? Response.json({ id: fireDocumentId }) : Response.json([]),
    });
    const engine = await import('@ssm-usor/document-engine');
    vi.spyOn(engine, 'renderTemplate').mockReturnValue({
      document: new Uint8Array([80, 75, 3, 4]),
      usedNames: ['fire'],
      reads: [{ path: ['fire'], kind: 'value' as const }],
    });
    expect((await generate('fire_safety')).status).toBe(201);
    const snapshot = sentBody('/rest/v1/document_revisions').data_snapshot;

    const changed = async (changes: Partial<Record<Upstream, Handler>>) => {
      mockUpstream({
        documents: () =>
          Response.json([
            {
              ...decision,
              document_revisions: [
                {
                  ...decision.document_revisions[0]!,
                  data_snapshot: snapshot,
                  // Regenerated since, under a generation that carried another first number.
                  document_generations: { issue_date: '2026-10-01' },
                },
              ],
            },
          ]),
        ...changes,
      });
      const body = clientDocumentListResponseSchema.parse(
        await (await request(`/clients/${clientId}/documents?set=fire_safety`)).json()
      );
      return body.items[0]!.draft!.dataChanged;
    };
    expect(await changed({})).toBe(false);
    expect(
      await changed({
        fireSafety: () => Response.json({ ...fireSafetyRow, waste_contractor: 'S.C. ECO S.R.L.' }),
      })
    ).toBe(true);
    expect(await changed({ riskEvaluations: () => Response.json([]) })).toBe(false);
    expect(await changed({ fireEquipment: () => Response.json([]) })).toBe(true);
    expect(
      await changed({
        fireSafety: () => Response.json({ ...fireSafetyRow, substances_state: 'listed' }),
        fireSubstances: () => Response.json([fireSubstanceRow]),
      })
    ).toBe(true);
    expect(
      await changed({
        fireMaintenanceItems: () =>
          Response.json([
            {
              workplace_id: workplaceRow.id,
              subject: 'Coșul de fum',
              interval_label: 'anual',
              checked_by: 'Firmă autorizată de coșerit',
            },
          ]),
      })
    ).toBe(true);
    expect(
      await changed({
        fireBuildings: () =>
          Response.json([
            {
              workplace_id: workplaceRow.id,
              year_built: 1987,
              built_area_m2: null,
              levels: null,
              classification: null,
              structure: null,
              heating_fuel: null,
              gas_use: null,
              electrical_maintainer: null,
              electrical_last_check_on: null,
              water_reserve_m3: null,
              notes: null,
            },
          ]),
      })
    ).toBe(true);
  });

  it('asks for a listed substance before the fire-safety set generates', async () => {
    mockUpstream({
      fireSafety: () => Response.json({ ...fireSafetyRow, substances_state: 'listed' }),
    });
    const listedEmpty = await request(`/clients/${clientId}/documents/readiness?set=fire_safety`);
    expect(documentReadinessResponseSchema.parse(await listedEmpty.json()).missing).toEqual([
      'fire.substances',
    ]);
    mockUpstream({
      fireSafety: () => Response.json({ ...fireSafetyRow, substances_state: 'listed' }),
      fireSubstances: () => Response.json([fireSubstanceRow]),
    });
    const listed = await request(`/clients/${clientId}/documents/readiness?set=fire_safety`);
    expect(documentReadinessResponseSchema.parse(await listed.json())).toMatchObject({
      ready: true,
      incompleteFireSubstances: [],
      workplacesWithoutExtinguisher: [],
    });
    expect(searchParam('/rest/v1/fire_substances', 'client_id')).toBe(`eq.${clientId}`);
  });

  it('names the listed substances that still lack a classification or a quantity', async () => {
    const thinner = {
      ...fireSubstanceRow,
      id: '6c4e2a10-0000-4000-8000-000000000002',
      name: 'Diluant',
      classification: null,
      quantity: null,
    };
    mockUpstream({
      fireSafety: () => Response.json({ ...fireSafetyRow, substances_state: 'listed' }),
      fireSubstances: () =>
        Response.json([
          fireSubstanceRow,
          thinner,
          { ...fireSubstanceRow, id: thinner.id.replace(/2$/, '3'), quantity: null },
        ]),
    });
    const fire = await request(`/clients/${clientId}/documents/readiness?set=fire_safety`);
    expect(documentReadinessResponseSchema.parse(await fire.json())).toMatchObject({
      ready: false,
      missing: ['fire.substances'],
      incompleteFireSubstances: [
        { id: thinner.id, name: 'Diluant', missing: ['classification', 'quantity'] },
        { id: '6c4e2a10-0000-4000-8000-000000000003', name: 'Propan', missing: ['quantity'] },
      ],
    });
    const occupational = await request(`/clients/${clientId}/documents/readiness`);
    expect(
      documentReadinessResponseSchema.parse(await occupational.json()).incompleteFireSubstances
    ).toEqual([]);
  });

  it('says so when none of its templates is registered', async () => {
    mockUpstream({ templates: () => Response.json(templateRows) });
    expect((await generate('fire_safety')).status).toBe(503);
    expect(calls('/rest/v1/document_generations', 'POST')).toHaveLength(0);
  });

  it('regenerates a fire-safety draft from its own facts, as a generation of its set', async () => {
    mockUpstream({
      ...occupationalGaps,
      templates: () => Response.json(fireTemplateRows),
      documents: () => Response.json(fireDocumentRow),
      generations: (init) =>
        init?.method === 'POST'
          ? Response.json({ id: generationId })
          : Response.json({ issue_date: '2026-10-01', first_decision_number: 4 }),
    });
    const engine = await import('@ssm-usor/document-engine');
    const render = vi.spyOn(engine, 'renderTemplate');
    const response = await request(`/documents/${fireDocumentId}/regenerate`, 'POST', {});
    expect(response.status).toBe(200);
    expect(render.mock.calls[0]?.[1]).toMatchObject({
      client: { legalName: 'S.C.\u00a0PIPETECH\u00a0S.R.L.' },
      provider: { legalName: 'S.C.\u00a0SAFETY\u00a0S.R.L.' },
    });
    expect(searchParam('/rest/v1/document_generations', 'document_group')).toBe(
      'eq.fire_safety_set'
    );
    expect(sentBody('/rest/v1/document_generations')).toMatchObject({
      document_group: 'fire_safety_set',
      issue_date: '2026-01-19',
      first_decision_number: 4,
    });
    expect(sentBody('/rest/v1/document_revisions', 0, 'PATCH')).toMatchObject({
      template_version_id: 'f1',
      data_snapshot: printedFireSafety,
    });
  });

  it('refuses to regenerate a fire-safety draft only for what the set itself lacks', async () => {
    mockUpstream({
      organizations: withoutTechnician,
      templates: () => Response.json(fireTemplateRows),
      documents: () => Response.json(fireDocumentRow),
    });
    const response = await request(`/documents/${fireDocumentId}/regenerate`, 'POST', {});
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json())).toMatchObject({
      reason: 'missing_document_data',
      missing: ['provider.fireSafetyTechnician'],
    });
  });

  const stageTwoGaps: Partial<Record<Upstream, Handler>> = {
    fireSafety: () => Response.json(null),
    persons: () => Response.json([]),
    positions: () => Response.json([]),
    workplaces: () => Response.json([{ ...workplaceRow, assembly_point: null }]),
    fireEquipment: () => Response.json([]),
  };
  const stageTwoCodes = [
    'fire.trainingSchedule',
    'fire.smokingPolicy',
    'fire.waste',
    'responsible.workplace_manager',
    'responsible.fire_safety_coordinator',
    'responsible.fire_intervention_leader',
    'positions.any',
    'fire.workplaces',
    'fire.equipment',
    'fire.substances',
  ];
  const wasteDecisionRow = {
    ...fireDocumentRow,
    id: crypto.randomUUID(),
    type_key: 'fire_decision_waste',
    decision_number: 11,
    period: null,
    document_revisions: [
      {
        ...fireDocumentRow.document_revisions[0]!,
        data_snapshot: { fire: {} },
        document_generations: { issue_date: '2026-10-01' },
      },
    ],
  };
  const wasteTemplateRow = {
    type_key: 'fire_decision_waste',
    title: 'fire_decision_waste',
    document_template_versions: [
      { id: 'f9', version: 1, storage_path: 'built-in/fire_decision_waste/one.docx' },
    ],
  };

  it('regenerates a document that prints none of the fire object while all of it is missing', async () => {
    mockUpstream(stageTwoGaps);
    const readiness = await request(`/clients/${clientId}/documents/readiness?set=fire_safety`);
    expect(documentReadinessResponseSchema.parse(await readiness.json()).missing).toEqual(
      stageTwoCodes
    );

    mockUpstream({
      ...stageTwoGaps,
      templates: () => Response.json(fireTemplateRows),
      documents: () => Response.json(fireDocumentRow),
    });
    const response = await request(`/documents/${fireDocumentId}/regenerate`, 'POST', {});
    expect(response.status).toBe(200);
    expect(sentBody('/rest/v1/document_revisions', 0, 'PATCH')).toMatchObject({
      template_version_id: 'f1',
      data_snapshot: printedFireSafety,
    });
  });

  it('refuses a fire-safety document only for the gaps in the fire paths it prints', async () => {
    mockUpstream({
      ...stageTwoGaps,
      organizations: () =>
        Response.json({ ...organizationRow, fire_safety_technician_certificate: null }),
      templates: () => Response.json([wasteTemplateRow]),
      documents: () => Response.json(wasteDecisionRow),
    });
    const response = await request(`/documents/${wasteDecisionRow.id}/regenerate`, 'POST', {});
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json())).toMatchObject({
      reason: 'missing_document_data',
      missing: [
        'fire.waste',
        'responsible.workplace_manager',
        'responsible.fire_safety_coordinator',
        'responsible.fire_intervention_leader',
      ],
    });
    expect(calls('/rest/v1/document_generations', 'POST')).toHaveLength(0);
    expect(calls('/rest/v1/document_revisions', 'PATCH')).toHaveLength(0);
  });

  it('refuses fire_substances_list while a listed substance is incomplete, without blocking fire_decision_waste', async () => {
    const substancesRow = {
      ...fireDocumentRow,
      id: crypto.randomUUID(),
      type_key: 'fire_substances_list',
      decision_number: null,
      period: null,
      document_revisions: [
        {
          ...fireDocumentRow.document_revisions[0]!,
          data_snapshot: { fire: { substances: { state: 'listed', entries: [] } } },
          document_generations: { issue_date: '2026-10-01' },
        },
      ],
    };
    const substancesTemplateRow = {
      type_key: 'fire_substances_list',
      title: 'fire_substances_list',
      document_template_versions: [
        { id: 'f53', version: 1, storage_path: 'built-in/fire_substances_list/one.docx' },
      ],
    };
    mockUpstream({
      fireSafety: () => Response.json({ ...fireSafetyRow, substances_state: 'listed' }),
      fireSubstances: () => Response.json([{ ...fireSubstanceRow, classification: null }]),
      templates: () => Response.json([substancesTemplateRow]),
      documents: () => Response.json(substancesRow),
    });
    const refused = await request(`/documents/${substancesRow.id}/regenerate`, 'POST', {});
    expect(refused.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await refused.json())).toMatchObject({
      reason: 'missing_document_data',
      missing: ['fire.substances'],
    });
    expect(calls('/rest/v1/document_revisions', 'PATCH')).toHaveLength(0);

    mockUpstream({
      fireSafety: () => Response.json({ ...fireSafetyRow, substances_state: 'listed' }),
      fireSubstances: () => Response.json([{ ...fireSubstanceRow, classification: null }]),
      templates: () => Response.json([wasteTemplateRow]),
      documents: () => Response.json(wasteDecisionRow),
    });
    const allowed = await request(`/documents/${wasteDecisionRow.id}/regenerate`, 'POST', {});
    expect(allowed.status).toBe(200);
  });

  it('marks a draft for the fire gaps as generating it again would refuse it', async () => {
    const changed = async (changes: Partial<Record<Upstream, Handler>>) => {
      mockUpstream({
        documents: () => Response.json([fireDocumentRow, wasteDecisionRow]),
        ...changes,
      });
      const body = clientDocumentListResponseSchema.parse(
        await (await request(`/clients/${clientId}/documents?set=fire_safety`)).json()
      );
      return Object.fromEntries(body.items.map((item) => [item.typeKey, item.draft!.dataChanged]));
    };
    expect(await changed(stageTwoGaps)).toEqual({
      fire_cover_registers: false,
      fire_decision_waste: true,
    });
    expect(
      await changed({
        ...stageTwoGaps,
        clients: () => Response.json({ ...clientRow, legal_name: 'S.C. PIPETECH NOU S.R.L.' }),
      })
    ).toEqual({ fire_cover_registers: true, fire_decision_waste: true });
  });

  it('issues a fire-safety draft', async () => {
    mockUpstream({ documents: () => Response.json(fireDocumentRow) });
    const response = await request(`/documents/${fireDocumentId}/issue`, 'POST');
    expect(response.status).toBe(200);
    expect(sentBody('/rest/v1/rpc/issue_document_revision').p_revision_id).toBe(revisionId);
  });

  it('marks a fire-safety draft for what it printed, and not for the occupational safety set', async () => {
    const registers = {
      ...fireDocumentRow,
      id: crypto.randomUUID(),
      type_key: 'fire_registers',
      document_revisions: [
        { ...fireDocumentRow.document_revisions[0]!, data_snapshot: { branding: true } },
      ],
    };
    const changed = async (changes: Partial<Record<Upstream, Handler>>) => {
      mockUpstream({ documents: () => Response.json([fireDocumentRow, registers]), ...changes });
      const body = clientDocumentListResponseSchema.parse(
        await (await request(`/clients/${clientId}/documents?set=fire_safety`)).json()
      );
      return Object.fromEntries(body.items.map((item) => [item.typeKey, item.draft!.dataChanged]));
    };
    expect(await changed({})).toEqual({ fire_cover_registers: false, fire_registers: false });
    expect(
      await changed({
        ...occupationalGaps,
        positions: () => Response.json([{ ...positionRow, name: 'Lăcătuș' }]),
      })
    ).toEqual({ fire_cover_registers: false, fire_registers: false });
    expect(
      await changed({
        organizations: () =>
          Response.json({ ...organizationRow, fire_safety_technician_name: 'Ion VLAD' }),
      })
    ).toEqual({ fire_cover_registers: true, fire_registers: false });
    for (const edit of [
      { fire_safety_technician_certificate: 'CT 99/2026' },
      { fire_safety_authorization: 'nr. 12 din 15.09.2026, ISU Cluj' },
    ]) {
      expect(
        await changed({ organizations: () => Response.json({ ...organizationRow, ...edit }) })
      ).toEqual({ fire_cover_registers: true, fire_registers: false });
    }
    expect(await changed({ organizations: withoutTechnician })).toEqual({
      fire_cover_registers: true,
      fire_registers: false,
    });
  });

  describe('the training themes', () => {
    const hotWork = {
      module_id: 'a0a0a0a0-0000-4000-8000-000000000007',
      domain: 'su',
      instruction_modules: {
        title: 'Lucrul cu foc deschis',
        module_group: 'hazardous_work',
        instruction_module_versions: [
          {
            id: 'b0b0b0b0-0000-4000-8000-000000000007',
            number: 1,
            created_at: '2026-10-11T09:00:00+00:00',
          },
        ],
      },
    };
    const applyingHotWork = () =>
      Response.json([
        {
          ...positionRow,
          needs_fire_instructions: true,
          job_position_instructions: [...positionRow.job_position_instructions, hotWork],
        },
      ]);
    const ipsuRevision = {
      id: 'e1e1e1e1-0000-4000-8000-000000000007',
      revision: 1,
      data_snapshot: {
        annexes: [
          {
            number: 1,
            title: 'Lucrul cu foc deschis',
            versionId: 'b0b0b0b0-0000-4000-8000-000000000007',
            versionDate: '11.10.2026',
          },
        ],
      },
      client_documents: { client_id: clientId, type_key: 'fire_own_instructions' },
    };
    const hotWorkVersion = {
      id: 'b0b0b0b0-0000-4000-8000-000000000007',
      module_id: 'a0a0a0a0-0000-4000-8000-000000000007',
      article_count: 7,
    };
    const template = (typeKey: string, id: string) => ({
      type_key: typeKey,
      title: typeKey,
      document_template_versions: [
        { id, version: 1, storage_path: `built-in/${typeKey}/one.docx` },
      ],
    });
    const themesId = 'f1f1f1f1-0000-4000-8000-000000000007';
    const firstNumberFour = {
      ...revisionRow,
      document_generations: { issue_date: '2026-01-19' },
    };
    const themesDocument = (snapshot: unknown) => ({
      ...fireDocumentRow,
      id: themesId,
      type_key: 'fire_training_themes',
      title: 'Tematica de instruire în domeniul situațiilor de urgență',
      document_revisions: [{ ...firstNumberFour, data_snapshot: snapshot }],
    });
    const withIpsu = {
      positions: applyingHotWork,
      fireOwnInstructions: () => Response.json([ipsuRevision]),
      moduleVersions: () => Response.json([hotWorkVersion]),
      templates: () => Response.json([template('fire_training_themes', 't31')]),
      generations: (init?: RequestInit) =>
        init?.method === 'POST'
          ? Response.json({ id: generationId })
          : Response.json({ issue_date: '2026-10-01', first_decision_number: 4 }),
    };

    it('list the posts of each category in Romanian order', async () => {
      const posts = shuffledPositions().map((position) => ({
        ...position,
        needs_fire_instructions: true,
        job_position_instructions: [...position.job_position_instructions, hotWork],
      }));
      mockUpstream({
        ...withIpsu,
        positions: () => Response.json(posts),
        documents: () => Response.json(themesDocument(null)),
      });
      expect((await request(`/documents/${themesId}/regenerate`, 'POST', {})).status).toBe(200);
      const { fireThemes } = sentBody('/rest/v1/document_revisions', 0, 'PATCH').data_snapshot as {
        fireThemes: { categories: { posts: string[] }[] };
      };
      expect(fireThemes.categories.flatMap((category) => category.posts)).toEqual(postNames);
    });

    it('are generated after the IPSU, citing the revision made in the same run', async () => {
      let reads = 0;
      mockUpstream({
        positions: applyingHotWork,
        templates: () =>
          Response.json([
            template('fire_training_themes', 't31'),
            template('fire_own_instructions', 't21'),
            fireTemplateRows[0],
          ]),
        documents: (init) =>
          init?.method === 'POST' ? Response.json({ id: fireDocumentId }) : Response.json([]),
        fireOwnInstructions: () => {
          reads += 1;
          return Response.json(reads === 1 ? [] : [ipsuRevision]);
        },
        moduleVersions: () => Response.json([hotWorkVersion]),
      });
      expect((await generate('fire_safety')).status).toBe(201);
      expect(reads).toBe(2);
      const created = [0, 1, 2].map(
        (index) => sentBody('/rest/v1/client_documents', index).type_key
      );
      expect(created.slice(0, 2).sort()).toEqual(['fire_own_instructions', 'fire_registers']);
      expect(created[2]).toBe('fire_training_themes');
      const snapshots = [0, 1, 2].map(
        (index) =>
          sentBody('/rest/v1/document_revisions', index).data_snapshot as Record<string, unknown>
      );
      expect(snapshots.slice(0, 2).map((snapshot) => 'fireThemes' in snapshot)).toEqual([
        false,
        false,
      ]);
      const { fireThemes } = snapshots[2] as {
        fireThemes: {
          ownInstructionsRevision: unknown;
          categories: { sessions: { content: string }[] }[];
        };
      };
      expect(fireThemes.ownInstructionsRevision).toEqual({
        id: ipsuRevision.id,
        number: 1,
        versionIds: [hotWorkVersion.id],
      });
      expect(fireThemes.categories[0]!.sessions[0]!.content).toBe(
        'IPSU art.\u00a01–73; I.P.S.U. Lucrul cu foc deschis, art.\u00a01–7; instrucțiunile de apărare împotriva incendiilor afișate la locul de muncă; organizarea apărării împotriva incendiilor la locul de muncă'
      );
    });

    it('are left out of a generation when the IPSU is an uploaded file', async () => {
      mockUpstream({
        templates: () =>
          Response.json([template('fire_training_themes', 't31'), fireTemplateRows[0]]),
        documents: (init) =>
          init?.method === 'POST' ? Response.json({ id: fireDocumentId }) : Response.json([]),
        fireOwnInstructions: () => Response.json([{ ...ipsuRevision, data_snapshot: null }]),
      });
      expect((await generate('fire_safety')).status).toBe(201);
      expect(calls('/rest/v1/client_documents', 'POST')).toHaveLength(1);
      expect(sentBody('/rest/v1/client_documents')).toMatchObject({ type_key: 'fire_registers' });
    });

    it('are not generated again while the client has no IPSU revision', async () => {
      mockUpstream({
        ...withIpsu,
        fireOwnInstructions: () => Response.json([]),
        documents: () => Response.json(themesDocument(null)),
      });
      const response = await request(`/documents/${themesId}/regenerate`, 'POST', {});
      expect(response.status).toBe(409);
      const body = apiErrorResponseSchema.parse(await response.json());
      expect(body.reason).toBe('missing_document_data');
      expect(body.missing).toEqual(['documents.fire_own_instructions']);
      expect(calls('/rest/v1/document_generations', 'POST')).toHaveLength(0);
    });

    it('are out of date once the IPSU is generated again, and no other fire-safety document is', async () => {
      mockUpstream({ ...withIpsu, documents: () => Response.json(themesDocument(null)) });
      expect((await request(`/documents/${themesId}/regenerate`, 'POST', {})).status).toBe(200);
      const snapshot = sentBody('/rest/v1/document_revisions', 0, 'PATCH').data_snapshot;
      expect(snapshot).toHaveProperty('fireThemes');

      const dataChanged = async (changes: Partial<Record<Upstream, Handler>>) => {
        mockUpstream({
          ...withIpsu,
          documents: () =>
            Response.json([
              themesDocument(snapshot),
              {
                ...fireDocumentRow,
                type_key: 'fire_decision_waste',
                document_revisions: [
                  {
                    ...firstNumberFour,
                    data_snapshot: {
                      client: printedClient,
                      fire: (snapshot as { fire: unknown }).fire,
                    },
                  },
                ],
              },
            ]),
          ...changes,
        });
        const body = clientDocumentListResponseSchema.parse(
          await (await request(`/clients/${clientId}/documents?set=fire_safety`)).json()
        );
        return body.items.map((item) => [item.typeKey, item.draft!.dataChanged]);
      };
      expect(await dataChanged({})).toEqual([
        ['fire_decision_waste', false],
        ['fire_training_themes', false],
      ]);
      expect(
        await dataChanged({
          fireOwnInstructions: () =>
            Response.json([
              { ...ipsuRevision, id: 'e1e1e1e1-0000-4000-8000-000000000008', revision: 2 },
            ]),
        })
      ).toEqual([
        ['fire_decision_waste', false],
        ['fire_training_themes', true],
      ]);
      expect(
        await dataChanged({
          moduleVersions: () => Response.json([{ ...hotWorkVersion, article_count: 9 }]),
        })
      ).toEqual([
        ['fire_decision_waste', false],
        ['fire_training_themes', true],
      ]);
    });
  });

  describe('a dated document type', () => {
    const datedTemplates = ['fire_decision_waste', 'fire_annual_report'].map((typeKey) => ({
      type_key: typeKey,
      title: typeKey,
      document_template_versions: [
        { id: typeKey, version: 1, storage_path: `built-in/${typeKey}/one.docx` },
      ],
    }));
    const reportRow = (period: number) => ({
      ...fireDocumentRow,
      id: crypto.randomUUID(),
      type_key: 'fire_annual_report',
      title: 'Raportul de evaluare a capacității de apărare împotriva incendiilor',
      period,
    });
    const tenEmployees = currentEmployees(10);
    const conditionalReads = () =>
      upstreamCalls().filter(({ url }) => isConditionalDocumentsRead(url));
    const createdDocuments = () =>
      calls('/rest/v1/client_documents', 'POST').map((_, index) =>
        sentBody('/rest/v1/client_documents', index)
      );
    const snapshots = () =>
      calls('/rest/v1/document_revisions', 'POST').map(
        (_, index) =>
          sentBody('/rest/v1/document_revisions', index).data_snapshot as {
            fire?: { annualReport?: { periodTitle: string } };
          }
      );

    it('is generated for the half-year asked, last, from the set as the run leaves it', async () => {
      mockUpstream({
        templates: () => Response.json([...fireTemplateRows, ...datedTemplates]),
        documents: (init) =>
          init?.method === 'POST' ? Response.json({ id: fireDocumentId }) : Response.json([]),
        employees: tenEmployees,
      });
      const response = await generate('fire_safety', {
        issueDate: '2026-10-01',
        firstDecisionNumber: 4,
        period: 20251,
      });
      expect(response.status).toBe(201);
      const documents = createdDocuments();
      expect(documents.map((document) => [document.type_key, document.period])).toEqual([
        ['fire_registers', null],
        ['fire_cover_registers', null],
        ['fire_decision_waste', null],
        ['fire_annual_report', 20251],
      ]);
      const [decision, report] = snapshots().filter((snapshot) => snapshot?.fire);
      expect(decision!.fire).not.toHaveProperty('annualReport');
      expect(report!.fire!.annualReport!.periodTitle).toBe('semestrul I 2025');
      expect(conditionalReads()).toHaveLength(2);
    });

    it("reads the SU trainings and tests of the report's year up to its half-year's end, every page of them", async () => {
      const training = crypto.randomUUID();
      const record = (index: number) => ({
        id: crypto.randomUUID(),
        employee_id: `e0000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        training_id: training,
        trainings: { phase: 'periodic', held_on: '2025-03-10', domain: 'su' },
      });
      mockUpstream({
        templates: () => Response.json(datedTemplates.slice(1)),
        documents: (init) =>
          init?.method === 'POST' ? Response.json({ id: fireDocumentId }) : Response.json([]),
        employees: tenEmployees,
        trainingRecords: (_init, url) =>
          Response.json(
            url!.searchParams.get('offset') === null || url!.searchParams.get('offset') === '0'
              ? Array.from({ length: 1000 }, (_, index) => record(index))
              : [record(1000)]
          ),
        testResults: () =>
          Response.json([
            {
              id: crypto.randomUUID(),
              employee_id: record(1).employee_id,
              test: 'annual',
              taken_on: '2025-03-10',
            },
          ]),
      });
      const response = await generate('fire_safety', {
        issueDate: '2026-10-01',
        firstDecisionNumber: 4,
        period: 20252,
      });
      expect(response.status).toBe(201);
      const [report] = calls('/rest/v1/document_revisions', 'POST').map(
        (_, index) =>
          sentBody('/rest/v1/document_revisions', index).data_snapshot as {
            fire: { annualReport: { trainingRecords: { text: string }[] } };
          }
      );
      expect(report!.fire.annualReport.trainingRecords.map((paragraph) => paragraph.text)).toEqual([
        'Potrivit evidenței instruirilor, în anul 2025 s-a efectuat: 1 instructaj periodic, în luna martie, la care au participat 1.001 angajați.',
        'În aceeași perioadă, potrivit rezultatelor consemnate, testul anual a fost promovat de 1 angajat.',
      ]);
      const pages = calls('/rest/v1/training_records').map(({ url }) => url.searchParams);
      expect(pages).toHaveLength(2);
      expect(pages[0]!.getAll('trainings.held_on')).toEqual(['gte.2025-01-01', 'lte.2025-12-31']);
      expect(pages[0]!.get('trainings.domain')).toBe('eq.su');
      const [results] = calls('/rest/v1/test_results').map(({ url }) => url.searchParams);
      expect(results!.getAll('taken_on')).toEqual(['gte.2025-01-01', 'lte.2025-12-31']);
      expect(results!.get('domain')).toBe('eq.su');
    });

    it('reads no training and no test for the documents that are not dated', async () => {
      mockUpstream({
        templates: () => Response.json(datedTemplates.slice(0, 1)),
        documents: (init) =>
          init?.method === 'POST' ? Response.json({ id: fireDocumentId }) : Response.json([]),
        employees: tenEmployees,
      });
      expect(
        (await generate('fire_safety', { issueDate: '2026-10-01', firstDecisionNumber: 4 })).status
      ).toBe(201);
      await request(`/clients/${clientId}/documents?set=fire_safety`);
      await request(`/clients/${clientId}/documents/readiness?set=fire_safety`);
      expect(calls('/rest/v1/training_records')).toHaveLength(0);
      expect(calls('/rest/v1/test_results')).toHaveLength(0);
    });

    it('takes the current half-year when none is asked', async () => {
      mockUpstream({
        templates: () => Response.json(datedTemplates.slice(1)),
        documents: (init) =>
          init?.method === 'POST' ? Response.json({ id: fireDocumentId }) : Response.json([]),
        employees: tenEmployees,
      });
      expect((await generate('fire_safety')).status).toBe(201);
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(
        new Date()
      );
      expect(createdDocuments()).toEqual([
        expect.objectContaining({ type_key: 'fire_annual_report', period: periodOfDay(today) }),
      ]);
    });

    it('makes another document for another half-year and leaves the one of its half-year', async () => {
      const existing = [fireDocumentRow, reportRow(20262)];
      const generated = async (period: number) => {
        fetchMock.mockClear();
        mockUpstream({
          templates: () => Response.json([fireTemplateRows[1], ...datedTemplates.slice(1)]),
          documents: (init) =>
            init?.method === 'POST'
              ? Response.json({ id: fireDocumentId })
              : Response.json(existing),
          employees: tenEmployees,
        });
        const response = await generate('fire_safety', {
          issueDate: '2026-10-01',
          firstDecisionNumber: 4,
          period,
        });
        expect(response.status).toBe(201);
        return {
          created: createdDocuments().map((document) => [document.type_key, document.period]),
          skipped: generateDocumentsResponseSchema.parse(await response.json()).skipped,
        };
      };
      expect(await generated(20261)).toEqual({
        created: [['fire_annual_report', 20261]],
        skipped: ['fire_cover_registers'],
      });
      expect(await generated(20262)).toEqual({
        created: [],
        skipped: ['fire_cover_registers', 'fire_annual_report'],
      });
    });

    it('is listed once per half-year, the newest first, each with its period', async () => {
      mockUpstream({
        documents: () => Response.json([reportRow(20261), fireDocumentRow, reportRow(20262)]),
        employees: tenEmployees,
      });
      const body = clientDocumentListResponseSchema.parse(
        await (await request(`/clients/${clientId}/documents?set=fire_safety`)).json()
      );
      expect(body.items.map((item) => [item.typeKey, item.period])).toEqual([
        ['fire_cover_registers', null],
        ['fire_annual_report', 20262],
        ['fire_annual_report', 20261],
      ]);
      const halves = calls('/rest/v1/training_records').map(({ url }) =>
        url.searchParams.getAll('trainings.held_on')
      );
      expect(halves).toEqual(
        expect.arrayContaining([
          ['gte.2026-01-01', 'lte.2026-06-30'],
          ['gte.2026-01-01', 'lte.2026-12-31'],
        ])
      );
    });

    it('names a download after the half-year, so the half-years do not share a file name', async () => {
      mockUpstream({
        revisions: () =>
          Response.json({
            docx_path: `${organizationId}/${clientId}/${documentId}/1.docx`,
            revision: 1,
            client_documents: {
              title: 'Raportul de evaluare a capacității de apărare împotriva incendiilor',
              period: 20251,
              type_key: 'fire_annual_report',
            },
          }),
      });
      const response = await request(`/documents/${documentId}/revisions/${revisionId}/download`);
      expect(documentDownloadResponseSchema.parse(await response.json()).fileName).toBe(
        '7.2 Raportul de evaluare a capacității de apărare împotriva incendiilor - semestrul I 2025 - rev. 1.docx'
      );
    });
  });
});

describe('the document a change answers with', () => {
  const docx = new Uint8Array([
    0x50,
    0x4b,
    0x03,
    0x04,
    ...new TextEncoder().encode('…word/document.xml…'),
  ]);
  const pdf = new Uint8Array([...new TextEncoder().encode('%PDF-1.7 signed'), 1, 2, 3]);
  const send = (path: string, method: string, body: Uint8Array, contentType: string) =>
    apiRequest(
      path,
      {
        method,
        headers: { 'Content-Type': contentType },
        body: new Uint8Array(body),
      },
      env
    );
  const wordType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const issued = { ...issuedRevision, generation_id: generationId };
  const nextDraft = { ...revisionRow, id: 'f0e1d2c3-b4a5-4697-8879-6a5b4c3d2e1f', revision: 2 };
  const serviceContract = {
    ...documentRow,
    type_key: 'service_contract',
    document_group: 'other',
    decision_number: null,
  };
  const changing =
    (before: object, after: () => object | null): Handler =>
    (init, url) => {
      if (init?.method === 'POST') return Response.json({ id: documentId });
      const document = after() ?? before;
      return Response.json(url?.searchParams.has('id') ? document : [document]);
    };
  // Only the facts read this table, whichever set they are of.
  const factLoads = () => calls('/rest/v1/client_responsible_persons').length;
  const subrequests = () => fetchMock.mock.calls.length;
  const issueChanging = (before: typeof documentRow | typeof serviceContract) => {
    let done = false;
    mockUpstream({
      documents: changing({ ...before, document_revisions: [revisionRow] }, () =>
        done ? { ...before, document_revisions: [issuedRevision] } : null
      ),
      issue: () => {
        done = true;
        return new Response(null, { status: 204 });
      },
    });
  };

  it('compares nothing with the facts once the draft is issued', async () => {
    issueChanging(documentRow);
    const response = await request(`/documents/${documentId}/issue`, 'POST');
    expect(response.status).toBe(200);
    expect(clientDocumentResponseSchema.parse(await response.json()).document.draft).toBeNull();
    expect(factLoads()).toBe(0);
    expect(subrequests()).toBeLessThanOrEqual(8);
  });

  it('loads no facts for the service contract, which is not merged from them', async () => {
    issueChanging(serviceContract);
    expect((await request(`/documents/${documentId}/issue`, 'POST')).status).toBe(200);
    expect(factLoads()).toBe(0);
    expect(subrequests()).toBeLessThanOrEqual(8);
  });

  it('loads no facts for an existing uploaded draft without a snapshot', async () => {
    mockUpstream({
      documents: changing(
        {
          ...documentRow,
          document_revisions: [
            issued,
            { ...nextDraft, data_snapshot: null, edited_at: '2026-09-20T10:00:00+00:00' },
          ],
        },
        () => null
      ),
    });
    const response = await send(`/documents/${documentId}/draft/file`, 'PUT', docx, wordType);
    expect(response.status).toBe(200);
    expect(factLoads()).toBe(0);
    expect(subrequests()).toBeLessThanOrEqual(7);
  });

  it('loads the facts for a saved draft, which is compared with them', async () => {
    mockUpstream({
      documents: changing({ ...documentRow, document_revisions: [revisionRow] }, () => null),
      clients: () => Response.json({ ...clientRow, legal_representative_name: 'Alt NUME' }),
    });
    const response = await send(`/documents/${documentId}/draft/file`, 'PUT', docx, wordType);
    expect(response.status).toBe(200);
    const { document } = clientDocumentResponseSchema.parse(await response.json());
    expect(document.draft!.dataChanged).toBe(true);
    expect(factLoads()).toBe(1);
  });

  it('loads the facts for a draft started from the issued file, which keeps its snapshot', async () => {
    let written = false;
    mockUpstream({
      documents: changing({ ...documentRow, document_revisions: [issued] }, () =>
        written ? { ...documentRow, document_revisions: [issued, nextDraft] } : null
      ),
      revisions: (init) =>
        init?.method === 'POST'
          ? Response.json({ id: revisionId })
          : Response.json({ template_version_id: 'v2', edited_at: null, edited_by: null }),
      upload: () => {
        written = true;
        return Response.json({ Key: 'documents/x' });
      },
    });
    expect((await request(`/documents/${documentId}/draft`, 'POST')).status).toBe(200);
    expect(factLoads()).toBe(1);
  });

  it('loads no facts for a signed copy attached or confirmed with no draft beside it', async () => {
    mockUpstream({
      documents: changing({ ...documentRow, document_revisions: [issued] }, () => null),
    });
    const attached = await send(
      `/documents/${documentId}/signed-copy`,
      'PUT',
      pdf,
      'application/pdf'
    );
    expect(attached.status).toBe(200);
    expect(factLoads()).toBe(0);
    expect(subrequests()).toBeLessThanOrEqual(7);

    fetchMock.mockClear();
    const received = {
      revision_id: revisionId,
      source: 'client',
      confirmed_at: null,
      uploaded_at: '2026-09-22T09:00:00+00:00',
    };
    mockUpstream({
      documents: changing(
        { ...documentRow, document_revisions: [{ ...issued, document_signed_copies: received }] },
        () => null
      ),
      signedCopies: () => new Response(null, { status: 204 }),
    });
    const confirmed = await request(`/documents/${documentId}/signed-copy/confirm`, 'POST');
    expect(confirmed.status).toBe(200);
    expect(factLoads()).toBe(0);
    expect(subrequests()).toBeLessThanOrEqual(6);
  });

  it('still compares the draft beside the issued revision a signed copy is attached to', async () => {
    mockUpstream({
      documents: changing({ ...documentRow, document_revisions: [issued, nextDraft] }, () => null),
    });
    const attached = await send(
      `/documents/${documentId}/signed-copy`,
      'PUT',
      pdf,
      'application/pdf'
    );
    expect(attached.status).toBe(200);
    expect(factLoads()).toBe(1);
  });
});

describe("a documentation set's tab", () => {
  const read = (pathname: string, method = 'GET') => callsTo(pathname, method);
  const ownInstructionsReads = (typeKey: string) =>
    read('/rest/v1/document_revisions').filter(
      ({ url }) => url.searchParams.get('client_documents.type_key') === `eq.${typeKey}`
    ).length;
  const questionDomains = () =>
    read('/rest/v1/rpc/active_test_questions', 'POST').map(
      ({ body }) => (body as { p_domain: string }).p_domain
    );
  const fireReads = () =>
    [
      '/rest/v1/client_fire_safety',
      '/rest/v1/fire_equipment',
      '/rest/v1/fire_installations',
      '/rest/v1/fire_substances',
      '/rest/v1/fire_maintenance_items',
      '/rest/v1/fire_buildings',
    ].flatMap((pathname) => read(pathname)).length + ownInstructionsReads('fire_own_instructions');
  const occupationalReads = () =>
    [
      '/rest/v1/organization_members',
      '/rest/v1/profiles',
      '/rest/v1/risk_evaluations',
      '/rest/v1/risk_zones',
      '/rest/v1/job_position_risk_sheets',
    ].flatMap((pathname) => read(pathname)).length + ownInstructionsReads('own_instructions');

  const ceilings = {
    list: { occupational: 20, fire: 22 },
    readiness: { occupational: 18, fire: 20 },
  };

  for (const [route, label] of [
    ['', 'list'],
    ['/readiness', 'readiness'],
  ] as const) {
    it(`reads none of the fire-safety facts for the occupational safety ${label}`, async () => {
      mockUpstream();
      const response = await request(`/clients/${clientId}/documents${route}`);
      expect(response.status).toBe(200);
      expect(fireReads()).toBe(0);
      expect(questionDomains()).toEqual(['ssm']);
      expect(occupationalReads()).toBe(6);
      expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(ceilings[label].occupational);
    });

    it(`reads none of the occupational safety facts for the fire-safety ${label}`, async () => {
      mockUpstream();
      const response = await request(`/clients/${clientId}/documents${route}?set=fire_safety`);
      expect(response.status).toBe(200);
      expect(occupationalReads()).toBe(0);
      expect(questionDomains()).toEqual(['su', 'su']);
      expect(fireReads()).toBe(7);
      expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(ceilings[label].fire);
    });
  }
});
