import { describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/lib/query-client';
import { authFixture, makeSession, withFactor } from '@/test/auth-fixture';

import { createAuthStore } from './auth-store';

describe('Google sign-in', () => {
  it('exchanges a code once, however often it is completed', async () => {
    const fixture = authFixture();
    fixture.client.exchangeCodeForSession.mockResolvedValue({
      data: { session: makeSession() },
      error: null,
    });
    const auth = createAuthStore(fixture.client, createQueryClient());

    await Promise.all([auth.completeOAuth('code-abc'), auth.completeOAuth('code-abc')]);
    await auth.completeOAuth('code-abc');

    expect(fixture.client.exchangeCodeForSession).toHaveBeenCalledOnce();
    expect(auth.getSnapshot().session?.user.id).toBe('user-one');
    auth.dispose();
  });
});

describe('a recovery link across reloads', () => {
  async function recovered() {
    const fixture = authFixture();
    fixture.client.verifyOtp.mockResolvedValue({ data: { session: makeSession() }, error: null });
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.verifyRecovery('hash-abc');
    auth.dispose();
  }

  it('is remembered in the tab for the account it signed in, and for no other', async () => {
    await recovered();

    const same = createAuthStore(authFixture(makeSession()).client, createQueryClient());
    await same.ready;
    expect(same.isRecoverySession(same.getSnapshot().session)).toBe(true);
    same.dispose();

    const other = createAuthStore(
      authFixture(makeSession('user-two', 'second@example.test')).client,
      createQueryClient()
    );
    await other.ready;
    expect(other.isRecoverySession(other.getSnapshot().session)).toBe(false);
    other.dispose();
    expect(sessionStorage.length).toBe(0);
  });

  it('is forgotten on signing out', async () => {
    await recovered();
    const auth = createAuthStore(authFixture(makeSession()).client, createQueryClient());
    await auth.ready;

    await auth.signOut();

    expect(sessionStorage.length).toBe(0);
    auth.dispose();
  });

  it('is forgotten once the new password is set', async () => {
    await recovered();
    const auth = createAuthStore(authFixture(makeSession()).client, createQueryClient());
    await auth.ready;

    await auth.updatePassword('ParolaNoua1', { acceptCurrent: true });

    expect(auth.isRecoverySession(auth.getSnapshot().session)).toBe(false);
    expect(sessionStorage.length).toBe(0);
    auth.dispose();
  });

  it('still works in the page without storage', async () => {
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const fixture = authFixture();
    fixture.client.verifyOtp.mockResolvedValue({ data: { session: makeSession() }, error: null });
    const auth = createAuthStore(fixture.client, createQueryClient());

    await auth.verifyRecovery('hash-abc');

    expect(auth.isRecoverySession(auth.getSnapshot().session)).toBe(true);
    auth.dispose();
    blocked.mockRestore();
  });
});

describe('password change', () => {
  it('aborts without updating credentials if the active account changes during password verification', async () => {
    const fixture = authFixture(makeSession('user-one', 'one@example.test'), 'aal2');
    let resolveVerify!: (value: { userId: string | null; error: null }) => void;
    fixture.client.verifyCurrentPassword.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveVerify = resolve;
      })
    );
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const pending = auth.changePassword('one@example.test', 'ParolaVeche1', 'ParolaNoua1');
    fixture.emit('SIGNED_IN', makeSession('user-two', 'two@example.test'));
    resolveVerify({ userId: 'user-one', error: null });

    await expect(pending).rejects.toMatchObject({ code: 'session_not_found' });
    expect(fixture.client.updateUser).not.toHaveBeenCalled();
    auth.dispose();
  });

  it('refuses to change the password when no isolated password verifier is configured', async () => {
    const fixture = authFixture(makeSession('user-one', 'one@example.test'), 'aal2');
    const clientWithoutVerifier = { ...fixture.client, verifyCurrentPassword: undefined };
    const auth = createAuthStore(clientWithoutVerifier, createQueryClient());
    await auth.ready;

    await expect(
      auth.changePassword('one@example.test', 'ParolaVeche1', 'ParolaNoua1')
    ).rejects.toThrow('Password verification is not configured.');
    expect(fixture.client.signInWithPassword).not.toHaveBeenCalled();
    expect(fixture.client.updateUser).not.toHaveBeenCalled();
    auth.dispose();
  });
});

describe('two-factor management', () => {
  it('never sweeps another tab’s unverified factor when starting enrolment concurrently', async () => {
    const base = makeSession();
    const session = {
      ...base,
      user: {
        ...base.user,
        factors: [
          {
            id: 'other-tab-unverified',
            factor_type: 'totp' as const,
            status: 'unverified' as const,
            friendly_name: 'SSM Ușor',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ],
      },
    };
    const fixture = authFixture(session);
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const started = await auth.startTwoFactorEnrolment();

    expect(fixture.client.mfa.unenroll).not.toHaveBeenCalled();
    expect(started.status).toBe('started');
    if (started.status === 'started') {
      expect(started.enrolment.replacingFactorIds).toEqual([]);
      expect(fixture.client.mfa.enroll).toHaveBeenCalledWith(
        expect.objectContaining({ factorType: 'totp', issuer: 'SSM Ușor' })
      );
      expect(fixture.client.mfa.enroll.mock.calls[0]?.[0]?.friendlyName).not.toBe('SSM Ușor');
    }
    auth.dispose();
  });

  it('cleans up abandoned (>1h) unverified factors only when hitting Supabase’s factor cap', async () => {
    const base = makeSession();
    const session = {
      ...base,
      user: {
        ...base.user,
        factors: [
          {
            id: 'abandoned-old',
            factor_type: 'totp' as const,
            status: 'unverified' as const,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
          {
            id: 'recent-unverified',
            factor_type: 'totp' as const,
            status: 'unverified' as const,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ],
      },
    };
    const fixture = authFixture(session);
    fixture.client.mfa.enroll.mockResolvedValueOnce({
      data: null,
      error: { message: 'Too many factors', code: 'too_many_enrolled_mfa_factors', status: 422 },
    });
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const started = await auth.startTwoFactorEnrolment();

    expect(started.status).toBe('started');
    expect(fixture.client.mfa.unenroll).toHaveBeenCalledTimes(1);
    expect(fixture.client.mfa.unenroll).toHaveBeenCalledWith({ factorId: 'abandoned-old' });
    auth.dispose();
  });

  it('refuses initial enrolment without fresh proof when another tab already activated 2FA', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const result = await auth.startTwoFactorEnrolment();

    expect(result).toEqual({ status: 'already-enabled' });
    expect(fixture.client.mfa.enroll).not.toHaveBeenCalled();
    auth.dispose();
  });

  it('returns refresh-failed instead of already-enabled when concurrent activation cannot refresh the session', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    fixture.client.refreshSession.mockResolvedValueOnce({
      data: { session: null },
      error: { message: 'offline', status: 0 },
    });
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const result = await auth.startTwoFactorEnrolment();

    expect(result).toEqual({
      status: 'refresh-failed',
      userId: 'user-one',
      factorId: 'factor-one',
    });
    expect(fixture.client.mfa.enroll).not.toHaveBeenCalled();
    auth.dispose();
  });

  it('requires fresh proof bound to the live verified factor before starting replacement', async () => {
    const base = withFactor(makeSession());
    base.user.factors![0]!.friendly_name = 'SSM Ușor';
    const fixture = authFixture(base, 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    expect(await auth.startTwoFactorEnrolment({ replacingFactorId: 'factor-one' })).toEqual({
      status: 'reauth-required',
    });
    expect(fixture.client.mfa.enroll).not.toHaveBeenCalled();

    const proof = await auth.verifyReplacementFactor('123456');
    expect(proof).toEqual({ status: 'verified', factorId: 'factor-one' });

    const started = await auth.startTwoFactorEnrolment({ replacingFactorId: 'factor-one' });
    expect(started.status).toBe('started');
    if (started.status === 'started') {
      const enrollCall = fixture.client.mfa.enroll.mock.calls[0]?.[0];
      expect(enrollCall?.friendlyName).not.toBe('SSM Ușor');
      expect(started.enrolment.replacingFactorIds).toEqual(['factor-one']);
    }

    expect(await auth.startTwoFactorEnrolment({ replacingFactorId: 'factor-one' })).toEqual({
      status: 'reauth-required',
    });
    auth.dispose();
  });

  it('consumes a replacement proof at most once when two starts run concurrently', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const proof = await auth.verifyReplacementFactor('123456');
    expect(proof).toEqual({ status: 'verified', factorId: 'factor-one' });

    const [first, second] = await Promise.all([
      auth.startTwoFactorEnrolment({ replacingFactorId: 'factor-one' }),
      auth.startTwoFactorEnrolment({ replacingFactorId: 'factor-one' }),
    ]);

    expect([first.status, second.status].sort()).toEqual(['reauth-required', 'started']);
    expect(fixture.client.mfa.enroll).toHaveBeenCalledTimes(1);
    auth.dispose();
  });

  it('fails closed during initial enrolment when the live factor lookup fails', async () => {
    const fixture = authFixture(makeSession(), 'aal1');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const started = await auth.startTwoFactorEnrolment();
    expect(started.status).toBe('started');
    if (started.status !== 'started') return;

    fixture.client.mfa.listFactors.mockResolvedValueOnce({
      data: null,
      error: { message: 'offline', status: 0 },
    });

    const result = await auth.completeTwoFactorEnrolment(started.enrolment.factorId, '123456', []);

    expect(result).toEqual({ status: 'failed', reason: 'unreachable' });
    expect(fixture.client.mfa.challengeAndVerify).not.toHaveBeenCalled();
    auth.dispose();
  });

  it('reconciles a lost enrolment verification response when the server activated the factor', async () => {
    const fixture = authFixture(makeSession(), 'aal1');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const started = await auth.startTwoFactorEnrolment();
    expect(started.status).toBe('started');
    if (started.status !== 'started') return;

    const realVerify = fixture.client.mfa.challengeAndVerify.getMockImplementation()!;
    fixture.client.mfa.challengeAndVerify.mockImplementationOnce(async (params) => {
      await realVerify(params);
      return { data: null, error: { message: 'network connection lost', status: 0 } };
    });

    const result = await auth.completeTwoFactorEnrolment(started.enrolment.factorId, '123456', []);

    expect(result).toEqual({ status: 'verified' });
    expect(auth.getSnapshot().session?.user.factors?.map((f) => f.id)).toEqual([
      started.enrolment.factorId,
    ]);
    auth.dispose();
  });

  it('reconciles a gateway timeout (504 / AuthRetryableFetchError) after server activation instead of returning invalid', async () => {
    const fixture = authFixture(makeSession(), 'aal1');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const started = await auth.startTwoFactorEnrolment();
    expect(started.status).toBe('started');
    if (started.status !== 'started') return;

    const realVerify = fixture.client.mfa.challengeAndVerify.getMockImplementation()!;
    fixture.client.mfa.challengeAndVerify.mockImplementationOnce(async (params) => {
      await realVerify(params);
      return {
        data: null,
        error: { message: 'Gateway Timeout', name: 'AuthRetryableFetchError', status: 504 },
      };
    });

    const result = await auth.completeTwoFactorEnrolment(started.enrolment.factorId, '123456', []);

    expect(result).toEqual({ status: 'verified' });
    auth.dispose();
  });

  it('offers manual refresh instead of unreachable when both verification response and live check fail', async () => {
    const fixture = authFixture(makeSession(), 'aal1');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const started = await auth.startTwoFactorEnrolment();
    expect(started.status).toBe('started');
    if (started.status !== 'started') return;

    const realVerify = fixture.client.mfa.challengeAndVerify.getMockImplementation()!;
    fixture.client.mfa.challengeAndVerify.mockImplementationOnce(async (params) => {
      await realVerify(params);
      fixture.client.mfa.listFactors.mockResolvedValueOnce({
        data: null,
        error: { message: 'offline', status: 0 },
      });
      return { data: null, error: { message: 'network connection lost', status: 0 } };
    });

    const result = await auth.completeTwoFactorEnrolment(started.enrolment.factorId, '123456', []);

    expect(result).toEqual({
      status: 'refresh-failed',
      userId: 'user-one',
      factorId: started.enrolment.factorId,
    });
    expect(
      await auth.refreshTwoFactorSession({
        kind: 'enabled',
        userId: 'user-one',
        factorId: started.enrolment.factorId,
        removedFactorIds: [],
      })
    ).toEqual({ status: 'confirmed' });
    auth.dispose();
  });

  it('verifies a fresh code before unenrolling a verified factor', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal1');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    expect(await auth.disableTwoFactor('000000')).toEqual({
      status: 'failed',
      reason: 'invalid',
    });
    expect(fixture.client.mfa.unenroll).not.toHaveBeenCalled();

    expect(await auth.disableTwoFactor('123456')).toEqual({ status: 'disabled' });
    expect(fixture.client.mfa.challengeAndVerify).toHaveBeenLastCalledWith({
      factorId: 'factor-one',
      code: '123456',
    });
    expect(fixture.client.mfa.unenroll).toHaveBeenCalledWith({ factorId: 'factor-one' });
    expect(fixture.client.refreshSession).toHaveBeenCalledOnce();
    auth.dispose();
  });

  it('unenrolls other verified factors before the freshly verified factor so the session stays at aal2', async () => {
    const base = withFactor(makeSession());
    base.user.factors = [
      ...base.user.factors!,
      {
        id: 'factor-two',
        factor_type: 'totp',
        status: 'verified',
        created_at: '2026-11-02T00:00:00Z',
        updated_at: '2026-11-02T00:00:00Z',
      },
    ];
    const fixture = authFixture(base, 'aal1');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    expect(await auth.disableTwoFactor('123456')).toEqual({ status: 'disabled' });
    expect(fixture.client.mfa.unenroll.mock.calls.map(([arg]) => arg.factorId)).toEqual([
      'factor-one',
      'factor-two',
    ]);
    expect(auth.getSnapshot().session?.user.factors).toEqual([]);
    auth.dispose();
  });

  it('verifies a code from either verified authenticator when an interrupted replacement left two factors', async () => {
    const base = withFactor(makeSession());
    base.user.factors = [
      ...base.user.factors!,
      {
        id: 'factor-new',
        factor_type: 'totp',
        status: 'verified',
        created_at: '2026-12-19T12:00:00Z',
        updated_at: '2026-12-19T12:00:00Z',
      },
    ];
    const fixture = authFixture(base, 'aal1');
    fixture.client.mfa.challengeAndVerify.mockImplementation(({ factorId, code }) => {
      const valid =
        (factorId === 'factor-one' && code === '111111') ||
        (factorId === 'factor-new' && code === '222222');
      if (!valid) {
        return Promise.resolve({
          data: null,
          error: { message: 'Invalid TOTP code', code: 'mfa_verification_failed', status: 422 },
        });
      }
      return Promise.resolve({ data: {}, error: null });
    });
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    expect(await auth.verifySecondFactor('222222')).toBe('verified');
    expect(await auth.verifySecondFactor('111111')).toBe('verified');
    expect(await auth.verifySecondFactor('000000')).toBe('invalid');
    auth.dispose();
  });

  it('preserves the freshly verified factor when removing another verified factor fails during disable', async () => {
    const base = withFactor(makeSession());
    base.user.factors = [
      ...base.user.factors!,
      {
        id: 'factor-two',
        factor_type: 'totp',
        status: 'verified',
        created_at: '2026-11-02T00:00:00Z',
        updated_at: '2026-11-02T00:00:00Z',
      },
    ];
    const fixture = authFixture(base, 'aal1');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    fixture.client.mfa.unenroll.mockResolvedValueOnce({
      error: { message: 'Service Unavailable', status: 503 },
    });

    const result = await auth.disableTwoFactor('123456');

    expect(result).toEqual({ status: 'partial', remainingFactorIds: ['factor-one', 'factor-two'] });
    expect(fixture.client.mfa.unenroll.mock.calls.map(([arg]) => arg.factorId)).toEqual([
      'factor-one',
    ]);
    expect(auth.getSnapshot().session?.user.factors?.map((f) => f.id)).toEqual([
      'factor-one',
      'factor-two',
    ]);
    auth.dispose();
  });

  it('returns refresh-failed instead of partial when secondary removal fails and the refreshed session is empty', async () => {
    const base = withFactor(makeSession());
    base.user.factors = [
      ...base.user.factors!,
      {
        id: 'factor-two',
        factor_type: 'totp',
        status: 'verified',
        created_at: '2026-11-02T00:00:00Z',
        updated_at: '2026-11-02T00:00:00Z',
      },
    ];
    const fixture = authFixture(base, 'aal1');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    fixture.client.mfa.unenroll.mockResolvedValueOnce({
      error: { message: 'Service Unavailable', status: 503 },
    });
    fixture.client.refreshSession.mockResolvedValueOnce({
      data: { session: makeSession() },
      error: null,
    });

    const result = await auth.disableTwoFactor('123456');

    expect(result).toEqual({ status: 'refresh-failed', userId: 'user-one' });
    expect(fixture.client.mfa.unenroll.mock.calls.map(([arg]) => arg.factorId)).toEqual([
      'factor-one',
    ]);
    auth.dispose();
  });

  it('reconciles a lost unenroll response to disabled when live and refreshed factors confirm removal', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const realUnenroll = fixture.client.mfa.unenroll.getMockImplementation()!;
    fixture.client.mfa.unenroll.mockImplementationOnce(async (params) => {
      await realUnenroll(params);
      return { error: { message: 'network connection lost', status: 0 } };
    });
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const result = await auth.disableTwoFactor('123456');

    expect(result).toEqual({ status: 'disabled' });
    expect(auth.getSnapshot().session?.user.factors).toEqual([]);
    auth.dispose();
  });

  it('returns refresh-failed when both the unenroll response and reconciliation fail so manual refresh can confirm disable', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const realUnenroll = fixture.client.mfa.unenroll.getMockImplementation()!;
    fixture.client.mfa.unenroll.mockImplementationOnce(async (params) => {
      await realUnenroll(params);
      return { error: { message: 'network connection lost', status: 0 } };
    });
    fixture.client.refreshSession.mockResolvedValueOnce({
      data: { session: null },
      error: { message: 'offline', status: 0 },
    });
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const result = await auth.disableTwoFactor('123456');

    expect(result).toEqual({ status: 'refresh-failed', userId: 'user-one' });
    expect(await auth.refreshTwoFactorSession({ kind: 'disabled', userId: 'user-one' })).toEqual({
      status: 'confirmed',
    });
    expect(auth.getSnapshot().session?.user.factors).toEqual([]);
    auth.dispose();
  });

  it('aborts disable without unenrolling another account’s factor if the session switches mid-flight', async () => {
    const fixture = authFixture(withFactor(makeSession('user-one', 'one@example.test')), 'aal2');
    const realVerify = fixture.client.mfa.challengeAndVerify.getMockImplementation()!;
    let releaseVerify!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseVerify = resolve;
    });
    fixture.client.mfa.challengeAndVerify.mockImplementationOnce(async (params) => {
      const res = await realVerify(params);
      await gate;
      return res;
    });
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const pending = auth.disableTwoFactor('123456');
    const secondAccount = withFactor(makeSession('user-two', 'two@example.test'));
    secondAccount.user.factors![0]!.id = 'factor-two';
    fixture.emit('SIGNED_IN', secondAccount);
    releaseVerify();

    expect(await pending).toEqual({ status: 'failed', reason: 'signed-out' });
    expect(fixture.client.mfa.unenroll).not.toHaveBeenCalled();
    auth.dispose();
  });

  it('reports partial when a concurrent verified factor is present in both live state and the refreshed session', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const concurrentFactor = {
      id: 'factor-concurrent',
      factor_type: 'totp' as const,
      status: 'verified' as const,
      created_at: '2026-12-19T12:00:00Z',
      updated_at: '2026-12-19T12:00:00Z',
    };
    fixture.client.refreshSession.mockImplementationOnce(async () => {
      fixture.client.mfa.listFactors.mockResolvedValueOnce({
        data: { all: [concurrentFactor] },
        error: null,
      });
      const base = makeSession();
      return {
        data: { session: { ...base, user: { ...base.user, factors: [concurrentFactor] } } },
        error: null,
      };
    });

    const result = await auth.disableTwoFactor('123456');

    expect(result).toEqual({ status: 'partial', remainingFactorIds: ['factor-concurrent'] });
    auth.dispose();
  });

  it('reports refresh-failed instead of partial when live factors remain but the refreshed session has none', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const originalRefresh = fixture.client.refreshSession.getMockImplementation()!;
    fixture.client.refreshSession.mockImplementationOnce(async () => {
      fixture.client.mfa.listFactors.mockResolvedValueOnce({
        data: {
          all: [{ id: 'factor-concurrent', factor_type: 'totp', status: 'verified' }],
        },
        error: null,
      });
      return originalRefresh();
    });

    const result = await auth.disableTwoFactor('123456');

    expect(result).toEqual({ status: 'refresh-failed', userId: 'user-one' });
    auth.dispose();
  });

  it('reports cleanup-failed when removing the old factor fails during replacement, and lets retry finish', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const proof = await auth.verifyReplacementFactor('123456');
    expect(proof).toEqual({ status: 'verified', factorId: 'factor-one' });
    const started = await auth.startTwoFactorEnrolment({ replacingFactorId: 'factor-one' });
    expect(started.status).toBe('started');
    if (started.status !== 'started') return;
    const { enrolment } = started;

    fixture.client.mfa.unenroll.mockResolvedValueOnce({
      error: { message: 'network error', status: 0 },
    });

    const first = await auth.completeTwoFactorEnrolment(
      enrolment.factorId,
      '123456',
      enrolment.replacingFactorIds
    );
    expect(first).toEqual({
      status: 'cleanup-failed',
      factorId: enrolment.factorId,
      remainingOldFactorIds: ['factor-one'],
    });

    const retry = await auth.removeReplacedFactors(['factor-one'], enrolment.factorId);
    expect(retry).toEqual({ status: 'done' });
    expect(auth.getSnapshot().session?.user.factors?.map((f) => f.id)).toEqual([
      enrolment.factorId,
    ]);
    auth.dispose();
  });

  it('preserves the existing factor and reports active-factor-missing if the new factor disappeared before cleanup retry', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const retry = await auth.removeReplacedFactors(['factor-one'], 'factor-missing-id');

    expect(retry).toEqual({ status: 'active-factor-missing' });
    expect(fixture.client.mfa.unenroll).not.toHaveBeenCalled();
    expect(auth.getSnapshot().session?.user.factors?.map((f) => f.id)).toEqual(['factor-one']);
    auth.dispose();
  });

  it('keeps cleanup-failed when the preliminary factor lookup fails during cleanup retry', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;
    fixture.client.mfa.listFactors.mockResolvedValueOnce({
      data: null,
      error: { message: 'offline', status: 0 },
    });

    const retry = await auth.removeReplacedFactors(['factor-one'], 'factor-new-1');

    expect(retry).toEqual({ status: 'cleanup-failed', remainingFactorIds: ['factor-one'] });
    expect(fixture.client.mfa.unenroll).not.toHaveBeenCalled();
    auth.dispose();
  });

  it('fails disable when listFactors fails instead of silently removing only one factor', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;
    fixture.client.mfa.listFactors.mockResolvedValueOnce({
      data: null,
      error: { message: 'offline', status: 0 },
    });

    const result = await auth.disableTwoFactor('123456');

    expect(result).toEqual({ status: 'failed', reason: 'unreachable' });
    expect(fixture.client.mfa.unenroll).not.toHaveBeenCalled();
    auth.dispose();
  });

  it('reports refresh-failed instead of disabled when refreshSession fails after unenroll', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;
    fixture.client.refreshSession.mockResolvedValueOnce({
      data: { session: null },
      error: { message: 'offline', status: 0 },
    });

    const result = await auth.disableTwoFactor('123456');

    expect(result).toEqual({ status: 'refresh-failed', userId: 'user-one' });
    expect(auth.getSnapshot().session?.user.factors).toHaveLength(1);

    expect(await auth.refreshTwoFactorSession({ kind: 'disabled', userId: 'user-one' })).toEqual({
      status: 'confirmed',
    });
    expect(auth.getSnapshot().session?.user.factors).toEqual([]);
    auth.dispose();
  });

  it('refuses a manual refresh retry when the active account changed', async () => {
    const fixture = authFixture(withFactor(makeSession('user-one', 'one@example.test')), 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;
    fixture.client.refreshSession.mockResolvedValueOnce({
      data: { session: null },
      error: { message: 'offline', status: 0 },
    });

    const result = await auth.disableTwoFactor('123456');
    expect(result).toEqual({ status: 'refresh-failed', userId: 'user-one' });

    fixture.emit('SIGNED_IN', makeSession('user-two', 'two@example.test'));
    expect(await auth.refreshTwoFactorSession({ kind: 'disabled', userId: 'user-one' })).toEqual({
      status: 'session-changed',
    });
    auth.dispose();
  });

  it('never unenrolls a factor that was not created by this store or is already verified', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    await auth.cancelTwoFactorEnrolment('factor-one');
    await auth.cancelTwoFactorEnrolment('other-tab-factor');

    expect(fixture.client.mfa.unenroll).not.toHaveBeenCalled();
    auth.dispose();
  });
});

describe('a refusal at a Supabase Auth limit', () => {
  const limited = {
    name: 'AuthApiError',
    status: 429,
    code: 'over_email_send_rate_limit',
    message: 'email rate limit exceeded',
  };

  it('is reported with the page it happened on and still thrown to the form', async () => {
    const fixture = authFixture();
    fixture.client.resetPasswordForEmail.mockResolvedValue({ error: limited as never });
    const reportLimit = vi.fn();
    const auth = createAuthStore(fixture.client, createQueryClient(), { reportLimit });

    await expect(auth.requestPasswordReset('ana@example.ro')).rejects.toBe(limited);

    expect(reportLimit).toHaveBeenCalledWith(limited, 'app_password_reset');
    auth.dispose();
  });

  it('is reported from a sign-in', async () => {
    const fixture = authFixture();
    fixture.client.signInWithPassword.mockResolvedValue({
      data: { session: null },
      error: limited as never,
    });
    const reportLimit = vi.fn();
    const auth = createAuthStore(fixture.client, createQueryClient(), { reportLimit });

    await expect(auth.signIn('ana@example.ro', 'parola')).rejects.toBe(limited);

    expect(reportLimit).toHaveBeenCalledWith(limited, 'app_sign_in');
    auth.dispose();
  });
});
