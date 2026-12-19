import {
  type AccessLevel,
  analyticsChoicesSchema,
  analyticsGrantedByDefault,
  meResponseSchema,
  profileSchema,
  supportIdentitySchema,
} from '@ssm-usor/contracts';
import { describe, expect, it, vi } from 'vitest';

import { accessTokenAt } from '../../lib/access-token.fixture';
import { apiRequest, testAccessToken } from '../../test/request';
import {
  callsTo,
  databaseError,
  fetchMock,
  membershipRow,
  mockUpstream as mockSignedInUpstream,
  stubFetch,
  testEnv,
  testSecretKey,
  testUser,
} from '../../test/upstream';

const env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey });

const user = { id: testUser.id, email: testUser.email };
const organization = { id: '4d1c2a9e-7b3f-4e8a-9c5d-2f6b8a0e1c3d', name: 'Protect SSM' };
const profileRow = {
  full_name: 'Ana Popescu',
  professional_title: null as string | null,
  terms_version: '2026-09',
  terms_accepted_at: '2026-09-18T10:00:00+00:00',
};

const trialRow = {
  plan: 'profesional',
  status: 'trialing',
  trial_ends_at: '2026-11-25T10:00:00+00:00',
  access_until: '2026-11-25T10:00:00+00:00',
  stripe_subscription_id: null as string | null,
  employee_step: null as number | null,
  created_at: '2026-10-26T10:00:00+00:00',
};

const targetMemberId = '9ae7d65f-fac5-4b57-9d9b-3e502febfd31';
const activeImpersonation = {
  id: 'b1b1b1b1-0000-4000-8000-000000000001',
  target_user_id: targetMemberId,
  reason: 'Reproduce #77',
  started_at: '2026-11-11T09:00:00.123456+00:00',
  expires_at: '2026-11-11T11:00:00.123456+00:00',
  ended_at: null,
};

function mockUpstream({
  profile = profileRow as typeof profileRow | null,
  member = true,
  memberUserId = user.id,
  subscription = null as typeof trialRow | null,
  access = 'full' as AccessLevel,
  offers = true as boolean | 'error',
  overStep = null as Record<string, unknown> | null,
  role = 'owner' as 'owner' | 'specialist',
  extras = false,
  impersonation = null as typeof activeImpersonation | null,
  impersonated = { full_name: 'Ion Ionescu', email: 'ion@example.ro' } as {
    full_name: string | null;
    email: string;
  } | null,
  mfaSatisfied = true,
  choices = () => Response.json([]),
} = {}) {
  mockSignedInUpstream({
    'PATCH /rest/v1/impersonations': () => new Response(null, { status: 204 }),
    '/rest/v1/rpc/current_impersonation': () => Response.json(impersonation),
    '/rest/v1/rpc/member_mfa_satisfied': () => Response.json(mfaSatisfied),
    '/rest/v1/rpc/my_analytics_choices': choices,
    '/rest/v1/rpc/set_analytics_choice': choices,
    '/rest/v1/rpc/organization_member_list': () =>
      impersonated
        ? Response.json({ user_id: targetMemberId, ...impersonated })
        : Response.json({ code: '42501', message: 'permission denied' }, { status: 403 }),
    '/rest/v1/rpc/current_membership': () =>
      !mfaSatisfied
        ? databaseError('MFA01', 'aal2_required')
        : member
          ? [
              membershipRow({
                user_id: memberUserId,
                organization_id: organization.id,
                role,
                access,
              }),
            ]
          : [],
    '/rest/v1/rpc/current_organization_has_offers': () =>
      offers === 'error'
        ? Response.json({ code: '42883', message: 'missing' }, { status: 404 })
        : Response.json(offers),
    '/rest/v1/subscriptions': ({ url }) =>
      Response.json(
        url.searchParams.get('organization_id') === `eq.${organization.id}` ? subscription : null
      ),
    '/rest/v1/rpc/credit_balance': () => ({
      granted: 0,
      used: 640,
      shortfall: 0,
      balance: 860,
      gift_left: 8640,
      extra: extras ? 200 : 0,
      extra_left: extras ? 50 : 0,
    }),
    '/rest/v1/rpc/employees_over_step': () => Response.json(overStep),
    '/rest/v1/usage_extras': () => Response.json(extras ? { ceiling_cents: 1000 } : null),
    '/rest/v1/rpc/sms_period_usage': () =>
      extras ? { used: 340, overage: 40, granted: 0 } : { used: 252, overage: 0, granted: 0 },
    '/rest/v1/rpc/my_open_invitations': () => [
      {
        organization_name: 'Alt SSM SRL',
        inviter_name: null,
        role: 'specialist',
        expires_at: '2026-09-25T10:00:00+00:00',
      },
    ],
    // The policies show a participant other organizations too; only the membership's answers.
    '/rest/v1/organizations': ({ url }) =>
      Response.json(url.searchParams.get('id') === `eq.${organization.id}` ? organization : null),
    'GET /rest/v1/profiles': () => Response.json(profile),
    'PATCH /rest/v1/profiles': () => Response.json(profile && { ...profile, full_name: 'Ana P.' }),
    'POST /rest/v1/profiles': () => ({
      ...profileRow,
      full_name: 'Ana P.',
      terms_version: null,
      terms_accepted_at: null,
    }),
  });
}

const request = (path: string, init: RequestInit = {}, bindings = env, token = testAccessToken) =>
  apiRequest(path, { ...init, token, headers: { 'Content-Type': 'application/json' } }, bindings);

const adminMetadata = { provider: 'email', role: 'admin' };
const tokenFor = (aal: 'aal1' | 'aal2', appMetadata: object = { provider: 'email' }) =>
  accessTokenAt(aal, user.id, { app_metadata: appMetadata });
const asAdmin = (path: string) => request(path, {}, env, tokenFor('aal2', adminMetadata));
const upstreamPaths = () => fetchMock.mock.calls.map(([input]) => new URL(String(input)).pathname);

const profileWrites = () =>
  fetchMock.mock.calls
    .filter(
      ([input, init]) => String(input).includes('/rest/v1/profiles') && init?.method !== 'GET'
    )
    .map(([input, init]) => ({
      method: init?.method,
      url: new URL(String(input)),
      body: JSON.parse(init?.body as string),
    }));

stubFetch();

describe('GET /me', () => {
  it('returns the profile and the organization with the role', async () => {
    mockUpstream();

    const response = await request('/me');

    expect(response.status).toBe(200);
    expect(meResponseSchema.parse(await response.json())).toEqual({
      user,
      profile: {
        fullName: 'Ana Popescu',
        professionalTitle: null,
        termsVersion: '2026-09',
        termsAcceptedAt: '2026-09-18T10:00:00.000Z',
      },
      membership: { organization, role: 'owner' },
      impersonation: null,
      subscription: null,
      smsThisMonth: null,
      creditsThisMonth: null,
      employeesOverStep: null,
      features: { offers: true, radar: true },
      analyticsChoices: {
        grantedByDefault: analyticsGrantedByDefault,
        analytics: null,
        replay: null,
      },
    });
  });

  it("says whether the organization's plan has offers, as the database decides", async () => {
    mockUpstream({ subscription: { ...trialRow, plan: 'start', status: 'active' }, offers: false });
    expect(meResponseSchema.parse(await (await request('/me')).json()).features).toEqual({
      offers: false,
      radar: false,
    });
  });

  it('says Radar is absent where its switch is off, as in production until it is turned on', async () => {
    mockUpstream();
    for (const bindings of [
      { ...env, ENVIRONMENT: 'production' },
      { ...env, ENVIRONMENT: 'non-prod', RADAR_ENABLED: 'false' },
    ]) {
      const response = await request('/me', {}, bindings);
      expect(meResponseSchema.parse(await response.json()).features).toEqual({
        offers: true,
        radar: false,
      });
    }
    const on = await request('/me', {}, { ...env, ENVIRONMENT: 'non-prod', RADAR_ENABLED: 'true' });
    expect(meResponseSchema.parse(await on.json()).features).toEqual({ offers: true, radar: true });
  });

  it('leaves the plan features out instead of failing the page when they cannot be read', async () => {
    mockUpstream({ offers: 'error' });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await request('/me');
    expect(response.status).toBe(200);
    expect(meResponseSchema.parse(await response.json()).features).toBeNull();
  });

  it('reports a trial with its end and full access', async () => {
    mockUpstream({ subscription: trialRow });

    const response = await request('/me');

    expect(meResponseSchema.parse(await response.json()).subscription).toEqual({
      plan: 'profesional',
      planChosen: false,
      step: null,
      status: 'trialing',
      trialEndsAt: '2026-11-25T10:00:00.000Z',
      accessUntil: '2026-11-25T10:00:00.000Z',
      access: 'full',
      deletesAt: null,
    });
  });

  it('names the plan chosen during a trial, which carries on until the first charge', async () => {
    mockUpstream({
      subscription: {
        ...trialRow,
        plan: 'start',
        stripe_subscription_id: 'sub_123',
        employee_step: 500,
      },
    });

    const response = await request('/me');

    expect(meResponseSchema.parse(await response.json()).subscription).toMatchObject({
      plan: 'start',
      planChosen: true,
      step: 500,
      status: 'trialing',
    });
  });

  it('reports when a read-only organization is deleted, 30 days after its access ended', async () => {
    mockUpstream({ subscription: trialRow, access: 'read_only' });

    const response = await request('/me');

    expect(meResponseSchema.parse(await response.json()).subscription).toMatchObject({
      access: 'read_only',
      deletesAt: '2026-12-25T10:00:00.000Z',
    });
  });

  describe("the month's signing codes by SMS", () => {
    const paidRow = {
      ...trialRow,
      plan: 'profesional',
      status: 'active',
      created_at: '2026-09-14T09:00:00+00:00',
      stripe_subscription_id: 'sub_123',
      stripe_customer_id: 'cus_123',
      tester_allowances: false,
      first_paid_at: '2026-10-14T09:00:00+00:00',
      billing_anchor_at: '2026-10-14T09:00:00+00:00',
      current_period_end: '2026-11-14T09:00:00+00:00',
      employee_step: 1500,
    };

    it('counts them, and the credits, as the Abonament tab does, for the bar on every page', async () => {
      mockUpstream({ subscription: paidRow });

      const response = await request('/me');

      const me = meResponseSchema.parse(await response.json());
      expect(me.smsThisMonth).toMatchObject({ used: 252, included: 300, state: 'near' });
      expect(me.creditsThisMonth).toMatchObject({
        used: 640,
        included: 3250,
        left: 860,
        giftLeft: 8640,
        state: 'ok',
      });
    });

    it("gives the owner the extras' counts, and a colleague only that extras are on", async () => {
      mockUpstream({ subscription: paidRow, extras: true });
      const owner = meResponseSchema.parse(await (await request('/me')).json());
      expect(owner.smsThisMonth).toMatchObject({ used: 340, overage: 40, extrasOn: true });
      expect(owner.creditsThisMonth).toMatchObject({ extra: 200, extrasOn: true });

      mockUpstream({ subscription: paidRow, extras: true, role: 'specialist' });
      const colleague = meResponseSchema.parse(await (await request('/me')).json());
      expect(colleague.smsThisMonth).toMatchObject({
        used: 300,
        overage: 0,
        extrasOn: true,
        state: 'extra',
      });
      expect(colleague.creditsThisMonth).toMatchObject({ extra: 0, extraLeft: 0, extrasOn: true });
    });

    it('says since when the employees are over the step and the last day to add one', async () => {
      mockUpstream({
        subscription: paidRow,
        overStep: {
          employees: 1512,
          employee_limit: 1500,
          over_since: '2026-11-02T10:00:00+00:00',
          last_day: '2026-12-02',
          blocked: false,
        },
      });

      const response = await request('/me');

      const me = meResponseSchema.parse(await response.json());
      expect(me.employeesOverStep).toEqual({
        since: '2026-11-02T10:00:00.000Z',
        lastDay: '2026-12-02',
        blocked: false,
      });
    });

    it('says none goes during a trial without a plan', async () => {
      mockUpstream({ subscription: trialRow });

      const response = await request('/me');

      const me = meResponseSchema.parse(await response.json());
      expect(me.smsThisMonth?.state).toBe('none');
      expect(me.creditsThisMonth).toMatchObject({ included: 300, period: 'trial' });
    });

    it('leaves the count out instead of failing the page when it cannot be read', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      mockUpstream({ subscription: paidRow });

      const response = await request('/me', {}, { ...env, SUPABASE_SECRET_KEY: undefined });

      expect(response.status).toBe(200);
      const me = meResponseSchema.parse(await response.json());
      expect(me.smsThisMonth).toBeNull();
      expect(me.creditsThisMonth).toBeNull();
      expect(me.employeesOverStep).toBeNull();
    });
  });

  it('reads the organization by the membership, not by what the policies show', async () => {
    mockUpstream();

    await request('/me');

    const organizations = fetchMock.mock.calls
      .map(([input]) => new URL(input instanceof Request ? input.url : String(input)))
      .filter((url) => url.pathname === '/rest/v1/organizations');
    expect(organizations).toHaveLength(1);
    expect(organizations[0]!.searchParams.get('id')).toBe(`eq.${organization.id}`);
  });

  it('answers an account without a membership or a profile instead of refusing it', async () => {
    mockUpstream({ profile: null, member: false });

    const response = await request('/me');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      user,
      profile: null,
      membership: null,
      impersonation: null,
      subscription: null,
      smsThisMonth: null,
      creditsThisMonth: null,
      employeesOverStep: null,
      features: null,
      analyticsChoices: {
        grantedByDefault: analyticsGrantedByDefault,
        analytics: null,
        replay: null,
      },
    });
  });

  it('reports impersonation using the effective member while preserving the real caller', async () => {
    mockUpstream({
      memberUserId: targetMemberId,
      impersonation: activeImpersonation,
    });

    const response = await asAdmin('/me');

    expect(meResponseSchema.parse(await response.json())).toMatchObject({
      user,
      membership: { organization },
      impersonation: {
        targetMemberId,
        targetOrganizationId: organization.id,
        expiresAt: '2026-11-11T11:00:00.123Z',
        targetName: 'Ion Ionescu',
      },
    });
    expect(upstreamPaths()).toContain('/rest/v1/rpc/current_impersonation');
  });

  it('reports the impersonation of a member who has left their organization, to end it', async () => {
    mockUpstream({
      member: false,
      impersonation: activeImpersonation,
    });

    const response = await asAdmin('/me');

    expect(meResponseSchema.parse(await response.json())).toMatchObject({
      membership: null,
      impersonation: {
        targetMemberId,
        targetOrganizationId: null,
        expiresAt: '2026-11-11T11:00:00.123Z',
        targetName: null,
      },
    });
    expect(upstreamPaths()).not.toContain('/rest/v1/rpc/organization_member_list');
  });

  it('names the impersonated member by their email without a name, and by nothing when unread', async () => {
    mockUpstream({
      memberUserId: targetMemberId,
      impersonation: activeImpersonation,
      impersonated: { full_name: null, email: 'ion@example.ro' },
    });
    const byEmail = meResponseSchema.parse(await (await asAdmin('/me')).json());
    expect(byEmail.impersonation?.targetName).toBe('ion@example.ro');

    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockUpstream({
      memberUserId: targetMemberId,
      impersonation: activeImpersonation,
      impersonated: null,
    });
    const response = await asAdmin('/me');
    expect(response.status).toBe(200);
    expect(meResponseSchema.parse(await response.json()).impersonation?.targetName).toBeNull();
  });

  it('reports no impersonation when it ended between the two reads', async () => {
    mockUpstream({ memberUserId: targetMemberId, impersonation: null });

    const response = await asAdmin('/me');

    expect(meResponseSchema.parse(await response.json()).impersonation).toBeNull();
  });

  it('refuses an enrolled member at aal1 with 403 aal2_required', async () => {
    mockUpstream({ mfaSatisfied: false });

    const response = await request('/me');

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ reason: 'aal2_required' });
  });

  it('allows an enrolled member at aal2', async () => {
    mockUpstream({ mfaSatisfied: true });

    const response = await request('/me', {}, env, tokenFor('aal2'));

    expect(response.status).toBe(200);
  });

  it('reads no impersonation for someone who cannot have one', async () => {
    mockUpstream({ impersonation: activeImpersonation });

    const response = await request('/me', {}, env, tokenFor('aal2'));

    expect(meResponseSchema.parse(await response.json()).impersonation).toBeNull();
    expect(upstreamPaths()).not.toContain('/rest/v1/rpc/current_impersonation');
  });
});

const replayRefused = {
  purpose: 'replay',
  granted: false,
  notice_version: '2026-12-17',
  chosen_at: '2026-12-18T09:00:00.123456+00:00',
};
const choicesAfterRefusal = {
  grantedByDefault: analyticsGrantedByDefault,
  analytics: null,
  replay: { granted: false, noticeVersion: '2026-12-17', chosenAt: '2026-12-18T09:00:00.123Z' },
};

describe("the caller's analytics choices", () => {
  const choose = (purpose: string, body: object, token?: string) =>
    request(
      `/me/analytics-choices/${purpose}`,
      { method: 'PUT', body: JSON.stringify(body) },
      env,
      token
    );

  it('tells a stored refusal from a purpose never answered', async () => {
    mockUpstream({ choices: () => Response.json([replayRefused]) });

    const me = meResponseSchema.parse(await (await request('/me')).json());

    expect(me.analyticsChoices).toEqual(choicesAfterRefusal);
    const [read] = callsTo('/rest/v1/rpc/my_analytics_choices');
    expect(read?.body).toEqual({ p_application: 'app' });
    expect(read?.headers.get('Authorization')).toBe(`Bearer ${testAccessToken}`);
  });

  it('answers null instead of the default, or a failed page, when they cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockUpstream({ choices: () => databaseError('57014', 'canceling statement', 500) });

    const response = await request('/me');

    expect(response.status).toBe(200);
    expect(meResponseSchema.parse(await response.json()).analyticsChoices).toBeNull();
  });

  it('saves a choice for the app, with the notice shown, and answers both', async () => {
    mockUpstream({ choices: () => Response.json([replayRefused]) });

    const response = await choose('replay', { granted: false, noticeVersion: '2026-12-17' });

    expect(response.status).toBe(200);
    expect(analyticsChoicesSchema.parse(await response.json())).toEqual(choicesAfterRefusal);
    expect(callsTo('/rest/v1/rpc/set_analytics_choice')[0]?.body).toEqual({
      p_application: 'app',
      p_purpose: 'replay',
      p_granted: false,
      p_notice_version: '2026-12-17',
    });
  });

  it('asks for no membership, so a read-only organization does not stop it', async () => {
    mockUpstream({ subscription: trialRow, access: 'read_only' });

    const response = await choose('analytics', { granted: false, noticeVersion: '2026-12-17' });

    expect(response.status).toBe(200);
    expect(upstreamPaths()).not.toContain('/rest/v1/rpc/current_membership');
  });

  it.each([
    ['support', { granted: true, noticeVersion: '2026-12-17' }],
    ['replay', { granted: 'yes', noticeVersion: '2026-12-17' }],
    ['replay', { granted: true }],
    ['replay', { granted: true, noticeVersion: 'latest' }],
    ['replay', { granted: true, noticeVersion: '2099-12-31' }],
  ])('refuses %s with %o', async (purpose, body) => {
    mockUpstream();
    expect((await choose(purpose, body)).status).toBe(400);
    expect(callsTo('/rest/v1/rpc/set_analytics_choice')).toEqual([]);
  });

  it('answers 401 once the session has ended', async () => {
    mockUpstream({ choices: () => databaseError('SES01', 'session_ended') });
    const response = await choose('replay', { granted: true, noticeVersion: '2026-12-17' });
    expect(response.status).toBe(401);
  });
});

describe('DELETE /me/impersonation', () => {
  const end = (token: string) => apiRequest('/me/impersonation', { method: 'DELETE', token }, env);
  const writes = () =>
    fetchMock.mock.calls.filter(([input]) => String(input).includes('/rest/v1/'));

  it('ends the platform admin’s active impersonation with his own token', async () => {
    mockUpstream();
    const token = tokenFor('aal2', adminMetadata);

    const response = await end(token);

    expect(response.status).toBe(204);
    const [[input, init]] = writes() as [[string, RequestInit]];
    const url = new URL(input);
    expect(init.method).toBe('PATCH');
    expect(url.pathname).toBe('/rest/v1/impersonations');
    expect(url.searchParams.get('admin_user_id')).toBe(`eq.${user.id}`);
    expect(url.searchParams.get('ended_at')).toBe('is.null');
    expect(new Headers(init.headers).get('Authorization')).toBe(`Bearer ${token}`);
  });

  it.each([
    ['a member', { provider: 'email' }, 'aal2'],
    ['an admin signed in with the password alone', { provider: 'email', role: 'admin' }, 'aal1'],
  ] as const)('refuses %s', async (_, appMetadata, aal) => {
    mockUpstream();

    const response = await end(tokenFor(aal, appMetadata));

    expect(response.status).toBe(403);
    expect(writes()).toEqual([]);
  });
});

describe('GET /me/support-identity', () => {
  it('signs only the verified caller ID', async () => {
    mockUpstream();
    const secret = 'test-support-secret';

    const response = await request(
      '/me/support-identity',
      {},
      {
        ...env,
        POSTHOG_SUPPORT_SECRET_KEY: secret,
      }
    );

    expect(response.status).toBe(200);
    expect(supportIdentitySchema.parse(await response.json())).toEqual({
      distinctId: user.id,
      hash: '479f4b157ac17b5f3fbf9ed7a2987a43ef5140d87b950c9ccdc8e1a43a32d768',
    });
  });

  it('refuses an enrolled member at aal1 on support identity without calling HMAC', async () => {
    mockUpstream({ mfaSatisfied: false });

    const response = await request(
      '/me/support-identity',
      {},
      { ...env, POSTHOG_SUPPORT_SECRET_KEY: 'test-support-secret' }
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ reason: 'aal2_required' });
  });

  it('does not issue unsigned identities when Support is unconfigured', async () => {
    mockUpstream();

    const response = await request('/me/support-identity');

    expect(response.status).toBe(503);
  });
});

describe('PATCH /me/profile', () => {
  it('renames the caller, touching only their own row and only the name', async () => {
    mockUpstream();

    const response = await request('/me/profile', {
      method: 'PATCH',
      body: JSON.stringify({ fullName: '  Ana P.  ' }),
    });

    expect(response.status).toBe(200);
    expect(profileSchema.parse(await response.json()).fullName).toBe('Ana P.');
    const [write, ...rest] = profileWrites();
    expect(rest).toEqual([]);
    expect(write?.method).toBe('PATCH');
    expect(write?.url.searchParams.get('user_id')).toBe(`eq.${user.id}`);
    expect(write?.body).toEqual({ full_name: 'Ana P.' });
  });

  it('sets the professional title when given, and clears it with null', async () => {
    mockUpstream();

    for (const professionalTitle of ['  Evaluator autorizat ', null]) {
      const response = await request('/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: 'Ana P.', professionalTitle }),
      });
      expect(response.status).toBe(200);
    }

    expect(profileWrites().map((write) => write.body)).toEqual([
      { full_name: 'Ana P.', professional_title: 'Evaluator autorizat' },
      { full_name: 'Ana P.', professional_title: null },
    ]);
  });

  it('creates the profile for an account that has none', async () => {
    mockUpstream({ profile: null });

    const response = await request('/me/profile', {
      method: 'PATCH',
      body: JSON.stringify({ fullName: 'Ana P.' }),
    });

    expect(response.status).toBe(200);
    expect(profileWrites().map((write) => [write.method, write.body])).toEqual([
      ['PATCH', { full_name: 'Ana P.' }],
      ['POST', { user_id: user.id, full_name: 'Ana P.' }],
    ]);
  });

  it('rejects a name that is too short', async () => {
    mockUpstream();

    const response = await request('/me/profile', {
      method: 'PATCH',
      body: JSON.stringify({ fullName: ' A ' }),
    });

    expect(response.status).toBe(400);
    expect(profileWrites()).toEqual([]);
  });
});

describe('GET /me/invitations', () => {
  it('lists open invitations for the caller without an id or a token', async () => {
    mockUpstream({ member: false });

    const response = await request('/me/invitations');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      items: [
        {
          organizationName: 'Alt SSM SRL',
          inviterName: null,
          role: 'specialist',
          expiresAt: '2026-09-25T10:00:00.000Z',
        },
      ],
    });
  });
});
