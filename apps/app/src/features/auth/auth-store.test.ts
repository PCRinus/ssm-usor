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

describe('two-factor management', () => {
  it('cleans up stale unverified factors before enrolling a new one', async () => {
    const base = makeSession();
    const session = {
      ...base,
      user: {
        ...base.user,
        factors: [
          {
            id: 'stale-unverified',
            factor_type: 'totp' as const,
            status: 'unverified' as const,
            created_at: '2026-12-01T00:00:00Z',
            updated_at: '2026-12-01T00:00:00Z',
          },
        ],
      },
    };
    const fixture = authFixture(session);
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const enrolment = await auth.startTwoFactorEnrolment();

    expect(fixture.client.mfa.unenroll).toHaveBeenCalledWith({ factorId: 'stale-unverified' });
    expect(fixture.client.mfa.enroll).toHaveBeenCalledWith({
      factorType: 'totp',
      issuer: 'SSM Ușor',
      friendlyName: 'SSM Ușor',
    });
    expect(enrolment.replacingFactorIds).toEqual([]);
    auth.dispose();
  });

  it('picks a distinct friendlyName when replacing an existing factor named SSM Ușor', async () => {
    const base = withFactor(makeSession());
    base.user.factors![0]!.friendly_name = 'SSM Ușor';
    const fixture = authFixture(base, 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const enrolment = await auth.startTwoFactorEnrolment();

    const enrollCall = fixture.client.mfa.enroll.mock.calls[0]?.[0];
    expect(enrollCall?.friendlyName).not.toBe('SSM Ușor');
    expect(enrolment.replacingFactorIds).toEqual(['factor-one']);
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

  it('reports cleanup-failed when removing the old factor fails during replacement, and lets retry finish', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    const enrolment = await auth.startTwoFactorEnrolment();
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
      remainingOldFactorIds: ['factor-one'],
    });

    const retry = await auth.removeReplacedFactors(['factor-one']);
    expect(retry).toEqual({ status: 'done' });
    expect(auth.getSnapshot().session?.user.factors?.map((f) => f.id)).toEqual([
      enrolment.factorId,
    ]);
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

    expect(result).toEqual({ status: 'refresh-failed' });
    // Cached session still holds the old factor until refresh succeeds.
    expect(auth.getSnapshot().session?.user.factors).toHaveLength(1);

    expect(await auth.refreshTwoFactorSession()).toBe(true);
    expect(auth.getSnapshot().session?.user.factors).toEqual([]);
    auth.dispose();
  });

  it('never unenrolls a factor that is already verified when cancelling enrolment', async () => {
    const fixture = authFixture(withFactor(makeSession()), 'aal2');
    const auth = createAuthStore(fixture.client, createQueryClient());
    await auth.ready;

    await auth.cancelTwoFactorEnrolment('factor-one');

    expect(fixture.client.mfa.unenroll).not.toHaveBeenCalled();
    auth.dispose();
  });
});
