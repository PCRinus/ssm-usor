import {
  apiErrorResponseSchema,
  type ItmReport,
  itmReportListResponseSchema,
  itmReportResponseSchema,
  itmReportSigningProposalsResponseSchema,
  type OrganizationRole,
} from '@ssm-usor/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../lib/errors';
import { apiRequest } from '../../test/request';
import {
  callsTo,
  databaseError,
  fetchMock,
  membershipRow,
  mockUpstream as mockSignedInUpstream,
  stubFetch,
  testEnv,
  testOrganizationId as organizationId,
  testSecretKey,
} from '../../test/upstream';
import { asJson, type StoredReportRow } from './store';

const render = vi.hoisted(() => vi.fn());
vi.mock('./render', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./render')>()),
  renderItmReport: render,
}));

const startSigning = vi.hoisted(() => vi.fn());
const readSigned = vi.hoisted(() => vi.fn());
vi.mock('./signing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./signing')>()),
  startItmReportSigning: startSigning,
  readSignedItmReport: readSigned,
}));

const clientId = '6f1c0e52-3b0a-4f7e-9d1c-2a4b6c8d0e1f';
const otherClientId = '7a2d1f63-4c1b-4a8f-8e2d-3b5c7d9e1f20';

const organizationRow = {
  name: 'Safety',
  legal_name: 'S.C. Safety S.R.L.',
  county_code: 'TM',
  locality: 'Timișoara',
  address_line: 'Str. Lungă 5',
  postal_code: '300001',
  phone: '0722 776 011',
  email: 'office@safety.example',
  cui: '1590082',
  trade_register_number: 'J35/535/2022',
  trade_register_date: '2022-03-01',
  authorization_certificate_number: '17664',
  authorization_certificate_date: '2022-09-30',
  legal_representative_name: 'Maria Popescu',
  legal_representative_role: 'Administrator',
  head_of_service_name: null,
};

const clientRow = {
  id: clientId,
  legal_name: 'S.C. Alfa Construct S.R.L.',
  caen_code: '4120',
  archived_at: null,
  service_contracts: [
    { start_date: '2025-03-01', duration_months: 12, renews_automatically: true },
  ],
  trainings: [],
  test_results: [],
  work_accident_cases: [],
  client_documents: [],
};

const trainingRow = {
  id: 't1',
  client_id: clientId,
  held_on: '2026-10-01',
  duration_minutes: 90,
  trainer_name: 'Maria Popescu',
  training_records: [{ employee_id: 'e1', training_signatures: [] }],
};

const storedRow = (overrides: Partial<StoredReportRow> = {}): StoredReportRow => ({
  format: null,
  report_number: null,
  report_date: null,
  overrides: {},
  frozen: null,
  frozen_at: null,
  sent_on: null,
  itm_registration_number: null,
  updated_at: '2027-01-05T10:00:00.000000+00:00',
  ...overrides,
});

function mockUpstream({
  role = 'owner',
  stored = null,
  organization = organizationRow,
  reports = [],
  records = {},
  members = [{ user_id: 'u1', full_name: 'Maria Popescu', email: 'm@x.ro', role: 'owner' }],
  frozenOnWrite = false,
  signing = null,
  requests = [],
}: {
  role?: OrganizationRole;
  stored?: StoredReportRow | null;
  organization?: Record<string, unknown>;
  reports?: unknown[];
  records?: Partial<Record<string, unknown[]>>;
  members?: { user_id: string; full_name: string | null; email: string; role: string }[];
  // Marked sent between the read and the write: the update guarded by `sent_on` matches nothing.
  frozenOnWrite?: boolean;
  signing?: unknown;
  requests?: unknown[];
} = {}) {
  mockSignedInUpstream({
    '/rest/v1/rpc/current_membership': () => [membershipRow({ role })],
    'GET /rest/v1/itm_reports': ({ url }) =>
      url.searchParams.get('select')?.startsWith('year') ? reports : stored ? [stored] : [],
    'PATCH /rest/v1/itm_reports': () => (stored && !frozenOnWrite ? [{ id: 'r1' }] : []),
    'POST /rest/v1/itm_reports': () =>
      frozenOnWrite
        ? databaseError('23505', 'duplicate key value violates unique constraint', 409)
        : [{ id: 'r1' }],
    '/rest/v1/organizations': () => organization,
    '/rest/v1/itm_report_signings': () => {
      const live = typeof signing === 'function' ? (signing as () => unknown)() : signing;
      return live ? [live] : [];
    },
    '/rest/v1/signature_requests': () => requests,
    '/rest/v1/rpc/organization_member_list': () => members,
    '/rest/v1/organization_members': () => members.map(({ user_id }) => ({ user_id })),
    '/rest/v1/profiles': () => members.map(({ user_id, full_name }) => ({ user_id, full_name })),
    '/rest/v1/clients': () => records.clients ?? [clientRow],
    '/rest/v1/employees': () =>
      records.employees ?? [
        {
          id: 'e1',
          client_id: clientId,
          hired_at: '2020-01-01',
          terminated_at: null,
          archived_at: null,
        },
      ],
    '/rest/v1/trainings': () => records.trainings ?? [trainingRow],
    '/rest/v1/test_results': () => records.test_results ?? [],
    '/rest/v1/client_documents': () => records.client_documents ?? [],
    '/rest/v1/employee_duty_acknowledgements': () => records.employee_duty_acknowledgements ?? [],
    '/rest/v1/work_accident_steps': () => records.work_accident_steps ?? [],
    '/rest/v1/work_accident_cases': () => records.work_accident_cases ?? [],
  });
}

const env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey });
const path = '/organization/itm-reports/2026/2';
const request = (suffix = '', init: { method?: string; body?: unknown } = {}) =>
  apiRequest(`${path}${suffix}`, init, env);

const reportOf = async (response: Response) =>
  itmReportResponseSchema.parse(await response.json()).report;

const reason = async (response: Response) =>
  apiErrorResponseSchema.parse(await response.json()).reason;

async function mockFrozen(
  stored: Partial<StoredReportRow> = {},
  mutate?: (report: ItmReport) => void
) {
  mockUpstream();
  const frozen = await reportOf(await request());
  mutate?.(frozen);
  fetchMock.mockClear();
  mockUpstream({
    stored: storedRow({
      frozen: asJson(frozen),
      frozen_at: '2027-01-08T09:00:00+00:00',
      sent_on: '2027-01-08',
      ...stored,
    }),
  });
}

stubFetch();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-10T10:00:00Z'));
  render.mockReset();
  startSigning.mockReset();
  readSigned.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('GET /organization/itm-reports', () => {
  it('lists the latest semester that has ended and every stored one, newest first', async () => {
    mockUpstream({
      reports: [
        { year: 2026, half: 1, sent_on: '2026-07-10' },
        { year: 2025, half: 2, sent_on: null },
      ],
    });

    const response = await apiRequest('/organization/itm-reports', {}, env);

    expect(response.status).toBe(200);
    expect(itmReportListResponseSchema.parse(await response.json()).items).toEqual([
      { semester: { year: 2026, half: 2 }, deadline: '2027-01-15', state: 'draft', sentOn: null },
      {
        semester: { year: 2026, half: 1 },
        deadline: '2026-07-15',
        state: 'sent',
        sentOn: '2026-07-10',
      },
      { semester: { year: 2025, half: 2 }, deadline: '2026-01-15', state: 'draft', sentOn: null },
    ]);
  });

  it('refuses a specialist', async () => {
    mockUpstream({ role: 'specialist' });

    const response = await apiRequest('/organization/itm-reports', {}, env);

    expect(response.status).toBe(403);
    expect(callsTo('/rest/v1/itm_reports')).toHaveLength(0);
  });
});

describe('GET /organization/itm-reports/{year}/{half}', () => {
  it('computes the report from the records without storing anything', async () => {
    mockUpstream();

    const response = await request();

    expect(response.status).toBe(200);
    const report = await reportOf(response);
    expect(report).toMatchObject({ format: 'timis', state: 'draft', frozenAt: null });
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]!.cells).toMatchObject({
      beneficiary: { value: 'Alfa Construct S.R.L.' },
      employees: { value: 1 },
      participants: { value: 1 },
      hours: { value: 1.5, source: '1 instruire, 1,5 h' },
      people: { value: 'Maria Popescu' },
      activities: { value: 'Art. 15 alin. (1) pct. 7 din H.G. 1425/2006' },
    });
    expect(callsTo('/rest/v1/itm_reports', 'GET')).toHaveLength(1);
    expect(callsTo('/rest/v1/itm_reports', 'POST')).toHaveLength(0);
    expect(callsTo('/rest/v1/itm_reports', 'PATCH')).toHaveLength(0);
    const [trainings] = callsTo('/rest/v1/trainings');
    expect(trainings!.url.searchParams.getAll('held_on')).toEqual([
      'gte.2026-07-01',
      'lte.2026-12-31',
    ]);
    const [cases] = callsTo('/rest/v1/work_accident_cases');
    expect(cases!.url.searchParams.getAll('occurred_at')).toEqual([
      'gte.2026-06-30T21:00:00.000Z',
      'lt.2026-12-31T22:00:00.000Z',
    ]);
  });

  it('shows a frozen report as stored, with the state as it is now', async () => {
    await mockFrozen({ itm_registration_number: '1234' }, (frozen) => {
      frozen.rows[0]!.cells.hours.value = 7;
    });

    const report = await reportOf(await request());

    expect(report.rows[0]!.cells.hours.value).toBe(7);
    expect(report).toMatchObject({
      state: 'sent',
      sentOn: '2027-01-08',
      registrationNumber: '1234',
      frozenAt: '2027-01-08T09:00:00+00:00',
    });
    expect(callsTo('/rest/v1/clients')).toHaveLength(0);
  });

  it('reads back a frozen report whose computed text runs past what can be typed', async () => {
    const causes = 'Nefolosirea echipamentului individual de protecție; '.repeat(60);
    await mockFrozen({}, (frozen) => {
      frozen.rows[0]!.cells.cause = {
        ...frozen.rows[0]!.cells.cause,
        value: causes,
        computed: causes,
      };
    });
    render.mockResolvedValue({
      bytes: new Uint8Array([80, 75, 3, 4]),
      fileName: 'Raport semestrial S2 2026.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const response = await request();
    const file = await request('/file');

    expect(response.status).toBe(200);
    expect((await reportOf(response)).rows[0]!.cells.cause.value).toBe(causes);
    expect(file.status).toBe(200);
    expect(render.mock.calls[0]![0].rows[0].values.cause).toBe(causes);
  });

  it('refuses a semester that does not exist', async () => {
    mockUpstream();

    expect((await apiRequest('/organization/itm-reports/2026/3', {}, env)).status).toBe(400);
  });
});

describe('reading the records', () => {
  const memberId = 'u1';
  const clientDoc = (issued_at: string, deleting_at?: string) => ({
    work_accident_cases: deleting_at ? { deleting_at } : null,
    document_revisions: [{ issued_at }],
  });
  const issuedDoc = (id: string, type_key: string, issued_by = memberId, deleting_at?: string) => ({
    id,
    client_id: clientId,
    type_key,
    work_accident_case_id: deleting_at ? 'c2' : null,
    work_accident_cases: deleting_at ? { deleting_at } : null,
    document_revisions: [{ issued_at: '2026-09-01T08:00:00+00:00', issued_by }],
  });
  const trainingWith = (
    attendees: [string, string?][],
    trainer_name = trainingRow.trainer_name
  ) => ({
    ...trainingRow,
    trainer_name,
    training_records: attendees.map(([employee_id, signer_account_id]) => ({
      employee_id,
      training_signatures: signer_account_id ? [{ signer_account_id }] : [],
    })),
  });
  const employeeRow = (
    id: string,
    hired_at = '2020-01-01',
    terminated_at: string | null = null,
    archived_at: string | null = null
  ) => ({
    id,
    client_id: clientId,
    hired_at,
    terminated_at,
    archived_at,
  });

  const records = {
    clients: [
      {
        ...clientRow,
        service_contracts: [],
        trainings: [{ held_on: '2025-05-02' }],
        test_results: [{ taken_on: '2025-04-30' }],
        work_accident_cases: [{ occurred_at: '2025-06-01T08:00:00+00:00' }],
        client_documents: [clientDoc('2025-04-29T22:30:00+00:00')],
      },
    ],
    trainings: [trainingWith([['e1', memberId]], 'Gheorghe Vasile')],
    client_documents: [
      issuedDoc('d1', 'risk_assessment'),
      issuedDoc('d2', 'work_accident_fiam', memberId, '2026-12-01T08:00:00+00:00'),
    ],
    work_accident_cases: [
      {
        id: 'c1',
        client_id: clientId,
        occurred_at: '2026-08-03T05:00:00+00:00',
        kind: 'accident',
        ending: 'none',
        work_accident_victims: [
          { consequence: 'minor', registering_employer_name: null, fiam_answers: {} },
          { consequence: 'death', registering_employer_name: 'Beta SRL', fiam_answers: {} },
        ],
      },
    ],
  };

  it('serves a client without a contract from its earliest work, by its Romanian day', async () => {
    mockUpstream({ records });

    const report = await reportOf(await request());

    expect(report.rows[0]).toMatchObject({
      included: true,
      inclusionSource: 'fără contract, activitate din 30.04.2025',
    });
    const [clients] = callsTo('/rest/v1/clients');
    const query = clients!.url.searchParams;
    expect(query.get('stage')).toBe('eq.client');
    expect(query.get('trainings.held_on')).toBe('lte.2026-12-31');
    expect(query.get('trainings.limit')).toBe('1');
    expect(query.get('client_documents.document_revisions.issued_at')).toBe(
      'lt.2026-12-31T22:00:00.000Z'
    );
  });

  it('takes the earliest issue among the documents, leaving out those of a case being deleted', async () => {
    mockUpstream({
      records: {
        ...records,
        clients: [
          {
            ...clientRow,
            service_contracts: [],
            client_documents: [
              clientDoc('2025-05-20T08:00:00+00:00'),
              clientDoc('2025-01-05T08:00:00+00:00', '2026-12-01T08:00:00+00:00'),
              clientDoc('2025-03-10T08:00:00+00:00'),
            ],
          },
        ],
      },
    });

    const report = await reportOf(await request());

    expect(report.rows[0]!.inclusionSource).toBe('fără contract, activitate din 10.03.2025');
    const query = callsTo('/rest/v1/clients')[0]!.url.searchParams;
    expect(query.get('client_documents.limit')).toBeNull();
    expect(query.get('client_documents.document_revisions.limit')).toBe('1');
    expect(query.get('client_documents.document_revisions.order')).toBe('issued_at.asc');
  });

  it('leaves an employee row archived as a mistake out of the participants, whatever its dates', async () => {
    mockUpstream({
      records: {
        ...records,
        employees: [
          employeeRow('e1'),
          employeeRow('e2', '2019-01-01', '2019-06-30', '2026-10-02T08:00:00+00:00'),
        ],
        trainings: [trainingWith([['e1'], ['e2']])],
      },
    });

    const { cells } = (await reportOf(await request())).rows[0]!;

    expect(cells.participants.value).toBe(1);
    const query = callsTo('/rest/v1/employees')[0]!.url.searchParams;
    expect(query.get('or')).toBe(
      '(archived_at.not.is.null,and(hired_at.lte.2026-12-31,or(terminated_at.is.null,terminated_at.gte.2026-07-01)))'
    );
    expect(query.get('hired_at')).toBeNull();
  });

  it('names no member who has no name, as trainer or as issuer', async () => {
    mockUpstream({
      records: {
        ...records,
        trainings: [trainingWith([['e1', 'u2']], 'Gheorghe Vasile')],
        client_documents: [issuedDoc('d1', 'risk_assessment', 'u2')],
      },
      members: [
        { user_id: 'u1', full_name: 'Maria Popescu', email: 'm@x.ro', role: 'owner' },
        { user_id: 'u2', full_name: null, email: 'n@x.ro', role: 'specialist' },
      ],
    });

    const response = await request();

    expect(response.status).toBe(200);
    expect((await reportOf(response)).rows[0]!.cells.people.value).toBeNull();
  });

  it('reads documents, trainers and accident victims into their columns', async () => {
    mockUpstream({ records });

    const { cells } = (await reportOf(await request())).rows[0]!;

    expect(cells.activities.value).toBe('Art. 15 alin. (1) pct. 1, 7 din H.G. 1425/2006');
    expect(cells.activities.source).toBe('1 document emis, 1 instruire');
    expect(cells.people.value).toBe('Maria Popescu');
    expect(cells.minorAccidents.value).toBe(1);
    expect(cells.workAccidents.value).toBe(0);
    expect(cells.eventsYes.value).toBe(1);
  });
});

describe('PATCH /organization/itm-reports/{year}/{half}', () => {
  it('stores the report on its first change, the overrides in the contract’s order', async () => {
    mockUpstream();

    const response = await request('', {
      method: 'PATCH',
      body: {
        format: 'standard',
        reportNumber: '12',
        fillColumn: { column: 'controls', value: 'tematic' },
        cells: [{ action: 'set', clientId, column: 'hours', value: 3.5 }],
      },
    });

    expect(response.status).toBe(200);
    const [insert] = callsTo('/rest/v1/itm_reports', 'POST');
    expect(insert!.body).toEqual({
      format: 'standard',
      report_number: '12',
      overrides: { rows: {}, cells: { [clientId]: { controls: 'tematic', hours: 3.5 } } },
      organization_id: organizationId,
      year: 2026,
      half: 2,
    });
    const report = await reportOf(response);
    expect(report).toMatchObject({ format: 'standard', reportNumber: '12' });
    expect(report.rows[0]!.cells.hours).toMatchObject({
      value: 3.5,
      computed: 1.5,
      overridden: true,
    });
    expect(report.totals).toMatchObject({ hours: 3.5, eventsYes: null });
  });

  it('updates a stored report, resetting a cell and leaving the rest as saved', async () => {
    mockUpstream({
      stored: storedRow({
        format: 'standard',
        report_number: '12',
        overrides: { rows: {}, cells: { [clientId]: { hours: 3.5, remarks: 'x' } } },
      }),
    });

    const response = await request('', {
      method: 'PATCH',
      body: { cells: [{ action: 'reset', clientId, column: 'hours' }] },
    });

    expect(response.status).toBe(200);
    const [update] = callsTo('/rest/v1/itm_reports', 'PATCH');
    expect(update!.body).toEqual({
      overrides: { rows: {}, cells: { [clientId]: { remarks: 'x' } } },
    });
    expect(callsTo('/rest/v1/itm_reports', 'POST')).toHaveLength(0);
    const report = await reportOf(response);
    expect(report).toMatchObject({ format: 'standard', reportNumber: '12' });
    expect(report.rows[0]!.cells.hours).toMatchObject({ value: 1.5, overridden: false });
  });

  it.each<[string, () => Promise<void> | void, Record<string, unknown>, string, (() => void)?]>([
    [
      'once the report is frozen',
      () => mockFrozen(),
      { reportNumber: '13' },
      'itm_report_frozen',
      () => expect(callsTo('/rest/v1/itm_reports', 'PATCH')).toHaveLength(0),
    ],
    [
      'to a report marked sent after it was read',
      () => mockUpstream({ stored: storedRow(), frozenOnWrite: true }),
      { reportNumber: '13' },
      'itm_report_frozen',
      () => {
        const updates = callsTo('/rest/v1/itm_reports', 'PATCH');
        expect(updates.length).toBeGreaterThan(0);
        for (const update of updates) {
          expect(update.url.searchParams.get('sent_on')).toBe('is.null');
        }
      },
    ],
    [
      'for a first change to a report stored and marked sent after it was read',
      () => mockUpstream({ frozenOnWrite: true }),
      { reportNumber: '13' },
      'itm_report_frozen',
    ],
    [
      'for Nu where the format marks an X',
      () => mockUpstream({ stored: storedRow({ format: 'standard' }) }),
      { cells: [{ action: 'set', clientId, column: 'eventsNo', value: 2 }] },
      'itm_report_column_derived',
    ],
    [
      'to a client that is not a row',
      () => mockUpstream(),
      { rows: [{ clientId: otherClientId, inclusion: 'include' }] },
      'itm_report_client_not_in_report',
      () => expect(callsTo('/rest/v1/itm_reports', 'PATCH')).toHaveLength(0),
    ],
    [
      'for a format not offered to the organization',
      () => mockUpstream({ organization: { ...organizationRow, county_code: 'B' } }),
      { format: 'timis' },
      'itm_report_format_not_offered',
    ],
  ])('refuses a change %s', async (_, setup, body, expected, check) => {
    await setup();

    const response = await request('', { method: 'PATCH', body });

    expect(response.status).toBe(409);
    expect(await reason(response)).toBe(expected);
    check?.();
  });

  it('still resets Nu where the format marks an X, and takes a value where it counts', async () => {
    mockUpstream({ stored: storedRow({ format: 'standard' }) });

    const reset = await request('', {
      method: 'PATCH',
      body: { cells: [{ action: 'reset', clientId, column: 'eventsNo' }] },
    });
    const set = await request('', {
      method: 'PATCH',
      body: {
        format: 'timis',
        cells: [{ action: 'set', clientId, column: 'eventsNo', value: 2 }],
      },
    });

    expect(reset.status).toBe(200);
    expect(set.status).toBe(200);
    expect((await reportOf(set)).rows[0]!.cells.eventsNo).toMatchObject({
      value: 2,
      overridden: true,
    });
  });
});

describe('POST /organization/itm-reports/{year}/{half}/sent', () => {
  it('stores the report as it stands and marks it sent', async () => {
    mockUpstream();

    const response = await request('/sent', {
      method: 'POST',
      body: { sentOn: '2027-01-09', registrationNumber: 'ITM 4411' },
    });

    expect(response.status).toBe(200);
    const report = await reportOf(response);
    expect(report).toMatchObject({
      state: 'sent',
      sentOn: '2027-01-09',
      registrationNumber: 'ITM 4411',
      frozenAt: '2027-01-10T10:00:00.000Z',
    });
    const [insert] = callsTo('/rest/v1/itm_reports', 'POST');
    const body = insert!.body as { frozen: ItmReport } & Record<string, unknown>;
    expect(body).toMatchObject({
      sent_on: '2027-01-09',
      itm_registration_number: 'ITM 4411',
      frozen_at: '2027-01-10T10:00:00.000Z',
    });
    expect(body.frozen.rows).toEqual(report.rows);
  });

  it('changes only the day and the number of a report already frozen', async () => {
    await mockFrozen();

    const response = await request('/sent', { method: 'POST', body: { sentOn: '2027-01-09' } });

    expect(response.status).toBe(200);
    const [update] = callsTo('/rest/v1/itm_reports', 'PATCH');
    expect(update!.body).toEqual({ sent_on: '2027-01-09', itm_registration_number: null });
    expect(await reportOf(response)).toMatchObject({
      sentOn: '2027-01-09',
      frozenAt: '2027-01-08T09:00:00+00:00',
    });
  });

  it('refuses a semester that has not ended', async () => {
    mockUpstream();

    const response = await apiRequest(
      '/organization/itm-reports/2027/1/sent',
      { method: 'POST', body: { sentOn: '2027-01-09' } },
      env
    );

    expect(response.status).toBe(409);
    expect(await reason(response)).toBe('itm_report_semester_not_ended');
  });

  it.each([
    ['within the semester', '2026-12-31'],
    ['in the future', '2027-01-11'],
  ])('refuses a day %s', async (_, sentOn) => {
    mockUpstream();

    const response = await request('/sent', { method: 'POST', body: { sentOn } });

    expect(response.status).toBe(400);
    expect(callsTo('/rest/v1/itm_reports')).toHaveLength(0);
  });
});

describe('DELETE /organization/itm-reports/{year}/{half}/sent', () => {
  it('clears the mark and the stored values, so the report follows the records again', async () => {
    await mockFrozen();

    const response = await request('/sent', { method: 'DELETE' });

    expect(response.status).toBe(200);
    const [update] = callsTo('/rest/v1/itm_reports', 'PATCH');
    expect(update!.body).toEqual({
      sent_on: null,
      itm_registration_number: null,
      frozen: null,
      frozen_at: null,
    });
  });

  it('changes nothing on a report not marked sent', async () => {
    mockUpstream();

    const response = await request('/sent', { method: 'DELETE' });

    expect(response.status).toBe(200);
    expect(callsTo('/rest/v1/itm_reports', 'PATCH')).toHaveLength(0);
  });
});

describe('GET /organization/itm-reports/{year}/{half}/file', () => {
  it('renders the included rows in the format and downloads them', async () => {
    mockUpstream();
    render.mockResolvedValue({
      bytes: new Uint8Array([80, 75, 3, 4]),
      fileName: 'Raport semestrial S2 2026.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const response = await request('/file');

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    expect(response.headers.get('Content-Disposition')).toContain('Raport semestrial S2 2026.xlsx');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([80, 75, 3, 4]));
    const [document, output, services] = render.mock.calls[0]!;
    expect(output).toBe('file');
    expect(services.pdf).toBeNull();
    expect(document).toMatchObject({
      semester: { year: 2026, half: 2 },
      format: 'timis',
      rows: [{ clientId, values: { beneficiary: 'Alfa Construct S.R.L.', hours: 1.5 } }],
    });
  });

  it('answers 503 for a PDF where no converter makes it', async () => {
    mockUpstream();

    const response = await request('/file?output=pdf');

    expect(response.status).toBe(503);
    expect(render).not.toHaveBeenCalled();
  });
});

const holderId = 'a1111111-1111-4111-8111-111111111111';
const headId = 'b2222222-2222-4222-8222-222222222222';
const signingMembers = [
  { user_id: holderId, full_name: 'Maria Popescu', email: 'maria@safety.example', role: 'owner' },
  { user_id: headId, full_name: 'Ion Ionescu', email: 'ion@safety.example', role: 'specialist' },
];

const liveSigning = {
  id: 'c3333333-3333-4333-8333-333333333333',
  round: 2,
  started_at: '2027-01-08T09:00:00+00:00',
  signature_requests: [
    { slot: 'legal_representative', state: 'signed', signer_account_id: holderId },
    { slot: 'head_of_service', state: 'pending', signer_account_id: headId },
  ],
  itm_report_signatures: [
    {
      slot: 'legal_representative',
      signer_account_id: holderId,
      signer_name: 'Maria Popescu',
      signed_at: '2027-01-09T10:00:00+00:00',
    },
  ],
};

describe('a report being signed', () => {
  async function frozenWithRound(stored: Partial<StoredReportRow> = {}) {
    mockUpstream();
    const frozen = await reportOf(await request());
    fetchMock.mockClear();
    const row = storedRow({
      format: 'timis',
      frozen: asJson(frozen),
      frozen_at: '2027-01-08T09:00:00+00:00',
      ...stored,
    });
    mockUpstream({ stored: row, signing: liveSigning, members: signingMembers });
    return row;
  }

  it('shows the values fixed when signing started, with each slot as it stands', async () => {
    await frozenWithRound();

    const report = await reportOf(await request());

    expect(report).toMatchObject({ state: 'draft', frozenAt: '2027-01-08T09:00:00+00:00' });
    expect(report.signing).toEqual({
      round: 2,
      startedAt: '2027-01-08T09:00:00.000Z',
      complete: false,
      slots: [
        {
          slot: 'legal_representative',
          state: 'signed',
          signer: { accountId: holderId, name: 'Maria Popescu' },
          signedAt: '2027-01-09T10:00:00.000Z',
        },
        {
          slot: 'head_of_service',
          state: 'pending',
          signer: { accountId: headId, name: 'Ion Ionescu' },
          signedAt: null,
        },
      ],
    });
    expect(callsTo('/rest/v1/clients')).toHaveLength(0);
    const [read] = callsTo('/rest/v1/itm_report_signings');
    expect(Object.fromEntries(read!.url.searchParams)).toMatchObject({
      organization_id: `eq.${organizationId}`,
      year: 'eq.2026',
      half: 'eq.2',
      order: 'round.desc',
      limit: '1',
    });
    expect(report.voidedSigning).toBeNull();
  });

  const voidedRound = (voidReason: string) => ({
    ...liveSigning,
    voided_at: '2027-01-09T12:00:00+00:00',
    void_reason: voidReason,
    signature_requests: [
      {
        slot: 'legal_representative',
        state: 'void',
        void_reason: 'report_changed',
        signer_account_id: holderId,
      },
      {
        slot: 'head_of_service',
        state: 'void',
        void_reason: 'report_changed',
        signer_account_id: headId,
      },
    ],
  });

  it('remembers a round a change voided, with who had signed and who was still waiting', async () => {
    const row = await frozenWithRound();
    mockUpstream({ stored: row, signing: voidedRound('report_changed'), members: signingMembers });

    const report = await reportOf(await request());

    expect(report).toMatchObject({ frozenAt: null, signing: null });
    expect(report.voidedSigning).toEqual({
      round: 2,
      startedAt: '2027-01-08T09:00:00.000Z',
      voidedAt: '2027-01-09T12:00:00.000Z',
      slots: [
        {
          slot: 'legal_representative',
          state: 'signed',
          signer: { accountId: holderId, name: 'Maria Popescu' },
          signedAt: '2027-01-09T10:00:00.000Z',
        },
        {
          slot: 'head_of_service',
          state: 'pending',
          signer: { accountId: headId, name: 'Ion Ionescu' },
          signedAt: null,
        },
      ],
    });
  });

  it('counts a request voided earlier, when its signer left, as left to paper in the voided round', async () => {
    const row = await frozenWithRound();
    const round = voidedRound('report_changed');
    round.signature_requests[1] = { ...round.signature_requests[1]!, void_reason: 'signer_left' };
    mockUpstream({ stored: row, signing: round, members: signingMembers });

    const report = await reportOf(await request());

    expect(report.voidedSigning?.slots[1]).toEqual({
      slot: 'head_of_service',
      state: 'paper',
      signer: null,
      signedAt: null,
    });
  });

  it('forgets a round voided by a restart', async () => {
    const row = await frozenWithRound();
    mockUpstream({ stored: row, signing: voidedRound('restarted'), members: signingMembers });

    const report = await reportOf(await request());

    expect(report).toMatchObject({ signing: null, voidedSigning: null });
  });

  it('follows the records again once the round is gone, leaving values frozen for it aside', async () => {
    const row = await frozenWithRound();
    mockUpstream({ stored: row });

    const report = await reportOf(await request());

    expect(report).toMatchObject({ frozenAt: null, signing: null });
    expect(callsTo('/rest/v1/clients')).toHaveLength(1);
  });

  it('voids the round on a change: the frozen values go in the same update, and the report follows the records', async () => {
    await frozenWithRound();

    const response = await request('', { method: 'PATCH', body: { reportNumber: '14' } });

    expect(response.status).toBe(200);
    const [update] = callsTo('/rest/v1/itm_reports', 'PATCH');
    expect(update!.body).toEqual({ report_number: '14', frozen: null, frozen_at: null });
    expect(update!.url.searchParams.get('sent_on')).toBe('is.null');
    expect(await reportOf(response)).toMatchObject({
      reportNumber: '14',
      frozenAt: null,
      signing: null,
    });
  });

  it('answers a change that voids the round with the voided round, for the page to say so', async () => {
    const row = await frozenWithRound();
    const voided = voidedRound('report_changed');
    mockUpstream({
      stored: row,
      members: signingMembers,
      signing: () => (callsTo('/rest/v1/itm_reports', 'PATCH').length > 0 ? voided : liveSigning),
    });

    const response = await request('', { method: 'PATCH', body: { reportNumber: '14' } });

    expect(response.status).toBe(200);
    const report = await reportOf(response);
    expect(report.signing).toBeNull();
    expect(report.voidedSigning).toMatchObject({
      round: 2,
      voidedAt: '2027-01-09T12:00:00.000Z',
    });
  });

  it('writes nothing, and so voids nothing, for a change that changes nothing', async () => {
    await frozenWithRound({ report_number: '12' });

    const response = await request('', { method: 'PATCH', body: { reportNumber: '12' } });

    expect(response.status).toBe(200);
    expect(callsTo('/rest/v1/itm_reports', 'PATCH')).toHaveLength(0);
    expect(callsTo('/rest/v1/itm_reports', 'POST')).toHaveLength(0);
    expect((await reportOf(response)).signing?.round).toBe(2);
  });

  it('takes a change to a row of the values being signed, though the records no longer list its client', async () => {
    const row = await frozenWithRound();
    mockUpstream({
      stored: row,
      signing: liveSigning,
      members: signingMembers,
      records: { clients: [] },
    });

    const response = await request('', {
      method: 'PATCH',
      body: { cells: [{ action: 'set', clientId, column: 'controls', value: 'Niciun control' }] },
    });

    expect(response.status).toBe(200);
    const [update] = callsTo('/rest/v1/itm_reports', 'PATCH');
    expect(update!.body).toMatchObject({
      overrides: { cells: { [clientId]: { controls: 'Niciun control' } }, rows: {} },
      frozen: null,
    });
  });

  it('refuses another format while the round is under way', async () => {
    await frozenWithRound();

    const response = await request('', { method: 'PATCH', body: { format: 'standard' } });

    expect(response.status).toBe(409);
    expect(await reason(response)).toBe('itm_report_format_locked');
    expect(callsTo('/rest/v1/itm_reports', 'PATCH')).toHaveLength(0);
  });

  it('marks it sent without touching the values being signed', async () => {
    await frozenWithRound();

    const response = await request('/sent', { method: 'POST', body: { sentOn: '2027-01-09' } });

    expect(response.status).toBe(200);
    const [update] = callsTo('/rest/v1/itm_reports', 'PATCH');
    expect(update!.body).toEqual({ sent_on: '2027-01-09', itm_registration_number: null });
    expect(await reportOf(response)).toMatchObject({
      state: 'sent',
      frozenAt: '2027-01-08T09:00:00+00:00',
    });
  });

  it('keeps the values being signed when the mark is undone', async () => {
    await frozenWithRound({ sent_on: '2027-01-09' });

    const response = await request('/sent', { method: 'DELETE' });

    expect(response.status).toBe(200);
    const [update] = callsTo('/rest/v1/itm_reports', 'PATCH');
    expect(update!.body).toEqual({ sent_on: null, itm_registration_number: null });
  });
});

describe('GET /organization/itm-reports/{year}/{half}/signing/proposals', () => {
  const proposalsOf = async (response: Response) =>
    itmReportSigningProposalsResponseSchema.parse(await response.json()).proposals;

  it('proposes the member named as the legal representative and the one linked as head of the service', async () => {
    mockUpstream({
      organization: {
        ...organizationRow,
        head_of_service_name: 'Ion Ionescu',
        head_of_service_user_id: headId,
      },
      members: [
        ...signingMembers,
        {
          user_id: 'd4444444-4444-4444-8444-444444444444',
          full_name: null,
          email: 'x@safety.example',
          role: 'specialist',
        },
      ],
    });

    const response = await request('/signing/proposals');

    expect(response.status).toBe(200);
    expect(await proposalsOf(response)).toEqual([
      {
        slot: 'legal_representative',
        printedName: 'Maria Popescu',
        signer: { accountId: holderId, name: 'Maria Popescu', email: 'maria@safety.example' },
        unmatched: null,
      },
      {
        slot: 'head_of_service',
        printedName: 'Ion Ionescu',
        signer: { accountId: headId, name: 'Ion Ionescu', email: 'ion@safety.example' },
        unmatched: null,
      },
    ]);
  });

  it.each([
    [
      'no legal representative is named',
      { legal_representative_name: null },
      signingMembers,
      'no_name',
    ],
    [
      'no member bears the name',
      { legal_representative_name: 'Elena Dumitru' },
      signingMembers,
      'no_member',
    ],
    [
      'two members bear it',
      {},
      [
        ...signingMembers,
        {
          user_id: headId.replace('b', 'e'),
          full_name: 'POPESCU Maria',
          email: 'p@safety.example',
          role: 'specialist',
        },
      ],
      'several_members',
    ],
  ])(
    'leaves the certificate holder to paper when %s',
    async (_, organization, members, unmatched) => {
      mockUpstream({ organization: { ...organizationRow, ...organization }, members });

      const [holder, head] = await proposalsOf(await request('/signing/proposals'));

      expect(holder).toEqual({
        slot: 'legal_representative',
        printedName:
          'legal_representative_name' in organization
            ? organization.legal_representative_name
            : 'Maria Popescu',
        signer: null,
        unmatched,
      });
      expect(head).toEqual({
        slot: 'head_of_service',
        printedName: null,
        signer: null,
        unmatched: 'no_member',
      });
    }
  );
});

describe('POST /organization/itm-reports/{year}/{half}/signing', () => {
  it('starts the round on the report as it stands, then tells each signer', async () => {
    const queued: unknown[] = [];
    const queueEnv = testEnv({
      SUPABASE_SECRET_KEY: testSecretKey,
      REGENERATION_QUEUE: {
        sendBatch: async (messages) => queued.push(...[...messages].map(({ body }) => body)),
      },
    });
    let live: unknown = null;
    const stored = storedRow({ report_number: '12' });
    mockUpstream({
      stored,
      members: signingMembers,
      signing: () => live,
      requests: [
        {
          id: 'f5555555-5555-4555-8555-555555555555',
          slot: 'head_of_service',
          signer_account_id: headId,
        },
      ],
    });
    startSigning.mockImplementation(async () => {
      live = liveSigning;
    });

    const response = await apiRequest(
      `${path}/signing`,
      { method: 'POST', body: { confirmed: ['head_of_service'], replacingRound: null } },
      queueEnv
    );

    expect(response.status).toBe(200);
    const [, start] = startSigning.mock.calls[0]!;
    expect(start).toMatchObject({
      organizationId,
      semester: { year: 2026, half: 2 },
      updatedAt: stored.updated_at,
      confirmed: ['head_of_service'],
    });
    expect(start.report).toMatchObject({ reportNumber: '12', frozenAt: null });
    expect((await reportOf(response)).signing?.round).toBe(2);
    expect(queued).toEqual([
      expect.objectContaining({
        kind: 'signature_notice',
        accountId: headId,
        place: 'app',
        requestIds: ['f5555555-5555-4555-8555-555555555555'],
      }),
    ]);
    const [requests] = callsTo('/rest/v1/signature_requests');
    expect(Object.fromEntries(requests!.url.searchParams)).toMatchObject({
      organization_id: `eq.${organizationId}`,
      state: 'eq.pending',
      'itm_report_signings.year': 'eq.2026',
      'itm_report_signings.half': 'eq.2',
      'itm_report_signings.voided_at': 'is.null',
    });
  });

  const signedRound = {
    ...liveSigning,
    signature_requests: liveSigning.signature_requests.map((each) => ({
      ...each,
      state: 'signed',
    })),
    itm_report_signatures: [
      ...liveSigning.itm_report_signatures,
      {
        slot: 'head_of_service',
        signer_account_id: headId,
        signer_name: 'Ion Ionescu',
        signed_at: '2027-01-09T11:00:00+00:00',
      },
    ],
  };

  it.each<[string, () => void, string, (number | null)?, string?]>([
    [
      'for a semester not yet ended',
      () => mockUpstream(),
      'itm_report_semester_not_ended',
      null,
      '/organization/itm-reports/2027/1',
    ],
    [
      'for a report marked sent',
      () => mockUpstream({ stored: storedRow({ sent_on: '2027-01-08' }) }),
      'itm_report_frozen',
    ],
    [
      'while a round is under way',
      () => mockUpstream({ stored: storedRow(), signing: liveSigning, members: signingMembers }),
      'itm_report_signing_started',
      2,
    ],
    [
      'over a round signed in both slots',
      () => mockUpstream({ stored: storedRow(), signing: signedRound, members: signingMembers }),
      'itm_report_signed',
      2,
    ],
    [
      'from a page that saw no round, once one has started',
      () => mockUpstream({ stored: storedRow(), signing: signedRound, members: signingMembers }),
      'itm_report_changed',
      null,
    ],
    [
      'from a page that saw an earlier round',
      () => mockUpstream({ stored: storedRow(), signing: signedRound, members: signingMembers }),
      'itm_report_changed',
      1,
    ],
    [
      'over a round that is gone',
      () => mockUpstream({ stored: storedRow() }),
      'itm_report_changed',
      2,
    ],
  ])('refuses to start %s', async (_, setup, expected, replacingRound = null, at = path) => {
    setup();

    const response = await apiRequest(
      `${at}/signing`,
      { method: 'POST', body: { confirmed: ['legal_representative'], replacingRound } },
      env
    );

    expect(response.status).toBe(409);
    expect(await reason(response)).toBe(expected);
    expect(startSigning).not.toHaveBeenCalled();
  });

  it('starts over a round with nothing left to wait for, on the rows it was signing and the header as it is now', async () => {
    mockUpstream({ organization: { ...organizationRow, head_of_service_name: 'Ion Ionescu' } });
    const frozen = await reportOf(await request());
    fetchMock.mockClear();
    const stored = storedRow({
      report_number: '12',
      frozen: asJson({ ...frozen, reportNumber: '12' }),
      frozen_at: '2027-01-08T09:00:00+00:00',
    });
    mockUpstream({
      stored,
      members: signingMembers,
      organization: {
        ...organizationRow,
        legal_representative_name: 'Maria Ionescu',
        head_of_service_name: 'Radu Pop',
      },
      signing: {
        ...liveSigning,
        signature_requests: [
          liveSigning.signature_requests[0],
          {
            slot: 'head_of_service',
            state: 'void',
            void_reason: 'signer_left',
            signer_account_id: headId,
          },
        ],
      },
    });

    const response = await request('/signing', {
      method: 'POST',
      body: { confirmed: ['head_of_service'], replacingRound: 2 },
    });

    expect(response.status).toBe(200);
    const [, start] = startSigning.mock.calls[0]!;
    expect(start).toMatchObject({ updatedAt: stored.updated_at });
    expect(start.report).toMatchObject({
      reportNumber: '12',
      frozenAt: '2027-01-08T09:00:00+00:00',
      rows: frozen.rows,
      header: {
        legalRepresentativeName: 'Maria Ionescu',
        headOfServiceName: 'Radu Pop',
        missing: [],
      },
    });
    expect(frozen.header.headOfServiceName).toBe('Ion Ionescu');
    expect(callsTo('/rest/v1/clients')).toHaveLength(0);
  });

  it('refuses a slot confirmed twice', async () => {
    mockUpstream();

    const response = await request('/signing', {
      method: 'POST',
      body: { confirmed: ['head_of_service', 'head_of_service'], replacingRound: null },
    });

    expect(response.status).toBe(400);
  });
});

describe('GET /organization/itm-reports/{year}/{half}/signing/file', () => {
  it('downloads the PDF of the round with the signatures given so far', async () => {
    mockUpstream();
    readSigned.mockResolvedValue(new TextEncoder().encode('%PDF signed'));

    const response = await request('/signing/file');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toContain(
      'raport-semestrial-itm-S2-2026-semnat.pdf'
    );
    expect(await response.text()).toBe('%PDF signed');
    expect(readSigned.mock.calls[0]!.slice(2)).toEqual([organizationId, { year: 2026, half: 2 }]);
  });

  it('answers 404 when no round is under way', async () => {
    mockUpstream();
    readSigned.mockRejectedValue(
      new ApiError('not_found', 'none', undefined, 'itm_report_not_signing')
    );

    const response = await request('/signing/file');

    expect(response.status).toBe(404);
    expect(await reason(response)).toBe('itm_report_not_signing');
  });
});
