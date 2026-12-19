import {
  adminActiveImpersonationSchema,
  adminImpersonationListSchema,
  adminImpersonationSchema,
  adminMemberListSchema,
  adminResetMfaErrorReasons,
  adminResetMfaResponseSchema,
  apiErrorResponseSchema,
  type MailService,
} from '@ssm-usor/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAdminApp } from '../../admin-app';
import { accessTokenAt } from '../../lib/access-token.fixture';
import { apiRequest } from '../../test/request';
import {
  routeUpstream,
  stubFetch,
  testEnv,
  testOrganizationId as organizationId,
  testSecretKey,
  testUser,
  upstreamCalls,
} from '../../test/upstream';

const admin = { ...testUser, app_metadata: { provider: 'email', role: 'admin' } };
const member = { ...admin, app_metadata: { provider: 'email' } };

const targetId = '9ae7d65f-fac5-4b57-9d9b-3e502febfd31';
const leftId = '5c2e7b1a-8d4f-4e3a-9b6c-1f0e2d3c4b5a';
const impersonationId = 'b1b1b1b1-0000-4000-8000-000000000001';
const pastId = 'b1b1b1b1-0000-4000-8000-000000000002';

const sendTwoFactorReset = vi.fn<MailService['sendTwoFactorReset']>();
const mail = { sendTwoFactorReset } as unknown as MailService;
const env = testEnv({
  SUPABASE_SECRET_KEY: testSecretKey,
  APP_ORIGIN: 'http://localhost:5173',
  MAIL: mail,
});
const targetFactorId = 'f2222222-2222-4222-8222-222222222222';

const token = accessTokenAt('aal2', admin.id);

const memberRow = {
  user_id: targetId,
  email: 'ana@example.ro',
  full_name: 'Ana Popescu',
  organization_id: organizationId,
  organization_name: 'Protecția Muncii Expert SRL',
  role: 'owner',
  subscription_plan: 'start',
  subscription_status: 'trialing',
  last_sign_in_at: '2026-11-10T08:00:00+00:00',
  has_mfa: true,
  total: 3,
};

const activeRow = {
  id: impersonationId,
  target_user_id: targetId,
  reason: 'Reproduce #77',
  started_at: '2026-11-11T09:00:00.123456+00:00',
  expires_at: '2026-11-11T11:00:00.123456+00:00',
  ended_at: null,
};

const pastRow = {
  ...activeRow,
  id: pastId,
  target_user_id: leftId,
  reason: 'Reproduce #70',
  started_at: '2026-11-01T09:00:00+00:00',
  expires_at: '2026-11-01T11:00:00+00:00',
  ended_at: '2026-11-01T09:30:00+00:00',
};

const accounts: Record<string, unknown> = {
  [targetId]: {
    user_id: targetId,
    email: 'ana@example.ro',
    full_name: 'Ana Popescu',
    organization_id: organizationId,
    organization_name: 'Protecția Muncii Expert SRL',
    role: 'owner',
  },
  [leftId]: {
    user_id: leftId,
    email: 'plecat@example.ro',
    full_name: null,
    organization_id: null,
    organization_name: null,
    role: null,
  },
};

let user: typeof admin | typeof member = admin;
let memberRows: unknown[] = [];
let active: unknown = null;
let history: unknown[] = [];
let startError: { code: string; message: string } | null = null;
let accountsFail = false;
let resetAuditFails = false;
let targetFactors: { id: string; factor_type: string; status: string }[] = [];
let recordedResets: Record<string, unknown>[] = [];

type RpcBody = Record<string, unknown>;

function mockUpstream() {
  routeUpstream({
    '/auth/v1/user': () => Response.json(user),
    '/rest/v1/rpc/admin_list_members': ({ body }) => {
      const offset = Number((body as RpcBody).p_offset);
      return Response.json(memberRows.slice(offset, offset + Number((body as RpcBody).p_limit)));
    },
    '/rest/v1/rpc/admin_accounts': ({ body }) => {
      if (accountsFail)
        return Response.json({ code: '57014', message: 'timeout' }, { status: 500 });
      return Response.json(
        ((body as RpcBody).p_user_ids as string[]).flatMap((id) =>
          accounts[id] ? [accounts[id]] : []
        )
      );
    },
    '/rest/v1/rpc/start_impersonation': ({ body }) => {
      if (startError) return Response.json(startError, { status: 400 });
      return Response.json({
        ...activeRow,
        admin_user_id: admin.id,
        target_user_id: (body as RpcBody).p_target_user_id,
        reason: (body as RpcBody).p_reason,
      });
    },
    '/rest/v1/rpc/current_impersonation': () => Response.json(active),
    '/rest/v1/rpc/clear_mfa_recovery_codes': () => new Response(null, { status: 204 }),
    '/rest/v1/mfa_resets': ({ body }) => {
      if (resetAuditFails) {
        return Response.json({ code: '57014', message: 'audit write failed' }, { status: 500 });
      }
      recordedResets.push(body as Record<string, unknown>);
      return Response.json(body, { status: 201 });
    },
    [`/auth/v1/admin/users/${targetId}/factors`]: () => Response.json(targetFactors),
    [`/auth/v1/admin/users/${targetId}/factors/${targetFactorId}`]: () => {
      targetFactors = targetFactors.filter((factor) => factor.id !== targetFactorId);
      return Response.json({ id: targetFactorId });
    },
    'PATCH /rest/v1/impersonations': () => new Response(null, { status: 204 }),
    'GET /rest/v1/impersonations': ({ url }) => {
      const from = Number(url.searchParams.get('offset') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 1000);
      if (from >= history.length && from > 0) {
        return Response.json(
          { code: 'PGRST103', message: 'Requested range not satisfiable' },
          { status: 416 }
        );
      }
      const rows = history.slice(from, from + limit);
      return Response.json(rows, {
        headers: { 'Content-Range': `${from}-${from + rows.length - 1}/${history.length}` },
      });
    },
  });
}

const request = (path: string, init: RequestInit = {}) =>
  apiRequest(
    path,
    {
      ...init,
      app: createAdminApp(),
      token,
      client: null,
      headers: { 'Content-Type': 'application/json' },
    },
    env
  );

const restCalls = () =>
  upstreamCalls()
    .filter((call) => call.url.pathname.startsWith('/rest/'))
    .map((call) => ({
      ...call,
      ownToken: call.headers.get('Authorization') === `Bearer ${token}`,
    }));

stubFetch();

beforeEach(() => {
  user = admin;
  memberRows = [
    memberRow,
    {
      ...memberRow,
      user_id: leftId,
      full_name: null,
      subscription_plan: null,
      subscription_status: null,
      last_sign_in_at: null,
    },
    { ...memberRow, user_id: 'aaaaaaaa-0000-4000-8000-000000000003' },
  ];
  active = null;
  history = [];
  startError = null;
  accountsFail = false;
  resetAuditFails = false;
  targetFactors = [{ id: targetFactorId, factor_type: 'totp', status: 'verified' }];
  recordedResets = [];
  sendTwoFactorReset.mockReset().mockResolvedValue({ id: 'mail-reset-1' });
  mockUpstream();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('admin impersonation routes', () => {
  it.each([
    ['GET', '/admin/members'],
    ['GET', '/admin/impersonation'],
    ['POST', '/admin/impersonation'],
    ['DELETE', '/admin/impersonation'],
    ['GET', '/admin/impersonations'],
  ])(
    'refuse %s %s to a member without the admin claim before reading anything',
    async (method, path) => {
      user = member;
      const response = await request(path, { method, body: method === 'POST' ? '{}' : undefined });
      expect(response.status).toBe(403);
      expect(restCalls()).toEqual([]);
    }
  );
});

describe('GET /admin/members', () => {
  it('lists the members across organizations with the secret key, as a page with its total', async () => {
    const response = await request('/admin/members?search=%20Ana%20&page=1&pageSize=2');

    expect(response.status).toBe(200);
    const page = adminMemberListSchema.parse(await response.json());
    expect(page).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(page.items).toEqual([
      {
        userId: targetId,
        email: 'ana@example.ro',
        fullName: 'Ana Popescu',
        organization: { id: organizationId, name: 'Protecția Muncii Expert SRL' },
        role: 'owner',
        subscription: { plan: 'start', status: 'trialing' },
        lastSignInAt: '2026-11-10T08:00:00+00:00',
        hasMfa: true,
      },
      expect.objectContaining({
        userId: leftId,
        fullName: null,
        subscription: null,
        lastSignInAt: null,
      }),
    ]);
    const [rpc] = restCalls();
    expect(rpc).toMatchObject({
      secret: true,
      body: { p_search: 'Ana', p_limit: 2, p_offset: 0 },
    });
    expect(rpc!.headers.get('x-audit-actor')).toBe(admin.id);
  });

  it('counts the list again for a page past its end', async () => {
    const response = await request('/admin/members?page=5&pageSize=2');

    const page = adminMemberListSchema.parse(await response.json());
    expect(page).toMatchObject({ items: [], page: 5, total: 3 });
    expect(restCalls().map((call) => call.body)).toEqual([
      { p_limit: 2, p_offset: 8 },
      { p_limit: 1, p_offset: 0 },
    ]);
  });

  it('refuses a page size past the limit', async () => {
    const response = await request('/admin/members?pageSize=500');
    expect(response.status).toBe(400);
    expect(restCalls()).toEqual([]);
  });
});

describe('GET /admin/impersonation', () => {
  it('reads the active impersonation with the admin’s own token and names the member', async () => {
    active = activeRow;

    const response = await request('/admin/impersonation');

    expect(response.status).toBe(200);
    expect(adminActiveImpersonationSchema.parse(await response.json())).toEqual({
      impersonation: {
        id: impersonationId,
        target: {
          userId: targetId,
          email: 'ana@example.ro',
          fullName: 'Ana Popescu',
          organization: { id: organizationId, name: 'Protecția Muncii Expert SRL' },
          role: 'owner',
        },
        reason: 'Reproduce #77',
        startedAt: activeRow.started_at,
        expiresAt: activeRow.expires_at,
        endedAt: null,
      },
    });
    const [read, accountsRead] = restCalls();
    expect(read).toMatchObject({ ownToken: true });
    expect(read!.url.pathname).toBe('/rest/v1/rpc/current_impersonation');
    expect(accountsRead).toMatchObject({ secret: true, body: { p_user_ids: [targetId] } });
  });

  it('answers null when none is active', async () => {
    const response = await request('/admin/impersonation');

    expect(await response.json()).toEqual({ impersonation: null });
    expect(restCalls()).toHaveLength(1);
  });
});

describe('POST /admin/impersonation', () => {
  const start = (body: unknown) =>
    request('/admin/impersonation', { method: 'POST', body: JSON.stringify(body) });

  it('switches to the member in one call with the admin’s own token', async () => {
    const response = await start({ targetUserId: targetId, reason: '  Reproduce #77  ' });

    expect(response.status).toBe(201);
    expect(adminImpersonationSchema.parse(await response.json())).toMatchObject({
      id: impersonationId,
      target: { userId: targetId, fullName: 'Ana Popescu' },
      reason: 'Reproduce #77',
      endedAt: null,
    });
    const [rpc] = restCalls();
    expect(rpc).toMatchObject({
      ownToken: true,
      url: expect.objectContaining({ pathname: '/rest/v1/rpc/start_impersonation' }),
      body: { p_target_user_id: targetId, p_reason: 'Reproduce #77' },
    });
  });

  it.each([
    [{ targetUserId: targetId, reason: '   ' }, 'reason'],
    [{ targetUserId: targetId }, 'reason'],
    [{ targetUserId: targetId, reason: 'x'.repeat(501) }, 'reason'],
    [{ targetUserId: 'not-a-uuid', reason: 'Reproduce' }, 'targetUserId'],
  ])('refuses %j before the database', async (body, path) => {
    const response = await start(body);

    expect(response.status).toBe(400);
    const error = apiErrorResponseSchema.parse(await response.json());
    expect(error.issues?.map((issue) => issue.path)).toContain(path);
    expect(restCalls()).toEqual([]);
  });

  it.each([
    [
      { code: 'IMS02', message: 'Only a member of an organization is impersonated.' },
      422,
      'target_not_member',
    ],
    [
      {
        code: '23503',
        message:
          'insert or update on table "impersonations" violates foreign key constraint "impersonations_target_user_id_fkey"',
      },
      422,
      'target_not_member',
    ],
    [
      {
        code: '23514',
        message:
          'new row for relation "impersonations" violates check constraint "impersonations_distinct_users"',
      },
      422,
      'target_is_self',
    ],
    [
      {
        code: '23514',
        message:
          'new row for relation "impersonations" violates check constraint "impersonations_reason_given"',
      },
      400,
      undefined,
    ],
    [
      {
        code: '42501',
        message: 'new row violates row-level security policy for table "impersonations"',
      },
      403,
      undefined,
    ],
    [
      {
        code: '23505',
        message: 'duplicate key value violates unique constraint "impersonations_active_admin_key"',
      },
      409,
      'impersonation_start_in_progress',
    ],
  ])('words the database’s refusal %j', async (error, status, reason) => {
    startError = error;

    const response = await start({ targetUserId: targetId, reason: 'Reproduce' });

    expect(response.status).toBe(status);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(reason);
  });
});

describe('POST /admin/impersonation after the start', () => {
  it('answers the impersonation started, without its member, when they cannot be read', async () => {
    accountsFail = true;

    const response = await request('/admin/impersonation', {
      method: 'POST',
      body: JSON.stringify({ targetUserId: targetId, reason: 'Reproduce #77' }),
    });

    expect(response.status).toBe(201);
    expect(adminImpersonationSchema.parse(await response.json())).toMatchObject({
      id: impersonationId,
      target: { userId: targetId, email: null, fullName: null, organization: null, role: null },
    });
    expect(console.error).toHaveBeenCalled();
  });
});

describe('DELETE /admin/impersonation', () => {
  it('ends the active impersonation with the admin’s own token', async () => {
    const response = await request('/admin/impersonation', { method: 'DELETE' });

    expect(response.status).toBe(204);
    const [update] = restCalls();
    expect(update).toMatchObject({ method: 'PATCH', ownToken: true });
    expect(update!.url.pathname).toBe('/rest/v1/impersonations');
    expect(update!.url.searchParams.get('admin_user_id')).toBe(`eq.${admin.id}`);
    expect(update!.url.searchParams.get('ended_at')).toBe('is.null');
    expect(update!.url.searchParams.get('expires_at')).toBeNull();
    expect(Object.keys(update!.body as object)).toEqual(['ended_at']);
  });
});

describe('GET /admin/impersonations', () => {
  it('lists the admin’s impersonations newest first, a member who left without an organization', async () => {
    history = [activeRow, pastRow];

    const response = await request('/admin/impersonations?page=1&pageSize=25');

    expect(response.status).toBe(200);
    const page = adminImpersonationListSchema.parse(await response.json());
    expect(page).toMatchObject({ page: 1, pageSize: 25, total: 2 });
    expect(page.items.map((item) => item.id)).toEqual([impersonationId, pastId]);
    expect(page.items[1]!.target).toEqual({
      userId: leftId,
      email: 'plecat@example.ro',
      fullName: null,
      organization: null,
      role: null,
    });
    const [read, accountsRead] = restCalls();
    expect(read).toMatchObject({ ownToken: true });
    expect(read!.url.searchParams.get('admin_user_id')).toBe(`eq.${admin.id}`);
    expect(read!.url.searchParams.get('order')).toBe('started_at.desc,id.desc');
    expect(accountsRead).toMatchObject({ secret: true, body: { p_user_ids: [targetId, leftId] } });
  });

  it('answers an empty page past the end with the total', async () => {
    history = [activeRow, pastRow];

    const response = await request('/admin/impersonations?page=3&pageSize=1');

    expect(adminImpersonationListSchema.parse(await response.json())).toEqual({
      items: [],
      page: 3,
      pageSize: 1,
      total: 2,
    });
  });
});

describe('POST /admin/members/:userId/reset-mfa', () => {
  it('deletes the member’s TOTP factors, clears recovery codes, records the audit row, and sends a notice email', async () => {
    const response = await request(`/admin/members/${targetId}/reset-mfa`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Lost phone, verified by call' }),
    });

    expect(response.status).toBe(200);
    expect(adminResetMfaResponseSchema.parse(await response.json())).toEqual({
      reset: true,
      factorsRemoved: 1,
    });
    expect(targetFactors).toEqual([]);
    expect(recordedResets).toEqual([
      {
        admin_user_id: admin.id,
        target_user_id: targetId,
        reason: 'Lost phone, verified by call',
        factors_removed: 1,
      },
    ]);
    expect(sendTwoFactorReset).toHaveBeenCalledWith({
      to: 'ana@example.ro',
      reason: 'admin_reset',
      securityUrl: 'http://localhost:5173/dashboard?setari=securitate',
    });
  });

  it('refuses resetting the admin’s own account', async () => {
    const response = await request(`/admin/members/${admin.id}/reset-mfa`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Lost my own phone' }),
    });

    expect(response.status).toBe(422);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
      adminResetMfaErrorReasons.targetIsSelf
    );
  });

  it('refuses when the member has no verified two-factor authenticator', async () => {
    targetFactors = [];
    const response = await request(`/admin/members/${targetId}/reset-mfa`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Check reset' }),
    });

    expect(response.status).toBe(422);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
      adminResetMfaErrorReasons.mfaNotEnabled
    );
  });

  it('refuses when the target is not a member of an organization', async () => {
    const response = await request(`/admin/members/${leftId}/reset-mfa`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Former member' }),
    });

    expect(response.status).toBe(422);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
      adminResetMfaErrorReasons.targetNotMember
    );
  });

  it('leaves the member’s authenticators intact when recording the audit row fails', async () => {
    resetAuditFails = true;
    const response = await request(`/admin/members/${targetId}/reset-mfa`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Lost phone, verified by call' }),
    });

    expect(response.status).toBe(500);
    expect(targetFactors).toHaveLength(1);
    expect(sendTwoFactorReset).not.toHaveBeenCalled();
  });
});
