import { readFileSync } from 'node:fs';

import {
  apiErrorResponseSchema,
  workAccidentCaseResponseSchema,
  workAccidentEvidenceResponseSchema,
  workAccidentListResponseSchema,
  workAccidentSendingResponseSchema,
} from '@ssm-usor/contracts';
import { documentText } from '@ssm-usor/document-engine';
import { PDFDocument } from 'pdf-lib';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { sha256 } from '../../lib/hash';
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
  client_workplaces: null,
  fiam_answers: {},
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
  itm_followup_at: null,
  last_closed_at: null,
  deleting_at: null,
  communication_completed_at: null,
  created_by: testUser.id,
  created_at: happened,
  updated_at: happened,
  work_accident_steps: [],
  work_accident_sendings: [],
  work_accident_evidence_files: [],
  route_files: [],
  declarations: [],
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
  dossier_section: null,
  purpose: null,
  report_number: null,
  report_received_on: null,
  deleting_at: null,
  created_at: now,
};

const getRows = '/rest/v1/work_accident_cases';
const evidenceRows = '/rest/v1/work_accident_evidence_files';
const publishEvidence = '/rest/v1/rpc/publish_work_accident_evidence';
const deleteEvidence = '/rest/v1/rpc/delete_work_accident_evidence';
const objectId = '9a500000-0000-4000-8000-000000000003';
const versionId = '9a500000-0000-4000-8000-000000000004';
const saveCase = '/rest/v1/rpc/save_work_accident';
const saveStep = '/rest/v1/rpc/save_work_accident_step';
const saveSending = '/rest/v1/rpc/add_work_accident_sending';
const sendings = '/rest/v1/work_accident_sendings';
const objectsToRemove = '/rest/v1/rpc/work_accident_objects_to_remove';
const prepareDelete = '/rest/v1/rpc/prepare_work_accident_delete';
const replaceCommission = '/rest/v1/rpc/replace_work_accident_commission';
const storage = '/storage/v1/object/client-files';
const request = (url: string, method = 'GET', body?: unknown) =>
  apiRequest(url, { method, body }, env);
const reopenPath = (expectedUpdatedAt: string) =>
  `${path}/ending?expectedUpdatedAt=${encodeURIComponent(expectedUpdatedAt)}`;
const reasonOf = async (response: Response) =>
  apiErrorResponseSchema.parse(await response.json()).reason;
const dbError = (code: string) => Response.json({ code, message: 'Refused' }, { status: 400 });

function upstream(overrides: UpstreamRoutes = {}) {
  mockUpstream({
    '/rest/v1/rpc/current_membership': () => [membershipRow({ role: 'owner' })],
    '/rest/v1/clients': () => [client],
    '/rest/v1/profiles': () => [],
    '/rest/v1/client_documents': () => [],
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
    nearestDeadline: { step: 'communication', state: 'overdue' },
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
    expectedUpdatedAt: happened,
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

it('opens FIAM and registers on the ITM route after recording the final court ruling', async () => {
  let ruled = false;
  upstream({
    [getRows]: () => [
      {
        ...row,
        kind: 'missing_person',
        suggested_route: 'itm',
        missing_person_court_ruled: ruled,
        work_accident_victims: [
          {
            ...row.work_accident_victims[0],
            consequence: 'death',
            registering_employer_name: null,
          },
        ],
      },
    ],
    [saveCase]: ({ body }) => {
      ruled = (body as { p_changes: { missing_person_court_ruled: boolean } }).p_changes
        .missing_person_court_ruled;
      return caseId;
    },
  });
  const before = workAccidentCaseResponseSchema.parse(await (await request(path)).json()).case;
  expect(before.steps.map(({ step }) => step)).not.toContain('fiam');

  const response = await request(path, 'PATCH', {
    expectedUpdatedAt: happened,
    missingPersonCourtRuled: true,
  });
  expect(response.status).toBe(200);
  const result = workAccidentCaseResponseSchema.parse(await response.json()).case;
  expect(result).toMatchObject({
    missingPersonCourtRuled: true,
    route: 'itm',
    occurredAt: happened,
  });
  expect(result.steps.map(({ step }) => step)).toEqual([
    'communication',
    'inspector_documents',
    'itm_report',
    'fiam',
    'registers',
  ]);
});

it('explains why a victim with existing records cannot be removed', async () => {
  upstream({ [saveCase]: () => dbError('WAC06') });
  const response = await request(path, 'PATCH', { expectedUpdatedAt: happened, victims: [] });
  expect(response.status).toBe(409);
  expect(await reasonOf(response)).toBe('work_accident_victim_in_use');
});

it('saves a change against the version the member started from, and refuses one without it', async () => {
  const opened = '2026-12-03T07:59:58.123456+00:00';
  upstream({ [saveCase]: () => dbError('WAC05') });
  const stale = await request(path, 'PATCH', { expectedUpdatedAt: opened, description: 'Alta.' });
  expect(stale.status).toBe(409);
  expect(await reasonOf(stale)).toBe('work_accident_changed');
  expect(callsTo(saveCase)[0]?.body).toMatchObject({ p_expected_updated_at: opened });

  expect((await request(path, 'PATCH', { description: 'Alta.' })).status).toBe(400);
  expect(callsTo(saveCase)).toHaveLength(1);
});

it('keeps the county of another place and returns a workplace with its name and county', async () => {
  upstream();
  const created = await request(base, 'POST', {
    kind: 'accident',
    occurredAt: happened,
    place: { ...place, countyCode: 'CJ' },
    description: row.description,
    start: 'event',
    victims: [{ person, consequence: 'unknown' }],
  });
  expect(created.status).toBe(201);
  expect(callsTo(saveCase)[0]?.body).toMatchObject({
    p_changes: { workplace_id: null, outside_county_code: 'CJ' },
  });

  const workplaceId = '9a800000-0000-4000-8000-000000000001';
  upstream({
    [getRows]: () => [
      {
        ...row,
        workplace_id: workplaceId,
        outside_company_name: null,
        outside_address: null,
        client_workplaces: { name: 'Depozit Brașov', county_code: 'BV', archived_at: now },
      },
    ],
  });
  const read = await request(path);
  expect(workAccidentCaseResponseSchema.parse(await read.json()).case.place).toEqual({
    type: 'client_workplace',
    workplaceId,
    name: 'Depozit Brașov',
    countyCode: 'BV',
    archived: true,
  });
  expect(callsTo(getRows)[0]!.url.searchParams.get('select')).toContain(
    'client_workplaces!work_accident_cases_workplace_in_client(name,county_code,archived_at)'
  );

  upstream();
  const moved = await request(path, 'PATCH', {
    expectedUpdatedAt: happened,
    place: { type: 'client_workplace', workplaceId },
  });
  expect(moved.status).toBe(200);
  expect(callsTo(saveCase).at(-1)?.body).toMatchObject({
    p_changes: { workplace_id: workplaceId, outside_county_code: null },
  });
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
    expectedUpdatedAt: happened,
    investigationEndedOn: '2026-12-05',
  });
  expect(response.status).toBe(409);
  expect(await reasonOf(response)).toBe('client_archived');
  expect(callsTo(saveCase)).toHaveLength(0);
});

it('keeps trigger updates separate from completions and sends a note with an extension', async () => {
  upstream();
  expect(
    (
      await request(path, 'PATCH', {
        expectedUpdatedAt: happened,
        dossierReturnedOn: '2026-12-05',
      })
    ).status
  ).toBe(200);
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
    work_accident_sending_documents: [],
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
    documentRevisionIds: [documentId],
  });
  expect(response.status).toBe(201);
  expect(callsTo(saveSending)[0]?.body).toMatchObject({
    p_case_id: caseId,
    p_evidence_file_ids: [fileId],
    p_document_revision_ids: [documentId],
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
        work_accident_sending_documents: [],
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

function evidenceUpload(version: EvidenceRow, overrides: UpstreamRoutes = {}) {
  upstream({
    [evidenceRows]: () => Response.json({ ...version, ready_at: null }),
    [`${storage}/${version.storage_path}`]: () => ({ Id: objectId, Key: version.storage_path }),
    [publishEvidence]: () => ({ evidence: version, backup_version_id: null }),
    ...overrides,
  });
}

it('reserves a new evidence version and exposes it only after the object upload', async () => {
  const version = {
    ...file,
    id: replacementId,
    replaces_id: fileId,
    dossier_section: 'r',
    storage_path: file.storage_path!.replace(fileId, replacementId),
  };
  const send = vi.fn(async () => {});
  evidenceUpload(version, {
    [getRows]: () => [
      { ...row, work_accident_evidence_files: [{ ...file, dossier_section: 'r' }] },
    ],
    [publishEvidence]: () => {
      expect(send).not.toHaveBeenCalled();
      return { evidence: version, backup_version_id: versionId };
    },
  });
  const response = await apiRequest(
    `${path}/evidence/${fileId}/replacement?fileName=Not%C4%83.pdf&explanation=Rampa`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: new Blob(['%PDF-1.7']),
    },
    { ...env, ENVIRONMENT: 'production', FILE_BACKUPS: { send } }
  );
  expect(response.status).toBe(201);
  expect(send.mock.calls).toEqual([[{ versionId }]]);
  expect(await response.clone().text()).not.toContain(versionId);
  expect(workAccidentEvidenceResponseSchema.parse(await response.json()).file).toMatchObject({
    id: replacementId,
    replacesId: fileId,
    lockedAt: null,
    dossierSection: 'r',
  });
  expect(callsTo(evidenceRows).map(({ method }) => method)).toEqual(['POST']);
  expect(callsTo(evidenceRows)[0]?.secret).toBe(false);
  expect(callsTo(evidenceRows)[0]?.body).toMatchObject({
    replaces_id: fileId,
    original_file_name: 'Notă.pdf',
    dossier_section: 'r',
  });
  const [upload] = callsTo(`${storage}/${version.storage_path}`);
  expect(upload?.secret).toBe(true);
  expect(upload?.headers.get('x-upsert')).toBe('false');
  expect(callsTo(`/storage/v1/object/sign/client-files/${version.storage_path}`)).toHaveLength(0);
  const [publish] = callsTo(publishEvidence);
  expect(publish?.secret).toBe(true);
  expect(publish?.headers.get('x-audit-actor')).toBe(testUser.id);
  expect(publish?.body).toEqual({
    p_client_id: clientId,
    p_case_id: caseId,
    p_organization_id: organizationId,
    p_member_id: testUser.id,
    p_file_id: replacementId,
    p_replaces_id: fileId,
    p_object_id: objectId,
    p_path: version.storage_path,
    p_sha256: await sha256('%PDF-1.7'),
    p_size_bytes: 8,
    p_mime_type: 'application/pdf',
  });
});

it.each([
  { code: '40P01', failures: 1, reservations: 2, status: 201 },
  { code: '40P01', failures: 2, reservations: 2, status: 409 },
  { code: 'WAC05', failures: 1, reservations: 1, status: 409 },
  { code: 'timeout', failures: 1, reservations: 1, status: 503 },
])(
  'reserves evidence after $failures × $code with $reservations attempts',
  async ({ code, failures, reservations, status }) => {
    let attempts = 0;
    evidenceUpload(file, {
      [evidenceRows]: () => {
        if (++attempts > failures) return Response.json({ ...file, ready_at: null });
        return code === 'timeout' ? new Response(null, { status: 504 }) : dbError(code);
      },
    });
    const response = await apiRequest(
      `${path}/evidence?fileName=Nota.pdf&explanation=Rampa`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: new Blob(['%PDF-1.7']),
      },
      env
    );
    expect(response.status).toBe(status);
    expect(attempts).toBe(reservations);
    expect(callsTo(`${storage}/${file.storage_path}`)).toHaveLength(status === 201 ? 1 : 0);
    expect(callsTo(publishEvidence)).toHaveLength(status === 201 ? 1 : 0);
  }
);

it.each([true, false])(
  'discards an uncertain upload only if pending deletion wins (%s)',
  async (won) => {
    const send = vi.fn(async () => {});
    evidenceUpload(file, {
      [publishEvidence]: () => new Response(null, { status: 504 }),
      [deleteEvidence]: () => (won ? [file.storage_path] : []),
      [storage]: () => [],
    });
    const response = await apiRequest(
      `${path}/evidence?fileName=Nota.pdf&explanation=Rampa`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: new Blob(['%PDF-1.7']),
      },
      { ...env, ENVIRONMENT: 'production', FILE_BACKUPS: { send } }
    );
    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(send).not.toHaveBeenCalled();
    expect(callsTo(deleteEvidence)[0]?.body).toEqual({
      p_client_id: clientId,
      p_case_id: caseId,
      p_file_id: fileId,
      p_pending_only: true,
    });
    expect(callsTo(storage, 'DELETE')).toHaveLength(won ? 1 : 0);
  }
);

it('cleans up a reserved upload when the request aborts during the Storage write', async () => {
  const abort = new AbortController();
  evidenceUpload(file, {
    [deleteEvidence]: (call) => {
      expect(call.init?.signal?.aborted).toBe(false);
      expect(call.body).toMatchObject({ p_pending_only: true });
      return [file.storage_path];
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
  expect(callsTo(publishEvidence)).toHaveLength(0);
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
    const ending = await request(`${path}/ending`, 'PUT', {
      ending: 'not_work_accident',
      expectedUpdatedAt: happened,
    });
    expect(ending.status).toBe(status);
  }
);

it('stops locked evidence deletion before touching Storage even when the lock was concurrent', async () => {
  upstream({ [evidenceRows]: () => [file], [deleteEvidence]: () => dbError('WAC03') });
  const response = await request(`${path}/evidence/${fileId}`, 'DELETE');
  expect(response.status).toBe(409);
  expect(await reasonOf(response)).toBe('work_accident_evidence_locked');
  expect(callsTo(storage)).toHaveLength(0);
});

it.each([true, false])('only removes a released evidence path (held %s)', async (held) => {
  upstream({
    [evidenceRows]: () => [file],
    [deleteEvidence]: () => (held ? [] : [file.storage_path]),
    [storage]: () => [],
  });
  expect((await request(`${path}/evidence/${fileId}`, 'DELETE')).status).toBe(204);
  expect(callsTo(deleteEvidence)[0]).toMatchObject({
    secret: false,
    body: { p_client_id: clientId, p_case_id: caseId, p_file_id: fileId, p_pending_only: false },
  });
  expect(callsTo(storage, 'DELETE')).toHaveLength(held ? 0 : 1);
  if (!held)
    expect(callsTo(storage)[0]).toMatchObject({
      secret: true,
      body: { prefixes: [file.storage_path] },
    });
});

it('reports failed evidence removal without logging the file or path', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  upstream({
    [evidenceRows]: () => [file],
    [deleteEvidence]: () => [file.storage_path],
    [storage]: () => new Response(null, { status: 503 }),
  });
  expect((await request(`${path}/evidence/${fileId}`, 'DELETE')).status).toBe(204);
  expect(warn).toHaveBeenCalledWith('Accident evidence removal failed', { caseId, requested: 1 });
  expect(JSON.stringify(warn.mock.calls)).not.toContain(file.storage_path);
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
  const premature = await request(`${path}/ending`, 'PUT', {
    ending: 'registered',
    expectedUpdatedAt: happened,
  });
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
  const reopened = await request(reopenPath(happened), 'DELETE');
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

it('returns the saved names of team appointees and warns while the commission is small', async () => {
  upstream({
    [getRows]: () => [{ ...row, work_accident_commission_members: [named, chair] }],
    '/rest/v1/profiles': () => [{ user_id: testUser.id, full_name: 'Cristina Dobre' }],
  });
  const small = workAccidentCaseResponseSchema.parse(await (await request(path)).json()).case;
  expect(small.commission).toEqual([
    {
      id: chair.id,
      role: 'chair',
      sortOrder: 0,
      displayName: 'Cristina Dobre',
      person: { type: 'organization_member', userId: testUser.id },
    },
    {
      id: named.id,
      role: 'member',
      sortOrder: 1,
      person: { type: 'named', name: named.name, jobTitle: named.job_title },
    },
  ]);
  const profileRead = callsTo('/rest/v1/profiles')[0];
  expect(profileRead?.url.searchParams.get('user_id')).toBe(`in.(${testUser.id})`);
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
    expectedUpdatedAt: happened,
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
    expectedUpdatedAt: happened,
    members: [
      { role: 'chair', person: member },
      { role: 'chair', person: { type: 'named', name: named.name, jobTitle: named.job_title } },
    ],
  });
  expect(twoChairs.status).toBe(400);
  const repeated = await request(`${path}/commission`, 'PUT', {
    expectedUpdatedAt: happened,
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
    expectedUpdatedAt: happened,
    members: [{ role: 'member', person: { type: 'organization_member', userId: testUser.id } }],
  };
  upstream({ [replaceCommission]: () => dbError('22023') });
  expect((await request(`${path}/commission`, 'PUT', body)).status).toBe(400);
  upstream({ [replaceCommission]: () => dbError('WAC01') });
  const closed = await request(`${path}/commission`, 'PUT', body);
  expect(closed.status).toBe(409);
  expect(await reasonOf(closed)).toBe('work_accident_closed');
  upstream({ [replaceCommission]: () => dbError('WAC05') });
  const changed = await request(`${path}/commission`, 'PUT', body);
  expect(changed.status).toBe(409);
  expect(await reasonOf(changed)).toBe('work_accident_changed');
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

it('removes only the authorized statement and document paths before deleting the case', async () => {
  const folder = `${organizationId}/${clientId}`;
  const statements = `${folder}/work-accidents/${caseId}/statements`;
  const statementObject = `${statements}/${statementId}/id-photo`;
  const documentObject = `${folder}/${documentId}/rev-1.docx`;
  upstream({
    [prepareDelete]: () => [file, { ...file, id: replacementId }],
    [deleteEvidence]: () => [file.storage_path],
    [objectsToRemove]: () => ({
      statement_paths: [statementObject],
      document_paths: [documentObject],
    }),
    'DELETE /storage/v1/object/work-accident-statements': () => [],
    'DELETE /storage/v1/object/documents': () => [],
    'DELETE /storage/v1/object/client-files': () => [],
    [getRows]: (call) => (call.method === 'DELETE' ? [{ id: caseId }] : [row]),
  });
  expect((await request(path, 'DELETE')).status).toBe(204);
  expect(callsTo(deleteEvidence)[0]?.body).toEqual({
    p_client_id: clientId,
    p_case_id: caseId,
    p_pending_only: false,
  });
  expect(callsTo(storage)[0]?.body).toEqual({ prefixes: [file.storage_path] });
  expect(callsTo(objectsToRemove)[0]).toMatchObject({
    secret: false,
    body: { p_client_id: clientId, p_case_id: caseId },
  });
  expect(callsTo('/storage/v1/object/work-accident-statements')[0]).toMatchObject({
    secret: true,
    body: { prefixes: [statementObject] },
  });
  expect(callsTo('/storage/v1/object/documents')[0]).toMatchObject({
    secret: true,
    body: { prefixes: [documentObject] },
  });
  const order = upstreamCalls().map(({ method, url }) => `${method} ${url.pathname}`);
  expect(order.indexOf(`DELETE ${getRows}`)).toBeGreaterThan(
    order.indexOf('DELETE /storage/v1/object/documents')
  );
});

it('rechecks the remaining case objects after a partial Storage failure', async () => {
  const document = `${organizationId}/${clientId}/${documentId}/1.pdf`;
  const photo = `${organizationId}/${clientId}/work-accidents/${caseId}/statements/${statementId}/id-photo`;
  let retry = false;
  upstream({
    [prepareDelete]: () => [],
    [objectsToRemove]: () => ({
      statement_paths: retry ? [] : [photo],
      document_paths: [document],
    }),
    'DELETE /storage/v1/object/work-accident-statements': () => [],
    'DELETE /storage/v1/object/documents': () => (retry ? [] : dbError('unavailable')),
    [deleteEvidence]: () => [],
    [getRows]: () => [{ id: caseId }],
  });
  expect((await request(path, 'DELETE')).status).toBe(503);
  expect(callsTo(deleteEvidence)).toHaveLength(0);
  expect(callsTo(getRows, 'DELETE')).toHaveLength(0);
  retry = true;
  expect((await request(path, 'DELETE')).status).toBe(204);
  expect(callsTo(objectsToRemove)).toHaveLength(2);
  expect(callsTo('/storage/v1/object/work-accident-statements')).toHaveLength(1);
  expect(callsTo('/storage/v1/object/documents')).toHaveLength(2);
});

const caseDocumentsPath = `${path}/documents`;
const revisionId = '9a700000-0000-4000-8000-000000000004';
const wordPath = `${caseDocumentsPath}/${documentId}/revisions/${revisionId}/word`;
const downloadPath = `${caseDocumentsPath}/${documentId}/revisions/${revisionId}/download`;
const revisionPath = `${caseDocumentsPath}/${documentId}/revisions/${revisionId}`;
const caseDocumentRows = '/rest/v1/client_documents';
const publishDraft = '/rest/v1/rpc/publish_document_draft';
const caseRevisionRows = '/rest/v1/document_revisions';
const caseTemplate = (type: string) =>
  new Uint8Array(
    readFileSync(
      new URL(`../../../../../packages/document-engine/templates/${type}.docx`, import.meta.url)
    )
  );
const caseWord = caseTemplate('accident_communication');
const storedDraft = {
  id: revisionId,
  revision: 1,
  status: 'draft',
  docx_path: `${organizationId}/${clientId}/${documentId}/1.docx`,
  pdf_path: null,
  generation_id: null,
  data_snapshot: null,
  edited_at: null,
  issued_at: null,
  created_at: now,
  document_generations: null,
  document_template_versions: null,
};
const storedCaseDocument = {
  id: documentId,
  client_id: clientId,
  type_key: 'accident_communication',
  title: 'Comunicare eveniment',
  decision_number: null,
  period: null,
  document_group: 'other',
  work_accident_victim_id: null,
  work_accident_statement_id: null,
  document_revisions: [storedDraft],
};
const pdfBody = new TextEncoder().encode('%PDF-1.7\n');
const convertDocx = async () => pdfBody.buffer;
const pdfBindings = {
  ...env,
  PDF_CONVERSION: 'service',
  PDF: {
    convertDocx,
    convertDocuments: convertDocx,
    convertForm: convertDocx,
    mergePdfs: convertDocx,
    convertXlsx: convertDocx,
  },
};

function documentUpstream(overrides: UpstreamRoutes = {}) {
  upstream({
    [publishDraft]: () => ({ revision_id: revisionId }),
    [caseDocumentRows]: () => [storedCaseDocument],
    '/rest/v1/rpc/work_accident_training_sheet_copies': () => [],
    '/rest/v1/rpc/work_accident_dossier_source_state': () => 'current-source-state',
    '/rest/v1/work_accident_statements': () => [],
    [caseRevisionRows]: () => [
      {
        ...storedDraft,
        client_documents: storedCaseDocument,
        document_signed_copies: null,
      },
    ],
    '/rest/v1/clients': () => [
      {
        ...client,
        legal_name: 'Rapid Livrări S.R.L.',
        cui: '1590082',
        caen_code: '5320',
        trade_register_number: 'J12/1/2022',
        locality: 'Cluj-Napoca',
        county_code: 'CJ',
        address_line: 'Strada Atelierului 10',
        contact_phone: null,
        legal_representative_name: null,
        legal_representative_role: null,
      },
    ],
    '/rest/v1/organizations': () => [
      { name: 'Prevenire Plus', legal_name: 'Prevenire Plus S.R.L.', prints_branding: false },
    ],
    '/rest/v1/document_templates': ({ url }) => {
      const type =
        /accident_[a-z_]+/.exec(url.searchParams.get('type_key') ?? '')?.[0] ??
        'accident_communication';
      return [
        {
          type_key: type,
          title: 'Document',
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
      new Response(caseTemplate(url.pathname.split('/').at(-1)!.replace('.docx', ''))),
    'GET /storage/v1/object/sign/documents/*': () => new Response(caseWord),
    'POST /storage/v1/object/documents/*': () => ({ Id: 'object-id', Key: 'documents/saved.docx' }),
    ...overrides,
  });
}

it('lists all case revisions by number and leaves a closed case readable', async () => {
  documentUpstream({
    [getRows]: () => [{ ...row, ending: 'not_work_accident', closed_at: now }],
    [caseDocumentRows]: () => [
      {
        ...storedCaseDocument,
        document_revisions: [
          { ...storedDraft, status: 'superseded', issued_at: now },
          { ...storedDraft, id: statementId, revision: 2, status: 'issued', issued_at: now },
        ],
      },
    ],
  });
  const response = await request(caseDocumentsPath);
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result).toMatchObject({
    documents: [
      {
        editable: false,
        revisions: [
          { revision: 2, status: 'issued' },
          { revision: 1, status: 'superseded' },
        ],
      },
    ],
  });
});

it('lists each statement the dossier still awaits, leaving out voided ones and declarations', async () => {
  const statement = (id: string, state: string, role = 'witness') => ({
    id,
    state,
    role,
    outside_name: 'Ioana Pătrașcu',
    paper_original_path: null,
    signed_pdf_path: null,
    signature_evidence_path: null,
    typed_copy_path: null,
  });
  documentUpstream({
    '/rest/v1/work_accident_statements': () => [
      statement('5a000000-0000-4000-8000-000000000001', 'requested', 'victim'),
      statement('5a000000-0000-4000-8000-000000000002', 'signed'),
      statement('5a000000-0000-4000-8000-000000000003', 'on_paper'),
      statement('5a000000-0000-4000-8000-000000000004', 'voided'),
      statement('5a000000-0000-4000-8000-000000000005', 'requested', 'medical_declaration'),
    ],
  });
  const response = await request(caseDocumentsPath);
  expect(response.status).toBe(200);
  const { missingDossierItems } = (await response.json()) as {
    missingDossierItems: { id: string; section: string; title: string }[];
  };
  expect(missingDossierItems.filter(({ id }) => id.startsWith('5a000000'))).toEqual([
    {
      id: '5a000000-0000-4000-8000-000000000001',
      section: 'e',
      title: 'Declarație – Ioana Pătrașcu (cerută, nesemnată încă)',
    },
    {
      id: '5a000000-0000-4000-8000-000000000002',
      section: 'f',
      title: 'Declarație – Ioana Pătrașcu (semnată, de pus în dosar)',
    },
    {
      id: '5a000000-0000-4000-8000-000000000003',
      section: 'f',
      title: 'Declarație – Ioana Pătrașcu (pe hârtie, de pus în dosar)',
    },
  ]);
});

it('generates a new draft and preserves its fact snapshot when the worker changes', async () => {
  const worker = {
    id: employeeId,
    first_name: 'Andrei',
    last_name: 'Mihăilescu',
    cnp: null,
    birth_date: null,
    birth_place: null,
    home_address: null,
    residence_address: null,
    job_title: 'Curier',
    qualification: null,
    authorizations: null,
    hired_at: '2021-01-02',
    client_workplaces: null,
    cor_code: '962101',
    citizenship: 'română',
    first_employment_on: null,
    occupation_started_on: null,
    marital_status: 'married',
    children_in_care: 3,
    minor_children_in_care: null,
    other_dependants: null,
  };
  const victim = {
    ...row.work_accident_victims[0]!,
    employee_id: employeeId,
    outside_name: null,
    outside_employer_name: null,
    registering_employer_name: null,
    worker_facts_override: { childrenInCare: 0 },
    employees: worker,
  };
  let documentExists = false;
  let saved: unknown;
  documentUpstream({
    [getRows]: () => [{ ...row, work_accident_victims: [victim, row.work_accident_victims[0]] }],
    '/rest/v1/employees': () => [worker],
    '/rest/v1/training_records': () => [],
    [`POST ${caseDocumentRows}`]: () => {
      documentExists = true;
      return [storedCaseDocument];
    },
    [caseDocumentRows]: () =>
      documentExists
        ? [
            {
              ...storedCaseDocument,
              document_revisions: saved ? [{ ...storedDraft, data_snapshot: saved }] : [],
            },
          ]
        : [],
    [publishDraft]: ({ body }) => {
      saved = (body as { p_draft: { data_snapshot: unknown } }).p_draft.data_snapshot;
      return [{ revision_id: revisionId }];
    },
  });
  const generate = `${caseDocumentsPath}/accident_communication/generate`;
  const response = await request(generate, 'POST', {});
  expect(response.status).toBe(200);
  expect(saved).toMatchObject({
    branding: false,
    victimGroups: [
      {
        first: { occupation: 'Curier', childrenInCare: '0', age: '' },
        second: { lastName: 'ANDREI MIHĂILESCU', occupation: '', childrenInCare: '' },
      },
    ],
  });
  worker.job_title = 'Șofer';
  expect((await request(caseDocumentsPath)).status).toBe(200);
  expect(saved).toMatchObject({ victimGroups: [{ first: { occupation: 'Curier' } }] });
  expect(callsTo(publishDraft)).toHaveLength(1);
});

it.each(['itm', 'minor'] as const)(
  'leaves the investigation report to the %s route',
  async (route) => {
    documentUpstream({ [getRows]: () => [{ ...row, suggested_route: route }] });
    const response = await request(
      `${caseDocumentsPath}/accident_investigation_report/generate`,
      'POST',
      {}
    );
    expect(response.status).toBe(400);
    expect(callsTo('/rest/v1/document_templates')).toHaveLength(0);
  }
);

it('generates a cover letter for a planned sending with the exact selected documents and evidence', async () => {
  const issued = { ...storedDraft, status: 'issued', issued_at: now };
  const letter = {
    ...storedCaseDocument,
    id: replacementId,
    type_key: 'accident_cover_letter',
    document_revisions: [storedDraft],
  };
  documentUpstream({
    [getRows]: () => [{ ...row, work_accident_evidence_files: [file] }],
    [caseDocumentRows]: ({ url }) =>
      url.searchParams.has('id')
        ? [letter]
        : [{ ...storedCaseDocument, document_revisions: [issued] }, letter],
  });
  const response = await request(`${caseDocumentsPath}/accident_cover_letter/generate`, 'POST', {
    sending: {
      type: 'planned',
      step: 'communication',
      recipient: 'ITM Cluj',
      documentRevisionIds: [revisionId],
      evidenceFileIds: [fileId],
    },
  });
  expect(response.status).toBe(200);
  expect((callsTo(publishDraft)[0]?.body as { p_draft: unknown }).p_draft).toMatchObject({
    data_snapshot: {
      letter: {
        recipient: 'ITM Cluj',
        items: [{ title: 'Comunicare eveniment' }, { title: 'Fotografie.pdf' }],
      },
    },
  });
});

it('opens and saves a Word draft, prints a reading copy, and returns DOCX and PDF links', async () => {
  documentUpstream({
    [caseRevisionRows]: () => [
      {
        ...storedDraft,
        pdf_path: storedDraft.docx_path.replace('.docx', '.pdf'),
        client_documents: storedCaseDocument,
        document_signed_copies: null,
      },
    ],
  });
  const word = await request(wordPath);
  expect(word.status).toBe(200);
  expect(new Uint8Array(await word.arrayBuffer())).toEqual(caseWord);
  const save = await apiRequest(
    wordPath,
    {
      method: 'PUT',
      body: caseWord,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      },
    },
    env
  );
  expect(save.status).toBe(200);
  expect((callsTo(publishDraft)[0]?.body as { p_draft: unknown }).p_draft).toMatchObject({
    edited_by: testUser.id,
  });
  const print = await apiRequest(
    `${revisionPath}/print`,
    { method: 'POST', body: caseWord },
    pdfBindings
  );
  expect(print.status).toBe(200);
  expect(new Uint8Array(await print.arrayBuffer())).toEqual(pdfBody);
  for (const format of ['docx', 'pdf']) {
    const downloaded = await request(`${downloadPath}?format=${format}`);
    expect(downloaded.status).toBe(200);
    expect(await downloaded.json()).toMatchObject({
      fileName: `Comunicare eveniment - rev. 1.${format}`,
    });
  }
});

it('issues the addressed revision with its own rendered PDF', async () => {
  documentUpstream({
    '/rest/v1/rpc/issue_document_revision': () => ({
      word_backup_version_id: null,
      pdf_backup_version_id: null,
    }),
  });
  const response = await apiRequest(
    `${revisionPath}/issue`,
    { method: 'POST', body: { acceptUnfilled: true } },
    pdfBindings
  );
  expect(response.status).toBe(200);
  expect(callsTo('/rest/v1/rpc/issue_document_revision')[0]?.body).toMatchObject({
    p_revision_id: revisionId,
    p_pdf: { path: expect.stringMatching(/\/1-[0-9a-f]{32}\.pdf$/) },
  });
});

it('refuses to issue a dossier whose sources changed after it was assembled', async () => {
  const dossierDraft = {
    ...storedDraft,
    docx_path: null,
    pdf_path: `${organizationId}/${clientId}/${documentId}/1.pdf`,
    data_snapshot: { sourceState: 'assembled-source-state' },
  };
  const dossier = {
    ...storedCaseDocument,
    type_key: 'accident_dossier',
    work_accident_case_id: caseId,
    document_revisions: [dossierDraft],
  };
  documentUpstream({
    [caseDocumentRows]: () => [dossier],
    [caseRevisionRows]: () => [
      { ...dossierDraft, client_documents: dossier, document_signed_copies: null },
    ],
    'GET /storage/v1/object/sign/documents/*': () => new Response(pdfBody),
    '/rest/v1/rpc/issue_document_revision': () => dbError('WAC07'),
  });
  const response = await apiRequest(`${revisionPath}/issue`, { method: 'POST', body: {} }, env);
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ error: 'conflict', reason: 'dossier_stale' });
  expect(callsTo('/rest/v1/rpc/issue_document_revision')).toHaveLength(1);
});

it('blocks edits to an archived case and hides documents outside the requested case', async () => {
  documentUpstream({ '/rest/v1/clients': () => [{ ...client, archived_at: now }] });
  const save = await apiRequest(wordPath, { method: 'PUT', body: caseWord }, env);
  expect(save.status).toBe(409);
  expect(callsTo(publishDraft)).toHaveLength(0);
  documentUpstream({ [caseDocumentRows]: () => [] });
  expect((await request(wordPath)).status).toBe(404);
  const lookup = callsTo(caseDocumentRows).at(-1)!;
  expect(lookup.url.searchParams.get('work_accident_case_id')).toBe(`eq.${caseId}`);
});

it.each(['paper', 'certified paper', 'digital'] as const)(
  'assembles and issues a PDF-only dossier with a filed %s statement',
  async (mode) => {
    const pdf = await PDFDocument.create();
    pdf.addPage([595, 120]).drawText('Document de test', { x: 45, y: 60 });
    const bytes = await pdf.save();
    const convert = async () => new Uint8Array(bytes).buffer;
    const convertedDocs: string[] = [];
    const flattened: number[] = [];
    const digital = mode === 'digital';
    const dossierType = 'accident_dossier';
    const dossierId = replacementId;
    const dossierRevisionId = '9a700000-0000-4000-8000-000000000005';
    const dossierPdfPath = `${organizationId}/${clientId}/${dossierId}/1.pdf`;
    const statementPrefix = `${organizationId}/${clientId}/work-accidents/${caseId}/statements/${statementId}`;
    const dossierDocument = {
      ...storedCaseDocument,
      id: dossierId,
      type_key: dossierType,
      title: 'Dosarul de cercetare a evenimentului',
    };
    let dossierDraft = {
      ...storedDraft,
      id: dossierRevisionId,
      docx_path: null,
      pdf_path: dossierPdfPath,
    };
    let phase: 'absent' | 'reserved' | 'draft' = 'absent';
    const digest = await sha256(bytes);
    const signature = (party: 'declarant' | 'commission_member', storage_path: string) => ({
      party,
      signer_name: party === 'declarant' ? 'Ioana Petrescu' : 'Florin Stan',
      channel: party === 'declarant' ? 'sms' : 'email',
      signed_at: '2026-12-09T08:30:00Z',
      certificate_serial: `${party}-serial`,
      storage_path,
      digest_after: digest,
    });
    const signatures = [
      ...(digital ? [signature('declarant', `${statementPrefix}/signed.pdf`)] : []),
      ...(mode === 'paper'
        ? []
        : [signature('commission_member', `${statementPrefix}/typed-copy.pdf`)]),
    ];
    documentUpstream({
      '/rest/v1/work_accident_statement_signatures': () => signatures,
      '/rest/v1/work_accident_statements': () => [
        {
          id: statementId,
          state: 'in_dossier',
          role: 'witness',
          outside_name: 'Ioana Petrescu',
          paper_original_path: digital
            ? null
            : `${statementPrefix}/paper-original-0123456789abcdef0123456789abcdef`,
          signed_pdf_path: digital ? `${statementPrefix}/signed.pdf` : null,
          signature_evidence_path: null,
          typed_copy_path: `${statementPrefix}/typed-copy.pdf`,
        },
      ],
      'GET /storage/v1/object/sign/work-accident-statements/*': () =>
        new Response(new Uint8Array(bytes)),
      'GET /storage/v1/object/sign/documents/*': ({ url }) =>
        url.pathname.endsWith('.pdf')
          ? new Response(new Uint8Array(bytes))
          : new Response(caseWord),
      [caseDocumentRows]: ({ url }) => {
        if (url.searchParams.get('id') === `eq.${dossierId}`)
          return [
            { ...dossierDocument, document_revisions: phase === 'draft' ? [dossierDraft] : [] },
          ];
        return [
          {
            ...storedCaseDocument,
            document_revisions: [{ ...storedDraft, status: 'issued', issued_at: now }],
          },
        ];
      },
      [`POST ${caseDocumentRows}`]: () => {
        phase = 'reserved';
        return [{ id: dossierId }];
      },
      [publishDraft]: ({ init }) => {
        const { data_snapshot } = JSON.parse(String(init?.body)).p_draft;
        dossierDraft = { ...dossierDraft, data_snapshot };
        phase = 'draft';
        return [{ revision_id: dossierRevisionId }];
      },
      '/rest/v1/rpc/issue_document_revision': () => ({
        word_backup_version_id: null,
        pdf_backup_version_id: null,
      }),
    });
    const bindings = {
      ...pdfBindings,
      PDF: {
        convertDocx: async (bytes: ArrayBuffer) => {
          convertedDocs.push(documentText(new Uint8Array(bytes)));
          return convert();
        },
        convertDocuments: convert,
        convertForm: convert,
        mergePdfs: async (files: ArrayBuffer[]) => {
          flattened.push(files.length);
          return convert();
        },
        convertXlsx: convert,
      },
    };
    const generated = await apiRequest(
      `${caseDocumentsPath}/${dossierType}/generate`,
      { method: 'POST', body: {} },
      bindings
    );
    expect(generated.status).toBe(200);
    expect(await generated.json()).toMatchObject({
      document: { typeKey: dossierType, editable: false, revisions: [{ hasPdf: true }] },
    });
    expect((callsTo(publishDraft)[0]?.body as { p_draft: unknown }).p_draft).toMatchObject({
      pdf_path: expect.stringMatching(/\/1-[0-9a-f]{32}\.pdf$/),
      data_snapshot: {
        sources: expect.arrayContaining([
          expect.objectContaining({
            id: statementId,
            section: 'f',
            pages: signatures.length ? 3 : 2,
          }),
          expect.objectContaining({ id: revisionId, section: 'g', pages: 1 }),
        ]),
      },
    });
    const details = convertedDocs.find((text) => text.includes('Detaliile semnăturii electronice'));
    if (!signatures.length) expect(details).toBeUndefined();
    else {
      expect(details).toContain('Copia tehnoredactată, certificată conform cu originalul');
      expect(details).toContain('Semnatar: Florin Stan');
      expect(details).toContain(`SHA-256 al copiei certificate: ${digest}`);
      expect(details).toContain('Seria certificatului: commission_member-serial');
      if (digital) expect(details).toContain(`SHA-256 al declarației semnate: ${digest}`);
      else expect(details).not.toContain('declarației semnate');
      expect(details).toContain('09.12.2026, 10:30:00');
    }
    expect(flattened).toEqual([1, 1]);
    const dossierRevision = `${caseDocumentsPath}/${dossierId}/revisions/${dossierRevisionId}`;
    expect((await request(`${dossierRevision}/word`)).status).toBe(404);
    const issued = await apiRequest(
      `${dossierRevision}/issue`,
      { method: 'POST', body: {} },
      bindings
    );
    expect(issued.status).toBe(200);
    expect(callsTo('/rest/v1/rpc/issue_document_revision')[0]?.body).toMatchObject({
      p_revision_id: dossierRevisionId,
    });
  }
);

it('lists minor dossier pieces without commission documents and maps the minor report to section b', async () => {
  const minorRow = {
    ...row,
    suggested_route: 'minor',
    minor_dossier_requested: true,
    minor_statements_taken: false,
    work_accident_victims: [{ ...row.work_accident_victims[0]!, consequence: 'minor' }],
  };
  documentUpstream({
    [getRows]: () => [minorRow],
    [caseDocumentRows]: () => [],
  });
  const beforeUpload = await request(caseDocumentsPath);
  expect(beforeUpload.status).toBe(200);
  const beforeBody = (await beforeUpload.json()) as {
    missingDossierItems: { id: string; section: string; title: string }[];
    dossierItems: { kind: string; id: string; section: string; title: string }[];
  };
  expect(beforeBody.missingDossierItems).toEqual([
    { id: 'b', section: 'b', title: 'Procesul-verbal al accidentului ușor' },
  ]);
  expect(beforeBody.dossierItems.map(({ kind, section, title }) => [kind, section, title])).toEqual(
    [
      ['document', 'a', 'Opisul dosarului'],
      ['missing', 'b', 'Procesul-verbal al accidentului ușor'],
      ['document', 'g', 'Comunicarea evenimentului (anexa 13)'],
    ]
  );

  const minorReportFile = {
    ...file,
    original_file_name: 'Proces-verbal accident ușor.pdf',
    explanation: 'Procesul-verbal al accidentului ușor',
    purpose: 'minor_report',
    dossier_section: null,
  };
  documentUpstream({
    [getRows]: () => [
      {
        ...minorRow,
        minor_statements_taken: true,
        work_accident_evidence_files: [minorReportFile],
      },
    ],
    [caseDocumentRows]: () => [],
  });
  const afterUpload = await request(caseDocumentsPath);
  expect(afterUpload.status).toBe(200);
  const afterBody = (await afterUpload.json()) as {
    missingDossierItems: { id: string; section: string; title: string }[];
    dossierItems: { kind: string; id: string; section: string; title: string }[];
  };
  expect(afterBody.missingDossierItems).toEqual([]);
  expect(afterBody.dossierItems.map(({ kind, section, title }) => [kind, section, title])).toEqual([
    ['document', 'a', 'Opisul dosarului'],
    ['evidence', 'b', 'Proces-verbal accident ușor.pdf'],
    ['missing', 'e', 'Declarațiile'],
    ['document', 'g', 'Comunicarea evenimentului (anexa 13)'],
  ]);

  documentUpstream({
    [getRows]: () => [
      {
        ...minorRow,
        minor_statements_taken: true,
        work_accident_evidence_files: [
          minorReportFile,
          {
            ...minorReportFile,
            id: crypto.randomUUID(),
            original_file_name: 'Proces-verbal refăcut.pdf',
            created_at: new Date(Date.parse(now) + 60_000).toISOString(),
          },
        ],
      },
    ],
    [caseDocumentRows]: () => [],
  });
  const twoReports = await request(caseDocumentsPath);
  const twoReportsBody = (await twoReports.json()) as {
    dossierItems: { kind: string; section: string; title: string }[];
  };
  expect(
    twoReportsBody.dossierItems
      .filter(({ section }) => section === 'b')
      .map(({ kind, title }) => [kind, title])
  ).toEqual([['evidence', 'Proces-verbal refăcut.pdf']]);
});

it('assembles a minor accident dossier without commission signatures and refuses routes without a dossier', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([595, 120]).drawText('Proces-verbal accident usor', { x: 45, y: 60 });
  const bytes = await pdf.save();
  const convert = async () => new Uint8Array(bytes).buffer;
  const convertedDocs: string[] = [];
  const dossierId = replacementId;
  const dossierRevisionId = '9a700000-0000-4000-8000-000000000006';
  const dossierDocument = {
    ...storedCaseDocument,
    id: dossierId,
    type_key: 'accident_dossier',
    title: 'Dosarul de cercetare a evenimentului',
  };
  let dossierDraft = {
    ...storedDraft,
    id: dossierRevisionId,
    docx_path: null,
    pdf_path: `${organizationId}/${clientId}/${dossierId}/1.pdf`,
  };
  let phase: 'absent' | 'reserved' | 'draft' = 'absent';
  const minorRow = {
    ...row,
    suggested_route: 'minor',
    minor_dossier_requested: true,
    work_accident_victims: [{ ...row.work_accident_victims[0]!, consequence: 'minor' }],
    work_accident_evidence_files: [
      {
        ...file,
        original_file_name: 'Proces-verbal accident ușor.pdf',
        explanation: 'Procesul-verbal al accidentului ușor',
        purpose: 'minor_report',
        dossier_section: null,
      },
    ],
  };
  documentUpstream({
    [getRows]: () => [minorRow],
    'GET /storage/v1/object/sign/client-files/*': () => new Response(new Uint8Array(bytes)),
    'GET /storage/v1/object/sign/documents/*': () => new Response(caseWord),
    [caseDocumentRows]: ({ url }) => {
      if (url.searchParams.get('id') === `eq.${dossierId}`) {
        return [
          { ...dossierDocument, document_revisions: phase === 'draft' ? [dossierDraft] : [] },
        ];
      }
      return [
        {
          ...storedCaseDocument,
          document_revisions: [{ ...storedDraft, status: 'issued', issued_at: now }],
        },
      ];
    },
    [`POST ${caseDocumentRows}`]: () => {
      phase = 'reserved';
      return [{ id: dossierId }];
    },
    [publishDraft]: ({ init }) => {
      const { data_snapshot } = JSON.parse(String(init?.body)).p_draft;
      dossierDraft = { ...dossierDraft, data_snapshot };
      phase = 'draft';
      return [{ revision_id: dossierRevisionId }];
    },
  });
  const bindings = {
    ...pdfBindings,
    PDF: {
      convertDocx: async (docx: ArrayBuffer) => {
        convertedDocs.push(documentText(new Uint8Array(docx)));
        return convert();
      },
      convertDocuments: convert,
      convertForm: convert,
      mergePdfs: convert,
      convertXlsx: convert,
    },
  };
  const generated = await apiRequest(
    `${caseDocumentsPath}/accident_dossier/generate`,
    { method: 'POST', body: {} },
    bindings
  );
  expect(generated.status).toBe(200);
  expect(convertedDocs.some((text) => text.includes('Comisia de cercetare'))).toBe(false);
  expect((callsTo(publishDraft)[0]?.body as { p_draft: unknown }).p_draft).toMatchObject({
    data_snapshot: {
      commission: [],
      sources: [
        expect.objectContaining({
          id: fileId,
          section: 'b',
          annex: null,
          title: 'Proces-verbal accident ușor.pdf',
        }),
        expect.objectContaining({
          id: revisionId,
          section: 'g',
          annex: '1',
        }),
      ],
    },
  });

  for (const blocked of [
    { ...minorRow, minor_dossier_requested: false },
    { ...row, suggested_route: 'itm' },
  ]) {
    documentUpstream({ [getRows]: () => [blocked] });
    for (const typeKey of ['accident_dossier', 'accident_dossier_index']) {
      const refused = await apiRequest(
        `${caseDocumentsPath}/${typeKey}/generate`,
        { method: 'POST', body: {} },
        bindings
      );
      expect(refused.status).toBe(400);
    }
  }
});

it.each([
  {
    label: 'ITM',
    facts: { suggested_route: 'itm', scene_changed: true },
    consequence: 'death',
    steps: [
      'communication',
      'scene_changes',
      'inspector_documents',
      'itm_report',
      'fiam',
      'registers',
    ],
  },
  {
    label: 'minor',
    facts: {
      suggested_route: 'minor',
      minor_statements_taken: true,
      minor_dossier_requested: true,
    },
    consequence: 'minor',
    steps: ['communication', 'statements', 'minor_report', 'dossier_to_itm', 'registers'],
  },
  {
    label: 'dangerous incident',
    facts: { suggested_route: 'itm', kind: 'dangerous_incident' },
    consequence: null,
    steps: ['communication', 'inspector_documents', 'itm_report', 'registers'],
  },
  {
    label: 'missing person',
    facts: { suggested_route: 'itm', kind: 'missing_person' },
    consequence: 'unknown',
    steps: ['communication', 'inspector_documents', 'itm_report'],
  },
])('plans the $label route from case facts', async ({ facts, consequence, steps }) => {
  upstream({
    [getRows]: () => [
      {
        ...row,
        ...facts,
        work_accident_victims: consequence
          ? row.work_accident_victims.map((victim) => ({
              ...victim,
              consequence,
              registering_employer_name: null,
            }))
          : [],
      },
    ],
  });
  const result = workAccidentCaseResponseSchema.parse(await (await request(path)).json()).case;
  expect(result.steps.map(({ step }) => step)).toEqual(steps);
  if (facts.kind === 'missing_person') expect(result.availableEndings).toEqual([]);
});

it('keeps completed common and route-specific steps when switching to ITM and back', async () => {
  let saved: CaseDetailRow = {
    ...row,
    work_accident_steps: (['communication', 'scene_note'] as const).map((step) => ({
      step,
      victim_id: null,
      completed_at: now,
      note: null,
      extended_due_on: null,
    })),
  };
  upstream({
    [getRows]: () => [saved],
    [saveCase]: ({ body }) => {
      const {
        p_changes: { route_override },
      } = body as {
        p_changes: { route_override: CaseDetailRow['route_override'] };
      };
      saved = { ...saved, route_override };
      return caseId;
    },
  });
  const move = async (routeOverride: 'itm' | null) =>
    workAccidentCaseResponseSchema.parse(
      await (await request(path, 'PATCH', { routeOverride, expectedUpdatedAt: happened })).json()
    ).case;
  const itm = await move('itm');
  expect(itm.steps.find(({ step }) => step === 'communication')?.state).toBe('done');
  expect(itm.steps.map(({ step }) => step)).not.toContain('scene_note');
  const commission = await move(null);
  expect(commission.steps.find(({ step }) => step === 'scene_note')?.state).toBe('done');
});

it('refuses a minor accident report the numbered dossier could not print', async () => {
  upstream({
    [getRows]: () => [{ ...row, suggested_route: 'minor', minor_dossier_requested: true }],
  });
  const response = await apiRequest(
    `${path}/evidence?fileName=Raport.xlsx&explanation=Raport&purpose=minor_report`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: new Blob([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])]),
    },
    env
  );
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ reason: 'client_file_type_not_allowed' });
  expect(callsTo(evidenceRows)).toEqual([]);
});

it('requires the ITM report number and receipt date and records them on the uploaded file', async () => {
  const itmReport = {
    ...file,
    purpose: 'itm_report',
    report_number: '923',
    report_received_on: '2026-12-05',
  };
  evidenceUpload(itmReport, {
    [getRows]: () => [{ ...row, route_override: 'itm' }],
  });
  const upload = (query: string) =>
    apiRequest(
      `${path}/evidence?fileName=Raport.pdf&explanation=Raport&purpose=itm_report${query}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: new Blob(['%PDF-1.7']),
      },
      env
    );
  expect((await upload('')).status).toBe(400);
  const response = await upload('&reportNumber=923&reportReceivedOn=2026-12-05');
  expect(response.status).toBe(201);
  expect(workAccidentEvidenceResponseSchema.parse(await response.json()).file).toMatchObject({
    purpose: 'itm_report',
    reportNumber: '923',
    reportReceivedOn: '2026-12-05',
    state: 'ready',
  });
  expect(callsTo(evidenceRows)[0]?.body).toMatchObject({
    purpose: 'itm_report',
    report_number: '923',
    report_received_on: '2026-12-05',
  });
});

it('keeps the minor report step note while its completion follows the file', async () => {
  const report = { ...file, purpose: 'minor_report', ready_at: '2026-12-05T09:00:00Z' };
  let files = [report];
  upstream({
    [getRows]: () => [
      {
        ...row,
        suggested_route: 'minor',
        route_files: files,
        work_accident_evidence_files: files,
        work_accident_steps: [
          {
            step: 'minor_report',
            victim_id: null,
            completed_at: '2026-12-04T09:00:00Z',
            note: 'Predat la ITM',
            extended_due_on: null,
          },
        ],
      },
    ],
  });
  const minorReport = async () =>
    workAccidentCaseResponseSchema
      .parse(await (await request(path)).json())
      .case.steps.filter(({ step }) => step === 'minor_report');
  expect(await minorReport()).toMatchObject([
    { state: 'done', completedAt: report.ready_at, note: 'Predat la ITM' },
  ]);

  expect(
    (await request(`${path}/steps/minor_report`, 'PATCH', { note: 'Predat la ITM, nr. 12' })).status
  ).toBe(200);
  expect(callsTo(saveStep)[0]?.body).toMatchObject({
    p_step: 'minor_report',
    p_note: 'Predat la ITM, nr. 12',
    p_completed_at: null,
  });

  files = [];
  expect(await minorReport()).toMatchObject([
    { state: 'due', completedAt: null, note: 'Predat la ITM' },
  ]);
});

it('dates a paper medical declaration by the day its original came back', async () => {
  upstream({
    [getRows]: () => [
      {
        ...row,
        start: 'medical_certificate',
        declarations: [
          {
            role: 'medical_declaration',
            state: 'on_paper',
            signed_at: null,
            requested_at: '2026-12-03T09:00:00Z',
            signed_pdf_path: null,
            paper_original_path: 'invented/paper-original-0123456789abcdef0123456789abcdef',
            paper_received_at: '2026-12-04T15:00:00Z',
          },
        ],
      },
    ],
  });
  const result = workAccidentCaseResponseSchema.parse(await (await request(path)).json()).case;
  expect(result.steps).toContainEqual(
    expect.objectContaining({
      step: 'medical_declaration',
      state: 'done',
      completedAt: '2026-12-04T15:00:00Z',
    })
  );
});

it('refuses to close or reopen a case that changed since it was shown', async () => {
  const stale = '2026-12-03T07:00:00Z';
  upstream({ [getRows]: () => [row] });
  const close = await request(`${path}/ending`, 'PUT', {
    ending: 'not_work_accident',
    expectedUpdatedAt: stale,
  });
  expect(close.status).toBe(409);
  expect(await reasonOf(close)).toBe('work_accident_changed');

  upstream({ [getRows]: () => [{ ...row, ending: 'not_work_accident', closed_at: now }] });
  const reopen = await request(reopenPath(stale), 'DELETE');
  expect(reopen.status).toBe(409);
  expect(await reasonOf(reopen)).toBe('work_accident_changed');
  expect(callsTo(getRows).filter(({ method }) => method === 'PATCH')).toHaveLength(0);

  upstream({
    [getRows]: ({ method }) =>
      method === 'PATCH' ? [] : [{ ...row, ending: 'not_work_accident', closed_at: now }],
  });
  const raced = await request(reopenPath(happened), 'DELETE');
  expect(await reasonOf(raced)).toBe('work_accident_changed');
  expect(
    callsTo(getRows)
      .find(({ method }) => method === 'PATCH')
      ?.url.searchParams.get('updated_at')
  ).toBe(`eq.${happened}`);
});

it('archives a received medical declaration and certificate before communication, then reopens it', async () => {
  const medical: CaseDetailRow = { ...row, start: 'medical_certificate' };
  const declared: CaseDetailRow = {
    ...medical,
    declarations: [
      {
        role: 'medical_declaration',
        state: 'signed',
        signed_at: now,
        requested_at: now,
        signed_pdf_path: 'invented/signed.pdf',
        paper_original_path: null,
        paper_received_at: null,
      },
    ],
  };
  const certificate = { ...file, purpose: 'medical_certificate' };
  let saved: CaseDetailRow = medical;
  upstream({
    [getRows]: ({ method, body }) => {
      if (method === 'PATCH') {
        const { ending, closed_at } = body as Pick<CaseDetailRow, 'ending' | 'closed_at'>;
        saved = { ...saved, ending, closed_at };
        return [{ id: caseId }];
      }
      return [saved];
    },
  });
  const read = async () =>
    workAccidentCaseResponseSchema.parse(await (await request(path)).json()).case;
  expect((await read()).steps).toContainEqual(
    expect.objectContaining({ step: 'communication', state: 'overdue' })
  );
  saved = declared;
  const archive = () =>
    request(`${path}/ending`, 'PUT', {
      ending: 'declaration_archived',
      expectedUpdatedAt: happened,
    });
  expect(await reasonOf(await archive())).toBe('work_accident_ending_unavailable');
  saved = {
    ...declared,
    route_files: [certificate],
    work_accident_evidence_files: [certificate],
    communication_completed_at: now,
  };
  expect(await reasonOf(await archive())).toBe('work_accident_ending_unavailable');
  saved = { ...saved, communication_completed_at: null };

  expect((await archive()).status).toBe(200);
  expect(await read()).toMatchObject({
    ending: 'declaration_archived',
    steps: [{ step: 'medical_declaration', state: 'done' }],
    files: [{ purpose: 'medical_certificate' }],
  });
  expect(
    (await request(`${path}/steps/medical_declaration`, 'PATCH', { completed: false })).status
  ).toBe(409);
  expect((await request(reopenPath(happened), 'DELETE')).status).toBe(200);
  expect(await read()).toMatchObject({ ending: 'none', files: [{ id: fileId }] });
});

it('shows a new ITM report and FIAM due after earlier report evidence stays in a follow-up case', async () => {
  const earlier = {
    ...file,
    purpose: 'itm_report',
    report_number: '700',
    report_received_on: '2026-12-04',
    ready_at: '2026-12-04T10:00:00Z',
    created_at: '2026-12-04T10:00:00Z',
  };
  const latest = {
    ...earlier,
    id: replacementId,
    report_number: '923',
    report_received_on: '2026-12-05',
    ready_at: now,
    created_at: now,
  };
  let files = [earlier];
  upstream({
    [getRows]: () => [
      {
        ...row,
        suggested_route: 'itm',
        itm_followup_at: '2026-12-05T09:00:00Z',
        route_files: files,
        work_accident_evidence_files: files,
        work_accident_victims: row.work_accident_victims.map((victim) => ({
          ...victim,
          consequence: 'confirmed_invalidity',
          registering_employer_name: null,
        })),
      },
    ],
  });
  const read = async () =>
    workAccidentCaseResponseSchema.parse(await (await request(path)).json()).case;
  const waiting = await read();
  expect(waiting.files).toMatchObject([{ id: fileId, reportNumber: '700' }]);
  expect(waiting.triggers.itmReportReceivedOn).toBeNull();
  expect(waiting.steps).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ step: 'itm_report', state: 'due' }),
      expect.objectContaining({ step: 'fiam', state: 'waiting_for_trigger' }),
    ])
  );
  files = [earlier, latest];
  const received = await read();
  expect(received.files).toHaveLength(2);
  expect(received.steps).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ step: 'itm_report', state: 'done' }),
      expect.objectContaining({ step: 'fiam', state: 'due', dueOn: '2026-12-09' }),
    ])
  );
});

it('refuses unticking minorStatementsTaken while the case has live statements', async () => {
  upstream({
    [getRows]: () => [
      {
        ...row,
        suggested_route: 'minor',
        minor_statements_taken: true,
        work_accident_statements: [
          {
            id: '9b700000-0000-4000-8000-000000000001',
            employee_id: null,
            outside_name: 'Ioana Pătrașcu',
            outside_employer_name: 'Rapid Livrări S.R.L.',
            victim_id: null,
            role: 'witness',
            state: 'voided',
            requested_at: now,
            signed_at: null,
            filed_at: null,
            voided_at: now,
            employees: null,
          },
        ],
      },
    ],
    '/rest/v1/rpc/save_work_accident': () =>
      new Response(
        JSON.stringify({ code: 'WAC09', message: 'work_accident_minor_statements_in_use' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      ),
  });
  const response = await request(path, 'PATCH', {
    expectedUpdatedAt: now,
    minorStatementsTaken: false,
  });
  expect(response.status).toBe(409);
  expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
    'work_accident_minor_statements_in_use'
  );
  expect(callsTo('/rest/v1/rpc/save_work_accident')).toHaveLength(1);
});
