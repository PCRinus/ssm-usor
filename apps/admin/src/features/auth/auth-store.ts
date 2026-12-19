import {
  type AuthError,
  createSessionStore,
  type SessionClient,
  unreachable,
  verifiedTotp,
  verifiedTotps,
} from '@ssm-usor/spa-runtime/session';
import type { Session } from '@supabase/supabase-js';
import type { QueryClient } from '@tanstack/react-query';

type Factor = { id: string; factor_type: string; status: string };

export interface AuthClient extends SessionClient {
  signInWithPassword(credentials: {
    email: string;
    password: string;
    options: { captchaToken?: string };
  }): Promise<{ data: { session: Session | null }; error: AuthError | null }>;
  mfa: {
    listFactors(): Promise<
      { data: { all: Factor[] }; error: null } | { data: null; error: AuthError }
    >;
    unenroll(params: { factorId: string }): Promise<{ error: AuthError | null }>;
    enroll(params: {
      factorType: 'totp';
      issuer: string;
    }): Promise<
      | { data: { id: string; totp: { qr_code: string; secret: string } }; error: null }
      | { data: null; error: AuthError }
    >;
    challengeAndVerify(params: {
      factorId: string;
      code: string;
    }): Promise<{ data: unknown; error: AuthError | null }>;
  };
}

// Where the session stands on the way to the admin pages: a password alone is not enough, the
// API refuses a token whose `aal` is not `aal2` (ADR 038).
export type Step = 'sign-in' | 'enrol' | 'verify' | 'admin';

export type SignInResult =
  'signed-in' | 'invalid' | 'challenge-failed' | 'rate-limited' | 'unreachable';
export type VerifyResult = 'verified' | 'invalid' | 'rate-limited' | 'unreachable';

export interface Enrolment {
  factorId: string;
  // An SVG data URL from Supabase Auth.
  qrCode: string;
  secret: string;
}

function assuranceLevel(accessToken: string) {
  try {
    const payload = accessToken.split('.')[1] ?? '';
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const claims: unknown = JSON.parse(json);
    return typeof claims === 'object' && claims !== null && 'aal' in claims ? claims.aal : null;
  } catch {
    return null;
  }
}

export function stepOf(session: Session | null): Step {
  if (!session) return 'sign-in';
  if (assuranceLevel(session.access_token) === 'aal2') return 'admin';
  return verifiedTotp(session) ? 'verify' : 'enrol';
}

export function createAuthStore(client: AuthClient | null, queryClient: QueryClient) {
  const { store, publish, refreshSnapshot } = createSessionStore(client, queryClient);
  const { ready } = store;
  const currentSession = () => store.getSnapshot().session;

  return {
    ...store,
    step: () => stepOf(currentSession()),
    async signIn(email: string, password: string, captchaToken?: string): Promise<SignInResult> {
      if (!client) return 'unreachable';
      await ready;
      try {
        const { data, error } = await client.signInWithPassword({
          email,
          password,
          options: { captchaToken },
        });
        if (error) {
          if (unreachable(error)) return 'unreachable';
          if (error.code === 'captcha_failed') return 'challenge-failed';
          return error.status === 429 ? 'rate-limited' : 'invalid';
        }
        if (!data.session) return 'invalid';
        publish(data.session);
        return 'signed-in';
      } catch {
        return 'unreachable';
      }
    },
    // A factor left unverified by an enrolment that was abandoned would otherwise pile up
    // against the project's limit of enrolled factors.
    async startEnrolment(): Promise<Enrolment> {
      if (!client) throw new Error('Authentication is not configured.');
      const factors = await client.mfa.listFactors();
      if (factors.error) throw factors.error;
      for (const factor of factors.data.all) {
        if (factor.factor_type !== 'totp' || factor.status === 'verified') continue;
        const { error } = await client.mfa.unenroll({ factorId: factor.id });
        if (error) throw error;
      }
      const { data, error } = await client.mfa.enroll({
        factorType: 'totp',
        issuer: 'SSM Ușor admin',
      });
      if (error) throw error;
      return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
    },
    verifiedFactorId: () => {
      const current = currentSession();
      return current ? verifiedTotp(current)?.id : undefined;
    },
    async verifyCode(factorId: string, code: string): Promise<VerifyResult> {
      if (!client) return 'unreachable';
      try {
        const { error } = await client.mfa.challengeAndVerify({ factorId, code });
        if (error) {
          if (unreachable(error)) return 'unreachable';
          return error.status === 429 ? 'rate-limited' : 'invalid';
        }
        await refreshSnapshot();
        return 'verified';
      } catch {
        return 'unreachable';
      }
    },
    // Tries every verified TOTP factor (newest first) so an interrupted replacement from member
    // Settings never locks an admin out of the admin app.
    async verifySecondFactor(code: string): Promise<VerifyResult> {
      if (!client) return 'unreachable';
      const current = currentSession();
      const candidates = current ? verifiedTotps(current) : [];
      if (candidates.length === 0) return 'unreachable';

      let lastFailure: Exclude<VerifyResult, 'verified'> = 'invalid';
      for (const candidate of candidates) {
        try {
          const { error } = await client.mfa.challengeAndVerify({ factorId: candidate.id, code });
          if (!error) {
            await refreshSnapshot();
            return 'verified';
          }
          if (unreachable(error)) return 'unreachable';
          if (error.status === 429) return 'rate-limited';
          lastFailure = 'invalid';
        } catch {
          return 'unreachable';
        }
      }
      return lastFailure;
    },
  };
}

export type AuthStore = ReturnType<typeof createAuthStore>;
