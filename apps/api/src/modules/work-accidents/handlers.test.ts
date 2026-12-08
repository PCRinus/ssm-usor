import {
  apiErrorResponseSchema,
  workAccidentCaseResponseSchema,
  workAccidentEvidenceResponseSchema,
  workAccidentListResponseSchema,
  workAccidentSendingResponseSchema,
} from '@ssm-usor/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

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
  upstreamCalls,
  type UpstreamRoutes,
} from '../../test/upstream';
import type { CaseDetailRow, EvidenceRow } from './cases';

const clientId = '9a300000-0000-4000-8000-000000000001';
const caseId = '9a400000-0000-4000-8000-000000000001';
const victimId = '9a400000-0000-4000-8000-000000000002';
const fileId = '9a500000-0000-4000-8000-000000000001';
const replacementId = '9a500000-0000-4000-8000-000000000002';
const sendingId = '9a600000-0000-4000-8000-000000000001';
const statementId = '9a700000-0000-4000-8000-000000000001';
const employeeId = '9a700000-0000-4000-8000-000000000002';
const documentId = '9a700000-0000-4000-8000-000000000003';
const base = `/clients/${clientId}/work-accidents`;
const path = `${base}/${caseId}`;
const env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey });
const happened = '2026-12-03T08:00:00Z';
const now = '2026-12-05T10:00:00.000Z';
const client = { id: clientId, stage: 'client', archived_at: null };
const person = {
  type: 'outside',
  name: 'Andrei Mihăilescu',
  employerName: 'Imobiliara Nord S.R.L.',
} as const;
const place = {
  type: 'other',
  address: 'Strada Atelierului 10',
  companyName: 'Rapid Livrări S.R.L.',
} as const;
const row: CaseDetailRow = {
  id: caseId,
  organization_id: organizationId,
  client_id: clientId,
  kind: 'accident',
  occurred_at: happened,
  workplace_id: null,
  outside_company_name: place.companyName,
  outside_address: place.address,
  outside_county_code: null,
  exact_place: 'Rampa de încărcare',
  description: 'O cădere la rampă.',
  suggested_route: 'commission',
  route_override: null,
  start: 'event',
  ending: 'none',
  closed_at: null,
  hours_worked: null,
  shifts_worked: null,
  unit_caen: null,
  ownership_form: null,
  scene_changed: false,
  minor_statements_taken: false,
  minor_dossier_requested: false,
  missing_person_court_ruled: false,
  investigation_ended_on: null,
  dossier_returned_on: null,
  itm_approval_received_on: null,
  itm_report_received_on: null,
  deleting_at: null,
  communication_completed_at: null,
  created_by: testUser.id,
  created_at: happened,
  updated_at: happened,
  work_accident_steps: [],
  work_accident_sendings: [],
  work_accident_evidence_files: [],
  work_accident_commission_members: [],
  work_accident_statements: [],
  work_accident_victims: [
    {
      id: victimId,
      employee_id: null,
      outside_name: person.name,
      outside_cnp: null,
      outside_employer_name: person.employerName,
      consequence: 'unknown',
      registering_employer_name: person.employerName,
      worker_facts_override: {},
      employees: null,
      work_accident_incapacity_periods: [],
    },
  ],
};
const file: EvidenceRow = {
  id: fileId,
  organization_id: organizationId,
  client_id: clientId,
  case_id: caseId,
  replaces_id: null,
  original_file_name: 'Fotografie.pdf',
  explanation: 'Rampa',
  mime_type: 'application/pdf',
  sha256: 'a'.repeat(64),
  size_bytes: 10,
  storage_path: `${organizationId}/${clientId}/work-accidents/${caseId}/${fileId}`,
  uploaded_by: testUser.id,
  ready_at: now,
  locked_at: null,
  deleting_at: null,
  created_at: now,
};

const getRows = '/rest/v1/work_accident_cases';
const evidenceRows = '/rest/v1/work_accident_evidence_files';
const saveCase = '/rest/v1/rpc/save_work_accident';
const saveStep = '/rest/v1/rpc/save_work_accident_step';
const saveSending = '/rest/v1/rpc/add_work_accident_sending';
const sendings = '/rest/v1/work_accident_sendings';
const prepareDelete = '/rest/v1/rpc/prepare_work_accident_delete';
const replaceCommission = '/rest/v1/rpc/replace_work_accident_commission';
const storage = '/storage/v1/object/client-files';
const request = (url: string, method = 'GET', body?: unknown) =>
  apiRequest(url, { method, body }, env);
const reasonOf = async (response: Response) =>
  apiErrorResponseSchema.parse(await response.json()).reason;
const dbError = (code: string) => Response.json({ code, message: 'Refused' }, { status: 400 });

function upstream(overrides: UpstreamRoutes = {}) {
  mockUpstream({
    '/rest/v1/rpc/current_membership': () => [membershipRow({ role: 'owner' })],
    '/rest/v1/clients': () => [client],
    [getRows]: () => [row],
    [saveCase]: () => caseId,
    [saveStep]: () => null,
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

it('lists case names and the next step without victim personal records', async () => {
  upstream();
  const response = await request(base);
  expect(response.status).toBe(200);
  const raw = await response.json();
  expect(JSON.stringify(raw)).not.toContain('workerFacts');
  expect(workAccidentListResponseSchema.parse(raw).items[0]).toMatchObject({
    route: 'commission',
    victims: [{ displayName: person.name, consequence: 'unknown' }],
    nextStep: { step: 'communication', dueAt: '2026-12-04T08:00:00.000Z', state: 'overdue' },
  });
  expect(callsTo(getRows)[0]!.url.searchParams.get('client_id')).toBe(`eq.${clientId}`);
});

it.each(['owner', 'specialist'] as const)(
  'scopes the deletion list to the %s role',
  async (role) => {
    upstream({
      '/rest/v1/rpc/current_membership': () => [membershipRow({ role })],
      [getRows]: ({ url }) =>
        url.searchParams.has('deleting_at') ? [] : [{ ...row, deleting_at: now }],
    });
    const response = await request(base);
    expect(response.status).toBe(200);
    expect(workAccidentListResponseSchema.parse(await response.json()).items).toMatchObject(
      role === 'owner' ? [{ id: caseId, deletingAt: now, nextStep: null }] : []
    );
  }
);

it('sends the intake and defaults the outside employer in one request', async () => {
  upstream();
  const response = await request(base, 'POST', {
    kind: 'accident',
    occurredAt: happened,
    place,
    exactPlace: row.exact_place,
    description: row.description,
    start: 'event',
    victims: [{ person, consequence: 'unknown' }],
  });
  expect(response.status).toBe(201);
  const result = workAccidentCaseResponseSchema.parse(await response.json()).case;
  expect(result).toMatchObject({ place, suggestedRoute: 'commission', routeOverride: null });
  expect(result.victims[0]?.registration).toEqual({
    type: 'other_employer',
    employerName: person.employerName,
  });
  expect(callsTo(saveCase)[0]?.body).toMatchObject({
    p_client_id: clientId,
    p_case_id: null,
    p_changes: { suggested_route: 'commission', outside_company_name: place.companyName },
    p_victims: [{ outside_name: person.name, registering_employer_name: person.employerName }],
  });
});

it('recomputes the suggestion with a victim change and keeps their case identity', async () => {
  upstream();
  const response = await request(path, 'PATCH', {
    routeOverride: 'itm',
    victims: [{ id: victimId, person, consequence: 'minor', registration: { type: 'client' } }],
  });
  expect(response.status).toBe(200);
  expect(callsTo(saveCase)[0]?.body).toMatchObject({
    p_expected_updated_at: happened,
    p_changes: { suggested_route: 'minor', route_override: 'itm' },
    p_victims: [{ id: victimId, consequence: 'minor', registering_employer_name: null }],
  });
});

it('explains why a victim with existing records cannot be removed', async () => {
  upstream({ [saveCase]: () => dbError('WAC06') });
  const response = await request(path, 'PATCH', { victims: [] });
  expect(response.status).toBe(409);
  expect(await reasonOf(response)).toBe('work_accident_victim_in_use');
});

it('returns 404 for a case outside the client and scopes lookup using both ids', async () => {
  upstream({ [getRows]: () => [] });
  expect((await request(path)).status).toBe(404);
  const query = callsTo(getRows)[0]!.url.searchParams;
  expect(query.get('client_id')).toBe(`eq.${clientId}`);
  expect(query.get('id')).toBe(`eq.${caseId}`);
});

it('checks archive state before creating or mutating case data', async () => {
  upstream({ '/rest/v1/clients': () => [{ ...client, archived_at: now }] });
  const response = await request(path, 'PATCH', {
    investigationEndedOn: '2026-12-05',
  });
  expect(response.status).toBe(409);
  expect(await reasonOf(response)).toBe('client_archived');
  expect(callsTo(saveCase)).toHaveLength(0);
});

it('keeps trigger updates separate from completions and sends a note with an extension', async () => {
  upstream();
  expect((await request(path, 'PATCH', { dossierReturnedOn: '2026-12-05' })).status).toBe(200);
  expect(callsTo(saveCase)[0]?.body).toMatchObject({
    p_changes: { dossier_returned_on: '2026-12-05' },
  });
  expect(
    (
      await request(`${path}/steps/investigation`, 'PATCH', {
        extendedDueOn: '2026-12-28',
        note: 'Aviz ITM',
      })
    ).status
  ).toBe(200);
  expect(callsTo(saveStep)[0]?.body).toMatchObject({
    p_step: 'investigation',
    p_note: 'Aviz ITM',
    p_extended_due_on: '2026-12-28',
  });
  expect((await request(`${path}/steps/communication`, 'PATCH', { completed: false })).status).toBe(
    200
  );
  expect(callsTo(saveStep)[1]?.body).toMatchObject({
    p_step: 'communication',
    p_completed_at: null,
  });
});

it('rejects a FIAM step for a victim registered by another employer', async () => {
  upstream();
  const response = await request(`${path}/steps/fiam`, 'PATCH', { victimId, completed: true });
  expect(response.status).toBe(400);
  expect(await reasonOf(response)).toBe('work_accident_invalid_step');
  expect(callsTo(saveStep)).toHaveLength(0);
});

it('records a sending and its evidence IDs in the same RPC', async () => {
  const entry = {
    id: sendingId,
    step: 'communication',
    victim_id: null,
    sent_on: '2026-12-03',
    recipient: 'ITM București',
    channel: 'online_form',
    registration_number: '2026/10',
    answer: null,
    answer_note: null,
    created_at: now,
    work_accident_sending_files: [{ evidence_file_id: fileId }],
  };
  upstream({
    [saveSending]: () => sendingId,
    [sendings]: () => Response.json(entry),
  });
  const response = await request(`${path}/sendings`, 'POST', {
    step: 'communication',
    sentOn: '2026-12-03',
    recipient: entry.recipient,
    channel: entry.channel,
    registrationNumber: entry.registration_number,
    evidenceFileIds: [fileId],
  });
  expect(response.status).toBe(201);
  expect(callsTo(saveSending)[0]?.body).toMatchObject({
    p_case_id: caseId,
    p_evidence_file_ids: [fileId],
  });
  expect(
    workAccidentSendingResponseSchema.parse(await response.json()).sending.evidenceFileIds
  ).toEqual([fileId]);
});

it('updates only the supplied sending answer fields under the requested client and case', async () => {
  upstream({
    [sendings]: () => [
      {
        id: sendingId,
        step: 'communication',
        victim_id: null,
        sent_on: '2026-12-03',
        recipient: 'ITM București',
        channel: 'online_form',
        registration_number: '2026/10',
        answer: 'approved',
        answer_note: null,
        created_at: now,
        work_accident_sending_files: [{ evidence_file_id: fileId }],
      },
    ],
  });
  const response = await request(`${path}/sendings/${sendingId}`, 'PATCH', {
    answer: 'approved',
    answerNote: null,
  });
  expect(response.status).toBe(200);
  expect(workAccidentSendingResponseSchema.parse(await response.json()).sending).toMatchObject({
    answer: 'approved',
    registrationNumber: '2026/10',
    evidenceFileIds: [fileId],
  });
  const [patched] = callsTo(sendings);
  expect(patched?.method).toBe('PATCH');
  expect(patched?.body).toEqual({ answer: 'approved', answer_note: null });
  expect(patched?.url.searchParams.get('client_id')).toBe(`eq.${clientId}`);
  expect(patched?.url.searchParams.get('case_id')).toBe(`eq.${caseId}`);
  expect(patched?.url.searchParams.get('id')).toBe(`eq.${sendingId}`);
});

it('rejects sending changes outside the three editable fields and respects both freezes', async () => {
  upstream();
  const url = `${path}/sendings/${sendingId}`;
  expect((await request(url, 'PATCH', { sentOn: '2026-12-04', answer: 'returned' })).status).toBe(
    400
  );
  expect((await request(url, 'PATCH', {})).status).toBe(400);
  expect(callsTo(sendings)).toHaveLength(0);

  upstream({ '/rest/v1/clients': () => [{ ...client, archived_at: now }] });
  expect(await reasonOf(await request(url, 'PATCH', { answer: 'approved' }))).toBe(
    'client_archived'
  );
  upstream({ [getRows]: () => [{ ...row, ending: 'registered', closed_at: now }] });
  expect(await reasonOf(await request(url, 'PATCH', { answer: 'approved' }))).toBe(
    'work_accident_closed'
  );
  expect(callsTo(sendings)).toHaveLength(0);
});

it('reserves a new evidence version and exposes it only after the object upload', async () => {
  const version = {
    ...file,
    id: replacementId,
    replaces_id: fileId,
    storage_path: file.storage_path!.replace(fileId, replacementId),
  };
  upstream({
    [evidenceRows]: (call) =>
      Response.json(call.method === 'POST' ? { ...version, ready_at: null } : version),
    [`${storage}/${version.storage_path}`]: () => ({ Key: version.storage_path }),
  });
  const response = await apiRequest(
    `${path}/evidence/${fileId}/replacement?fileName=Not%C4%83.pdf&explanation=Rampa`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: new Blob(['%PDF-1.7']),
    },
    env
  );
  expect(response.status).toBe(201);
  expect(workAccidentEvidenceResponseSchema.parse(await response.json()).file).toMatchObject({
    id: replacementId,
    replacesId: fileId,
    lockedAt: null,
  });
  expect(callsTo(evidenceRows).map(({ method }) => method)).toEqual(['POST', 'PATCH']);
  expect(callsTo(evidenceRows)[0]?.body).toMatchObject({
    replaces_id: fileId,
    original_file_name: 'Notă.pdf',
  });
  expect(callsTo(`${storage}/${version.storage_path}`)).toHaveLength(1);
});

it('cleans up a reserved upload when the request aborts during the Storage write', async () => {
  const abort = new AbortController();
  upstream({
    [evidenceRows]: (call) => {
      if (call.method === 'POST') return Response.json({ ...file, ready_at: null });
      expect(call.init?.signal?.aborted).toBe(false);
      return Response.json(null);
    },
    [`${storage}/${file.storage_path}`]: () => {
      abort.abort();
      return Response.json({ message: 'Upload aborted' }, { status: 500 });
    },
    [storage]: (call) => {
      expect(call.init?.signal?.aborted).toBe(false);
      return [];
    },
  });
  const response = await apiRequest(
    `${path}/evidence?fileName=Nota.pdf&explanation=Rampa`,
    {
      method: 'POST',
      signal: abort.signal,
      headers: { 'Content-Type': 'application/octet-stream' },
      body: new Blob(['%PDF-1.7']),
    },
    env
  );
  expect(response.status).toBeGreaterThanOrEqual(500);
  expect(callsTo(evidenceRows).map(({ method }) => method)).toEqual(['POST', 'PATCH', 'DELETE']);
  expect(callsTo(storage)).toHaveLength(1);
});

it.each([
  { createdAt: '2026-12-05T09:49:59.000Z', deletingAt: null, status: 200, state: 'pending' },
  { createdAt: '2026-12-05T09:50:00.000Z', deletingAt: null, status: 409, state: 'pending' },
  { createdAt: '2026-12-05T09:49:59.000Z', deletingAt: now, status: 409, state: 'deleting' },
])(
  'returns $state evidence created at $createdAt and answers close with $status',
  async ({ createdAt, deletingAt, status, state }) => {
    const closable = {
      ...row,
      work_accident_steps: (['communication', 'investigation'] as const).map((step) => ({
        step,
        victim_id: null,
        completed_at: now,
        note: null,
        extended_due_on: null,
      })),
      work_accident_evidence_files: [
        { ...file, ready_at: null, created_at: createdAt, deleting_at: deletingAt },
      ],
    };
    upstream({
      [getRows]: ({ method }) => (method === 'PATCH' ? [{ id: caseId }] : [closable]),
    });
    const detail = workAccidentCaseResponseSchema.parse(await (await request(path)).json());
    expect(detail.case.files).toMatchObject([{ id: fileId, state }]);
    const ending = await request(`${path}/ending`, 'PUT', { ending: 'not_work_accident' });
    expect(ending.status).toBe(status);
  }
);

it('stops locked evidence deletion before touching Storage even when the lock was concurrent', async () => {
  upstream({ [evidenceRows]: (call) => (call.method === 'PATCH' ? dbError('WAC03') : [file]) });
  const response = await request(`${path}/evidence/${fileId}`, 'DELETE');
  expect(response.status).toBe(409);
  expect(await reasonOf(response)).toBe('work_accident_evidence_locked');
  expect(callsTo(storage)).toHaveLength(0);
});

it('permits only case owners to start deletion and returns the communication conflict', async () => {
  upstream({ '/rest/v1/rpc/current_membership': () => [membershipRow({ role: 'specialist' })] });
  expect((await request(path, 'DELETE')).status).toBe(403);
  expect(callsTo(prepareDelete)).toHaveLength(0);
  upstream({ [prepareDelete]: () => dbError('WAC02') });
  const response = await request(path, 'DELETE');
  expect(response.status).toBe(409);
  expect(await reasonOf(response)).toBe('work_accident_communicated');
});

it('rejects premature registration and reopens a closed case without discarding history', async () => {
  upstream();
  const premature = await request(`${path}/ending`, 'PUT', { ending: 'registered' });
  expect(await reasonOf(premature)).toBe('work_accident_ending_unavailable');
  upstream({
    [getRows]: (call) =>
      call.method === 'PATCH'
        ? [{ id: caseId }]
        : call.url.searchParams.get('select')?.includes('work_accident_sendings') &&
            !callsTo(getRows).some(({ method }) => method === 'PATCH')
          ? [{ ...row, ending: 'not_work_accident', closed_at: now }]
          : [row],
  });
  const reopened = await request(`${path}/ending`, 'DELETE');
  expect(reopened.status).toBe(200);
  const changed = callsTo(getRows).find((call) => call.method === 'PATCH');
  expect(changed?.body).toEqual({ ending: 'none', closed_at: null });
  expect(changed?.url.searchParams.get('updated_at')).toBe(`eq.${happened}`);
});

const chair = {
  id: '9a800000-0000-4000-8000-000000000001',
  user_id: testUser.id,
  name: null,
  job_title: null,
  role: 'chair',
  sort_order: 0,
} as const;
const named = {
  id: '9a800000-0000-4000-8000-000000000002',
  user_id: null,
  name: 'Ioana Ilie',
  job_title: 'Șef de echipă',
  role: 'member',
  sort_order: 1,
} as const;

it('returns the commission in order and warns while it has fewer than three people', async () => {
  upstream({ [getRows]: () => [{ ...row, work_accident_commission_members: [named, chair] }] });
  const small = workAccidentCaseResponseSchema.parse(await (await request(path)).json()).case;
  expect(small.commission).toEqual([
    {
      id: chair.id,
      role: 'chair',
      sortOrder: 0,
      person: { type: 'organization_member', userId: testUser.id },
    },
    {
      id: named.id,
      role: 'member',
      sortOrder: 1,
      person: { type: 'named', name: named.name, jobTitle: named.job_title },
    },
  ]);
  expect(small.commissionWarnings).toEqual(['commission_too_small']);

  const third = { ...named, id: '9a800000-0000-4000-8000-000000000003', sort_order: 2 };
  upstream({
    [getRows]: () => [{ ...row, work_accident_commission_members: [chair, named, third] }],
  });
  const full = workAccidentCaseResponseSchema.parse(await (await request(path)).json()).case;
  expect(full.commissionWarnings).toEqual([]);

  upstream({ [getRows]: () => [{ ...row, suggested_route: 'itm' }] });
  const itm = workAccidentCaseResponseSchema.parse(await (await request(path)).json()).case;
  expect(itm.commissionWarnings).toEqual([]);
});

it('replaces the commission in the given order and saves a small one with a warning', async () => {
  upstream({ [replaceCommission]: () => null });
  const response = await request(`${path}/commission`, 'PUT', {
    members: [
      { role: 'member', person: { type: 'named', name: named.name, jobTitle: named.job_title } },
      { role: 'chair', person: { type: 'organization_member', userId: testUser.id } },
    ],
  });
  expect(response.status).toBe(200);
  expect(
    workAccidentCaseResponseSchema.parse(await response.json()).case.commissionWarnings
  ).toEqual(['commission_too_small']);
  expect(callsTo(replaceCommission)[0]?.body).toEqual({
    p_client_id: clientId,
    p_case_id: caseId,
    p_expected_updated_at: happened,
    p_members: [
      { role: 'member', name: named.name, job_title: named.job_title },
      { role: 'chair', user_id: testUser.id },
    ],
  });
});

it('refuses a second chair or a repeated member before calling the database', async () => {
  upstream();
  const member = { type: 'organization_member', userId: testUser.id } as const;
  const twoChairs = await request(`${path}/commission`, 'PUT', {
    members: [
      { role: 'chair', person: member },
      { role: 'chair', person: { type: 'named', name: named.name, jobTitle: named.job_title } },
    ],
  });
  expect(twoChairs.status).toBe(400);
  const repeated = await request(`${path}/commission`, 'PUT', {
    members: [
      { role: 'chair', person: member },
      { role: 'member', person: { ...member, userId: testUser.id.toUpperCase() } },
    ],
  });
  expect(repeated.status).toBe(400);
  expect(callsTo(replaceCommission)).toHaveLength(0);
});

it('maps commission refusals from the database', async () => {
  const body = {
    members: [{ role: 'member', person: { type: 'organization_member', userId: testUser.id } }],
  };
  upstream({ [replaceCommission]: () => dbError('22023') });
  expect((await request(`${path}/commission`, 'PUT', body)).status).toBe(400);
  upstream({ [replaceCommission]: () => dbError('WAC01') });
  const closed = await request(`${path}/commission`, 'PUT', body);
  expect(closed.status).toBe(409);
  expect(await reasonOf(closed)).toBe('work_accident_closed');
  upstream({ [replaceCommission]: () => dbError('P0002') });
  expect((await request(`${path}/commission`, 'PUT', body)).status).toBe(404);
  upstream({ '/rest/v1/clients': () => [{ ...client, archived_at: now }] });
  expect(await reasonOf(await request(`${path}/commission`, 'PUT', body))).toBe('client_archived');
});

it('summarizes statements with their declarant and dates, without statement contents', async () => {
  const statement = {
    id: statementId,
    employee_id: employeeId,
    outside_name: null,
    outside_employer_name: null,
    victim_id: victimId,
    role: 'victim',
    state: 'signed',
    requested_at: happened,
    signed_at: now,
    filed_at: null,
    voided_at: null,
    employees: { first_name: 'Andrei', last_name: 'Mihăilescu' },
  } as const;
  const paper = {
    ...statement,
    id: '9a700000-0000-4000-8000-000000000004',
    employee_id: null,
    outside_name: 'Ioana Ilie',
    outside_employer_name: person.employerName,
    victim_id: null,
    role: 'witness',
    state: 'on_paper',
    requested_at: now,
    signed_at: null,
    employees: null,
  } as const;
  upstream({ [getRows]: () => [{ ...row, work_accident_statements: [paper, statement] }] });
  const response = await request(path);
  const raw = await response.json();
  expect(JSON.stringify(raw)).not.toMatch(/statementText|idDocument|idPhoto/);
  expect(workAccidentCaseResponseSchema.parse(raw).case.statements).toEqual([
    {
      id: statementId,
      declarant: { type: 'employee', employeeId, displayName: 'Andrei Mihăilescu' },
      victimId,
      role: 'victim',
      state: 'signed',
      requestedAt: happened,
      signedAt: now,
      filedAt: null,
      voidedAt: null,
    },
    {
      id: paper.id,
      declarant: { type: 'outside', displayName: 'Ioana Ilie', employerName: person.employerName },
      victimId: null,
      role: 'witness',
      state: 'on_paper',
      requestedAt: now,
      signedAt: null,
      filedAt: null,
      voidedAt: null,
    },
  ]);
  expect(callsTo(getRows)[0]!.url.searchParams.get('select')).not.toMatch(
    /statement_text|id_document|id_photo_path/
  );
});

it('empties the statement folder and the case documents before deleting the case', async () => {
  const folder = `${organizationId}/${clientId}`;
  const statements = `${folder}/work-accidents/${caseId}/statements`;
  const statementObject = `${statements}/${statementId}/signed.pdf`;
  const documentObject = `${folder}/${documentId}/rev-1.docx`;
  upstream({
    [prepareDelete]: () => [],
    [evidenceRows]: () => [],
    '/rest/v1/client_documents': () => [{ id: documentId }],
    '/storage/v1/object/list/work-accident-statements': ({ body }) => {
      const prefix = (body as { prefix: string }).prefix;
      return prefix === statements
        ? [{ name: statementId, id: null }]
        : [{ name: 'signed.pdf', id: 'o1', metadata: { size: 1 } }];
    },
    '/storage/v1/object/list/documents': () => [
      { name: 'rev-1.docx', id: 'o2', metadata: { size: 1 } },
    ],
    'DELETE /storage/v1/object/work-accident-statements': () => [],
    'DELETE /storage/v1/object/documents': () => [],
    'DELETE /storage/v1/object/client-files': () => [],
    [getRows]: (call) => (call.method === 'DELETE' ? [{ id: caseId }] : [row]),
  });
  expect((await request(path, 'DELETE')).status).toBe(204);
  const documents = callsTo('/rest/v1/client_documents')[0]!.url.searchParams;
  expect(documents.get('work_accident_case_id')).toBe(`eq.${caseId}`);
  expect(documents.get('client_id')).toBe(`eq.${clientId}`);
  expect(callsTo('/storage/v1/object/work-accident-statements')[0]?.body).toEqual({
    prefixes: [statementObject],
  });
  expect(callsTo('/storage/v1/object/documents')[0]?.body).toEqual({ prefixes: [documentObject] });
  const order = upstreamCalls().map(({ method, url }) => `${method} ${url.pathname}`);
  expect(order.indexOf(`DELETE ${getRows}`)).toBeGreaterThan(
    order.indexOf('DELETE /storage/v1/object/documents')
  );
});
