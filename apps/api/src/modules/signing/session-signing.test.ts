import { readFileSync } from 'node:fs';

import {
  type MailService,
  signingSessionResponseSchema,
  signSessionResponseSchema,
  type SmsService,
} from '@ssm-usor/contracts';
import { templatesUrl } from '@ssm-usor/document-engine/template-store';
import type { Context } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { sha256 } from '../../lib/hash';
import { apiRequest } from '../../test/request';
import {
  callsTo,
  stubFetch,
  testOrganizationId as organizationId,
  testUser as user,
  type UpstreamCall,
  type UpstreamRoute,
} from '../../test/upstream';
import { applyItmReportSignature } from '../itm-reports/signing';
import { applySignature, placeRecord } from '../signed-sheets/signed-sheets';
import { applyTestSheetSignature } from '../test-sheets/test-sheets';
import { signStatement, statementDigest } from '../work-accidents/statement-signing';
import { agreementDigest } from './agreement-signing';
import { addressHint, clientIpOf } from './session-signing';
import { clientId, env, mockUpstream } from './upstream.fixture';

const sheetFiles = {
  readTemplate: vi.fn<(path: string) => Promise<Uint8Array>>(),
  readDocument: vi.fn<(path: string) => Promise<Uint8Array>>(),
  writeDocument: vi.fn<(path: string, bytes: Uint8Array) => Promise<void>>(),
  removeDocument: vi.fn<(path: string) => Promise<void>>(),
};
const sheetPdf = { convertForm: vi.fn<(docx: Uint8Array) => Promise<Uint8Array>>() };
const sheetSigner = {
  prepareSheet: vi.fn<(pdf: ArrayBuffer, fields: string[]) => Promise<ArrayBuffer>>(),
  fillFields: vi.fn<(pdf: ArrayBuffer, values: Record<string, string>) => Promise<ArrayBuffer>>(
    async (pdf) => pdf
  ),
  beginSignature:
    vi.fn<
      (
        pdf: ArrayBuffer,
        options: Record<string, unknown>
      ) => Promise<{ prepared: ArrayBuffer; toSign: ArrayBuffer; sessionToken: string }>
    >(),
  finishSignature: vi.fn<(...args: unknown[]) => Promise<ArrayBuffer>>(),
};

vi.mock('../../lib/pdf-signing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/pdf-signing')>()),
  pdfSigningServices: () => ({
    files: sheetFiles,
    pdf: sheetPdf,
    signer: sheetSigner,
    now: () => new Date(),
  }),
}));

vi.mock('../signed-sheets/signed-sheets', () => ({
  signedSheetContext: () => ({ ctx: 'signed sheets' }),
  placeRecord: vi.fn(),
  applySignature: vi.fn(),
}));

vi.mock('../test-sheets/test-sheets', () => ({
  testSheetDeps: () => ({ deps: 'test sheets' }),
  applyTestSheetSignature: vi.fn(),
}));

vi.mock('../itm-reports/signing', () => ({ applyItmReportSignature: vi.fn() }));

vi.mock(import('../work-accidents/statement-signing'), async (original) => ({
  ...(await original()),
  statementDigest: vi.fn(),
  signStatement: vi.fn(),
}));

vi.mock('../../lib/signed-attributes', () => ({ checkToSign: vi.fn(async () => undefined) }));

const identityFor = vi.fn(async (_accountId: string, name: string) => ({
  certificatePem: `CERT ${name}`,
  certificateSerial: '0a1b',
}));
const signWithIdentity = vi.fn(async () => new ArrayBuffer(64));

vi.mock('./identities', () => ({
  createSigningIdentities: async () => ({ chainPem: ['CA'], identityFor, signWithIdentity }),
}));

const sessionId = '5e5e5e5e-0000-4000-8000-000000000001';
const participantId = '88888888-0000-4000-8000-000000000001';
const employeeId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const recordA = 'e0000000-0000-4000-8000-000000000001';
const recordB = 'e0000000-0000-4000-8000-000000000002';
const requestA = 'f0000000-0000-4000-8000-000000000001';
const requestB = 'f0000000-0000-4000-8000-000000000002';
const requestC = 'f0000000-0000-4000-8000-000000000003';
const testSheetId = '75757575-0000-4000-8000-000000000001';

const sendSigningCodeEmail = vi.fn<MailService['sendSigningCode']>();
const sendSigningCodeSms = vi.fn<SmsService['sendSigningCode']>();
const signingEnv = {
  ...env,
  GOTENBERG_URL: 'http://gotenberg.test',
  SIGNER_URL: 'http://signer.test',
  MAIL: { sendSigningCode: sendSigningCodeEmail } as unknown as MailService,
  SMS: { sendSigningCode: sendSigningCodeSms } as unknown as SmsService,
} as ApiEnv['Bindings'];

const send = (path: string, body: unknown, bindings: ApiEnv['Bindings'] = signingEnv) =>
  apiRequest(
    path,
    {
      method: 'POST',
      body,
      headers: { 'User-Agent': 'Firefox', 'CF-Connecting-IP': '203.0.113.7' },
    },
    bindings
  );

const participation = (kind: string, employee: string | null) => ({
  participant_id: participantId,
  organization_id: organizationId,
  organization_name: 'Protect SSM',
  client_id: clientId,
  client_name: 'Fabrica Sigma SRL',
  kind,
  employee_id: employee,
  full_name: kind === 'employee' ? 'Popescu Ion' : 'Elena Radu',
  notice_version: '2026-10-17',
  language: null,
});

const portal = (kind: string) => ({
  '/rest/v1/rpc/accept_participant_invitations': () => 0,
  '/rest/v1/rpc/current_participations': () => [
    participation(kind, kind === 'employee' ? employeeId : null),
  ],
});

async function hashOf(code: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${sessionId}:${code}`)
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: sessionId,
    account_id: user.id,
    place: 'app',
    participant_id: null,
    channel: 'email',
    address: 'ana@example.ro',
    code_hash: await hashOf('123456'),
    code_sent_at: new Date(Date.now() - 60_000).toISOString(),
    expires_at: new Date(Date.now() + 9 * 60_000).toISOString(),
    attempts: 0,
    verified_at: null,
    client_ip: null,
    user_agent: 'Firefox',
    ...overrides,
  };
}

/** The session store as PostgREST answers it: the row, the attempt and the verification. */
function sessions(row: Record<string, unknown> | null) {
  return ({ method, body }: UpstreamCall) => {
    if (method === 'GET') return row ? [row] : [];
    if (method === 'PATCH') {
      const change = body as Record<string, unknown>;
      if ('attempts' in change) return [{ id: sessionId }];
      return [{ ...row, ...change }];
    }
    return [];
  };
}

/** The database function that inserts a session unless a code went out in the last minute. */
const createSessionRpc =
  (retryAfterSeconds = 0) =>
  () =>
    retryAfterSeconds > 0
      ? { retry_after_seconds: retryAfterSeconds, code_sent_at: null, expires_at: null }
      : {
          retry_after_seconds: 0,
          code_sent_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 600_000).toISOString(),
        };

const memberAccount = () => ({ ...user, email: 'Ana@Example.ro' });

stubFetch();

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  sendSigningCodeEmail.mockReset().mockResolvedValue({ id: 'm1' });
  sendSigningCodeSms.mockReset().mockResolvedValue({ id: 's1' });
  identityFor.mockClear();
  signWithIdentity.mockClear();
  vi.mocked(placeRecord)
    .mockReset()
    .mockResolvedValue({} as never);
  vi.mocked(applyItmReportSignature)
    .mockReset()
    .mockImplementation(async (_deps, id, _slot, _signer, _sign, finalize) => {
      const result = {
        digestBefore: 'ee',
        digestAfter: 'ff',
        version: 3,
        signedAt: new Date('2027-01-09T10:00:00Z'),
      };
      await finalize({
        ...result,
        sizeBytes: 12345,
        documentId: id,
        version: result.version - 1,
        path: 'signed.pdf',
      });
      return result;
    });
  vi.mocked(applyTestSheetSignature)
    .mockReset()
    .mockImplementation(async (_deps, id, _slot, _signer, _sign, finalize) => {
      const result = {
        digestBefore: 'cc',
        digestAfter: 'dd',
        version: 2,
        signedAt: new Date('2026-10-21T09:30:00Z'),
      };
      await finalize({
        ...result,
        sizeBytes: 12345,
        documentId: id,
        version: result.version - 1,
        path: 'signed.pdf',
      });
      return result;
    });
  vi.mocked(applySignature)
    .mockReset()
    .mockImplementation(async (_deps, id, _slot, _signer, _sign, finalize) => {
      const result = {
        digestBefore: 'aa',
        digestAfter: 'bb',
        sheetId: 's1',
        version: 3,
        signedAt: new Date('2026-10-18T09:30:00Z'),
      };
      await finalize({
        ...result,
        sizeBytes: 12345,
        documentId: result.sheetId,
        rowId: 'row1',
        notedRows: [],
        version: result.version - 1,
        path: `${id}.pdf`,
      });
      return result;
    });
  for (const mock of [
    ...Object.values(sheetFiles),
    ...Object.values(sheetPdf),
    ...Object.values(sheetSigner),
  ]) {
    mock.mockReset();
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('addressHint', () => {
  it('keeps the first letter and the domain of an email, and the network and the last two digits of a phone', () => {
    expect(addressHint('email', 'ion.popescu@example.ro')).toBe('i***@example.ro');
    expect(addressHint('sms', '+40722000112')).toBe('+40 7** *** *12');
    expect(addressHint('sms', '+4915112345678')).toBe('+49 *********78');
  });
});

describe('clientIpOf', () => {
  const of = (header: string | undefined) =>
    clientIpOf({ req: { header: () => header } } as unknown as Context<ApiEnv>);

  it('keeps an IPv4 or IPv6 address and drops anything else', () => {
    expect(of('203.0.113.7')).toBe('203.0.113.7');
    expect(of('2001:db8::1')).toBe('2001:db8::1');
    expect(of('203.0.113.7, 10.0.0.1')).toBeNull();
    expect(of('999.1.1.1')).toBeNull();
    expect(of('not an address')).toBeNull();
    expect(of(undefined)).toBeNull();
  });
});

describe('POST /me/signing-sessions', () => {
  function memberUpstream(overrides: Record<string, UpstreamRoute> = {}) {
    mockUpstream({
      '/rest/v1/signature_requests': () => [
        { id: requestA, slot: 'trainer' },
        { id: requestB, slot: 'verifier' },
      ],
      [`/auth/v1/admin/users/${user.id}`]: memberAccount,
      '/rest/v1/rpc/create_signing_session': createSessionRpc(),
      '/rest/v1/signing_sessions': sessions(null),
      '/rest/v1/signing_session_items': () => [],
      ...overrides,
    });
  }

  it("sends one code to the member's email for the requests listed, which the session keeps in order", async () => {
    memberUpstream();

    const response = await send('/me/signing-sessions', { requestIds: [requestB, requestA] });

    expect(response.status).toBe(201);
    const body = signingSessionResponseSchema.parse(await response.json());
    expect(body).toMatchObject({
      channel: 'email',
      addressHint: 'a***@example.ro',
      items: [
        { kind: 'request', requestId: requestB },
        { kind: 'request', requestId: requestA },
      ],
    });
    const [lookup] = callsTo('/rest/v1/signature_requests');
    expect(lookup!.secret).toBe(false);
    expect(lookup!.url.searchParams.get('signer_account_id')).toBe(`eq.${user.id}`);
    expect(lookup!.url.searchParams.get('state')).toBe('eq.pending');
    expect(lookup!.url.searchParams.get('organization_id')).toBe(`eq.${organizationId}`);
    expect(lookup!.url.searchParams.get('slot')).toBe('neq.trainee');
    const [session] = callsTo('/rest/v1/rpc/create_signing_session', 'POST');
    expect(session!.secret).toBe(true);
    expect(session!.body).toMatchObject({
      p_id: body.sessionId,
      p_account_id: user.id,
      p_place: 'app',
      p_channel: 'email',
      p_address: 'ana@example.ro',
      p_client_ip: '203.0.113.7',
      p_user_agent: 'Firefox',
      p_interval_seconds: 60,
      p_valid_minutes: 10,
    });
    expect(session!.body).not.toHaveProperty('p_participant_id');
    const [items] = callsTo('/rest/v1/signing_session_items', 'POST');
    expect(items!.secret).toBe(true);
    expect(items!.body).toEqual([
      {
        session_id: body.sessionId,
        position: 0,
        request_id: requestB,
        agreement_employee_id: null,
        agreement_party: null,
        agreement_digest: null,
        statement_id: null,
        statement_party: null,
        statement_digest: null,
      },
      {
        session_id: body.sessionId,
        position: 1,
        request_id: requestA,
        agreement_employee_id: null,
        agreement_party: null,
        agreement_digest: null,
        statement_id: null,
        statement_party: null,
        statement_digest: null,
      },
    ]);
    expect(sendSigningCodeEmail).toHaveBeenCalledWith({
      to: 'ana@example.ro',
      code: expect.stringMatching(/^\d{6}$/),
      expiresInMinutes: 10,
    });
  });

  it('answers 404 for a request that is not pending or not addressed to the member, sending nothing', async () => {
    memberUpstream({ '/rest/v1/signature_requests': () => [{ id: requestA, slot: 'trainer' }] });

    const response = await send('/me/signing-sessions', { requestIds: [requestA, requestB] });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      reason: 'signing_item_not_found',
      issues: [{ path: 'requestIds.1' }],
    });
    expect(callsTo('/rest/v1/rpc/create_signing_session', 'POST')).toHaveLength(0);
    expect(sendSigningCodeEmail).not.toHaveBeenCalled();
  });

  it("refuses a trainee's request, or one of another organization the account also signs for", async () => {
    memberUpstream({ '/rest/v1/signature_requests': () => [] });

    expect((await send('/me/signing-sessions', { requestIds: [requestA] })).status).toBe(404);
  });

  it('refuses more than thirty items in one session', async () => {
    memberUpstream();
    const many = Array.from(
      { length: 31 },
      (_, index) => `f0000000-0000-4000-8000-${String(index).padStart(12, '0')}`
    );

    const response = await send('/me/signing-sessions', { requestIds: many });

    expect(response.status).toBe(400);
  });

  it('refuses an agreement, which is signed in the portal', async () => {
    memberUpstream();

    const response = await send('/me/signing-sessions', {
      requestIds: [],
      agreementEmployeeIds: [employeeId],
    });

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ reason: 'agreement_signed_in_portal' });
  });

  it('refuses an empty session', async () => {
    memberUpstream();

    expect((await send('/me/signing-sessions', { requestIds: [] })).status).toBe(400);
  });

  it('answers 409 with the seconds to wait when a code went out in the last minute', async () => {
    memberUpstream({ '/rest/v1/rpc/create_signing_session': createSessionRpc(40) });

    const response = await send('/me/signing-sessions', { requestIds: [requestA] });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      reason: 'code_rate_limited',
      retryAfterSeconds: 40,
    });
    expect(sendSigningCodeEmail).not.toHaveBeenCalled();
  });

  it('answers 503 and keeps nothing when the code cannot be sent', async () => {
    memberUpstream();
    sendSigningCodeEmail.mockRejectedValue(new Error('Resend refused'));

    const response = await send('/me/signing-sessions', { requestIds: [requestA] });

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ reason: 'signing_code_not_sent' });
    expect(callsTo('/rest/v1/signing_sessions', 'DELETE')).toHaveLength(1);
  });

  it('sends no code when the items cannot be kept', async () => {
    memberUpstream({
      'POST /rest/v1/signing_session_items': () =>
        Response.json({ code: '57014', message: 'timeout' }, { status: 500 }),
    });

    const response = await send('/me/signing-sessions', { requestIds: [requestA] });

    expect(response.status).toBe(503);
    expect(sendSigningCodeEmail).not.toHaveBeenCalled();
    expect(callsTo('/rest/v1/signing_sessions', 'DELETE')).toHaveLength(1);
  });
});

const agreementRow = (overrides: Record<string, unknown> = {}) => ({
  employee_id: employeeId,
  organization_id: organizationId,
  state: 'generated',
  storage_path: null,
  employee_signed_at: null,
  employer_signed_at: null,
  clients: { archived_at: null },
  ...overrides,
});

/** What drawing the agreement up reads: the employee, the client, the provider and the template. */
const agreementSources = (client: Record<string, unknown> = {}): Record<string, UpstreamRoute> => ({
  '/rest/v1/employees': () => [
    {
      last_name: 'Popescu',
      first_name: 'Ion',
      employee_number: null,
      job_title: 'Sudor',
      contract_number: null,
      hired_at: '2024-03-01',
      birth_date: null,
      birth_place: null,
      home_address: null,
      email: null,
      phone: '+40722000101',
    },
  ],
  '/rest/v1/clients': () => [
    {
      organization_id: organizationId,
      legal_name: 'Fabrica Sigma SRL',
      cui: 'RO123456',
      county_code: 'TM',
      locality: 'Timișoara',
      address_line: 'Str. Fabricii 3',
      legal_representative_name: 'Maria IONESCU',
      legal_representative_role: 'Administrator',
      ...client,
    },
  ],
  '/rest/v1/organizations': () => [{ name: 'Protect', legal_name: 'Protect SSM Consult SRL' }],
  '/rest/v1/document_templates': () => [
    {
      type_key: 'signing_agreement',
      title: 'Act adițional',
      document_template_versions: [
        { id: 'v1', version: 1, storage_path: 'built-in/signing_agreement/v1.docx' },
      ],
    },
  ],
});

const readAgreementTemplate = () =>
  sheetFiles.readTemplate.mockResolvedValue(
    new Uint8Array(readFileSync(new URL('act_aditional_semnare_electronica.docx', templatesUrl)))
  );

const employeeDigest = () =>
  agreementDigest({ env: signingEnv, get: () => undefined } as unknown as Context<ApiEnv>, {
    clientId,
    employeeId,
    party: 'employee',
    storagePath: null,
  });

const participantRow = (kind: string) => ({
  user_id: user.id,
  kind,
  employee_id: kind === 'employee' ? employeeId : null,
  full_name: kind === 'employee' ? null : 'Elena Radu',
  employees:
    kind === 'employee'
      ? {
          last_name: 'Popescu',
          first_name: 'Ion',
          job_title: 'Sudor',
          email: null,
          phone: '+40722000101',
        }
      : null,
  participant_invitations: [
    kind === 'employee'
      ? { channel: 'sms', address: '+40722000101', accepted_at: '2026-10-01T00:00:00Z' }
      : { channel: 'email', address: 'elena@fabrica.ro', accepted_at: '2026-10-01T00:00:00Z' },
  ],
});

describe('POST /portal/participants/{participantId}/signing-sessions', () => {
  const path = `/portal/participants/${participantId}/signing-sessions`;

  function participantUpstream(kind: string, overrides: Record<string, UpstreamRoute> = {}) {
    mockUpstream({
      ...portal(kind),
      ...agreementSources(),
      '/rest/v1/signature_requests': () => [{ id: requestA, slot: 'trainee' }],
      '/rest/v1/employee_signing_agreements': () => [agreementRow()],
      '/rest/v1/client_participants': () => [participantRow(kind)],
      '/rest/v1/rpc/create_signing_session': createSessionRpc(),
      '/rest/v1/signing_sessions': sessions(null),
      '/rest/v1/signing_session_items': () => [],
      ...overrides,
    });
    readAgreementTemplate();
  }

  it("puts the employee's own agreement first and texts the code to an employee without email", async () => {
    participantUpstream('employee');

    const response = await send(path, {
      requestIds: [requestA],
      agreementEmployeeIds: [employeeId],
    });

    expect(response.status).toBe(201);
    const body = signingSessionResponseSchema.parse(await response.json());
    expect(body).toMatchObject({
      channel: 'sms',
      addressHint: '+40 7** *** *01',
      items: [
        { kind: 'agreement', employeeId, party: 'employee' },
        { kind: 'request', requestId: requestA },
      ],
    });
    const [lookup] = callsTo('/rest/v1/signature_requests');
    expect(lookup!.url.searchParams.get('client_id')).toBe(`eq.${clientId}`);
    const [contact] = callsTo('/rest/v1/client_participants');
    expect(contact!.secret).toBe(true);
    expect(sendSigningCodeSms).toHaveBeenCalledWith({
      to: '+40722000101',
      code: expect.stringMatching(/^\d{6}$/),
      expiresInMinutes: 10,
    });
    const [items] = callsTo('/rest/v1/signing_session_items', 'POST');
    expect((items!.body as unknown[])[0]).toMatchObject({
      agreement_employee_id: employeeId,
      agreement_party: 'employee',
      agreement_digest: await employeeDigest(),
      request_id: null,
    });
    const [session] = callsTo('/rest/v1/rpc/create_signing_session', 'POST');
    expect(session!.body).toMatchObject({ p_place: 'portal', p_participant_id: participantId });
  });

  it('counts the texted code against the organization of the participation', async () => {
    participantUpstream('employee');

    await send(path, { requestIds: [requestA], agreementEmployeeIds: [] });

    const [claim] = callsTo('/rest/v1/rpc/claim_sms_send', 'POST');
    expect(claim!.body).toMatchObject({
      p_organization_id: organizationId,
      p_kind: 'signing_code',
    });
    expect(claim!.secret).toBe(true);
    expect(callsTo('/rest/v1/sms_sends', 'PATCH')).toHaveLength(1);
  });

  it("emails the owner when the texted code takes the month to 80 % of the plan's codes", async () => {
    const ownerId = '0a0a0a0a-0000-4000-8000-000000000001';
    const sendSmsUsageNotice = vi.fn<MailService['sendSmsUsageNotice']>(async () => ({
      id: 'msg_1',
    }));
    participantUpstream('employee', {
      'GET /rest/v1/subscriptions': () => [
        {
          organization_id: organizationId,
          plan: 'start',
          status: 'active',
          created_at: '2026-01-14T08:00:00.000Z',
          trial_ends_at: null,
          stripe_subscription_id: 'sub_1',
          stripe_customer_id: 'cus_1',
          tester_allowances: false,
          first_paid_at: '2026-01-14T08:00:00.000Z',
          billing_anchor_at: '2026-01-14T08:00:00.000Z',
          current_period_end: null,
          employee_step: 250,
        },
      ],
      '/rest/v1/rpc/sms_period_usage': () => ({ used: 40, overage: 0, granted: 0 }),
      '/rest/v1/usage_extras': () => null,
      'POST /rest/v1/usage_notices': () => new Response(null, { status: 201 }),
      '/rest/v1/organization_members': () => ({ user_id: ownerId }),
      [`/auth/v1/admin/users/${ownerId}`]: () => ({ id: ownerId, email: 'olga@protect.example' }),
      '/rest/v1/organizations': () => ({ name: 'Protect SSM' }),
    });

    const response = await send(
      path,
      { requestIds: [requestA], agreementEmployeeIds: [] },
      {
        ...signingEnv,
        MAIL: {
          sendSigningCode: sendSigningCodeEmail,
          sendSmsUsageNotice,
        } as unknown as MailService,
      }
    );

    expect(response.status).toBe(201);
    await vi.waitFor(() => expect(sendSmsUsageNotice).toHaveBeenCalledOnce());
    expect(sendSmsUsageNotice).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'olga@protect.example',
        kind: 'sms_80',
        organizationName: 'Protect SSM',
        planName: 'Start',
        billed: false,
        used: 40,
        included: 50,
        subscriptionUrl: `${signingEnv.APP_ORIGIN}/organizatie/abonament`,
      })
    );
    const [notice] = callsTo('/rest/v1/usage_notices', 'POST');
    expect(notice!.body).toMatchObject({ organization_id: organizationId, kind: 'sms_80' });
    expect(notice!.secret).toBe(true);
  });

  it.each(['sms_allowance_reached'])(
    'answers 409 with %s when no code may be texted to a signer without email, and keeps no session',
    async (refusal) => {
      participantUpstream('employee', {
        'POST /rest/v1/rpc/claim_sms_send': () => ({ id: null, refusal, overage: false }),
        'DELETE /rest/v1/signing_sessions': () => new Response(null, { status: 204 }),
      });

      const response = await send(path, { requestIds: [requestA], agreementEmployeeIds: [] });

      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        reason: refusal,
        resumesAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      });
      expect(sendSigningCodeSms).not.toHaveBeenCalled();
      expect(callsTo('/rest/v1/signing_sessions', 'DELETE')).toHaveLength(1);
    }
  );

  it('refuses an agreement of a client without a legal representative, sending nothing', async () => {
    participantUpstream('employee', agreementSources({ legal_representative_name: null }));

    const response = await send(path, { requestIds: [], agreementEmployeeIds: [employeeId] });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      reason: 'missing_document_data',
      missing: ['client.representativeName'],
    });
    expect(sendSigningCodeSms).not.toHaveBeenCalled();
  });

  it('decides the party per agreement for an administrator who is also the employee', async () => {
    participantUpstream('client_administrator', {
      '/rest/v1/rpc/current_participations': () => [
        participation('client_administrator', employeeId),
      ],
    });

    const own = await send(path, { requestIds: [], agreementEmployeeIds: [employeeId] });

    expect(own.status).toBe(201);
    expect(signingSessionResponseSchema.parse(await own.json()).items).toEqual([
      { kind: 'agreement', employeeId, party: 'employee' },
    ]);
  });

  it('offers the employee their agreement before any member records it', async () => {
    participantUpstream('employee', { '/rest/v1/employee_signing_agreements': () => [] });

    const response = await send(path, { requestIds: [], agreementEmployeeIds: [employeeId] });

    expect(response.status).toBe(201);
    expect(signingSessionResponseSchema.parse(await response.json()).items).toEqual([
      { kind: 'agreement', employeeId, party: 'employee' },
    ]);
  });

  it("refuses an employee another employee's agreement, or their own once they signed it", async () => {
    participantUpstream('employee');
    const other = '7c9e6679-7425-40de-944b-e07fc1f90ae8';
    const response = await send(path, { requestIds: [], agreementEmployeeIds: [other] });
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      reason: 'signing_item_not_found',
      issues: [{ path: 'agreementEmployeeIds.0' }],
    });

    participantUpstream('employee', {
      '/rest/v1/employee_signing_agreements': () => [
        agreementRow({ employee_signed_at: '2026-10-18T08:00:00Z', storage_path: 'v1.pdf' }),
      ],
    });
    expect((await send(path, { requestIds: [], agreementEmployeeIds: [employeeId] })).status).toBe(
      404
    );
  });

  it('lets the administrator sign for the employer only once the employee has signed', async () => {
    participantUpstream('client_administrator');
    expect((await send(path, { requestIds: [], agreementEmployeeIds: [employeeId] })).status).toBe(
      404
    );

    participantUpstream('client_administrator', {
      '/rest/v1/employee_signing_agreements': () => [
        agreementRow({ employee_signed_at: '2026-10-18T08:00:00Z', storage_path: 'v1.pdf' }),
      ],
    });
    const stored = new TextEncoder().encode('%PDF employee signed');
    sheetFiles.readDocument.mockResolvedValue(stored);
    const response = await send(path, { requestIds: [], agreementEmployeeIds: [employeeId] });
    expect(response.status).toBe(201);
    expect(signingSessionResponseSchema.parse(await response.json())).toMatchObject({
      channel: 'email',
      addressHint: 'e***@fabrica.ro',
      items: [{ kind: 'agreement', employeeId, party: 'employer' }],
    });
    expect(sheetFiles.readDocument).toHaveBeenCalledWith('v1.pdf');
    const [items] = callsTo('/rest/v1/signing_session_items', 'POST');
    expect((items!.body as { agreement_digest: string }[])[0]!.agreement_digest).toBe(
      await sha256Hex(stored)
    );
  });

  it('answers 409 when there is nowhere to send the code', async () => {
    participantUpstream('employee', { '/rest/v1/client_participants': () => [] });

    const response = await send(path, { requestIds: [requestA] });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ reason: 'signer_has_no_address' });
    expect(callsTo('/rest/v1/rpc/create_signing_session', 'POST')).toHaveLength(0);
  });
});

async function sha256Hex(bytes: Uint8Array) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))),
    (byte) => byte.toString(16).padStart(2, '0')
  ).join('');
}

const requestRow = (id: string, record: string, overrides: Record<string, unknown> = {}) => ({
  id,
  organization_id: organizationId,
  client_id: clientId,
  training_record_id: record,
  slot: 'trainer',
  state: 'pending',
  signer_account_id: user.id,
  ...overrides,
});

const recordRow = {
  employee_id: employeeId,
  occupation: 'Sudor',
  admitted_by_name: 'Vasile ȘEF',
  admitted_by_job_title: 'Șef atelier',
  employees: { last_name: 'Popescu', first_name: 'Ion' },
  trainings: {
    trainer_name: 'Ana SPECIALIST',
    trainer_job_title: 'Inspector SSM',
    verifier_name: null,
    verifier_job_title: null,
  },
  clients: { archived_at: null },
};

describe('POST /me/signing-sessions/{sessionId}/sign', () => {
  const path = `/me/signing-sessions/${sessionId}/sign`;

  async function signUpstream(overrides: Record<string, UpstreamRoute> = {}) {
    const row = await sessionRow();
    mockUpstream({
      '/rest/v1/signing_sessions': sessions(row),
      '/rest/v1/signing_session_items': () => [
        { request_id: requestA, agreement_employee_id: null, agreement_party: null },
        { request_id: requestB, agreement_employee_id: null, agreement_party: null },
      ],
      'GET /rest/v1/signature_requests': ({ url }) =>
        url.searchParams.get('id') === `eq.${requestA}`
          ? [requestRow(requestA, recordA)]
          : [requestRow(requestB, recordB)],
      '/rest/v1/profiles': () => [{ full_name: 'Ana Specialist' }],
      '/rest/v1/training_records': () => [recordRow],
      '/rest/v1/rpc/finalize_signature': () => ({ committed: true, backup_version_id: null }),
      'DELETE /storage/v1/object/documents': () => [],
      '/rest/v1/employee_signing_agreements': () => [
        { employee_id: employeeId, state: 'generated' },
      ],
      ...overrides,
    });
  }

  it('signs every item, places the record and writes the evidence, which signs the request in the database', async () => {
    await signUpstream();

    const response = await send(path, { code: '123456' });

    expect(response.status).toBe(200);
    expect(signSessionResponseSchema.parse(await response.json())).toEqual({
      signed: [
        { requestId: requestA, agreementState: 'generated' },
        { requestId: requestB, agreementState: 'generated' },
      ],
      failed: [],
      agreements: [],
      statements: [],
    });
    expect(identityFor).toHaveBeenCalledWith(user.id, 'Ana Specialist');
    expect(vi.mocked(placeRecord).mock.calls.map(([, id]) => id)).toEqual([recordA, recordB]);
    const [, recordId, slot, signer] = vi.mocked(applySignature).mock.calls[0]!;
    expect([recordId, slot, signer]).toEqual([
      recordA,
      'trainer',
      {
        certificatePem: 'CERT Ana Specialist',
        chainPem: ['CA'],
        name: 'Ana SPECIALIST',
        jobTitle: 'Inspector SSM',
      },
    ]);
    const [evidence] = callsTo('/rest/v1/rpc/finalize_signature', 'POST');
    expect(evidence!.secret).toBe(true);
    expect(evidence!.body).toMatchObject({
      p_request_id: requestA,
      p_document_id: 's1',
      p_size_bytes: 12345,
      p_path: `${recordA}.pdf`,
      p_version: 2,
      p_row_id: 'row1',
      p_noted_rows: [],
      p_evidence: {
        slot: 'trainer',
        signer_account_id: user.id,
        signer_name: 'Ana SPECIALIST',
        signer_job_title: 'Inspector SSM',
        channel: 'email',
        address: 'ana@example.ro',
        code_sent_at: expect.any(String),
        code_verified_at: expect.any(String),
        signed_at: '2026-10-18T09:30:00.000Z',
        digest_before: 'aa',
        digest_after: 'bb',
        certificate_serial: '0a1b',
        client_ip: '203.0.113.7',
        user_agent: 'Firefox',
        signing_session_id: sessionId,
      },
    });
    expect(callsTo('/rest/v1/signature_requests', 'PATCH')).toHaveLength(0);
  });

  it("signs a record's slot and a test sheet's examiner in one session, each with its own evidence", async () => {
    await signUpstream({
      '/rest/v1/signing_session_items': () => [
        { request_id: requestA, agreement_employee_id: null, agreement_party: null },
        { request_id: requestC, agreement_employee_id: null, agreement_party: null },
      ],
      'GET /rest/v1/signature_requests': ({ url }) =>
        url.searchParams.get('id') === `eq.${requestA}`
          ? [requestRow(requestA, recordA)]
          : [
              requestRow(requestC, null as unknown as string, {
                test_sheet_id: testSheetId,
                slot: 'examiner',
              }),
            ],
      '/rest/v1/test_sheets': () => [
        {
          employee_id: employeeId,
          employees: {
            last_name: 'Popescu',
            first_name: 'Ion',
            job_title: 'Sudor',
            job_positions: { name: 'Sudor' },
          },
          test_results: { examiner_name: 'Ana SPECIALIST', examiner_job_title: 'Inspector SSM' },
          clients: { archived_at: null },
        },
      ],
    });

    const response = await send(path, { code: '123456' });

    expect(signSessionResponseSchema.parse(await response.json())).toEqual({
      signed: [
        { requestId: requestA, agreementState: 'generated' },
        { requestId: requestC, agreementState: 'generated' },
      ],
      failed: [],
      agreements: [],
      statements: [],
    });
    expect(vi.mocked(placeRecord).mock.calls.map(([, id]) => id)).toEqual([recordA]);
    expect(vi.mocked(applyTestSheetSignature).mock.calls[0]!.slice(0, 4)).toEqual([
      { deps: 'test sheets' },
      testSheetId,
      'examiner',
      { certificatePem: 'CERT Ana Specialist', chainPem: ['CA'], name: 'Ana SPECIALIST' },
    ]);
    const [record, sheet] = callsTo('/rest/v1/rpc/finalize_signature', 'POST');
    expect(record!.body).toMatchObject({ p_request_id: requestA, p_evidence: { slot: 'trainer' } });
    expect(sheet!.secret).toBe(true);
    expect(sheet!.body).toMatchObject({
      p_request_id: requestC,
      p_document_id: testSheetId,
      p_path: 'signed.pdf',
      p_version: 1,
      p_evidence: {
        slot: 'examiner',
        signer_account_id: user.id,
        signer_name: 'Ana SPECIALIST',
        signer_job_title: 'Inspector SSM',
        channel: 'email',
        address: 'ana@example.ro',
        signed_at: '2026-10-21T09:30:00.000Z',
        digest_before: 'cc',
        digest_after: 'dd',
        certificate_serial: '0a1b',
        signing_session_id: sessionId,
      },
    });
    expect(callsTo('/rest/v1/rpc/finalize_signature', 'POST')).toHaveLength(2);
  });

  it("signs the organization's ITM report as its head of service, with evidence that names no client", async () => {
    const reportSigningId = 'c3333333-3333-4333-8333-333333333333';
    await signUpstream({
      '/rest/v1/signing_session_items': () => [
        { request_id: requestC, agreement_employee_id: null, agreement_party: null },
      ],
      'GET /rest/v1/signature_requests': () => [
        requestRow(requestC, null as unknown as string, {
          client_id: null,
          itm_report_signing_id: reportSigningId,
          slot: 'head_of_service',
        }),
      ],
    });

    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );

    expect(body.signed).toEqual([{ requestId: requestC, agreementState: null }]);
    const [, signingId, slot, signer] = vi.mocked(applyItmReportSignature).mock.calls[0]!;
    expect([signingId, slot, signer]).toEqual([
      reportSigningId,
      'head_of_service',
      { certificatePem: 'CERT Ana Specialist', chainPem: ['CA'], name: 'Ana Specialist' },
    ]);
    const [evidence] = callsTo('/rest/v1/rpc/finalize_signature', 'POST');
    expect(evidence!.secret).toBe(true);
    expect(evidence!.body).toMatchObject({
      p_request_id: requestC,
      p_document_id: reportSigningId,
      p_path: 'signed.pdf',
      p_version: 2,
      p_evidence: {
        slot: 'head_of_service',
        signer_account_id: user.id,
        signer_name: 'Ana Specialist',
        signer_job_title: 'Conducătorul serviciului extern',
        channel: 'email',
        address: 'ana@example.ro',
        signed_at: '2027-01-09T10:00:00.000Z',
        digest_before: 'ee',
        digest_after: 'ff',
        certificate_serial: '0a1b',
        signing_session_id: sessionId,
      },
    });
    expect(evidence!.body).not.toHaveProperty('client_id');
    expect(placeRecord).not.toHaveBeenCalled();
    expect(callsTo('/rest/v1/employee_signing_agreements')).toHaveLength(0);
  });

  it('reports a signer who no longer holds the slot as no longer of the organization', async () => {
    await signUpstream({
      '/rest/v1/signing_session_items': () => [
        { request_id: requestC, agreement_employee_id: null, agreement_party: null },
      ],
      'GET /rest/v1/signature_requests': () => [
        requestRow(requestC, null as unknown as string, {
          client_id: null,
          itm_report_signing_id: 'c3333333-3333-4333-8333-333333333333',
          slot: 'legal_representative',
        }),
      ],
      'POST /rest/v1/rpc/finalize_signature': () =>
        Response.json({ code: 'SIG05', message: 'signer_not_of_organization' }, { status: 400 }),
    });

    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );

    expect(body.failed).toEqual([{ requestId: requestC, reason: 'signer_not_of_client' }]);
  });

  it('refuses a test sheet of an archived client before touching it', async () => {
    await signUpstream({
      '/rest/v1/signing_session_items': () => [
        { request_id: requestC, agreement_employee_id: null, agreement_party: null },
      ],
      'GET /rest/v1/signature_requests': () => [
        requestRow(requestC, null as unknown as string, {
          test_sheet_id: testSheetId,
          slot: 'trainee',
        }),
      ],
      '/rest/v1/test_sheets': () => [
        {
          employee_id: employeeId,
          employees: {
            last_name: 'Popescu',
            first_name: 'Ion',
            job_title: 'Sudor',
            job_positions: null,
          },
          test_results: { examiner_name: null, examiner_job_title: null },
          clients: { archived_at: '2026-10-20T00:00:00Z' },
        },
      ],
    });

    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );

    expect(body.failed).toEqual([{ requestId: requestC, reason: 'client_archived' }]);
    expect(applyTestSheetSignature).not.toHaveBeenCalled();
  });

  it('never sends backup work outside production even with a queue bound', async () => {
    await signUpstream({
      'POST /rest/v1/rpc/finalize_signature': () => ({
        committed: true,
        backup_version_id: '989daab4-45f2-4c33-8c09-53f906536522',
      }),
    });
    const enqueue = vi.fn();
    const response = await send(
      path,
      { code: '123456' },
      { ...signingEnv, ENVIRONMENT: 'non-prod', FILE_BACKUPS: { send: enqueue } }
    );
    expect(signSessionResponseSchema.parse(await response.json()).signed).toHaveLength(2);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('replays the same finalization after a lost response without signing twice', async () => {
    let calls = 0;
    await signUpstream({
      'POST /rest/v1/rpc/finalize_signature': () =>
        ++calls === 1
          ? new Response(null, { status: 504 })
          : { committed: true, backup_version_id: '989daab4-45f2-4c33-8c09-53f906536522' },
    });
    const enqueue = vi.fn().mockRejectedValue(new Error('queue unavailable'));
    const response = await send(
      path,
      { code: '123456' },
      { ...signingEnv, ENVIRONMENT: 'production', FILE_BACKUPS: { send: enqueue } }
    );
    const json = await response.json();
    expect(JSON.stringify(json)).not.toContain('989daab4');
    expect(enqueue.mock.calls).toEqual(
      Array(2).fill([{ versionId: '989daab4-45f2-4c33-8c09-53f906536522' }])
    );
    const body = signSessionResponseSchema.parse(json);
    expect(body.signed).toHaveLength(2);
    const writes = callsTo('/rest/v1/rpc/finalize_signature', 'POST');
    expect(writes).toHaveLength(3);
    expect(writes[1]!.body).toEqual(writes[0]!.body);
    expect(applySignature).toHaveBeenCalledTimes(2);
  });

  it('lets the signer retry on newer bytes when finalization conclusively lost after a timeout', async () => {
    let calls = 0;
    await signUpstream({
      '/rest/v1/signing_session_items': () => [{ request_id: requestA }],
      'POST /rest/v1/rpc/finalize_signature': () =>
        ++calls === 1
          ? new Response(null, { status: 504 })
          : { committed: false, backup_version_id: null },
    });
    let outcome: boolean | undefined;
    vi.mocked(applySignature).mockImplementationOnce(
      async (_deps, id, _slot, _signer, _sign, finalize) => {
        outcome = await finalize({
          documentId: id,
          version: 1,
          path: 'v2.pdf',
          sizeBytes: 120,
          digestBefore: 'aa',
          digestAfter: 'bb',
          signedAt: new Date(),
        });
        throw new ApiError('conflict');
      }
    );
    await send(path, { code: '123456' });
    expect(calls).toBe(2);
    expect(outcome).toBe(false);
  });

  it.each([400, 504])(
    'retains the candidate after a timeout followed by HTTP %i',
    async (status) => {
      let calls = 0;
      await signUpstream({
        '/rest/v1/signing_session_items': () => [{ request_id: requestA }],
        'POST /rest/v1/rpc/finalize_signature': () => {
          if (++calls === 1 || status === 504) return new Response(null, { status: 504 });
          return Response.json({ code: 'SIG08', message: 'request_not_pending' }, { status });
        },
      });

      const body = signSessionResponseSchema.parse(
        await (await send(path, { code: '123456' })).json()
      );
      expect(body.failed).toEqual([
        { requestId: requestA, reason: status === 400 ? 'request_not_pending' : 'signing_failed' },
      ]);
      expect(calls).toBe(2);
      expect(callsTo('/storage/v1/object/documents', 'DELETE')).toHaveLength(0);
    }
  );

  it('keeps the signed file when the replay conflicts with the backup ledger', async () => {
    await signUpstream({
      '/rest/v1/signing_session_items': () => [{ request_id: requestA }],
      'POST /rest/v1/rpc/finalize_signature': () =>
        Response.json({ code: 'PT500', message: 'file_backup_version_mismatch' }, { status: 500 }),
    });
    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );
    expect(body.failed).toEqual([{ requestId: requestA, reason: 'signing_failed' }]);
    expect(callsTo('/storage/v1/object/documents', 'DELETE')).toHaveLength(0);
  });

  it('reports a request the database finds no longer pending when its evidence goes in', async () => {
    await signUpstream({
      'POST /rest/v1/rpc/finalize_signature': () =>
        Response.json({ code: 'SIG08', message: 'request_not_pending' }, { status: 400 }),
    });

    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );

    expect(body.failed).toEqual([
      { requestId: requestA, reason: 'request_not_pending' },
      { requestId: requestB, reason: 'request_not_pending' },
    ]);
    const removed = callsTo('/storage/v1/object/documents', 'DELETE');
    expect(removed.map((call) => call.body)).toEqual([
      { prefixes: [`${recordA}.pdf`] },
      { prefixes: [`${recordB}.pdf`] },
    ]);
  });

  it('refuses a record of an archived client before touching its sheet', async () => {
    await signUpstream({
      '/rest/v1/training_records': () => [
        { ...recordRow, clients: { archived_at: '2026-10-18T08:00:00Z' } },
      ],
    });

    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );

    expect(body.failed.map((each) => each.reason)).toEqual(['client_archived', 'client_archived']);
    expect(placeRecord).not.toHaveBeenCalled();
  });

  it("passes the signer's refusal on as its own reason", async () => {
    await signUpstream();
    vi.mocked(applySignature).mockRejectedValueOnce(
      new ApiError('conflict', undefined, undefined, 'locked_field')
    );

    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );

    expect(body.failed).toEqual([{ requestId: requestA, reason: 'locked_field' }]);
  });

  it('keeps the code unspent when there is no signer or converter to sign with', async () => {
    await signUpstream();

    const response = await send(path, { code: '123456' }, { ...signingEnv, SIGNER_URL: undefined });

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ reason: 'signer_unavailable' });
    expect(callsTo('/rest/v1/signing_sessions', 'PATCH')).toHaveLength(0);
  });

  it('answers 404 for a session asked for in the portal', async () => {
    await signUpstream({
      '/rest/v1/signing_sessions': sessions(
        await sessionRow({ place: 'portal', participant_id: participantId })
      ),
    });

    const response = await send(path, { code: '123456' });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ reason: 'signing_session_not_found' });
  });

  it('carries the attempts left on a wrong code', async () => {
    await signUpstream();

    const response = await send(path, { code: '654321' });

    expect(await response.json()).toMatchObject({ reason: 'code_invalid', attemptsLeft: 2 });
  });

  it('reports an item that fails and signs the others', async () => {
    await signUpstream();
    vi.mocked(applySignature).mockImplementationOnce(async () => {
      throw new ApiError('conflict', 'busy', undefined, 'sheet_busy');
    });

    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );

    expect(body.failed).toEqual([{ requestId: requestA, reason: 'sheet_busy' }]);
    expect(body.signed.map((each) => each.requestId)).toEqual([requestB]);
    expect(callsTo('/rest/v1/rpc/finalize_signature', 'POST')).toHaveLength(1);
  });

  it('skips a request no longer pending, and calls an unknown failure signing_failed', async () => {
    await signUpstream({
      'GET /rest/v1/signature_requests': ({ url }) =>
        url.searchParams.get('id') === `eq.${requestA}`
          ? [requestRow(requestA, recordA, { state: 'void' })]
          : [requestRow(requestB, recordB)],
    });
    vi.mocked(placeRecord).mockRejectedValueOnce(new Error('socket hang up'));

    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );

    expect(body.failed).toEqual([
      { requestId: requestA, reason: 'request_not_pending' },
      { requestId: requestB, reason: 'signing_failed' },
    ]);
    expect(applySignature).not.toHaveBeenCalled();
  });

  it("prints the slot's name and position, while the certificate names the account", async () => {
    await signUpstream({
      'GET /rest/v1/signature_requests': () => [requestRow(requestA, recordA, { slot: 'trainee' })],
      '/rest/v1/signing_session_items': () => [
        { request_id: requestA, agreement_employee_id: null, agreement_party: null },
      ],
    });

    await send(path, { code: '123456' });

    expect(identityFor).toHaveBeenCalledWith(user.id, 'Ana Specialist');
    expect(vi.mocked(applySignature).mock.calls[0]![3]).toMatchObject({
      name: 'Popescu Ion',
      jobTitle: 'Sudor',
    });
  });

  it.each([
    ['a wrong code', {}, '654321', 'code_invalid'],
    ['an expired code', { expires_at: '2026-01-01T00:00:00Z' }, '123456', 'code_expired'],
    ['a used code', { verified_at: '2026-10-18T08:00:00Z' }, '123456', 'code_already_used'],
    ['a code typed wrong three times', { attempts: 3 }, '123456', 'code_attempts_exceeded'],
  ])('refuses %s and signs nothing', async (_, overrides, code, reason) => {
    await signUpstream({ '/rest/v1/signing_sessions': sessions(await sessionRow(overrides)) });

    const response = await send(path, { code });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ reason });
    expect(placeRecord).not.toHaveBeenCalled();
    expect(callsTo('/rest/v1/signing_session_items')).toHaveLength(0);
  });

  it("answers 404 for another account's session", async () => {
    await signUpstream({ '/rest/v1/signing_sessions': sessions(null) });

    const response = await send(path, { code: '123456' });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ reason: 'signing_session_not_found' });
  });
});

describe('the signing agreement signed in a portal session', () => {
  const path = `/portal/participants/${participantId}/signing-sessions/${sessionId}/sign`;

  async function agreementUpstream(
    kind: string,
    agreement: Record<string, unknown>,
    overrides: Record<string, UpstreamRoute> = {},
    digest: string | null = null
  ) {
    const row = await sessionRow({
      channel: 'sms',
      address: '+40722000101',
      place: 'portal',
      participant_id: participantId,
    });
    mockUpstream({
      ...portal(kind),
      ...agreementSources(),
      '/rest/v1/signing_sessions': sessions(row),
      '/rest/v1/signing_session_items': () => [
        {
          request_id: null,
          agreement_employee_id: employeeId,
          agreement_party: kind === 'employee' ? 'employee' : 'employer',
          agreement_digest: digest,
        },
      ],
      'GET /rest/v1/employee_signing_agreements': ({ url }) =>
        url.searchParams.get('select') === 'employee_id,state'
          ? [{ employee_id: employeeId, state: agreement.state ?? 'generated' }]
          : [agreementRow(agreement)],
      'POST /rest/v1/rpc/finalize_agreement_signature': () => ({
        committed: true,
        backup_version_id: null,
      }),
      '/rest/v1/work_accident_statements': () => [],
      ...overrides,
    });
    readAgreementTemplate();
    sheetFiles.writeDocument.mockResolvedValue(undefined);
    sheetFiles.removeDocument.mockResolvedValue(undefined);
    sheetPdf.convertForm.mockResolvedValue(new TextEncoder().encode('%PDF form'));
    sheetSigner.prepareSheet.mockResolvedValue(new TextEncoder().encode('%PDF prepared').buffer);
    sheetSigner.beginSignature.mockResolvedValue({
      prepared: new TextEncoder().encode('%PDF placeholder').buffer,
      toSign: new ArrayBuffer(32),
      sessionToken: 't1',
    });
    sheetSigner.finishSignature.mockResolvedValue(new TextEncoder().encode('%PDF signed').buffer);
  }

  it("draws the employee's agreement up as a form, certifies it with their signature and stores it", async () => {
    await agreementUpstream('employee', {});
    await agreementUpstream('employee', {}, {}, await employeeDigest());

    const enqueue = vi.fn();
    const response = await send(
      path,
      { code: '123456' },
      {
        ...signingEnv,
        ENVIRONMENT: 'production',
        FILE_BACKUPS: { send: enqueue },
      }
    );
    expect(enqueue).not.toHaveBeenCalled();

    expect(response.status).toBe(200);
    expect(signSessionResponseSchema.parse(await response.json()).agreements).toEqual([
      { employeeId, party: 'employee', signed: true, reason: null, agreementState: 'generated' },
    ]);
    expect(sheetSigner.prepareSheet.mock.calls[0]![1]).toEqual(['sig_employee', 'sig_employer']);
    expect(sheetSigner.fillFields.mock.calls[0]![1]).toEqual({
      date_employee: expect.stringMatching(/^\d{2}\.\d{2}\.\d{4}$/),
    });
    expect(sheetSigner.beginSignature.mock.calls[0]![1]).toMatchObject({
      field: 'sig_employee',
      certify: true,
      lockFields: [],
      certificatePem: 'CERT Popescu Ion',
      chainPem: ['CA'],
      appearanceLines: [
        'Popescu Ion',
        'semnat electronic',
        expect.stringMatching(/^\d{2}\.\d{2}\.\d{4}$/),
      ],
    });
    const [written, bytes] = sheetFiles.writeDocument.mock.calls[0]!;
    expect(written).toMatch(
      new RegExp(
        `^${organizationId}/signing-agreements/${clientId}/${employeeId}/v1-[0-9a-f]{8}\\.pdf$`
      )
    );
    expect(new TextDecoder().decode(bytes)).toBe('%PDF signed');
    const [evidence] = callsTo('/rest/v1/rpc/finalize_agreement_signature', 'POST');
    expect(evidence!.secret).toBe(true);
    expect(evidence!.body).toMatchObject({
      p_size_bytes: bytes.byteLength,
      p_evidence: {
        employee_id: employeeId,
        client_id: clientId,
        party: 'employee',
        signer_account_id: user.id,
        signer_name: 'Popescu Ion',
        channel: 'sms',
        address: '+40722000101',
        certificate_serial: '0a1b',
        signing_session_id: sessionId,
        digest_before: expect.stringMatching(/^[0-9a-f]{64}$/),
        digest_after: await sha256(bytes),
        storage_path: written,
      },
    });
    expect(callsTo('/rest/v1/employee_signing_agreements', 'PATCH')).toHaveLength(0);
  });

  it('records the agreement as generated when the employee signs it before any member did', async () => {
    const employeeRow = agreementSources()['/rest/v1/employees'] as () => Record<string, unknown>[];
    const unrecorded: Record<string, UpstreamRoute> = {
      // No row until the signature records one: the reads before it find nothing.
      'GET /rest/v1/employee_signing_agreements': ({ url }) =>
        url.searchParams.get('select')?.includes('storage_path')
          ? []
          : [{ employee_id: employeeId, state: 'generated' }],
      '/rest/v1/employees': () => [
        { ...employeeRow()[0], clients: { organization_id: organizationId, archived_at: null } },
      ],
    };
    await agreementUpstream('employee', {}, unrecorded);
    await agreementUpstream('employee', {}, unrecorded, await employeeDigest());

    const response = await send(path, { code: '123456' });

    expect(response.status).toBe(200);
    expect(signSessionResponseSchema.parse(await response.json()).agreements).toEqual([
      { employeeId, party: 'employee', signed: true, reason: null, agreementState: 'generated' },
    ]);
    expect(callsTo('/rest/v1/employee_signing_agreements', 'POST')).toHaveLength(0);
    const [evidence] = callsTo('/rest/v1/rpc/finalize_agreement_signature', 'POST');
    expect(evidence!.secret).toBe(true);
    expect(evidence!.body).toMatchObject({
      p_evidence: {
        party: 'employee',
        employee_id: employeeId,
        client_id: clientId,
        organization_id: organizationId,
      },
    });
    const client = callsTo('/rest/v1/employees').find((call) =>
      call.url.searchParams.get('select')?.startsWith('clients!employees_client_id_fkey(')
    );
    expect(client).toBeDefined();
  });

  it('refuses an agreement that no longer says what it said when the code was asked for', async () => {
    await agreementUpstream('employee', {}, {}, 'f'.repeat(64));

    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );

    expect(body.agreements[0]).toMatchObject({ signed: false, reason: 'agreement_changed' });
    expect(sheetSigner.beginSignature).not.toHaveBeenCalled();
  });

  it('signs the stored file for the employer and settles the agreement', async () => {
    const employeeCopy = new TextEncoder().encode('%PDF employee signed');
    const digest = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', employeeCopy)),
      (byte) => byte.toString(16).padStart(2, '0')
    ).join('');
    await agreementUpstream(
      'client_administrator',
      { employee_signed_at: '2026-10-18T08:00:00Z', storage_path: 'v1.pdf' },
      { 'GET /rest/v1/agreement_signatures': () => [{ digest_after: digest }] },
      digest
    );
    sheetFiles.readDocument.mockResolvedValue(employeeCopy);

    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );

    expect(body.agreements[0]).toMatchObject({ party: 'employer', signed: true });
    expect(sheetFiles.readDocument).toHaveBeenCalledWith('v1.pdf');
    expect(sheetPdf.convertForm).not.toHaveBeenCalled();
    expect(sheetSigner.fillFields.mock.calls[0]![1]).toEqual({
      date_employer: expect.stringMatching(/^\d{2}\.\d{2}\.\d{4}$/),
    });
    expect(sheetSigner.beginSignature.mock.calls[0]![1]).toMatchObject({
      field: 'sig_employer',
      certify: false,
      certificatePem: 'CERT Elena Radu',
      appearanceLines: [
        'Elena Radu',
        'semnat electronic',
        expect.stringMatching(/^\d{2}\.\d{2}\.\d{4}$/),
      ],
    });
    const [evidence] = callsTo('/rest/v1/rpc/finalize_agreement_signature', 'POST');
    const [written, bytes] = sheetFiles.writeDocument.mock.calls[0]!;
    expect(written).toMatch(/\/v2-[0-9a-f]{8}\.pdf$/);
    expect(evidence!.body).toMatchObject({
      p_size_bytes: bytes.byteLength,
      p_evidence: { party: 'employer', storage_path: written, digest_after: await sha256(bytes) },
    });
  });

  it('refuses the employer a stored file that is not the one the employee signed', async () => {
    await agreementUpstream(
      'client_administrator',
      { employee_signed_at: '2026-10-18T08:00:00Z', storage_path: 'v1.pdf' },
      { 'GET /rest/v1/agreement_signatures': () => [{ digest_after: 'f'.repeat(64) }] }
    );
    sheetFiles.readDocument.mockResolvedValue(new TextEncoder().encode('%PDF changed'));

    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );

    expect(body.agreements[0]).toMatchObject({ signed: false, reason: 'signing_failed' });
    expect(sheetSigner.beginSignature).not.toHaveBeenCalled();
  });

  it('replays the same renewal after a timeout and sends only the committed ID even if the queue fails', async () => {
    const employeeCopy = new TextEncoder().encode('%PDF renewed by employee');
    const digest = await sha256(employeeCopy);
    const versionId = '989daab4-45f2-4c33-8c09-53f906536522';
    let attempts = 0;
    await agreementUpstream(
      'client_administrator',
      {
        state: 'signed_electronically',
        text_version: 1,
        storage_path: 'original.pdf',
        employee_signing_agreement_renewals: {
          text_version: 2,
          storage_path: 'renewal.pdf',
          employee_signed_at: '2026-10-18T08:00:00Z',
        },
      },
      {
        'GET /rest/v1/agreement_signatures': () => [{ digest_after: digest }],
        'POST /rest/v1/rpc/finalize_agreement_signature': () =>
          ++attempts === 1
            ? new Response(null, { status: 504 })
            : { committed: true, backup_version_id: versionId },
      },
      digest
    );
    sheetFiles.readDocument.mockResolvedValue(employeeCopy);
    const enqueue = vi.fn().mockRejectedValue(new Error('queue unavailable'));
    const response = await send(
      path,
      { code: '123456' },
      {
        ...signingEnv,
        ENVIRONMENT: 'production',
        FILE_BACKUPS: { send: enqueue },
      }
    );
    const json = await response.json();
    expect(JSON.stringify(json)).not.toContain(versionId);
    expect(signSessionResponseSchema.parse(json).agreements[0]).toMatchObject({ signed: true });
    expect(sheetFiles.readDocument).toHaveBeenCalledWith('renewal.pdf');
    expect(sheetFiles.writeDocument).toHaveBeenCalledOnce();
    expect(sheetFiles.removeDocument).not.toHaveBeenCalled();
    const writes = callsTo('/rest/v1/rpc/finalize_agreement_signature', 'POST');
    expect(writes).toHaveLength(2);
    expect(writes[0]!.body).toMatchObject({ p_evidence: { party: 'employer', text_version: 2 } });
    expect(writes[1]!.body).toEqual(writes[0]!.body);
    expect(enqueue.mock.calls).toEqual([[{ versionId }]]);
  });

  it.each([504, 400])(
    'keeps the uploaded agreement after a lost response and a %i retry',
    async (status) => {
      let calls = 0;
      await agreementUpstream('employee', {});
      await agreementUpstream(
        'employee',
        {},
        {
          'POST /rest/v1/rpc/finalize_agreement_signature': () =>
            ++calls === 1
              ? new Response(null, { status: 504 })
              : Response.json({ code: 'SIG10', message: 'agreement_not_awaiting' }, { status }),
        },
        await employeeDigest()
      );
      const enqueue = vi.fn();
      const response = await send(
        path,
        { code: '123456' },
        { ...signingEnv, ENVIRONMENT: 'production', FILE_BACKUPS: { send: enqueue } }
      );
      const body = signSessionResponseSchema.parse(await response.json());
      expect(body.agreements[0]).toMatchObject({ signed: false });
      expect(calls).toBe(2);
      expect(enqueue).not.toHaveBeenCalled();
      expect(sheetFiles.writeDocument).toHaveBeenCalledOnce();
      expect(sheetFiles.removeDocument).not.toHaveBeenCalled();
    }
  );

  it('reports an agreement the other session signed first, and removes its own copy', async () => {
    await agreementUpstream('employee', {});
    await agreementUpstream(
      'employee',
      {},
      {
        'POST /rest/v1/rpc/finalize_agreement_signature': () =>
          Response.json({ code: 'SIG10', message: 'agreement_not_awaiting' }, { status: 400 }),
      },
      await employeeDigest()
    );

    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );

    expect(body.agreements[0]).toMatchObject({ signed: false, reason: 'agreement_not_awaiting' });
    expect(sheetFiles.removeDocument).toHaveBeenCalledWith(
      sheetFiles.writeDocument.mock.calls[0]![0]
    );
    expect(callsTo('/rest/v1/employee_signing_agreements', 'PATCH')).toHaveLength(0);
  });

  it('reports an agreement no longer awaiting the signer without touching it', async () => {
    await agreementUpstream('employee', {
      state: 'signed_on_paper',
      signed_at: '2026-10-18T08:00:00Z',
    });

    const body = signSessionResponseSchema.parse(
      await (await send(path, { code: '123456' })).json()
    );

    expect(body.agreements[0]).toMatchObject({
      signed: false,
      reason: 'agreement_not_awaiting',
      agreementState: 'signed_on_paper',
    });
    expect(sheetSigner.beginSignature).not.toHaveBeenCalled();
  });
});

describe('accident statements in a signing session', () => {
  const statementId = 'd4d4d4d4-0000-4000-8000-000000000001';
  const caseId = 'c3c3c3c3-0000-4000-8000-000000000001';
  const digest = 'f'.repeat(64);

  beforeEach(() => {
    vi.mocked(statementDigest).mockReset().mockResolvedValue(digest);
    vi.mocked(signStatement).mockReset().mockResolvedValue(undefined);
  });

  it('pins what the declarant was shown when the code is asked for their own statement', async () => {
    const codeSentAt = '2026-12-08T21:58:00Z';
    mockUpstream({
      ...portal('employee'),
      '/rest/v1/work_accident_statements': () => [{ id: statementId }],
      '/rest/v1/employee_signing_agreements': () => [{ state: 'signed_on_paper', text_version: 2 }],
      '/rest/v1/client_participants': () => [participantRow('employee')],
      '/rest/v1/rpc/create_signing_session': () => ({
        retry_after_seconds: 0,
        code_sent_at: codeSentAt,
        expires_at: '2026-12-08T22:08:00Z',
      }),
      '/rest/v1/signing_sessions': sessions(null),
      '/rest/v1/signing_session_items': () => [],
    });

    const response = await send(`/portal/participants/${participantId}/signing-sessions`, {
      requestIds: [],
      statementIds: [statementId],
    });

    expect(response.status).toBe(201);
    expect(signingSessionResponseSchema.parse(await response.json()).items).toEqual([
      { kind: 'statement', statementId, party: 'declarant' },
    ]);
    const lookup = callsTo('/rest/v1/work_accident_statements')[0]!.url.searchParams;
    expect(lookup.get('employee_id')).toBe(`eq.${employeeId}`);
    expect(lookup.get('state')).toBe('eq.requested');
    expect(statementDigest).toHaveBeenCalledWith(
      expect.anything(),
      { statementId, party: 'declarant', signerName: 'Popescu Ion' },
      new Date(codeSentAt)
    );
    const [items] = callsTo('/rest/v1/signing_session_items', 'POST');
    expect((items!.body as unknown[])[0]).toMatchObject({
      request_id: null,
      statement_id: statementId,
      statement_party: 'declarant',
      statement_digest: digest,
    });
  });

  it.each([
    [null, 'statement_agreement_required'],
    [{ state: 'signed_on_paper', text_version: 1 }, 'statement_agreement_required'],
    [
      { state: 'generated', text_version: 2, employee_signed_at: '2026-12-05T10:00:00Z' },
      'statement_agreement_required',
    ],
    [{ state: 'withdrawn', text_version: 2 }, 'agreement_withdrawn'],
  ])(
    'refuses to create a statement signing session without an active agreement (%j)',
    async (agreement, reason) => {
      mockUpstream({
        ...portal('employee'),
        '/rest/v1/work_accident_statements': () => [{ id: statementId }],
        '/rest/v1/employee_signing_agreements': () => (agreement ? [agreement] : []),
      });
      const answer = await send(`/portal/participants/${participantId}/signing-sessions`, {
        requestIds: [],
        statementIds: [statementId],
      });
      expect(answer.status).toBe(409);
      expect(await answer.json()).toMatchObject({ reason });
      expect(statementDigest).not.toHaveBeenCalled();
      expect(sendSigningCodeSms).not.toHaveBeenCalled();
    }
  );

  it('refuses to file a paper statement before its original arrives', async () => {
    mockUpstream({
      '/rest/v1/work_accident_statements': () => [
        {
          id: statementId,
          case_id: caseId,
          role: 'witness',
          state: 'on_paper',
          form: null,
          requested_by: user.id,
          paper_original_path: null,
          work_accident_cases: { suggested_route: 'commission', route_override: null },
        },
      ],
      '/rest/v1/rpc/is_work_accident_commission_member': () => true,
      '/rest/v1/profiles': () => [{ full_name: 'Ana Specialist' }],
    });
    const answer = await send('/me/signing-sessions', {
      requestIds: [],
      statementIds: [statementId],
    });
    expect(answer.status).toBe(404);
    expect(statementDigest).not.toHaveBeenCalled();
  });

  it('answers 404 for a statement asked of someone else, sending no code', async () => {
    mockUpstream({
      ...portal('employee'),
      '/rest/v1/work_accident_statements': () => [],
    });

    const response = await send(`/portal/participants/${participantId}/signing-sessions`, {
      requestIds: [],
      statementIds: [statementId],
    });

    expect(response.status).toBe(404);
    expect(callsTo('/rest/v1/rpc/create_signing_session')).toHaveLength(0);
    expect(sendSigningCodeSms).not.toHaveBeenCalled();
  });

  it('lets only a member on the case commission put a statement in the dossier', async () => {
    mockUpstream({
      '/rest/v1/work_accident_statements': () => [
        {
          id: statementId,
          case_id: caseId,
          role: 'witness',
          state: 'signed',
          form: 'commission',
          requested_by: user.id,
          paper_original_path: null,
          work_accident_cases: { suggested_route: 'commission', route_override: null },
        },
      ],
      '/rest/v1/rpc/is_work_accident_commission_member': () => false,
      '/rest/v1/profiles': () => [{ full_name: 'Ana Specialist' }],
    });

    const response = await send('/me/signing-sessions', {
      requestIds: [],
      statementIds: [statementId],
    });

    expect(response.status).toBe(404);
    expect(statementDigest).not.toHaveBeenCalled();
    expect(callsTo('/rest/v1/rpc/create_signing_session')).toHaveLength(0);
  });

  it('lets the requester create a filing session on a minor case as statement_taker and refuses outdated forms', async () => {
    mockUpstream({
      '/rest/v1/work_accident_statements': () => [
        {
          id: statementId,
          case_id: caseId,
          role: 'witness',
          state: 'signed',
          form: 'minor',
          requested_by: user.id,
          paper_original_path: null,
          work_accident_cases: { suggested_route: 'minor', route_override: null },
        },
      ],
      '/rest/v1/profiles': () => [{ full_name: 'Ana Specialist' }],
      [`/auth/v1/admin/users/${user.id}`]: memberAccount,
      '/rest/v1/rpc/create_signing_session': createSessionRpc(),
      '/rest/v1/signing_sessions': sessions(null),
      '/rest/v1/signing_session_items': () => [],
    });

    const response = await send('/me/signing-sessions', {
      requestIds: [],
      statementIds: [statementId],
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      items: [{ kind: 'statement', statementId, party: 'statement_taker' }],
    });
    expect(statementDigest).toHaveBeenCalledWith(expect.anything(), {
      statementId,
      party: 'statement_taker',
      signerName: 'Ana Specialist',
    });

    mockUpstream({
      '/rest/v1/work_accident_statements': () => [
        {
          id: statementId,
          case_id: caseId,
          role: 'witness',
          state: 'signed',
          form: 'minor',
          requested_by: '99999999-0000-4000-8000-000000000099',
          paper_original_path: null,
          work_accident_cases: { suggested_route: 'minor', route_override: null },
        },
      ],
      '/rest/v1/profiles': () => [{ full_name: 'Ana Specialist' }],
    });

    const otherMember = await send('/me/signing-sessions', {
      requestIds: [],
      statementIds: [statementId],
    });
    expect(otherMember.status).toBe(404);

    mockUpstream({
      '/rest/v1/work_accident_statements': () => [
        {
          id: statementId,
          case_id: caseId,
          role: 'witness',
          state: 'signed',
          form: 'minor',
          requested_by: user.id,
          paper_original_path: null,
          work_accident_cases: { suggested_route: 'commission', route_override: null },
        },
      ],
      '/rest/v1/rpc/is_work_accident_commission_member': () => true,
      '/rest/v1/profiles': () => [{ full_name: 'Ana Specialist' }],
    });

    const outdated = await send('/me/signing-sessions', {
      requestIds: [],
      statementIds: [statementId],
    });

    expect(outdated.status).toBe(409);
    expect(await outdated.json()).toMatchObject({ reason: 'statement_form_outdated' });
  });

  it('signs the statement with the digest pinned in the session and reports it', async () => {
    const row = await sessionRow({
      channel: 'sms',
      address: '+40722000101',
      place: 'portal',
      participant_id: participantId,
    });
    mockUpstream({
      ...portal('employee'),
      '/rest/v1/signing_sessions': sessions(row),
      '/rest/v1/signing_session_items': () => [
        {
          request_id: null,
          agreement_employee_id: null,
          agreement_party: null,
          agreement_digest: null,
          statement_id: statementId,
          statement_party: 'declarant',
          statement_digest: digest,
        },
      ],
    });

    const response = await send(
      `/portal/participants/${participantId}/signing-sessions/${sessionId}/sign`,
      { code: '123456' }
    );

    expect(response.status).toBe(200);
    expect(signSessionResponseSchema.parse(await response.json()).statements).toEqual([
      { statementId, signed: true, reason: null },
    ]);
    expect(signStatement).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        statementId,
        party: 'declarant',
        signerName: 'Popescu Ion',
        digest,
      })
    );
  });

  it('reports a statement that changed since the code was asked for', async () => {
    vi.mocked(signStatement).mockRejectedValue(
      new ApiError('conflict', undefined, undefined, 'statement_changed')
    );
    const row = await sessionRow({
      channel: 'sms',
      address: '+40722000101',
      place: 'portal',
      participant_id: participantId,
    });
    mockUpstream({
      ...portal('employee'),
      '/rest/v1/signing_sessions': sessions(row),
      '/rest/v1/signing_session_items': () => [
        {
          request_id: null,
          agreement_employee_id: null,
          agreement_party: null,
          agreement_digest: null,
          statement_id: statementId,
          statement_party: 'declarant',
          statement_digest: digest,
        },
      ],
    });

    const response = await send(
      `/portal/participants/${participantId}/signing-sessions/${sessionId}/sign`,
      { code: '123456' }
    );

    expect(signSessionResponseSchema.parse(await response.json()).statements).toEqual([
      { statementId, signed: false, reason: 'statement_changed' },
    ]);
  });
});
