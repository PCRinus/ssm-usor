import {
  apiErrorResponseSchema,
  type ItmReport,
  itmReportListResponseSchema,
  itmReportResponseSchema,
  type OrganizationRole,
} from '@ssm-usor/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
} from '../../test/upstream';

const render = vi.hoisted(() => vi.fn());
vi.mock('./render', () => ({ renderItmReport: render }));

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

type Stored = {
  format: string | null;
  report_number: string | null;
  report_date: string | null;
  overrides: unknown;
  frozen: unknown;
  frozen_at: string | null;
  sent_on: string | null;
  itm_registration_number: string | null;
};

const storedRow = (overrides: Partial<Stored> = {}): Stored => ({
  format: null,
  report_number: null,
  report_date: null,
  overrides: {},
  frozen: null,
  frozen_at: null,
  sent_on: null,
  itm_registration_number: null,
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
}: {
  role?: OrganizationRole;
  stored?: Stored | null;
  organization?: typeof organizationRow;
  reports?: unknown[];
  records?: Partial<Record<string, unknown[]>>;
  members?: { user_id: string; full_name: string | null; email: string; role: string }[];
  // Marked sent between the read and the write: the update guarded by `frozen` matches nothing.
  frozenOnWrite?: boolean;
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
    '/rest/v1/rpc/organization_member_list': () => members,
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

const env = testEnv();
const path = '/organization/itm-reports/2026/2';
const request = (suffix = '', init: { method?: string; body?: unknown } = {}) =>
  apiRequest(`${path}${suffix}`, init, env);

const reportOf = async (response: Response) =>
  itmReportResponseSchema.parse(await response.json()).report;

const reason = async (response: Response) =>
  apiErrorResponseSchema.parse(await response.json()).reason;

stubFetch();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-10T10:00:00Z'));
  render.mockReset();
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
    mockUpstream();
    const frozen = await reportOf(await request());
    frozen.rows[0]!.cells.hours.value = 7;
    fetchMock.mockClear();
    mockUpstream({
      stored: storedRow({
        frozen,
        frozen_at: '2027-01-08T09:00:00+00:00',
        sent_on: '2027-01-08',
        itm_registration_number: '1234',
      }),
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
    mockUpstream();
    const frozen = await reportOf(await request());
    const causes = 'Nefolosirea echipamentului individual de protecție; '.repeat(60);
    frozen.rows[0]!.cells.cause = {
      ...frozen.rows[0]!.cells.cause,
      value: causes,
      computed: causes,
    };
    fetchMock.mockClear();
    mockUpstream({
      stored: storedRow({ frozen, frozen_at: '2027-01-08T09:00:00+00:00', sent_on: '2027-01-08' }),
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
  const records = {
    clients: [
      {
        ...clientRow,
        service_contracts: [],
        trainings: [{ held_on: '2025-05-02' }],
        test_results: [{ taken_on: '2025-04-30' }],
        work_accident_cases: [{ occurred_at: '2025-06-01T08:00:00+00:00' }],
        client_documents: [{ document_revisions: [{ issued_at: '2025-04-29T22:30:00+00:00' }] }],
      },
    ],
    trainings: [
      {
        ...trainingRow,
        trainer_name: 'Gheorghe Vasile',
        training_records: [
          { employee_id: 'e1', training_signatures: [{ signer_account_id: memberId }] },
        ],
      },
    ],
    client_documents: [
      {
        id: 'd1',
        client_id: clientId,
        type_key: 'risk_assessment',
        work_accident_case_id: null,
        work_accident_cases: null,
        document_revisions: [{ issued_at: '2026-09-01T08:00:00+00:00', issued_by: memberId }],
      },
      {
        id: 'd2',
        client_id: clientId,
        type_key: 'work_accident_fiam',
        work_accident_case_id: 'c2',
        work_accident_cases: { deleting_at: '2026-12-01T08:00:00+00:00' },
        document_revisions: [{ issued_at: '2026-09-01T08:00:00+00:00', issued_by: memberId }],
      },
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
            ...records.clients[0],
            trainings: [],
            test_results: [],
            work_accident_cases: [],
            client_documents: [
              {
                work_accident_cases: null,
                document_revisions: [{ issued_at: '2025-05-20T08:00:00+00:00' }],
              },
              {
                work_accident_cases: { deleting_at: '2026-12-01T08:00:00+00:00' },
                document_revisions: [{ issued_at: '2025-01-05T08:00:00+00:00' }],
              },
              {
                work_accident_cases: null,
                document_revisions: [{ issued_at: '2025-03-10T08:00:00+00:00' }],
              },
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
          {
            id: 'e1',
            client_id: clientId,
            hired_at: '2020-01-01',
            terminated_at: null,
            archived_at: null,
          },
          {
            id: 'e2',
            client_id: clientId,
            hired_at: '2019-01-01',
            terminated_at: '2019-06-30',
            archived_at: '2026-10-02T08:00:00+00:00',
          },
        ],
        trainings: [
          {
            ...trainingRow,
            training_records: [
              { employee_id: 'e1', training_signatures: [] },
              { employee_id: 'e2', training_signatures: [] },
            ],
          },
        ],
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
    const nameless = {
      ...records,
      trainings: [
        {
          ...records.trainings[0],
          training_records: [
            { employee_id: 'e1', training_signatures: [{ signer_account_id: 'u2' }] },
          ],
        },
      ],
      client_documents: [
        {
          ...records.client_documents[0],
          document_revisions: [{ issued_at: '2026-09-01T08:00:00+00:00', issued_by: 'u2' }],
        },
      ],
    };
    mockUpstream({
      records: nameless,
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

  it('refuses a change once the report is frozen', async () => {
    mockUpstream();
    const frozen = await reportOf(await request());
    mockUpstream({
      stored: storedRow({ frozen, frozen_at: '2027-01-08T09:00:00+00:00', sent_on: '2027-01-08' }),
    });

    const response = await request('', { method: 'PATCH', body: { reportNumber: '13' } });

    expect(response.status).toBe(409);
    expect(await reason(response)).toBe('itm_report_frozen');
    expect(callsTo('/rest/v1/itm_reports', 'PATCH')).toHaveLength(0);
  });

  it('refuses a change to a report marked sent after it was read', async () => {
    mockUpstream({ stored: storedRow(), frozenOnWrite: true });

    const response = await request('', { method: 'PATCH', body: { reportNumber: '13' } });

    expect(response.status).toBe(409);
    expect(await reason(response)).toBe('itm_report_frozen');
    const updates = callsTo('/rest/v1/itm_reports', 'PATCH');
    expect(updates.length).toBeGreaterThan(0);
    for (const update of updates) expect(update.url.searchParams.get('frozen')).toBe('is.null');
  });

  it('refuses a first change to a report stored and marked sent after it was read', async () => {
    mockUpstream({ frozenOnWrite: true });

    const response = await request('', { method: 'PATCH', body: { reportNumber: '13' } });

    expect(response.status).toBe(409);
    expect(await reason(response)).toBe('itm_report_frozen');
  });

  it('refuses a value for Nu where the format marks an X, and still resets one', async () => {
    mockUpstream({ stored: storedRow({ format: 'standard' }) });

    const refused = await request('', {
      method: 'PATCH',
      body: { cells: [{ action: 'set', clientId, column: 'eventsNo', value: 2 }] },
    });
    const reset = await request('', {
      method: 'PATCH',
      body: { cells: [{ action: 'reset', clientId, column: 'eventsNo' }] },
    });

    expect(refused.status).toBe(409);
    expect(await reason(refused)).toBe('itm_report_column_derived');
    expect(reset.status).toBe(200);
  });

  it('takes a value for Nu in a format that counts', async () => {
    mockUpstream({ stored: storedRow({ format: 'standard' }) });

    const response = await request('', {
      method: 'PATCH',
      body: {
        format: 'timis',
        cells: [{ action: 'set', clientId, column: 'eventsNo', value: 2 }],
      },
    });

    expect(response.status).toBe(200);
    expect((await reportOf(response)).rows[0]!.cells.eventsNo).toMatchObject({
      value: 2,
      overridden: true,
    });
  });

  it('refuses a change to a client that is not a row', async () => {
    mockUpstream();

    const response = await request('', {
      method: 'PATCH',
      body: { rows: [{ clientId: otherClientId, inclusion: 'include' }] },
    });

    expect(response.status).toBe(409);
    expect(await reason(response)).toBe('itm_report_client_not_in_report');
    expect(callsTo('/rest/v1/itm_reports', 'PATCH')).toHaveLength(0);
  });

  it('refuses a format not offered to the organization', async () => {
    mockUpstream({ organization: { ...organizationRow, county_code: 'B' } });

    const response = await request('', { method: 'PATCH', body: { format: 'timis' } });

    expect(response.status).toBe(409);
    expect(await reason(response)).toBe('itm_report_format_not_offered');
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
    mockUpstream();
    const frozen = await reportOf(await request());
    mockUpstream({
      stored: storedRow({ frozen, frozen_at: '2027-01-08T09:00:00+00:00', sent_on: '2027-01-08' }),
    });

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
    mockUpstream();
    const frozen = await reportOf(await request());
    mockUpstream({
      stored: storedRow({ frozen, frozen_at: '2027-01-08T09:00:00+00:00', sent_on: '2027-01-08' }),
    });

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
