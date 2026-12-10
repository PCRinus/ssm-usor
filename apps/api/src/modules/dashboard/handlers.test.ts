import { dashboardSummarySchema, type OrganizationRole } from '@ssm-usor/contracts';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { apiRequest } from '../../test/request';
import {
  callsTo,
  membershipRow,
  mockUpstream as mockSignedInUpstream,
  stubFetch,
  testOrganizationId as organizationId,
  testUser as user,
} from '../../test/upstream';

const summaryRow = {
  ssm_overdue: 3,
  ssm_due: 5,
  ssm_untrained: 2,
  ssm_current: 30,
  su_overdue: 1,
  su_due: 4,
  su_untrained: 6,
  su_current: 29,
  employees: 40,
  next_due_on: '2026-11-02',
  next_due_count: 4,
  tests_pending: 2,
  drafts_to_issue: 7,
  documents_behind: 3,
  clients_missing_data: 1,
  employee_signatures_pending: 9,
  employee_signatures_oldest_issued_at: '2026-10-20T08:30:00+00:00',
  active_clients: 12,
  contracts_received_to_confirm: 2,
  contracts_ending_within_60_days: 1,
};

const monthEnds = [
  '2025-11-01',
  '2025-12-01',
  '2026-01-01',
  '2026-02-01',
  '2026-03-01',
  '2026-04-01',
  '2026-05-01',
  '2026-06-01',
  '2026-07-01',
  '2026-08-01',
  '2026-09-01',
  '2026-10-01',
].map((month, index) => ({ month, employees: 28 + index }));

function mockUpstream({
  role = 'owner',
  rows = [summaryRow],
  mySignatures = 3,
  myReportSignatures = 0,
  accidents = [],
  organizationCreatedAt = '2024-03-01T09:00:00+00:00',
  itmReports = [{ sent_on: '2026-07-10' }],
}: {
  role?: OrganizationRole;
  rows?: unknown[];
  mySignatures?: number;
  myReportSignatures?: number;
  accidents?: unknown[];
  organizationCreatedAt?: string;
  itmReports?: unknown[];
} = {}) {
  mockSignedInUpstream({
    '/rest/v1/organizations': () => [{ created_at: organizationCreatedAt }],
    '/rest/v1/itm_reports': () => itmReports,
    '/rest/v1/rpc/current_membership': () => [membershipRow({ role })],
    '/rest/v1/dashboard_summary': () => rows,
    '/rest/v1/rpc/dashboard_employees_at_month_ends': () => monthEnds,
    '/rest/v1/work_accident_cases': () => accidents,
    '/rest/v1/signature_requests': ({ url }) => {
      const count = url.searchParams.has('itm_report_signing_id')
        ? myReportSignatures
        : mySignatures;
      return new Response(null, {
        headers: { 'content-range': count ? `0-0/${count}` : '*/0' },
      });
    },
  });
}

const request = () => apiRequest('/dashboard/summary');

stubFetch();

describe('GET /dashboard/summary', () => {
  it("answers an owner with every count of the organization's row, contracts included", async () => {
    mockUpstream();

    const response = await request();

    expect(response.status).toBe(200);
    const body = dashboardSummarySchema.parse(await response.json());
    expect(body).toEqual({
      todo: {
        mySignatures: 3,
        draftsToIssue: 7,
        clientsMissingData: 1,
        documentsBehind: 3,
        employeeSignatures: { pending: 9, oldestIssuedAt: '2026-10-20T08:30:00.000Z' },
        testsPending: 2,
        workAccidents: [],
        itmReport: null,
      },
      trainings: {
        ssm: { overdue: 3, due: 5, untrained: 2, current: 30, total: 40 },
        su: { overdue: 1, due: 4, untrained: 6, current: 29, total: 40 },
      },
      nextDue: { on: '2026-11-02', employees: 4 },
      portfolio: {
        activeClients: 12,
        employees: 40,
        employeesAtMonthEnds: body.portfolio.employeesAtMonthEnds,
      },
      contracts: { receivedToConfirm: 2, endingWithin60Days: 1 },
    });
    expect(callsTo('/rest/v1/dashboard_summary')[0]!.url.searchParams.get('organization_id')).toBe(
      `eq.${organizationId}`
    );
    expect(callsTo('/rest/v1/rpc/dashboard_employees_at_month_ends')[0]!.body).toEqual({
      p_organization_id: organizationId,
    });
  });

  it("gives a specialist no contracts and counts only the caller's own pending slots", async () => {
    mockUpstream({ role: 'specialist', mySignatures: 5, myReportSignatures: 1 });

    const response = await request();

    expect(response.status).toBe(200);
    const body = dashboardSummarySchema.parse(await response.json());
    expect(body.contracts).toBeNull();
    expect(body.todo.mySignatures).toBe(6);
    const calls = callsTo('/rest/v1/signature_requests');
    const report = calls.find((call) => call.url.searchParams.has('itm_report_signing_id'));
    const clients = calls.find((call) => call !== report);
    expect(Object.fromEntries(report!.url.searchParams)).toMatchObject({
      signer_account_id: `eq.${user.id}`,
      organization_id: `eq.${organizationId}`,
      itm_report_signing_id: 'not.is.null',
      state: 'eq.pending',
    });
    const { url, method } = clients!;
    expect(method).toBe('HEAD');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      signer_account_id: `eq.${user.id}`,
      organization_id: `eq.${organizationId}`,
      select: 'id,clients!signature_requests_client_id_fkey!inner(id)',
      slot: 'in.(trainer,verifier,admitter,examiner)',
      state: 'eq.pending',
    });
  });

  it('labels each month end by its year and month, oldest first', async () => {
    mockUpstream();

    const body = dashboardSummarySchema.parse(await (await request()).json());

    expect(body.portfolio.employeesAtMonthEnds).toHaveLength(12);
    expect(body.portfolio.employeesAtMonthEnds[0]).toEqual({ month: '2025-11', employees: 28 });
    expect(body.portfolio.employeesAtMonthEnds.at(-1)).toEqual({ month: '2026-10', employees: 39 });
  });

  it('answers zeros when the organization has no row', async () => {
    mockUpstream({ rows: [], mySignatures: 0 });

    const response = await request();

    expect(response.status).toBe(200);
    const body = dashboardSummarySchema.parse(await response.json());
    expect(body.todo).toEqual({
      mySignatures: 0,
      draftsToIssue: 0,
      clientsMissingData: 0,
      documentsBehind: 0,
      employeeSignatures: { pending: 0, oldestIssuedAt: null },
      testsPending: 0,
      workAccidents: [],
      itmReport: null,
    });
    expect(body.trainings.ssm).toEqual({ overdue: 0, due: 0, untrained: 0, current: 0, total: 0 });
    expect(body.nextDue).toBeNull();
    expect(body.portfolio.activeClients).toBe(0);
    expect(body.contracts).toEqual({ receivedToConfirm: 0, endingWithin60Days: 0 });
  });
});

it('lists each open case once, by its nearest step due today or overdue', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-05T07:00:00Z'), toFake: ['Date'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const yesterday = '2026-12-04T09:00:00Z';
  const older = '2026-12-03T09:00:00Z';
  const baseCase = {
    id: 'a9300000-0000-4000-8000-000000000001',
    client_id: 'a9400000-0000-4000-8000-000000000002',
    clients: { legal_name: 'Rapid Livrări S.R.L.' },
    kind: 'accident',
    start: 'event',
    ending: 'none',
    suggested_route: 'minor',
    route_override: null,
    itm_followup_at: null,
    work_accident_victims: [],
    work_accident_steps: [],
  };
  mockUpstream({
    accidents: [
      { ...baseCase, occurred_at: yesterday },
      { ...baseCase, id: 'a9300000-0000-4000-8000-000000000002', occurred_at: older },
      {
        ...baseCase,
        id: 'a9300000-0000-4000-8000-000000000003',
        occurred_at: new Date().toISOString(),
      },
      {
        ...baseCase,
        id: 'a9300000-0000-4000-8000-000000000004',
        occurred_at: older,
        work_accident_steps: [{ step: 'communication', victim_id: null, completed_at: older }],
      },
      {
        ...baseCase,
        id: 'a9300000-0000-4000-8000-000000000005',
        suggested_route: 'commission',
        occurred_at: '2026-11-02T09:00:00Z',
        investigation_ended_on: null,
        itm_approval_received_on: null,
      },
    ],
  });
  const body = dashboardSummarySchema.parse(await (await request()).json());
  expect(body.todo.workAccidents).toMatchObject([
    { step: 'communication', caseId: 'a9300000-0000-4000-8000-000000000005', overdue: true },
    { step: 'communication', caseId: 'a9300000-0000-4000-8000-000000000002', overdue: true },
    {
      step: 'communication',
      caseId: baseCase.id,
      clientName: 'Rapid Livrări S.R.L.',
      overdue: false,
    },
  ]);
  const query = callsTo('/rest/v1/work_accident_cases')[0]!.url.searchParams;
  expect(query.get('organization_id')).toBe(`eq.${organizationId}`);
  expect(query.get('ending')).toBe('eq.none');
  expect(query.get('clients.archived_at')).toBe('is.null');
});

describe('the ITM report reminder', () => {
  const at = (now: string) => {
    vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
  };
  const reminder = async () =>
    dashboardSummarySchema.parse(await (await request()).json()).todo.itmReport;

  it('shows an owner the latest ended semester until the 15th, a draft not being sent', async () => {
    at('2027-01-15T20:00:00Z');
    mockUpstream({ itmReports: [{ sent_on: null }] });

    expect(await reminder()).toEqual({
      semester: { year: 2026, half: 2 },
      deadline: '2027-01-15',
      overdue: false,
    });
    const query = callsTo('/rest/v1/itm_reports')[0]!.url.searchParams;
    expect(Object.fromEntries(query)).toMatchObject({
      organization_id: `eq.${organizationId}`,
      year: 'eq.2026',
      half: 'eq.2',
    });
    expect(callsTo('/rest/v1/organizations')[0]!.url.searchParams.get('id')).toBe(
      `eq.${organizationId}`
    );
  });

  it('turns overdue on the 16th of the Romanian calendar, while it is still the 15th in UTC', async () => {
    at('2027-01-15T22:30:00Z');
    mockUpstream({ itmReports: [] });

    expect(await reminder()).toEqual({
      semester: { year: 2026, half: 2 },
      deadline: '2027-01-15',
      overdue: true,
    });
  });

  it('asks for the first semester from July, with the 15 July deadline', async () => {
    at('2027-07-16T08:00:00Z');
    mockUpstream({ itmReports: [] });

    expect(await reminder()).toEqual({
      semester: { year: 2027, half: 1 },
      deadline: '2027-07-15',
      overdue: true,
    });
  });

  it('stops once the report is marked sent', async () => {
    at('2027-01-20T08:00:00Z');
    mockUpstream({ itmReports: [{ sent_on: '2027-01-12' }] });

    expect(await reminder()).toBeNull();
  });

  it("counts an organization created on the semester's last Romanian evening, not one created at its midnight", async () => {
    at('2027-01-05T08:00:00Z');
    mockUpstream({ itmReports: [], organizationCreatedAt: '2026-12-31T21:59:59+00:00' });
    expect(await reminder()).not.toBeNull();

    mockUpstream({ itmReports: [], organizationCreatedAt: '2026-12-31T22:00:00+00:00' });
    expect(await reminder()).toBeNull();
  });

  it('never reminds a specialist, and does not read the report for one', async () => {
    at('2027-01-20T08:00:00Z');
    mockUpstream({ role: 'specialist', itmReports: [] });

    expect(await reminder()).toBeNull();
    expect(callsTo('/rest/v1/itm_reports')).toEqual([]);
    expect(callsTo('/rest/v1/organizations')).toEqual([]);
  });
});
