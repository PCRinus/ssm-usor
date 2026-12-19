import {
  apiErrorResponseSchema,
  type MailService,
  twoFactorRecoverResponseSchema,
  twoFactorRecoveryCodesResponseSchema,
  twoFactorRecoveryStatusSchema,
} from '@ssm-usor/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../app';
import { accessTokenAt } from '../../lib/access-token.fixture';
import { apiRequest } from '../../test/request';
import {
  routeUpstream,
  stubFetch,
  testEnv,
  testSecretKey,
  testUser,
  upstreamCalls,
} from '../../test/upstream';
import { hashRecoveryCode } from './two-factor';

const sendTwoFactorReset = vi.fn<MailService['sendTwoFactorReset']>();
const mail = { sendTwoFactorReset } as unknown as MailService;
const env = testEnv({
  SUPABASE_SECRET_KEY: testSecretKey,
  APP_ORIGIN: 'http://localhost:5173',
  MAIL: mail,
});
const factorId = 'f1111111-1111-4111-8111-111111111111';

const aal2Token = accessTokenAt('aal2', testUser.id);
const aal1Token = accessTokenAt('aal1', testUser.id);

type Factor = { id: string; factor_type: string; status: string };
let sessionActive = true;
let factors: Factor[] = [];
let storedHashes: string[] = [];
let consumeResult: { status: string; remaining: number; retry_after_seconds: number } = {
  status: 'invalid',
  remaining: 10,
  retry_after_seconds: 0,
};

function mockUpstream() {
  routeUpstream({
    '/rest/v1/rpc/session_is_active': () => Response.json(sessionActive),
    '/rest/v1/rpc/mfa_recovery_status': () =>
      Response.json([
        {
          remaining: storedHashes.length,
          generated_at: storedHashes.length > 0 ? '2026-12-20T10:00:00+00:00' : null,
        },
      ]),
    '/rest/v1/rpc/replace_mfa_recovery_codes': ({ body }) => {
      const hashes = (body as { p_code_hashes: string[] }).p_code_hashes;
      storedHashes = [...hashes];
      return Response.json([
        { remaining: hashes.length, generated_at: '2026-12-20T10:00:00+00:00' },
      ]);
    },
    '/rest/v1/rpc/clear_mfa_recovery_codes': () => {
      storedHashes = [];
      return new Response(null, { status: 204 });
    },
    '/rest/v1/rpc/consume_mfa_recovery_code': ({ body }) => {
      const hash = (body as { p_code_hash: string }).p_code_hash;
      if (storedHashes.includes(hash)) {
        storedHashes = storedHashes.filter((h) => h !== hash);
        return Response.json([
          { status: 'consumed', remaining: storedHashes.length, retry_after_seconds: 0 },
        ]);
      }
      return Response.json([consumeResult]);
    },
    [`/auth/v1/admin/users/${testUser.id}/factors`]: () => Response.json(factors),
    [`/auth/v1/admin/users/${testUser.id}/factors/${factorId}`]: () => {
      factors = factors.filter((factor) => factor.id !== factorId);
      return Response.json({ id: factorId });
    },
  });
}

const request = (path: string, init: RequestInit = {}, token = aal2Token) =>
  apiRequest(
    path,
    {
      ...init,
      app: createApp(),
      token,
      client: null,
    },
    env
  );

stubFetch();

beforeEach(() => {
  sessionActive = true;
  factors = [{ id: factorId, factor_type: 'totp', status: 'verified' }];
  storedHashes = [];
  consumeResult = { status: 'invalid', remaining: 10, retry_after_seconds: 0 };
  sendTwoFactorReset.mockReset().mockResolvedValue({ id: 'mail-1' });
  mockUpstream();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /me/two-factor/recovery-codes', () => {
  it('refuses aal1 sessions with 403 aal2_required', async () => {
    const response = await request('/me/two-factor/recovery-codes', {}, aal1Token);
    expect(response.status).toBe(403);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('aal2_required');
  });

  it('refuses ended sessions with 401', async () => {
    sessionActive = false;
    const response = await request('/me/two-factor/recovery-codes');
    expect(response.status).toBe(401);
  });

  it('returns remaining count and timestamp at aal2', async () => {
    storedHashes = ['h1', 'h2'];
    const response = await request('/me/two-factor/recovery-codes');
    expect(response.status).toBe(200);
    expect(twoFactorRecoveryStatusSchema.parse(await response.json())).toEqual({
      remaining: 2,
      generatedAt: '2026-12-20T10:00:00.000Z',
    });
  });
});

describe('POST /me/two-factor/recovery-codes', () => {
  it('refuses when two-factor authentication is not enabled', async () => {
    factors = [];
    const response = await request('/me/two-factor/recovery-codes', { method: 'POST' });
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('mfa_not_enrolled');
  });

  it('generates 10 unique formatted codes and stores only per-user hashes', async () => {
    const response = await request('/me/two-factor/recovery-codes', { method: 'POST' });
    expect(response.status).toBe(201);
    const body = twoFactorRecoveryCodesResponseSchema.parse(await response.json());
    expect(new Set(body.codes).size).toBe(10);
    expect(body.remaining).toBe(10);
    expect(storedHashes).toHaveLength(10);
    expect(storedHashes[0]).toBe(await hashRecoveryCode(testUser.id, body.codes[0]!));
    expect(storedHashes.join(',')).not.toContain(body.codes[0]!.replace('-', ''));
  });
});

describe('DELETE /me/two-factor/recovery-codes', () => {
  it('refuses while a verified factor is still active', async () => {
    storedHashes = ['h1'];
    const response = await request('/me/two-factor/recovery-codes', { method: 'DELETE' });
    expect(response.status).toBe(403);
    expect(storedHashes).toEqual(['h1']);
  });

  it('clears stored recovery codes once no verified factor remains', async () => {
    factors = [];
    storedHashes = ['h1'];
    const response = await request('/me/two-factor/recovery-codes', { method: 'DELETE' });
    expect(response.status).toBe(204);
    expect(storedHashes).toEqual([]);
  });
});

describe('POST /me/two-factor/recover', () => {
  it('accepts a valid recovery code at aal1, deletes TOTP factors, clears codes, and emails the owner', async () => {
    const generated = await request('/me/two-factor/recovery-codes', { method: 'POST' });
    const { codes } = twoFactorRecoveryCodesResponseSchema.parse(await generated.json());

    const response = await request(
      '/me/two-factor/recover',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: codes[0]!.toLowerCase().replace('-', ' ') }),
      },
      aal1Token
    );

    expect(response.status).toBe(200);
    expect(twoFactorRecoverResponseSchema.parse(await response.json())).toEqual({
      recovered: true,
    });
    expect(factors).toEqual([]);
    expect(storedHashes).toEqual([]);
    expect(sendTwoFactorReset).toHaveBeenCalledWith({
      to: testUser.email,
      reason: 'recovery_code',
      securityUrl: 'http://localhost:5173/dashboard?setari=securitate',
    });
    expect(
      upstreamCalls().some(
        (call) =>
          call.method === 'DELETE' &&
          call.url.pathname === `/auth/v1/admin/users/${testUser.id}/factors/${factorId}`
      )
    ).toBe(true);
  });

  it('returns 422 invalid_recovery_code on an unknown code without deleting factors', async () => {
    const response = await request(
      '/me/two-factor/recover',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'ABCDE-FGHIJ'.replace('I', '2') }),
      },
      aal1Token
    );

    expect(response.status).toBe(422);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
      'invalid_recovery_code'
    );
    expect(factors).toHaveLength(1);
    expect(sendTwoFactorReset).not.toHaveBeenCalled();
  });

  it('returns 422 recovery_rate_limited with retryAfterSeconds when locked out', async () => {
    consumeResult = { status: 'rate_limited', remaining: 10, retry_after_seconds: 420 };
    const response = await request(
      '/me/two-factor/recover',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'ABCDE-23456' }),
      },
      aal1Token
    );

    expect(response.status).toBe(422);
    expect(apiErrorResponseSchema.parse(await response.json())).toMatchObject({
      reason: 'recovery_rate_limited',
      retryAfterSeconds: 420,
    });
  });
});
