import { readFileSync } from 'node:fs';

import { apiErrorResponseSchema } from '@ssm-usor/contracts';
import { workAccidentFiamResponseSchema } from '@ssm-usor/contracts/work-accident-fiam';
import {
  buildFiamAnnexData,
  buildFiamData,
  documentText,
  renderTemplate,
} from '@ssm-usor/document-engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiRequest } from '../../test/request';
import {
  callsTo,
  membershipRow,
  mockUpstream,
  stubFetch,
  testEnv,
  testOrganizationId as organizationId,
  testSecretKey,
  testUser,
  type UpstreamRoutes,
} from '../../test/upstream';
import type { CaseDetailRow } from './cases';
import { buildFiamFacts, type FiamSources, incapacityOf } from './fiam';

const clientId = '9b300000-0000-4000-8000-000000000001';
const caseId = '9b400000-0000-4000-8000-000000000001';
const victimId = '9b400000-0000-4000-8000-000000000002';
const outsideVictimId = '9b400000-0000-4000-8000-000000000003';
const employeeId = '9b700000-0000-4000-8000-000000000002';
const documentId = '9b700000-0000-4000-8000-000000000003';
const revisionId = '9b700000-0000-4000-8000-000000000004';
const workplaceId = '9b800000-0000-4000-8000-000000000001';
const env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey });
const now = '2026-12-05T10:00:00.000Z';
const path = `/clients/${clientId}/work-accidents/${caseId}`;
const fiamPath = `${path}/victims/${victimId}/fiam`;

const worker = {
  first_name: 'Andrei',
  last_name: 'Mihăilescu',
  cnp: '1990315120034',
  birth_date: null,
  home_address: 'Str. Observatorului 20, ap. 4, Cluj-Napoca',
  phone: '0722 000 333',
  job_title: 'Șofer autoturisme și camionete',
  hired_at: '2023-03-15',
  cor_code: '832201',
  citizenship: 'română',
  first_employment_on: '2018-09-01',
  occupation_started_on: '2018-09-01',
  marital_status: 'single' as const,
  children_in_care: 0,
  minor_children_in_care: 0,
  other_dependants: 0,
};
const victim: CaseDetailRow['work_accident_victims'][number] = {
  id: victimId,
  employee_id: employeeId,
  outside_name: null,
  outside_cnp: null,
  outside_employer_name: null,
  consequence: 'temporary_incapacity',
  registering_employer_name: null,
  worker_facts_override: {},
  employees: null,
  work_accident_incapacity_periods: [
    { started_on: '2026-11-16', ended_on: '2026-11-20', outcome: 'return_to_work' },
  ],
};
const outsideVictim: CaseDetailRow['work_accident_victims'][number] = {
  ...victim,
  id: outsideVictimId,
  employee_id: null,
  outside_name: 'Ioana Pătrașcu',
  outside_employer_name: 'Imobiliara Nord S.R.L.',
  registering_employer_name: 'Imobiliara Nord S.R.L.',
  work_accident_incapacity_periods: [],
};
const accident: CaseDetailRow = {
  id: caseId,
  organization_id: organizationId,
  client_id: clientId,
  kind: 'accident',
  occurred_at: '2026-11-14T08:40:00Z',
  workplace_id: workplaceId,
  outside_company_name: null,
  outside_address: null,
  outside_county_code: null,
  client_workplaces: { name: 'Depozit Cluj', county_code: 'CJ', archived_at: null },
  fiam_answers: {
    registerSequence: 1,
    employerType: 'unitate_principala',
    safetyOrganization: ['servicii_externe'],
  },
  exact_place: 'Curtea interioară',
  description: 'Capacul nefixat al unui canal a alunecat.',
  suggested_route: 'commission',
  route_override: null,
  start: 'event',
  ending: 'none',
  closed_at: null,
  last_closed_at: null,
  hours_worked: 8,
  shifts_worked: 1,
  unit_caen: '4941',
  ownership_form: null,
  scene_changed: false,
  minor_statements_taken: false,
  minor_dossier_requested: false,
  missing_person_court_ruled: false,
  investigation_ended_on: '2026-11-20',
  dossier_returned_on: null,
  itm_approval_received_on: '2026-11-30',
  itm_report_received_on: null,
  itm_followup_at: null,
  deleting_at: null,
  communication_completed_at: now,
  created_by: testUser.id,
  created_at: now,
  updated_at: now,
  work_accident_steps: [],
  route_files: [],
  declarations: [],
  work_accident_sendings: [],
  work_accident_evidence_files: [],
  work_accident_commission_members: [],
  work_accident_statements: [],
  work_accident_victims: [victim, outsideVictim],
};
const itmReport: CaseDetailRow['route_files'][number] = {
  id: 'initial-report',
  replaces_id: null,
  purpose: 'itm_report',
  report_number: 'ITM-142',
  report_received_on: '2026-11-30',
  created_at: '2026-11-30T09:00:00Z',
  ready_at: '2026-11-30T09:01:00Z',
  deleting_at: null,
};
const clientRow = {
  id: clientId,
  stage: 'client',
  archived_at: null,
  legal_name: 'Rapid Livrări S.R.L.',
  cui: '41234567',
  caen_code: '4941',
  address_line: 'Calea Victoriei 155',
  locality: 'București',
  county_code: 'B',
  contact_phone: '0721 000 111',
  contact_email: 'office@rapidlivrari.example',
  legal_representative_name: 'Ioan Rusu',
  legal_representative_role: 'Administrator',
  declared_employee_count: 38,
  current_employee_count: 12,
};
const organization = {
  name: 'Siguranța Muncii',
  legal_name: 'Siguranța Muncii Consult S.R.L.',
  phone: '0722 000 222',
  prints_branding: true,
};
const workplace = {
  name: 'Depozit Cluj',
  address_line: 'Str. Fabricii 14',
  locality: 'Cluj-Napoca',
  county_code: 'CJ',
};
const fullAnswers = {
  employmentStatus: '311',
  workDaysPerWeek: 5,
  shiftStartedAt: '08:00',
  hospitalDays: 0,
  fiamNumber: '247',
  injuryType: '059',
  bodyPart: '62',
  activityFrequency: 'curent',
  activityParticipation: 'singura',
  activityTraining: 'instruita',
  ppeRequired: true,
  ppeUsed: true,
  workstation: '2',
  workEnvironment: '013',
  workingProcess: '12',
  physicalActivity: '61',
  physicalAgent: '01.02.01.00',
  deviation: '35',
  deviationAgent: '03.01.02.00',
  contact: '31',
  contactAgent: '03.01.02.00',
  equipmentCauses: ['30'],
};
const sources = (overrides: Partial<FiamSources> = {}): FiamSources => ({
  accident,
  victim,
  client: clientRow,
  organization,
  workplace,
  worker,
  victimOrder: [victimId, outsideVictimId],
  answers: fullAnswers,
  preparerName: 'Daniela Popescu',
  ...overrides,
});
const template = (type: string) =>
  new Uint8Array(
    readFileSync(
      new URL(
        `../../../../../packages/document-engine/templates/case/${type}.docx`,
        import.meta.url
      )
    )
  );

describe('the FIAM facts', () => {
  it.each([true, false])('prints the SSM Ușor line as the organization says: %s', (prints) => {
    const facts = buildFiamFacts(
      sources({ organization: { ...organization, prints_branding: prints } })
    );
    expect(facts.form.branding).toBe(prints);
    expect(facts.annex.branding).toBe(prints);
  });

  it('fills the form from the case, the client, the worker and the answers', () => {
    const facts = buildFiamFacts(sources());
    expect(facts.form).toMatchObject({
      fiam: { number: '', year: '2026' },
      employer: {
        name: 'RAPID LIVRĂRI S.R.L.',
        county: '42 – BUCUREȘTI',
        geo: '842',
        headcount: '38',
        primaryCaen: { division: '49', group: '494', class: '4941' },
        head: 'IOAN RUSU (ADMINISTRATOR)',
      },
      host: { name: 'RAPID LIVRĂRI S.R.L.', county: '13 – CLUJ' },
      case: {
        registerNumber: '01/02/01',
        employerSeatItm: { code: '42', name: 'BUCUREȘTI' },
        investigatingEmployer: 'RAPID LIVRĂRI S.R.L.',
        weekday: '6 – SÂMBĂTĂ',
        hour: '10',
        shiftHour: '03',
        injured: '2',
        incapacityDays: '5',
        place: 'CURTEA INTERIOARĂ, DEPOZIT CLUJ, STR. FABRICII 14, CLUJ-NAPOCA',
      },
      victim: { surname: 'MIHĂILESCU', givenName: 'ANDREI', age: '27', cor: '832201' },
      dates: { hire: { y: '2018' }, post: { d: '15', m: '03', y: '2023' } },
      choices: { C2: 'SRL', D5: '2', F9: 'necasatorit', F11: '1', F12: 'M', G3: '8_ore' },
      preparer: { name: 'DANIELA POPESCU (SIGURANȚA MUNCII CONSULT S.R.L.)' },
    });
    expect(facts.gaps.form.map(({ field }) => field)).toEqual(['C3']);
    expect(facts.gaps.annex.map(({ field }) => field)).toEqual(['C3']);
  });

  it('merges both real templates with every chosen code ticked', () => {
    const facts = buildFiamFacts(
      sources({ accident: { ...accident, fiam_answers: { ownership: 'privat_integral' } } })
    );
    const form = renderTemplate(template('work_accident_fiam'), buildFiamData(facts.form));
    expect(documentText(form.document)).toContain('MIHĂILESCU');
    const annex = renderTemplate(
      template('work_accident_fiam_annex'),
      buildFiamAnnexData(facts.annex)
    );
    expect(documentText(annex.document)).toContain('247');
  });

  it('lists what each source still lacks and asks only for codes it cannot read', () => {
    const facts = buildFiamFacts(
      sources({
        accident: { ...accident, fiam_answers: {}, hours_worked: 10, route_override: 'itm' },
        client: {
          ...clientRow,
          legal_name: 'Rapid Livrări',
          cui: '',
          declared_employee_count: null,
          current_employee_count: null,
        },
        worker: { ...worker, citizenship: 'moldovenească', cor_code: null },
        answers: {},
      })
    );
    expect(facts.derived).toMatchObject({
      legalForm: null,
      ownership: null,
      citizenship: null,
      shiftLength: null,
    });
    const gaps = Object.fromEntries(facts.gaps.form.map((gap) => [gap.field, gap.source]));
    expect(gaps).toMatchObject({
      A1: 'fiam_case',
      A3: 'itm_report',
      B3: 'client',
      C2: 'fiam_case',
      C3: 'fiam_case',
      D2: 'client',
      F11: 'fiam',
      G1: 'worker',
      G3: 'fiam',
      K18: 'fiam',
      K23: 'fiam',
    });
    expect(facts.form.case).toMatchObject({ investigatorItmCode: '13', investigatingEmployer: '' });
  });

  it('counts the incapacity only once every period has ended', () => {
    expect(
      incapacityOf([
        { started_on: '2026-11-16', ended_on: '2026-11-20', outcome: 'return_to_work' },
        { started_on: '2026-12-01', ended_on: '2026-12-03', outcome: 'invalidity' },
      ])
    ).toEqual({ startedOn: '2026-11-16', endedOn: '2026-12-03', days: 8, outcome: 'invalidity' });
    expect(
      incapacityOf([{ started_on: '2026-11-16', ended_on: null, outcome: null }])
    ).toMatchObject({ endedOn: null, days: null, outcome: null });
  });

  it('prints an outside person registered by the client under their own name', () => {
    const facts = buildFiamFacts(
      sources({
        victim: { ...outsideVictim, registering_employer_name: null, outside_cnp: '2900101120011' },
        worker: null,
        answers: {},
      })
    );
    expect(facts.form.victim).toMatchObject({ surname: '', givenName: '', age: '36' });
    expect(facts.form.choices.F12).toBe('F');
    expect(facts.gaps.form).toEqual(
      expect.arrayContaining(
        ['F1', 'F2', 'F5', 'G1', 'G7'].map((field) =>
          expect.objectContaining({ field, source: 'fiam' })
        )
      )
    );
  });

  it('prints shared event facts and per-person overrides for two victims', () => {
    const outside = { ...outsideVictim, registering_employer_name: null };
    const shared = {
      ...accident,
      route_override: 'itm' as const,
      route_files: [itmReport],
      work_accident_victims: [victim, outside],
      fiam_answers: {
        ...(accident.fiam_answers as object),
        ownership: 'privat_integral',
      },
    };
    const first = buildFiamFacts(sources({ accident: shared }));
    const second = buildFiamFacts(
      sources({
        accident: shared,
        victim: outside,
        worker: null,
        preparerName: ' ',
        answers: {
          outsideSurname: 'Pătrașcu',
          outsideGivenName: 'Ioana',
          outsideDomicile: 'Str. Fabricii 14',
          outsideOccupation: 'Gestionar',
          shifts: 2,
          shiftLength: '12_ore',
          workplaceStartedOn: '2024-01-15',
        },
      })
    );
    expect(second.form.victim).toMatchObject({
      surname: 'PĂTRAȘCU',
      givenName: 'IOANA',
      street: 'STR. FABRICII 14',
      occupation: 'GESTIONAR',
      shifts: '2',
    });
    expect(second.form.dates.post).toEqual({ d: '15', m: '01', y: '2024' });
    expect(second.form.choices).toMatchObject({
      C1: first.form.choices.C1,
      C2: first.form.choices.C2,
      C3: first.form.choices.C3,
      D6: first.form.choices.D6,
      G3: '12_ore',
    });
    expect(first.form.case).toMatchObject({
      registerNumber: '01/02/01',
      reportNumber: 'ITM-142',
      reportDate: '30.11.2026',
    });
    expect(second.form.case).toMatchObject({ registerNumber: '01/02/02', reportNumber: 'ITM-142' });
    expect(second.form.preparer.name).toBe('');
    expect(second.gaps.form).toContainEqual(
      expect.objectContaining({ field: 'L1', source: 'profile' })
    );
  });

  it('uses only the current ITM report after a follow-up and prints its receipt date', () => {
    const reopened = {
      ...accident,
      route_override: 'itm' as const,
      itm_followup_at: '2026-12-01T10:00:00Z',
      fiam_answers: { itmReportNumber: 'ITM-OLD', itmReportDate: '2026-11-30' },
      route_files: [itmReport],
    };
    const waiting = buildFiamFacts(sources({ accident: reopened }));
    expect(waiting.itmReport).toBeNull();
    expect(waiting.form.case).toMatchObject({ reportNumber: '', reportDate: '' });
    expect(waiting.gaps.form).toContainEqual(expect.objectContaining({ source: 'itm_report' }));
    expect(waiting.gaps.annex).toContainEqual(expect.objectContaining({ source: 'itm_report' }));

    const current = {
      ...itmReport,
      id: 'follow-up-report',
      report_number: 'ITM-251',
      report_received_on: '2026-12-02',
      created_at: '2026-12-03T08:00:00Z',
      ready_at: '2026-12-03T08:01:00Z',
    };
    const facts = buildFiamFacts(
      sources({ accident: { ...reopened, route_files: [...reopened.route_files, current] } })
    );
    expect(facts.itmReport).toEqual({ number: 'ITM-251', receivedOn: '2026-12-02' });
    expect(facts.gaps.form).not.toContainEqual(expect.objectContaining({ source: 'itm_report' }));
    expect(facts.gaps.annex).not.toContainEqual(expect.objectContaining({ source: 'itm_report' }));
    const form = renderTemplate(template('work_accident_fiam'), buildFiamData(facts.form));
    expect(documentText(form.document)).toContain('ITM-251');
    expect(documentText(form.document)).toContain('02.12.2026');
  });

  it('counts a death recorded as an incapacity outcome in both sections', () => {
    const deceased = {
      ...victim,
      work_accident_incapacity_periods: [
        { started_on: '2026-11-16', ended_on: '2026-11-20', outcome: 'death' as const },
      ],
    };
    const { form } = buildFiamFacts(
      sources({
        accident: { ...accident, work_accident_victims: [deceased, outsideVictim] },
        victim: deceased,
      })
    );
    expect(form.case.deceased).toBe('1');
    expect(form.choices.I2).toBe('mortal');
  });
});

const request = (url: string, method = 'GET', body?: unknown) =>
  apiRequest(url, { method, body }, env);
const reasonOf = async (response: Response) =>
  apiErrorResponseSchema.parse(await response.json()).reason;
const victimRows = '/rest/v1/work_accident_victims';
const saveRpc = '/rest/v1/rpc/save_work_accident_fiam';
const caseDocumentRows = '/rest/v1/client_documents';
const publishDraft = '/rest/v1/rpc/publish_document_draft';
const caseRevisionRows = '/rest/v1/document_revisions';
const storedDraft = {
  id: revisionId,
  revision: 1,
  status: 'draft',
  docx_path: `${organizationId}/${clientId}/${documentId}/1.docx`,
  pdf_path: null,
  generation_id: null,
  data_snapshot: { fiamGaps: ['J1'] },
  edited_at: null,
  issued_at: null,
  created_at: now,
  document_generations: null,
  document_template_versions: null,
};
const storedFiam = {
  id: documentId,
  client_id: clientId,
  type_key: 'work_accident_fiam',
  title: 'Formular pentru înregistrarea accidentului de muncă',
  decision_number: null,
  period: null,
  document_group: 'other',
  work_accident_victim_id: victimId,
  work_accident_statement_id: null,
  document_revisions: [storedDraft],
};

function upstream(overrides: UpstreamRoutes = {}) {
  mockUpstream({
    '/rest/v1/rpc/current_membership': () => [membershipRow({ role: 'owner' })],
    '/rest/v1/clients': () => [clientRow],
    '/rest/v1/organizations': () => [organization],
    '/rest/v1/client_workplaces': () => [workplace],
    '/rest/v1/employees': () => [worker],
    '/rest/v1/profiles': () => [{ full_name: 'Daniela Popescu' }],
    '/rest/v1/work_accident_cases': () => [accident],
    [saveRpc]: () => null,
    [victimRows]: ({ url }) =>
      url.searchParams.get('select') === 'fiam_answers'
        ? [{ fiam_answers: { ...fullAnswers, injuryType: '998' } }]
        : [{ id: victimId }, { id: outsideVictimId }],
    ...overrides,
  });
}

stubFetch();
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the FIAM answers', () => {
  it('reads the answers, dropping one that no longer fits its list', async () => {
    upstream();
    const response = await request(fiamPath);
    expect(response.status).toBe(200);
    const body = workAccidentFiamResponseSchema.parse(await response.json());
    expect(body.answers.injuryType).toBeUndefined();
    expect(body.answers.bodyPart).toBe('62');
    expect(body.gaps.form.map(({ field }) => field)).toContain('J1');
    expect(body).toMatchObject({ route: 'commission', incapacityOutcome: 'return_to_work' });
  });

  it('saves the answers on the person and refuses a code outside its list', async () => {
    upstream();
    const answers = { injuryType: '059', workerCauses: ['01'] };
    const saved = await request(fiamPath, 'PUT', { expectedUpdatedAt: now, answers });
    expect(saved.status).toBe(200);
    expect(callsTo(saveRpc, 'POST')[0]?.body).toEqual({
      p_answers: answers,
      p_client_id: clientId,
      p_case_id: caseId,
      p_victim_id: victimId,
      p_expected_updated_at: now,
    });

    for (const body of [
      { injuryType: '998' },
      { physicalAgent: '99.99.99.99' },
      { workerCauses: ['000'] },
      { workerCauses: ['01', '01'] },
      { unknownField: true },
    ]) {
      const refused = await request(fiamPath, 'PUT', { expectedUpdatedAt: now, answers: body });
      expect(refused.status).toBe(400);
    }
    expect(callsTo(saveRpc, 'POST')).toHaveLength(1);
  });

  it('keeps answers and the form away from a person another employer registers', async () => {
    upstream();
    const other = `${path}/victims/${outsideVictimId}/fiam`;
    expect(
      await reasonOf(
        await request(other, 'PUT', { expectedUpdatedAt: now, answers: { injuryType: '059' } })
      )
    ).toBe('work_accident_invalid_step');
    const generated = await request(`${path}/documents/work_accident_fiam/generate`, 'POST', {
      victimId: outsideVictimId,
    });
    expect(generated.status).toBe(400);
    expect(callsTo(saveRpc, 'POST')).toHaveLength(0);
  });

  it('refuses the answers of an archived client', async () => {
    upstream({ '/rest/v1/clients': () => [{ ...clientRow, archived_at: now }] });
    const response = await request(fiamPath, 'PUT', {
      expectedUpdatedAt: now,
      answers: { injuryType: '059' },
    });
    expect(response.status).toBe(409);
    expect(callsTo(saveRpc, 'POST')).toHaveLength(0);
  });

  it('refuses a stale FIAM save without erasing the annex number', async () => {
    upstream();
    const stale = await request(fiamPath, 'PUT', {
      expectedUpdatedAt: '2026-12-05T09:00:00.000Z',
      answers: { bodyPart: '62' },
    });
    expect(stale.status).toBe(409);
    expect(await reasonOf(stale)).toBe('work_accident_changed');
    expect(callsTo(saveRpc, 'POST')).toHaveLength(0);
    const latest = workAccidentFiamResponseSchema.parse(await (await request(fiamPath)).json());
    expect(latest.answers.fiamNumber).toBe('247');
  });

  it('refuses to save answers on a closed case', async () => {
    upstream({
      '/rest/v1/work_accident_cases': () => [{ ...accident, ending: 'registered', closed_at: now }],
    });
    const closed = await request(fiamPath, 'PUT', {
      expectedUpdatedAt: now,
      answers: { injuryType: '059' },
    });
    expect(closed.status).toBe(409);
    expect(await reasonOf(closed)).toBe('work_accident_closed');
    expect(callsTo(saveRpc, 'POST')).toHaveLength(0);
  });
});

describe('the FIAM documents', () => {
  function documentUpstream(overrides: UpstreamRoutes = {}) {
    let saved: unknown;
    let exists = false;
    upstream({
      '/rest/v1/document_templates': ({ url }) => {
        const type = /work_accident_fiam(_annex)?/.exec(url.searchParams.get('type_key') ?? '')![0];
        return [
          {
            type_key: type,
            title: 'FIAM',
            document_template_versions: [
              { id: 'template-1', version: 1, storage_path: `${type}.docx` },
            ],
          },
        ];
      },
      'POST /storage/v1/object/sign/*': ({ url }) => ({
        signedURL: `${url.pathname.slice('/storage/v1'.length)}?token=t`,
      }),
      'GET /storage/v1/object/sign/document-templates/*': ({ url }) =>
        new Response(template(url.pathname.split('/').at(-1)!.replace('.docx', ''))),
      'GET /storage/v1/object/sign/documents/*': () => new Response(template('work_accident_fiam')),
      'POST /storage/v1/object/documents/*': () => ({
        Id: 'object-id',
        Key: 'documents/saved.docx',
      }),
      [`POST ${caseDocumentRows}`]: () => {
        exists = true;
        return [{ id: documentId }];
      },
      [caseDocumentRows]: () =>
        exists
          ? [
              {
                ...storedFiam,
                document_revisions: saved ? [{ ...storedDraft, data_snapshot: saved }] : [],
              },
            ]
          : [],
      [publishDraft]: ({ body }) => {
        saved = (body as { p_draft: { data_snapshot: unknown } }).p_draft.data_snapshot;
        return [{ revision_id: revisionId }];
      },
      ...overrides,
    });
    return { snapshot: () => saved };
  }

  it('generates the FIAM of the person with its blanks noted', async () => {
    const { snapshot } = documentUpstream();
    const response = await request(`${path}/documents/work_accident_fiam/generate`, 'POST', {
      victimId,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      document: { typeKey: 'work_accident_fiam', victimId },
    });
    expect(callsTo(caseDocumentRows, 'POST')[0]?.body).toMatchObject({
      work_accident_victim_id: victimId,
      type_key: 'work_accident_fiam',
    });
    expect(snapshot()).toMatchObject({ fiamGaps: ['C3', 'J1'] });
  });

  it('asks which person a FIAM is for, and takes no person for other documents', async () => {
    documentUpstream();
    const fiam = await request(`${path}/documents/work_accident_fiam_annex/generate`, 'POST', {});
    expect(fiam.status).toBe(400);
    const other = await request(`${path}/documents/accident_scene_note/generate`, 'POST', {
      victimId,
    });
    expect(other.status).toBe(400);
  });

  it('issues a FIAM with blanks only when the member accepts them', async () => {
    documentUpstream({
      [caseDocumentRows]: () => [storedFiam],
      [caseRevisionRows]: () => [
        { ...storedDraft, client_documents: storedFiam, document_signed_copies: null },
      ],
      '/rest/v1/rpc/issue_document_revision': () => ({
        word_backup_version_id: null,
        pdf_backup_version_id: null,
      }),
    });
    const issue = `${path}/documents/${documentId}/revisions/${revisionId}/issue`;
    const refused = await request(issue, 'POST', {});
    expect(refused.status).toBe(409);
    expect(await reasonOf(refused)).toBe('unfilled_text');
    expect(callsTo('/rest/v1/rpc/issue_document_revision')).toHaveLength(0);
    const accepted = await request(issue, 'POST', { acceptUnfilled: true });
    expect(accepted.status).toBe(200);
    expect(callsTo('/rest/v1/rpc/issue_document_revision')).toHaveLength(1);
  });
});
