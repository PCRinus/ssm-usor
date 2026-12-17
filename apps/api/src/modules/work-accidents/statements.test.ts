import {
  apiErrorResponseSchema,
  type MailService,
  requestWorkAccidentStatementsResponseSchema,
  type SmsService,
  workAccidentStatementsResponseSchema,
} from '@ssm-usor/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Database } from '../../database.types';
import { sha256 } from '../../lib/hash';
import { apiRequest } from '../../test/request';
import { plainTrial } from '../../test/sms';
import {
  callsTo,
  databaseError,
  membershipRow,
  mockUpstream,
  stubFetch,
  testEnv,
  testOrganizationId as organizationId,
  testSecretKey,
  testUser,
  type UpstreamCall,
  upstreamCalls,
  type UpstreamRoutes,
} from '../../test/upstream';

const clientId = '9b300000-0000-4000-8000-000000000001';
const caseId = '9b400000-0000-4000-8000-000000000001';
const victimId = '9b400000-0000-4000-8000-000000000002';
const statementId = '9b700000-0000-4000-8000-000000000001';
const newStatementId = '9b700000-0000-4000-8000-000000000009';
const andrei = '9b800000-0000-4000-8000-000000000001';
const ioana = '9b800000-0000-4000-8000-000000000002';
const florin = '9b800000-0000-4000-8000-000000000003';
const ioanaAccount = '9b900000-0000-4000-8000-000000000002';
const now = '2026-12-05T10:00:00.000Z';
const base = `/clients/${clientId}/work-accidents/${caseId}/statements`;
const prefix = `${organizationId}/${clientId}/work-accidents/${caseId}/statements/${statementId}`;

const sendStatementRequest = vi.fn<MailService['sendStatementRequest']>(async () => ({
  id: 'mail-1',
}));
const sendStatementSms = vi.fn<SmsService['sendStatementRequest']>();
const env = testEnv({
  SUPABASE_SECRET_KEY: testSecretKey,
  PORTAL_ORIGIN: 'https://portal.ssmusor.test',
  MAIL: { sendStatementRequest } as unknown as MailService,
  SMS: { sendStatementRequest: sendStatementSms } as unknown as SmsService,
});

const employees = {
  [andrei]: {
    first_name: 'Andrei',
    last_name: 'Mihăilescu',
    job_title: 'Șofer',
    email: null,
    phone: null,
  },
  [ioana]: {
    first_name: 'Ioana',
    last_name: 'Pătrașcu',
    job_title: 'Gestionar',
    email: 'ioana.patrascu@example.test',
    phone: null,
  },
  [florin]: {
    first_name: 'Florin',
    last_name: 'Stan',
    job_title: 'Stivuitorist',
    email: null,
    phone: null,
  },
};
const employee = (id: keyof typeof employees) => ({ id, ...employees[id] });

type Statement = Database['public']['Tables']['work_accident_statements']['Row'];
const statement = (overrides: Partial<Statement> & { employees?: unknown } = {}) => ({
  id: statementId,
  organization_id: organizationId,
  client_id: clientId,
  case_id: caseId,
  employee_id: ioana,
  outside_name: null,
  outside_employer_name: null,
  victim_id: null,
  role: 'witness',
  state: 'signed',
  form: 'commission',
  requested_by: testUser.id,
  requested_at: '2026-12-04T08:00:00Z',
  signed_at: '2026-12-04T09:00:00Z',
  filed_at: null,
  filed_by: null,
  voided_at: null,
  voided_by: null,
  void_reason: null,
  notified_at: '2026-12-04T08:00:01Z',
  notified_channel: 'email',
  correction_reported_at: null,
  correction_note: null,
  paper_received_at: null,
  page_count: null,
  statement_text: 'Am văzut cum a alunecat pe rampă.',
  id_photo_path: `${prefix}/id-photo`,
  id_photo_deleted_at: null,
  signed_pdf_path: `${prefix}/signed.pdf`,
  typed_copy_path: null,
  paper_original_path: null,
  storage_prefix: prefix,
  employees: employee(ioana),
  ...overrides,
});

const accident = {
  id: caseId,
  organization_id: organizationId,
  client_id: clientId,
  suggested_route: 'commission' as 'commission' | 'itm' | 'minor',
  route_override: null as 'itm' | null,
  ending: 'none',
  deleting_at: null,
  work_accident_steps: [],
  work_accident_victims: [],
  work_accident_sendings: [],
  work_accident_evidence_files: [],
  work_accident_commission_members: [],
  work_accident_statements: [],
};

const statements = '/rest/v1/work_accident_statements';
const commissionCheck = '/rest/v1/rpc/is_work_accident_commission_member';
const request = (url: string, method = 'GET', body?: unknown) =>
  apiRequest(url, { method, body }, env);
const reasonOf = async (response: Response) =>
  apiErrorResponseSchema.parse(await response.json()).reason;

const selects = (call: UpstreamCall, column: string) =>
  call.url.searchParams.get('select')?.startsWith(column) ?? false;

function upstream(rows: () => unknown[], overrides: UpstreamRoutes = {}) {
  mockUpstream({
    '/rest/v1/employee_signing_agreements': () => [],
    '/rest/v1/rpc/current_membership': () => [membershipRow({ role: 'specialist' })],
    '/rest/v1/clients': () => [{ id: clientId, stage: 'client', archived_at: null }],
    '/rest/v1/work_accident_cases': () => [accident],
    [`GET ${statements}`]: () => rows(),
    '/rest/v1/rpc/organization_member_list': () => [
      { user_id: testUser.id, full_name: 'Elena Dobre', email: testUser.email },
    ],
    [commissionCheck]: () => false,
    '/rest/v1/employees': () => [
      { ...employee(andrei), client_workplaces: { name: 'Depozit Cluj' } },
      { ...employee(ioana), client_workplaces: { name: 'Depozit Cluj' } },
      { ...employee(florin), client_workplaces: null },
    ],
    '/rest/v1/work_accident_victims': () => [{ id: victimId, employee_id: andrei }],
    '/rest/v1/client_participants': (call) =>
      selects(call, 'employee_id')
        ? [{ employee_id: ioana }]
        : call.url.searchParams.get('employee_id') === `eq.${florin}`
          ? []
          : [
              {
                user_id: ioanaAccount,
                kind: 'employee',
                employee_id: ioana,
                full_name: null,
                employees: employees[ioana],
                participant_invitations: [],
              },
            ],
    '/rest/v1/participant_invitations': () => [],
    '/rest/v1/organizations': () => [{ name: 'Siguranța Muncii Consult' }],
    ...overrides,
  });
}

stubFetch();
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
  sendStatementRequest.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

it('lists the statements with the workers who can be asked, the victim first', async () => {
  upstream(() => [statement()]);
  const response = await request(base);
  expect(response.status).toBe(200);
  const body = workAccidentStatementsResponseSchema.parse(await response.json());
  expect(body.statements[0]).toMatchObject({
    declarantName: 'Ioana Pătrașcu',
    state: 'signed',
    canFile: false,
    formOutdated: false,
    notifiedAddressHint: 'i***@example.test',
    files: ['signed'],
  });
  expect(body.candidates.map(({ name, reach }) => [name, reach])).toEqual([
    ['Andrei Mihăilescu', 'unreachable'],
    ['Florin Stan', 'unreachable'],
    ['Ioana Pătrașcu', 'participant'],
  ]);
  expect(body.candidates[0]!.victimId).toBe(victimId);
});

it('tells a worker invited to the portal from one the request would invite', async () => {
  upstream(() => [statement()], {
    '/rest/v1/participant_invitations': (call) =>
      selects(call, 'employee_id') ? [{ employee_id: florin }] : [],
  });
  const body = workAccidentStatementsResponseSchema.parse(await (await request(base)).json());
  expect(body.candidates.map(({ name, reach }) => [name, reach])).toEqual([
    ['Andrei Mihăilescu', 'unreachable'],
    ['Florin Stan', 'invited'],
    ['Ioana Pătrașcu', 'participant'],
  ]);
});

it.each([
  {
    state: 'generated',
    storage_path: 'previous-text.pdf',
    employee_signed_at: '2026-12-04T08:30:00Z',
  },
  {
    employee_signing_agreement_renewals: {
      text_version: 2,
      storage_path: 'renewal.pdf',
      employee_signed_at: '2026-12-04T08:30:00Z',
    },
  },
])('tells the specialist which workers still await the employer and why', async (pending) => {
  const agreement = (overrides: Record<string, unknown>) => ({
    state: 'signed_on_paper',
    text_version: 1,
    storage_path: null,
    employee_signed_at: null,
    employer_signed_at: null,
    employee_signing_agreement_renewals: null,
    ...overrides,
  });
  upstream(
    () => [
      statement({
        state: 'requested',
        signed_at: null,
        signed_pdf_path: null,
        employees: {
          ...employee(ioana),
          employee_signing_agreements: agreement(pending),
        },
      }),
    ],
    {
      '/rest/v1/employees': () => [
        { ...employee(andrei), client_workplaces: null, employee_signing_agreements: [] },
        {
          ...employee(ioana),
          client_workplaces: null,
          employee_signing_agreements: agreement({}),
        },
        {
          ...employee(florin),
          client_workplaces: null,
          employee_signing_agreements: agreement({ state: 'withdrawn' }),
        },
      ],
    }
  );
  const body = workAccidentStatementsResponseSchema.parse(await (await request(base)).json());
  expect(body.statements[0]!.agreement).toBe('awaiting_employer');
  expect(body.candidates.map(({ name, reach, agreement }) => [name, reach, agreement])).toEqual([
    ['Andrei Mihăilescu', 'unreachable', 'none'],
    ['Florin Stan', 'withdrawn', 'withdrawn'],
    ['Ioana Pătrașcu', 'participant', 'old_text'],
  ]);
  const [listed] = callsTo('/rest/v1/employees');
  expect(listed!.url.searchParams.get('select')).toContain('employee_signing_agreement_renewals');
});

it('shows the ID photo only to a member on the case commission', async () => {
  upstream(() => [statement()], { [commissionCheck]: () => true });
  const body = workAccidentStatementsResponseSchema.parse(await (await request(base)).json());
  expect(body.statements[0]!.canFile).toBe(true);
  expect(body.statements[0]!.files).toEqual(['signed', 'id_photo']);
});

it('refuses the ID photo link to a member outside the commission', async () => {
  upstream(() => [statement()]);
  const response = await request(`${base}/${statementId}/files/id_photo`);
  expect(response.status).toBe(403);
  expect(await reasonOf(response)).toBe('statement_cannot_file');
  expect(callsTo('/storage/v1/object/sign/work-accident-statements/*')).toHaveLength(0);
});

it('on a minor case, lets only the statement requester file and open its ID photo', async () => {
  const otherSpecialist = '9b900000-0000-4000-8000-000000000099';
  const own = statement({ form: 'minor', requested_by: testUser.id });
  const others = statement({
    id: newStatementId,
    form: 'minor',
    requested_by: otherSpecialist,
  });
  upstream(() => [own, others], {
    '/rest/v1/work_accident_cases': () => [{ ...accident, suggested_route: 'minor' }],
  });
  const body = workAccidentStatementsResponseSchema.parse(await (await request(base)).json());
  expect(
    body.statements.map(({ id, canFile, formOutdated, files }) => ({
      id,
      canFile,
      formOutdated,
      files,
    }))
  ).toEqual([
    { id: statementId, canFile: true, formOutdated: false, files: ['signed', 'id_photo'] },
    { id: newStatementId, canFile: false, formOutdated: false, files: ['signed'] },
  ]);
  expect(callsTo(commissionCheck)).toHaveLength(0);

  const denied = await request(`${base}/${newStatementId}/files/id_photo`);
  expect(denied.status).toBe(403);
  expect(await reasonOf(denied)).toBe('statement_cannot_file');
});

it('marks a signed statement as formOutdated when the case changed route', async () => {
  upstream(() => [statement({ form: 'minor' })], {
    [commissionCheck]: () => true,
  });
  const body = workAccidentStatementsResponseSchema.parse(await (await request(base)).json());
  expect(body.statements[0]!.formOutdated).toBe(true);
});

const paperUpload = `${base}/${statementId}/paper-original?fileName=scan.jpg`;
const publishPaper = '/rest/v1/rpc/publish_statement_paper_original';
const bucket = '/storage/v1/object/work-accident-statements';
const scan = new Uint8Array([0xff, 0xd8, 0xff, 0, 0x80, 0x42]);
const objectId = '9b700000-0000-4000-8000-000000000011';
const versionId = '9b700000-0000-4000-8000-000000000012';
const paperRow = statement({ state: 'on_paper', signed_pdf_path: null, id_photo_path: null });
const uploads = () =>
  upstreamCalls().filter(
    ({ url, method }) => method === 'POST' && url.pathname.startsWith(`${bucket}/`)
  );

function uploadScan(publish: UpstreamRoutes[string], send = vi.fn(async () => {})) {
  upstream(() => [paperRow], {
    [`POST ${bucket}/*`]: ({ url }) => ({ Id: objectId, Key: url.pathname }),
    [publishPaper]: publish,
    [`DELETE ${bucket}`]: () => [],
  });
  return apiRequest(
    paperUpload,
    { method: 'PUT', body: scan },
    { ...env, ENVIRONMENT: 'production', FILE_BACKUPS: { send } }
  );
}

it('replays the same scan after a lost response and queues only its committed ID', async () => {
  const send = vi.fn(async () => {});
  const response = await uploadScan(() => {
    expect(send).not.toHaveBeenCalled();
    return callsTo(publishPaper).length === 1
      ? new Response(null, { status: 504 })
      : { committed: true, backup_version_id: versionId };
  }, send);
  expect(response.status).toBe(200);
  expect(await response.text()).not.toContain(versionId);
  expect(send.mock.calls).toEqual([[{ versionId }]]);
  expect(uploads()).toHaveLength(1);
  const [upload] = uploads();
  expect(upload?.secret).toBe(true);
  expect(upload?.headers.get('x-upsert')).toBe('false');
  expect(upload?.headers.get('content-type')).toBe('image/jpeg');
  expect(upload?.init?.body).toEqual(scan);
  const path = upload!.url.pathname.slice(bucket.length + 1);
  expect(path).toMatch(new RegExp(`^${prefix}/paper-original-[0-9a-f]{32}$`));
  const attempts = callsTo(publishPaper);
  expect(attempts).toHaveLength(2);
  for (const attempt of attempts) {
    expect(attempt.secret).toBe(true);
    expect(attempt.headers.get('x-audit-actor')).toBe(testUser.id);
    expect(attempt.body).toEqual({
      p_organization_id: organizationId,
      p_client_id: clientId,
      p_case_id: caseId,
      p_statement_id: statementId,
      p_member_id: testUser.id,
      p_object_id: objectId,
      p_path: path,
      p_sha256: await sha256(scan),
      p_size_bytes: scan.byteLength,
      p_mime_type: 'image/jpeg',
    });
  }
  expect(callsTo(bucket, 'DELETE')).toHaveLength(0);
  expect(callsTo(statements, 'PATCH')).toHaveLength(0);
});

it.each([true, false])(
  'only discards a definitive first rejection (lost response: %s)',
  async (lost) => {
    const send = vi.fn(async () => {});
    const response = await uploadScan(
      () =>
        lost && callsTo(publishPaper).length === 1
          ? new Response(null, { status: 504 })
          : databaseError('WAS03', 'statement_not_awaiting'),
      send
    );
    expect(response.status).toBe(409);
    expect(await reasonOf(response)).toBe('statement_not_awaiting');
    expect(send).not.toHaveBeenCalled();
    const path = uploads()[0]!.url.pathname.slice(bucket.length + 1);
    expect(callsTo(bucket, 'DELETE').map(({ body }) => body)).toEqual(
      lost ? [] : [{ prefixes: [path] }]
    );
  }
);

it('a lost Storage response leaves the next upload a fresh key, even with recording off', async () => {
  upstream(() => [paperRow], { [`POST ${bucket}/*`]: () => new Response(null, { status: 504 }) });
  expect((await request(paperUpload, 'PUT', scan)).status).toBeGreaterThanOrEqual(500);
  expect(callsTo(publishPaper)).toHaveLength(0);
  const send = vi.fn(async () => {});
  expect(
    (await uploadScan(() => ({ committed: true, backup_version_id: null }), send)).status
  ).toBe(200);
  expect(send).not.toHaveBeenCalled();
  expect(new Set(uploads().map(({ url }) => url.pathname)).size).toBe(2);
  expect(callsTo(bucket, 'DELETE')).toHaveLength(0);
});

it('rejects invalid bytes or an existing original before writing to Storage', async () => {
  upstream(() => [paperRow]);
  expect((await request(paperUpload, 'PUT', '%PDF-1.7')).status).toBe(400);
  upstream(() => [{ ...paperRow, paper_original_path: 'already-filed' }]);
  expect((await request(paperUpload, 'PUT', scan)).status).toBe(409);
  expect(uploads()).toHaveLength(0);
  expect(callsTo(publishPaper)).toHaveLength(0);
});

it.each([
  ['id_photo', 'image/jpeg', 'act-de-identitate.jpg'],
  ['id_photo', 'image/png', 'act-de-identitate.png'],
  ['id_photo', 'image/heic', 'act-de-identitate.heic'],
  ['id_photo', 'image/heif', 'act-de-identitate.heif'],
  ['paper_original', 'application/pdf', 'declaratie-original.pdf'],
  ['paper_original', 'image/jpeg', 'declaratie-original.jpg'],
  ['paper_original', 'image/png', 'declaratie-original.png'],
  ['paper_original', 'application/octet-stream', 'declaratie-original'],
] as const)(
  'downloads %s with the extension of its stored %s object',
  async (kind, contentType, expectedFileName) => {
    const row = statement({
      paper_original_path: `${prefix}/paper-original-0123456789abcdef0123456789abcdef`,
      id_photo_path: `${prefix}/id-photo`,
    });
    const path = kind === 'id_photo' ? row.id_photo_path! : row.paper_original_path!;
    upstream(() => [row], {
      [commissionCheck]: () => true,
      [`GET /storage/v1/object/info/work-accident-statements/${path}`]: () => ({
        id: 'obj-1',
        name: path,
        content_type: contentType,
      }),
      [`POST /storage/v1/object/sign/work-accident-statements/${path}`]: () => ({
        signedURL: `/object/sign/work-accident-statements/${path}?token=abc`,
      }),
    });
    const response = await request(`${base}/${statementId}/files/${kind}`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { url: string; expiresInSeconds: number };
    expect(new URL(body.url).searchParams.get('download')).toBe(expectedFileName);
  }
);

it('downloads signed and typed copy PDFs without reading object info', async () => {
  const row = statement({
    signed_pdf_path: `${prefix}/signed.pdf`,
    typed_copy_path: `${prefix}/typed-copy.pdf`,
  });
  upstream(() => [row], {
    'POST /storage/v1/object/sign/work-accident-statements/*': (call) => ({
      signedURL: `${call.url.pathname.replace('/storage/v1', '')}?token=abc`,
    }),
  });
  const signed = (await (await request(`${base}/${statementId}/files/signed`)).json()) as {
    url: string;
  };
  const copy = (await (await request(`${base}/${statementId}/files/typed_copy`)).json()) as {
    url: string;
  };
  expect(new URL(signed.url).searchParams.get('download')).toBe('declaratie-semnata.pdf');
  expect(new URL(copy.url).searchParams.get('download')).toBe(
    'declaratie-copie-tehnoredactata.pdf'
  );
  expect(callsTo('/storage/v1/object/info/work-accident-statements/*')).toHaveLength(0);
});

it('asks a worker in the portal by email and keeps who could not be reached', async () => {
  let saved: unknown[] = [];
  upstream(() => saved, {
    [`POST ${statements}`]: (call) => {
      const rows = call.body as { employee_id: string }[];
      saved = rows.map((row, index) =>
        statement({
          ...(row as Partial<Statement>),
          id: index === 0 ? newStatementId : statementId,
          state: 'requested',
          signed_at: null,
          signed_pdf_path: null,
          id_photo_path: null,
          notified_at: null,
          notified_channel: null,
          employees: employee(row.employee_id as keyof typeof employees),
        })
      );
      return saved.map((row) => ({
        id: (row as Statement).id,
        employee_id: (row as Statement).employee_id,
      }));
    },
    [`PATCH ${statements}`]: () => [],
  });
  const response = await request(base, 'POST', {
    requests: [
      { employeeId: ioana, role: 'witness', victimId: null },
      { employeeId: florin, role: 'witness', victimId: null },
    ],
  });
  expect(response.status).toBe(201);
  const body = requestWorkAccidentStatementsResponseSchema.parse(await response.json());
  expect(body.unreached).toEqual([statementId]);
  expect(sendStatementRequest).toHaveBeenCalledWith({
    to: 'ioana.patrascu@example.test',
    organizationName: 'Siguranța Muncii Consult',
    portalUrl: 'https://portal.ssmusor.test',
  });
  const [notified] = callsTo(statements, 'PATCH');
  expect(notified!.url.searchParams.get('id')).toBe(`eq.${newStatementId}`);
  expect(notified!.body).toEqual({ notified_at: now, notified_channel: 'email' });
});

it.each([false, true])(
  'reports a trial SMS refusal with an open invitation: %s',
  async (invited) => {
    const phone = '+40721000002';
    const worker = { ...employee(florin), phone };
    let saved: unknown[] = [];
    upstream(() => saved, {
      '/rest/v1/employees': () => [worker],
      '/rest/v1/participant_invitations': (call) =>
        invited && selects(call, 'channel') ? [{ channel: 'sms', address: phone }] : [],
      '/rest/v1/subscriptions': () => [plainTrial(organizationId)],
      [`POST ${statements}`]: () => {
        saved = [
          statement({
            employee_id: florin,
            employees: worker,
            state: 'requested',
            notified_at: null,
            notified_channel: null,
          }),
        ];
        return [{ id: statementId, employee_id: florin }];
      },
    });
    const response = await request(base, 'POST', {
      requests: [{ employeeId: florin, role: 'witness', victimId: null }],
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      unreached: [statementId],
      smsTrialRefused: [statementId],
    });
    const resend = await request(`${base}/${statementId}/resend`, 'POST');
    expect(await reasonOf(resend)).toBe('sms_trial');
    expect(sendStatementSms).not.toHaveBeenCalled();
    expect(callsTo('/rest/v1/rpc/create_participant_invitation')).toEqual([]);
    expect(callsTo(statements, 'PATCH')).toEqual([]);
  }
);

it('refuses a second open request to the same worker', async () => {
  upstream(() => [statement({ state: 'requested', signed_at: null })]);
  const response = await request(base, 'POST', {
    requests: [{ employeeId: ioana, role: 'witness', victimId: null }],
  });
  expect(response.status).toBe(409);
  expect(await reasonOf(response)).toBe('statement_already_requested');
  expect(callsTo(statements, 'POST')).toHaveLength(0);
});

it('voids with the reason and creates its replacement in the same write', async () => {
  upstream(() => [statement()], {
    '/rest/v1/rpc/void_work_accident_statement': () => newStatementId,
    [`PATCH ${statements}`]: () => [],
  });
  const response = await request(`${base}/${statementId}/void`, 'POST', {
    reason: 'Declarația descrie alt eveniment.',
    requestAgain: true,
  });
  expect(response.status).toBe(200);
  expect(callsTo('/rest/v1/rpc/void_work_accident_statement', 'POST')[0]!.body).toEqual({
    p_case_id: caseId,
    p_client_id: clientId,
    p_statement_id: statementId,
    p_expected_state: 'signed',
    p_reason: 'Declarația descrie alt eveniment.',
    p_request_again: true,
  });
  expect(callsTo(statements, 'POST')).toHaveLength(0);
});

it('refuses an electronic replacement for a withdrawn worker before voiding', async () => {
  upstream(() => [statement()], {
    '/rest/v1/employee_signing_agreements': () => [{ state: 'withdrawn', text_version: 2 }],
  });
  const response = await request(`${base}/${statementId}/void`, 'POST', {
    reason: 'Declarația descrie alt eveniment.',
    requestAgain: true,
  });
  expect(response.status).toBe(409);
  expect(await reasonOf(response)).toBe('agreement_withdrawn');
  expect(callsTo('/rest/v1/rpc/void_work_accident_statement')).toHaveLength(0);
});

it('refuses a stale paper action when the request changed after reading it', async () => {
  upstream(() => [statement({ state: 'requested', signed_at: null, signed_pdf_path: null })], {
    [`PATCH ${statements}`]: () => [],
  });
  const response = await request(`${base}/paper`, 'POST', {
    statementId,
    declarant: null,
    role: null,
    victimId: null,
    statementText: 'Am văzut cum a alunecat.',
    pageCount: 1,
  });
  expect(response.status).toBe(409);
  expect(await reasonOf(response)).toBe('statement_not_awaiting');
});

it('turns a request given on paper into a paper statement with its typed text', async () => {
  upstream(() => [statement({ state: 'requested', signed_at: null, signed_pdf_path: null })], {
    [`PATCH ${statements}`]: () => [{ id: statementId }],
  });
  const response = await request(`${base}/paper`, 'POST', {
    statementId,
    declarant: null,
    role: null,
    victimId: null,
    statementText: 'Am văzut cum a alunecat pe rampă.',
    pageCount: 2,
  });
  expect(response.status).toBe(201);
  expect(callsTo(statements, 'PATCH')[0]!.body).toEqual({
    state: 'on_paper',
    statement_text: 'Am văzut cum a alunecat pe rampă.',
    page_count: 2,
  });
});

it('refuses to change a statement of a closed case', async () => {
  upstream(() => [statement()], {
    '/rest/v1/work_accident_cases': () => [{ ...accident, ending: 'not_work_accident' }],
  });
  const response = await request(`${base}/${statementId}/void`, 'POST', {
    reason: 'Greșit.',
    requestAgain: false,
  });
  expect(response.status).toBe(409);
  expect(callsTo(statements, 'PATCH')).toHaveLength(0);
});

const certificateCase = {
  ...accident,
  start: 'medical_certificate',
  work_accident_victims: [{ id: victimId, employee_id: andrei }],
};
const declarationRequest = (employeeId: string) => ({
  requests: [{ employeeId, role: 'medical_declaration', victimId: null }],
});

it('asks the injured worker for the art. 134 declaration on a certificate case', async () => {
  upstream(() => [], {
    '/rest/v1/work_accident_cases': () => [certificateCase],
    '/rest/v1/client_participants': () => [],
    [`POST ${statements}`]: () => [{ id: newStatementId, employee_id: andrei }],
  });
  const response = await request(base, 'POST', declarationRequest(andrei));
  expect(response.status).toBe(201);
  expect(callsTo(statements, 'POST')[0]!.body).toEqual([
    expect.objectContaining({ employee_id: andrei, role: 'medical_declaration', victim_id: null }),
  ]);
});

it.each([
  [
    'a case that did not start from a certificate',
    accident,
    andrei,
    'statement_declaration_refused',
  ],
  [
    'a worker who is not the injured one',
    certificateCase,
    ioana,
    'statement_declaration_requires_injured_worker',
  ],
  [
    'a case that already holds a live declaration',
    {
      ...certificateCase,
      work_accident_statements: [{ role: 'medical_declaration', state: 'on_paper' }],
    },
    andrei,
    'statement_declaration_refused',
  ],
])('refuses a declaration on %s', async (_, accidentCase, employeeId, reason) => {
  upstream(() => [], { '/rest/v1/work_accident_cases': () => [accidentCase] });
  const response = await request(base, 'POST', declarationRequest(employeeId));
  expect(response.status).toBe(409);
  expect(await reasonOf(response)).toBe(reason);
  expect(callsTo(statements, 'POST')).toHaveLength(0);
});

it('keeps a declaration given on paper with no typed text or page count', async () => {
  upstream(() => [], {
    '/rest/v1/work_accident_cases': () => [certificateCase],
    [`POST ${statements}`]: () => [],
  });
  const response = await request(`${base}/paper`, 'POST', {
    statementId: null,
    declarant: { type: 'employee', employeeId: andrei },
    role: 'medical_declaration',
    victimId: null,
    statementText: null,
    pageCount: null,
  });
  expect(response.status).toBe(201);
  expect(callsTo(statements, 'POST')[0]!.body).toMatchObject({
    employee_id: andrei,
    role: 'medical_declaration',
    state: 'on_paper',
    statement_text: null,
    page_count: null,
  });
});

it('still asks a paper statement for its typed text', async () => {
  upstream(() => []);
  const response = await request(`${base}/paper`, 'POST', {
    statementId: null,
    declarant: { type: 'employee', employeeId: ioana },
    role: 'witness',
    victimId: null,
    statementText: null,
    pageCount: null,
  });
  expect(response.status).toBe(400);
  expect(callsTo(statements, 'POST')).toHaveLength(0);
});
