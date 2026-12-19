import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { vi } from 'vitest';

import type { AuthClient } from '@/features/auth/auth-store';

export function withFactor(session: Session): Session {
  return {
    ...session,
    user: {
      ...session.user,
      factors: [
        {
          id: 'factor-one',
          factor_type: 'totp',
          status: 'verified',
          created_at: '2026-11-01T00:00:00Z',
          updated_at: '2026-11-01T00:00:00Z',
        },
      ],
    },
  };
}

export function makeSession(id = 'user-one', email = 'review@example.test'): Session {
  return {
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: {
      id,
      email,
      app_metadata: {},
      user_metadata: {},
      aud: 'authenticated',
      created_at: '2026-01-01T00:00:00Z',
    },
  };
}

export function authFixture(
  session: Session | null = null,
  signedInLevel: 'aal1' | 'aal2' = 'aal1'
) {
  let listener: ((event: AuthChangeEvent, session: Session | null) => void) | undefined;
  // Like the real client, getSession() answers with the session last announced.
  let current = session;
  let level = signedInLevel;
  let verifiedByFactorId: string | null =
    signedInLevel === 'aal2'
      ? (session?.user.factors?.find((factor) => factor.status === 'verified')?.id ?? null)
      : null;
  const unsubscribe = vi.fn(() => {
    listener = undefined;
  });
  let nextFactor = 1;
  // Separate live server factors from the cached session snapshot: like Supabase's SDK,
  // `mfa.unenroll` mutates server state without refreshing the cached session until `refreshSession`.
  let serverFactors: NonNullable<Session['user']['factors']> = [...(current?.user.factors ?? [])];
  const syncSessionFactors = () => {
    if (!current) return;
    current = {
      ...current,
      user: {
        ...current.user,
        factors: [...serverFactors],
      },
    };
  };
  const signInWithPassword = vi.fn<AuthClient['signInWithPassword']>().mockResolvedValue({
    data: { session: null },
    error: { message: 'Invalid login credentials', code: 'invalid_credentials' },
  });
  const client = {
    getSession: vi.fn<AuthClient['getSession']>(() =>
      Promise.resolve({ data: { session: current }, error: null })
    ),
    refreshSession: vi.fn<AuthClient['refreshSession']>(() => {
      syncSessionFactors();
      return Promise.resolve({ data: { session: current }, error: null });
    }),
    verifyCurrentPassword: vi.fn<NonNullable<AuthClient['verifyCurrentPassword']>>(
      async (credentials) => {
        const { data, error } = await signInWithPassword(credentials);
        return { userId: error ? null : (data.session?.user.id ?? null), error };
      }
    ),
    onAuthStateChange: vi.fn<AuthClient['onAuthStateChange']>((callback) => {
      listener = callback;
      return { data: { subscription: { unsubscribe } } };
    }),
    signInWithPassword,
    signOut: vi.fn<AuthClient['signOut']>().mockResolvedValue({ error: null }),
    resetPasswordForEmail: vi
      .fn<AuthClient['resetPasswordForEmail']>()
      .mockResolvedValue({ error: null }),
    signUp: vi
      .fn<AuthClient['signUp']>()
      .mockResolvedValue({ data: { session: null }, error: null }),
    verifyOtp: vi.fn<AuthClient['verifyOtp']>().mockResolvedValue({
      data: { session: null },
      error: { message: 'Token has expired or is invalid', code: 'otp_expired' },
    }),
    updateUser: vi.fn<AuthClient['updateUser']>().mockResolvedValue({ error: null }),
    signInWithOAuth: vi.fn<AuthClient['signInWithOAuth']>().mockResolvedValue({ error: null }),
    exchangeCodeForSession: vi.fn<AuthClient['exchangeCodeForSession']>().mockResolvedValue({
      data: { session: null },
      error: {
        message: 'invalid flow state, no valid flow state found',
        code: 'flow_state_not_found',
      },
    }),
    mfa: {
      getAuthenticatorAssuranceLevel: vi.fn<AuthClient['mfa']['getAuthenticatorAssuranceLevel']>(
        () =>
          Promise.resolve({
            data: current
              ? {
                  currentLevel: level,
                  nextLevel: serverFactors.some((factor) => factor.status === 'verified')
                    ? 'aal2'
                    : level,
                }
              : { currentLevel: null, nextLevel: null },
            error: null,
          })
      ),
      listFactors: vi.fn<AuthClient['mfa']['listFactors']>(() =>
        Promise.resolve({ data: { all: [...serverFactors] }, error: null })
      ),
      enroll: vi.fn<AuthClient['mfa']['enroll']>(({ friendlyName }) => {
        const id = `factor-new-${nextFactor++}`;
        const createdAt = '2026-12-19T10:00:00Z';
        serverFactors = [
          ...serverFactors,
          {
            id,
            factor_type: 'totp',
            status: 'unverified',
            friendly_name: friendlyName,
            created_at: createdAt,
            updated_at: createdAt,
          },
        ];
        return Promise.resolve({
          data: {
            id,
            totp: {
              qr_code: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>',
              secret: 'JBSWY3DPEHPK3PXP',
            },
          },
          error: null,
        });
      }),
      unenroll: vi.fn<AuthClient['mfa']['unenroll']>(({ factorId }) => {
        const target = serverFactors.find((factor) => factor.id === factorId);
        if (target?.status === 'verified' && level !== 'aal2') {
          return Promise.resolve({
            error: {
              message: 'AAL2 required to unenroll verified factor',
              code: 'insufficient_aal',
              status: 422,
            },
          });
        }
        serverFactors = serverFactors.filter((factor) => factor.id !== factorId);
        // Supabase downgrades the session to aal1 when the factor that elevated it is unenrolled.
        if (factorId === verifiedByFactorId) {
          verifiedByFactorId = null;
          level = 'aal1';
        }
        return Promise.resolve({ error: null });
      }),
      // Accepts 123456, the way a fresh code from the authenticator would be.
      challengeAndVerify: vi.fn<AuthClient['mfa']['challengeAndVerify']>(({ factorId, code }) => {
        const target = serverFactors.find((factor) => factor.id === factorId);
        if (!target) {
          return Promise.resolve({
            data: null,
            error: {
              message: 'Factor not found',
              code: 'mfa_factor_not_found',
              status: 404,
            },
          });
        }
        if (code !== '123456') {
          return Promise.resolve({
            data: null,
            error: {
              message: 'Invalid TOTP code entered',
              code: 'mfa_verification_failed',
              status: 422,
            },
          });
        }
        serverFactors = serverFactors.map((factor) =>
          factor.id === factorId ? { ...factor, status: 'verified' } : factor
        );
        syncSessionFactors();
        level = 'aal2';
        verifiedByFactorId = factorId;
        listener?.('MFA_CHALLENGE_VERIFIED', current);
        return Promise.resolve({ data: {}, error: null });
      }),
    },
  };
  return {
    client,
    unsubscribe,
    clearServerFactors: () => {
      serverFactors = [];
      level = 'aal1';
      verifiedByFactorId = null;
    },
    emit: (event: AuthChangeEvent, next: Session | null) => {
      current = next;
      serverFactors = [...(next?.user.factors ?? [])];
      if (event === 'SIGNED_IN') {
        level = 'aal1';
        verifiedByFactorId = null;
      }
      listener?.(event, next);
    },
  };
}
