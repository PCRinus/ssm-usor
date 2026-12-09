import {
  apiErrorResponseSchema,
  type MailService,
  portalStatementListSchema,
  portalStatementResponseSchema,
} from '@ssm-usor/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { ApiEnv } from '../../lib/env';
import { apiRequest } from '../../test/request';
import {
  callsTo,
  mockUpstream,
  stubFetch,
  testEnv,
  testSecretKey,
  testUser,
  type UpstreamRoutes,
} from '../../test/upstream';

const organizationId = '4d1c2a9e-7b3f-4e8a-9c5d-2f6b8a0e1c3d';
const clientId = 'c2c2c2c2-0000-4000-8000-000000000001';
const caseId = 'c3c3c3c3-0000-4000-8000-000000000001';
const employeeId = 'e2e2e2e2-0000-4000-8000-000000000001';
const participantId = '89898989-0000-4000-8000-000000000001';
const statementId = 'd4d4d4d4-0000-4000-8000-000000000001';
const specialistId = 'a5a5a5a5-0000-4000-8000-000000000001';
const now = '2026-12-05T10:00:00.000Z';
const prefix = `${organizationId}/${clientId}/work-accidents/${caseId}/statements/${statementId}`;
const base = `/portal/participants/${participantId}/work-accident-statements`;

const sendStatementCorrection = vi.fn<MailService['sendStatementCorrection']>(async () => ({
  id: 'mail-2',
}));
const env = testEnv({
  SUPABASE_SECRET_KEY: testSecretKey,
  APP_ORIGIN: 'https://app.ssmusor.test',
  MAIL: { sendStatementCorrection } as unknown as MailService,
}) as ApiEnv['Bindings'];

const participation = {
  participant_id: participantId,
  organization_id: organizationId,
  organization_name: 'Siguranța Muncii Consult',
  client_id: clientId,
  client_name: 'Rapid Livrări S.R.L.',
  kind: 'employee',
  employee_id: employeeId,
  full_name: 'Pătrașcu Ioana',
  notice_version: '1',
  language: null,
  access: 'full',
};

const statement = (overrides: Record<string, unknown> = {}) => ({
  id: statementId,
  organization_id: organizationId,
  client_id: clientId,
  case_id: caseId,
  employee_id: employeeId,
  role: 'witness',
  state: 'requested',
  requested_by: specialistId,
  requested_at: '2026-12-04T08:00:00Z',
  signed_at: null,
  parent_one_first_name: null,
  parent_two_first_name: null,
  id_document_type: null,
  id_document_series: null,
  id_document_number: null,
  id_document_issuer: null,
  id_document_issued_on: null,
  missing_worker_fields: null,
  statement_text: null,
  id_photo_path: null,
  id_photo_deleted_at: null,
  correction_reported_at: null,
  correction_note: null,
  storage_prefix: prefix,
  work_accident_cases: {
    occurred_at: '2026-12-03T08:00:00Z',
    ending: 'none',
    deleting_at: null,
    suggested_route: 'commission',
    route_override: null,
    outside_company_name: null,
    client_workplaces: { name: 'Depozit Cluj' },
    work_accident_victims: [
      { outside_name: null, employees: { first_name: 'Andrei', last_name: 'Mihăilescu' } },
    ],
  },
  ...overrides,
});

const worker = {
  last_name: 'Pătrașcu',
  first_name: 'Ioana',
  cnp: null,
  birth_date: '1990-04-12',
  birth_place: null,
  home_address: 'Cluj-Napoca, Str. Fabricii 4',
  qualification: null,
  job_title: 'Gestionar',
  hired_at: '2022-03-03',
  client_workplaces: { name: 'Depozit Cluj' },
};

const statements = '/rest/v1/work_accident_statements';
const request = (url: string, method = 'GET', body?: unknown) =>
  apiRequest(url, { method, body }, env);

function upstream(row: () => unknown, overrides: UpstreamRoutes = {}) {
  mockUpstream({
    '/rest/v1/employee_signing_agreements': () => [{ state: 'signed_on_paper', text_version: 2 }],
    '/rest/v1/rpc/accept_participant_invitations': () => 0,
    '/rest/v1/rpc/current_participations': () => [participation],
    [`GET ${statements}`]: () => [row()],
    [`PATCH ${statements}`]: () => [],
    '/rest/v1/profiles': () => [{ user_id: specialistId, full_name: 'Elena Dobre' }],
    '/rest/v1/credit_entries': () => [],
    '/rest/v1/employees': () => [worker],
    '/rest/v1/client_participants': () => [
      {
        user_id: testUser.id,
        kind: 'employee',
        employee_id: employeeId,
        full_name: null,
        employees: { ...worker, email: 'ioana.patrascu@example.test', phone: null },
        participant_invitations: [],
      },
    ],
    [`/auth/v1/admin/users/${specialistId}`]: () => ({
      id: specialistId,
      email: 'elena.dobre@example.test',
    }),
    ...overrides,
  });
}

stubFetch();
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
  sendStatementCorrection.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

it("reads only the participant's own statements, under their client", async () => {
  upstream(() => statement());
  const response = await request(base);
  expect(response.status).toBe(200);
  const { items } = portalStatementListSchema.parse(await response.json());
  expect(items).toEqual([
    expect.objectContaining({
      id: statementId,
      form: 'commission',
      requestedByName: 'Elena Dobre',
    }),
  ]);
  const query = callsTo(statements)[0]!.url.searchParams;
  expect(query.get('employee_id')).toBe(`eq.${employeeId}`);
  expect(query.get('client_id')).toBe(`eq.${clientId}`);
  expect(query.get('state')).toBe('in.(requested,signed,in_dossier)');
});

const noDomicile = {
  county: null,
  locality: null,
  sector: null,
  street: null,
  number: null,
  block: null,
  entrance: null,
  floor: null,
  apartment: null,
};

it('prefills what the app holds and says where the code would go', async () => {
  upstream(() => statement());
  const response = await request(`${base}/${statementId}`);
  expect(response.status).toBe(200);
  const { statement: form } = portalStatementResponseSchema.parse(await response.json());
  expect(form.declarant).toMatchObject({
    lastName: 'Pătrașcu',
    cnp: null,
    homeAddress: 'Cluj-Napoca, Str. Fabricii 4',
    employer: 'Rapid Livrări S.R.L.',
  });
  expect(form.event.involved).toEqual(['Andrei Mihăilescu']);
  expect(form.draft.declaredDetails).toEqual({
    birthCounty: null,
    domicile: noDomicile,
    notApplicable: [],
  });
  expect(form.signing).toEqual({
    channel: 'email',
    addressHint: 'i***@example.test',
    blocked: null,
  });
});

it('saves the draft as the participant and drops the worker fields the record holds', async () => {
  upstream(() => statement());
  const response = await request(`${base}/${statementId}/draft`, 'PUT', {
    parentOneFirstName: 'Mihai',
    parentTwoFirstName: 'Elena',
    idDocumentType: 'ci',
    idDocumentSeries: 'CJ',
    idDocumentNumber: '123456',
    idDocumentIssuer: 'SPCLEP Cluj-Napoca',
    idDocumentIssuedOn: '2021-05-10',
    missingWorkerFields: { cnp: '2900412123456', homeAddress: 'Altă adresă' },
    declaredDetails: {
      birthCounty: 'Cluj',
      domicile: { ...noDomicile, county: 'Cluj', locality: 'Cluj-Napoca', street: 'Str. Fabricii' },
      notApplicable: ['parentTwo', 'parentTwo', 'idIssuer', 'idIssuedOn'],
    },
    statementText: 'Am văzut cum a alunecat pe rampă.',
  });
  expect(response.status).toBe(200);
  const [update] = callsTo(statements, 'PATCH');
  expect(update!.secret).toBe(false);
  expect(update!.body).toMatchObject({
    parent_one_first_name: 'Mihai',
    missing_worker_fields: { cnp: '2900412123456' },
    declared_details: {
      birthCounty: 'Cluj',
      domicile: { county: 'Cluj', locality: 'Cluj-Napoca', street: 'Str. Fabricii' },
      notApplicable: ['parentTwo'],
    },
    statement_text: 'Am văzut cum a alunecat pe rampă.',
  });
});

it('keeps a signed statement as it is', async () => {
  upstream(() => statement({ state: 'signed', signed_at: '2026-12-04T09:00:00Z' }));
  const response = await request(`${base}/${statementId}/draft`, 'PUT', {
    parentOneFirstName: null,
    parentTwoFirstName: null,
    idDocumentType: null,
    idDocumentSeries: null,
    idDocumentNumber: null,
    idDocumentIssuer: null,
    idDocumentIssuedOn: null,
    missingWorkerFields: {},
    declaredDetails: { birthCounty: null, domicile: noDomicile, notApplicable: [] },
    statementText: 'Altceva.',
  });
  expect(response.status).toBe(409);
  expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('statement_not_awaiting');
  expect(callsTo(statements, 'PATCH')).toHaveLength(0);
});

it('tells the specialist of a correction without the note, changing no worker data', async () => {
  upstream(() => statement());
  const response = await request(`${base}/${statementId}/correction`, 'POST', {
    note: 'Data nașterii este 12.04.1991.',
  });
  expect(response.status).toBe(200);
  expect(callsTo(statements, 'PATCH')[0]!.body).toEqual({
    correction_reported_at: now,
    correction_note: 'Data nașterii este 12.04.1991.',
  });
  expect(callsTo('/rest/v1/employees', 'PATCH')).toHaveLength(0);
  expect(sendStatementCorrection).toHaveBeenCalledWith({
    to: 'elena.dobre@example.test',
    declarantName: 'Ioana Pătrașcu',
    clientName: 'Rapid Livrări S.R.L.',
    caseUrl: `https://app.ssmusor.test/clienti/${clientId}/accidente-de-munca/${caseId}`,
  });
});

it('shows an art. 134 declaration none of the worker’s identity facts and keeps only its text', async () => {
  const declaration = () => statement({ role: 'medical_declaration' });
  upstream(declaration);
  const { statement: form } = portalStatementResponseSchema.parse(
    await (await request(`${base}/${statementId}`)).json()
  );
  expect(form.declarant).toMatchObject({
    lastName: 'Pătrașcu',
    jobTitle: 'Gestionar',
    employer: 'Rapid Livrări S.R.L.',
    cnp: null,
    birthDate: null,
    homeAddress: null,
    employedSince: null,
  });

  upstream(declaration);
  const response = await request(`${base}/${statementId}/draft`, 'PUT', {
    parentOneFirstName: 'Mihai',
    parentTwoFirstName: null,
    idDocumentType: 'ci',
    idDocumentSeries: 'CJ',
    idDocumentNumber: '123456',
    idDocumentIssuer: null,
    idDocumentIssuedOn: null,
    missingWorkerFields: { cnp: '2900412123456' },
    declaredDetails: { birthCounty: 'Cluj', domicile: noDomicile, notApplicable: [] },
    statementText: 'Am căzut de pe scara din depozit pe 3 decembrie, la 8 dimineața.',
  });
  expect(response.status).toBe(200);
  expect(callsTo(statements, 'PATCH')[0]!.body).toEqual({
    statement_text: 'Am căzut de pe scara din depozit pe 3 decembrie, la 8 dimineața.',
  });
});

it('reports remaining ID reads from unrefunded credit entries', async () => {
  upstream(() => statement(), {
    '/rest/v1/credit_entries': ({ url }) =>
      url.searchParams.has('id_read_statement_id')
        ? [{ key: 'id-read:1' }, { key: 'id-read:2' }, { key: 'id-read:3' }]
        : [{ key: 'refund:id-read:2' }],
  });
  const { statement: loaded } = portalStatementResponseSchema.parse(
    await (await request(`${base}/${statementId}`)).json()
  );
  expect(loaded.idReadsRemaining).toBe(3);
});
