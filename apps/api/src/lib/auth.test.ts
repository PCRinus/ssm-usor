import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../app';
import { apiRequest } from '../test/request';
import {
  callsTo,
  databaseError,
  fetchMock,
  membershipRow,
  routeUpstream,
  signingKeyRoutes,
  stubFetch,
  testEnv,
  testUser,
} from '../test/upstream';
import {
  accessTokenClaims,
  signAccessToken,
  signingKeyPair,
  type TestClaims,
  testJwks,
  testSigningKeyId,
  testSupabaseUrl,
} from './access-token.fixture';
import { forgetSigningKeys, requireAuth } from './auth';
import { requireMembership } from './membership';
import { requireParticipant } from './participant';

const jwksPath = '/auth/v1/.well-known/jwks.json';
const openidPath = '/auth/v1/.well-known/openid-configuration';
const env = testEnv();

function appWithProbes() {
  const app = createApp();
  app.get('/probe/auth', requireAuth, (c) =>
    c.json({ user: c.get('user'), platformAdmin: c.get('platformAdmin') })
  );
  app.get('/probe/member', requireAuth, requireMembership, (c) => c.json(c.get('membership')));
  app.get('/probe/participant', requireAuth, requireParticipant, (c) => c.body(null, 204));
  return app;
}

const probe = (path: string, token: string) =>
  apiRequest(`/probe/${path}`, { token, app: appWithProbes() }, env);

const tokenWith = (overrides: TestClaims) => signAccessToken(accessTokenClaims(overrides));

stubFetch();

beforeEach(() => {
  routeUpstream(signingKeyRoutes, {
    '/rest/v1/rpc/current_membership': () => [membershipRow()],
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the token check', () => {
  it('accepts a token signed with the project’s key and fills the caller from its claims', async () => {
    const response = await probe('auth', tokenWith({ aal: 'aal2' }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      user: { id: testUser.id, email: testUser.email },
      platformAdmin: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gives an admin’s power to the admin claim only past the second factor', async () => {
    const admin = { app_metadata: { provider: 'email', role: 'admin' } };
    const platformAdmin = async (claims: TestClaims) => {
      const body = (await (await probe('auth', tokenWith(claims))).json()) as {
        platformAdmin: boolean;
      };
      return body.platformAdmin;
    };

    expect(await platformAdmin({ ...admin, aal: 'aal1' })).toBe(false);
    expect(await platformAdmin({ ...admin, aal: 'aal2' })).toBe(true);
    expect(await platformAdmin({ user_metadata: { role: 'admin' }, aal: 'aal2' })).toBe(false);
  });

  it.each([
    ['an expired token', { exp: Math.floor(Date.now() / 1000) - 1 }],
    ['a token without an expiry', { exp: undefined }],
    ['another project’s token', { iss: 'https://other.supabase.co/auth/v1' }],
    ['a token for another audience', { aud: 'anon' }],
    ['an anonymous sign-in', { is_anonymous: true }],
    ['a token without a subject', { sub: undefined }],
    ['a token minted for the secret key’s role', { role: 'service_role' }],
    ['a token minted for the publishable key’s role', { role: 'anon' }],
    ['a token not valid yet', { nbf: Math.floor(Date.now() / 1000) + 300 }],
  ])('refuses %s', async (_, overrides) => {
    const response = await probe('auth', tokenWith(overrides));

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: 'unauthorized' });
  });

  it('matches the issuer when the project URL is configured with a trailing slash', async () => {
    const response = await apiRequest(
      '/probe/auth',
      { token: signAccessToken(), app: appWithProbes() },
      testEnv({ SUPABASE_URL: `${testSupabaseUrl}/` })
    );

    expect(response.status).toBe(200);
  });

  it('accepts a token issued a moment ahead of this clock', async () => {
    const ahead = tokenWith({ iat: Math.floor(Date.now() / 1000) + 30 });

    expect((await probe('auth', ahead)).status).toBe(200);
  });

  it('refuses a token signed by another key under the project’s key id', async () => {
    const forger = signingKeyPair(testSigningKeyId);

    const response = await probe('auth', signAccessToken(accessTokenClaims(), forger));

    expect(response.status).toBe(401);
  });

  it('refuses a token whose claims were changed after signing', async () => {
    const [header, , signature] = signAccessToken().split('.');
    const claims = Buffer.from(
      JSON.stringify(accessTokenClaims({ app_metadata: { role: 'admin' }, aal: 'aal2' }))
    ).toString('base64url');

    expect((await probe('auth', `${header}.${claims}.${signature}`)).status).toBe(401);
  });

  it.each([
    ['no algorithm at all', { alg: 'none' }],
    ['a shared-secret algorithm', { alg: 'HS256' }],
  ])('refuses a token that names %s', async (_, header) => {
    expect(
      (await probe('auth', signAccessToken(accessTokenClaims(), undefined, header))).status
    ).toBe(401);
  });

  it('refuses a token without a key id', async () => {
    const token = signAccessToken(accessTokenClaims(), undefined, { kid: undefined });

    expect((await probe('auth', token)).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('the signing keys', () => {
  beforeEach(() => {
    forgetSigningKeys();
  });

  it('are fetched once from the project and kept for the next requests', async () => {
    expect((await probe('auth', signAccessToken())).status).toBe(200);
    expect((await probe('auth', signAccessToken())).status).toBe(200);

    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      `${testSupabaseUrl}${jwksPath}`,
      `${testSupabaseUrl}${openidPath}`,
    ]);
  });

  it('uses the issuer published by OpenID configuration behind a custom domain', async () => {
    const customDomain = 'https://auth.ssmusor.ro';
    const canonicalIssuer = 'https://project-ref.supabase.co/auth/v1';
    routeUpstream({
      [jwksPath]: () => testJwks,
      [openidPath]: () => ({ issuer: `${canonicalIssuer}/` }),
    });
    const probeCustom = (claims: TestClaims) =>
      apiRequest(
        '/probe/auth',
        { token: tokenWith(claims), app: appWithProbes() },
        testEnv({ SUPABASE_URL: customDomain })
      );

    expect((await probeCustom({ iss: canonicalIssuer })).status).toBe(200);
    expect((await probeCustom({ iss: `${customDomain}/auth/v1` })).status).toBe(401);
    expect((await probeCustom({ iss: 'https://other.supabase.co/auth/v1' })).status).toBe(401);
  });

  it('are fetched again for a key id they do not hold, which is how a rotated key first shows', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const rotated = signingKeyPair('rotated-key');
    let keys = testJwks.keys;
    routeUpstream({ [jwksPath]: () => ({ keys }) }, signingKeyRoutes);
    expect((await probe('auth', signAccessToken())).status).toBe(200);

    keys = [...testJwks.keys, rotated.jwk];
    vi.advanceTimersByTime(31_000);
    const response = await probe('auth', signAccessToken(accessTokenClaims(), rotated));

    expect(response.status).toBe(200);
    expect(callsTo(jwksPath)).toHaveLength(2);
  });

  it('are not fetched again for an unknown key id within half a minute of the last fetch', async () => {
    const unknown = signingKeyPair('unknown-key');
    expect((await probe('auth', signAccessToken())).status).toBe(200);

    expect((await probe('auth', signAccessToken(accessTokenClaims(), unknown))).status).toBe(401);
    expect((await probe('auth', signAccessToken(accessTokenClaims(), unknown))).status).toBe(401);
    expect(callsTo(jwksPath)).toHaveLength(1);
  });

  it('are fetched again after ten minutes, and the known key is kept, with a log, if that fetch fails', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let up = true;
    routeUpstream(
      {
        [jwksPath]: () => (up ? testJwks : Response.json({}, { status: 503 })),
      },
      signingKeyRoutes
    );
    expect((await probe('auth', signAccessToken())).status).toBe(200);

    vi.advanceTimersByTime(11 * 60_000);
    up = false;

    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await probe('auth', signAccessToken())).status).toBe(200);
    expect(callsTo(jwksPath)).toHaveLength(2);
    expect(logged).toHaveBeenCalledWith(
      'Fetching the token signing keys failed: The signing keys answered 503.'
    );
  });

  it('are fetched at most once every five seconds while a refresh keeps failing', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let up = true;
    routeUpstream(
      {
        [jwksPath]: () => (up ? testJwks : Response.json({}, { status: 503 })),
      },
      signingKeyRoutes
    );
    expect((await probe('auth', signAccessToken())).status).toBe(200);
    vi.advanceTimersByTime(11 * 60_000);
    up = false;

    for (let i = 0; i < 5; i++) expect((await probe('auth', signAccessToken())).status).toBe(200);
    expect(callsTo(jwksPath)).toHaveLength(2);

    vi.advanceTimersByTime(5_001);
    for (let i = 0; i < 5; i++) expect((await probe('auth', signAccessToken())).status).toBe(200);
    expect(callsTo(jwksPath)).toHaveLength(3);
  });

  it('keeps the refresh alive on its first request and verifies each waiting token separately', async () => {
    let answer: (response: Response) => void = () => {};
    routeUpstream(
      { [jwksPath]: () => new Promise<Response>((resolve) => (answer = resolve)) },
      signingKeyRoutes
    );
    const app = appWithProbes();
    const owner = vi.fn<(work: Promise<unknown>) => void>();
    const follower = vi.fn();
    const request = (waitUntil: typeof owner, token = signAccessToken()) =>
      app.request('/probe/auth', { headers: { Authorization: `Bearer ${token}` } }, env, {
        waitUntil,
        passThroughOnException() {},
        props: {},
      });
    const first = request(owner);
    await vi.waitFor(() => expect(callsTo(jwksPath)).toHaveLength(1));
    const second = request(follower);
    const expired = request(follower, tokenWith({ exp: 1 }));
    expect(owner).toHaveBeenCalledTimes(1);
    const done = owner.mock.calls[0]![0];
    const settled = vi.fn();
    void done.then(settled);
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    answer(Response.json(testJwks));
    await done;
    expect(settled).toHaveBeenCalledOnce();
    expect((await first).status).toBe(200);
    expect((await second).status).toBe(200);
    expect((await expired).status).toBe(401);
    expect((await request(follower)).status).toBe(200);
    expect(follower).not.toHaveBeenCalled();
    expect(callsTo(jwksPath)).toHaveLength(1);
  });

  it('are fetched once for a burst of first requests on a cold isolate', async () => {
    let answer: (response: Response) => void = () => {};
    routeUpstream(
      {
        [jwksPath]: () => new Promise<Response>((resolve) => (answer = resolve)),
      },
      signingKeyRoutes
    );

    const pending = Array.from({ length: 8 }, () => probe('auth', signAccessToken()));
    await vi.waitFor(() => expect(callsTo(jwksPath)).toHaveLength(1));
    answer(Response.json(testJwks));
    const statuses = (await Promise.all(pending)).map((response) => response.status);

    expect(statuses).toEqual(Array(8).fill(200));
    expect(callsTo(jwksPath)).toHaveLength(1);
    expect(callsTo(openidPath)).toHaveLength(1);
  });

  it('are fetched once for a burst of tokens naming unknown key ids', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    expect((await probe('auth', signAccessToken())).status).toBe(200);
    vi.advanceTimersByTime(31_000);

    const junk = Array.from({ length: 8 }, (_, i) =>
      probe('auth', signAccessToken(accessTokenClaims(), signingKeyPair(`junk-${i}`)))
    );
    const statuses = (await Promise.all(junk)).map((response) => response.status);

    expect(statuses).toEqual(Array(8).fill(401));
    expect(callsTo(jwksPath)).toHaveLength(2);
  });

  it('are not waited on past four seconds when a fetch never settles, and the next request fetches again', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    let calls = 0;
    routeUpstream(
      {
        [jwksPath]: () =>
          ++calls === 1 ? new Promise<Response>(() => {}) : Response.json(testJwks),
      },
      signingKeyRoutes
    );

    const first = probe('auth', signAccessToken());
    await vi.waitFor(() => expect(callsTo(jwksPath)).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(4_001);

    expect((await first).status).toBe(503);
    expect((await probe('auth', signAccessToken())).status).toBe(200);
    expect(callsTo(jwksPath)).toHaveLength(2);
  });

  it('leave the request unanswered with 503, not 401, when they cannot be fetched', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    routeUpstream({ [jwksPath]: () => Response.json({}, { status: 500 }) }, signingKeyRoutes);

    const response = await probe('auth', signAccessToken());

    expect(response.status).toBe(503);
  });

  it.each([
    [
      'an outage',
      () => Response.json({}, { status: 503 }),
      'The OpenID configuration answered 503.',
    ],
    ['no issuer', () => ({}), 'The OpenID configuration named no issuer.'],
  ])('answers 503 when OpenID configuration returns %s', async (_, answer, detail) => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    routeUpstream({ [openidPath]: answer }, signingKeyRoutes);

    const response = await probe('auth', signAccessToken());

    expect(response.status).toBe(503);
    expect(logged).toHaveBeenCalledWith(`Fetching the token signing keys failed: ${detail}`);
  });

  it('keeps the known keys and issuer when only the OpenID configuration refresh fails', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let openidUp = true;
    routeUpstream(
      {
        [openidPath]: () =>
          openidUp ? { issuer: `${testSupabaseUrl}/auth/v1` } : Response.json({}, { status: 503 }),
      },
      signingKeyRoutes
    );
    expect((await probe('auth', signAccessToken())).status).toBe(200);

    vi.advanceTimersByTime(11 * 60_000);
    openidUp = false;

    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await probe('auth', signAccessToken())).status).toBe(200);
    expect(callsTo(openidPath)).toHaveLength(2);
    expect(logged).toHaveBeenCalledWith(
      'Fetching the token signing keys failed: The OpenID configuration answered 503.'
    );
  });
});

describe('a token whose session has ended', () => {
  const sessionEnded = () => databaseError('SES01', 'session_ended');

  it('is refused with 401 by the membership lookup a member route makes anyway', async () => {
    routeUpstream({ '/rest/v1/rpc/current_membership': sessionEnded });

    const response = await probe('member', signAccessToken());

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: 'unauthorized' });
    expect(fetchMock.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
      '/rest/v1/rpc/current_membership',
    ]);
  });

  it('is told apart from an account without a membership, which gets 403', async () => {
    routeUpstream({ '/rest/v1/rpc/current_membership': () => [] });

    const response = await probe('member', signAccessToken());

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: 'forbidden' });
  });

  it('is refused with 401 by the participations lookup on the portal', async () => {
    routeUpstream({
      '/rest/v1/rpc/accept_participant_invitations': () => 0,
      '/rest/v1/rpc/current_participations': sessionEnded,
    });

    expect((await probe('participant', signAccessToken())).status).toBe(401);
  });

  it('is refused with 401 by GET /me, which reads with the secret key', async () => {
    routeUpstream({
      '/rest/v1/rpc/current_membership': sessionEnded,
      '/rest/v1/rpc/my_analytics_choices': () => [],
      '/rest/v1/*': () => Response.json(null),
    });

    expect((await apiRequest('/me', {}, env)).status).toBe(401);
  });
});
