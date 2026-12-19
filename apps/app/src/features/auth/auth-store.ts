import type { AuthLimitReporter } from '@ssm-usor/api-http/auth-limits';
import type { AuthLimitSurface } from '@ssm-usor/contracts';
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

// Supabase Auth refuses a gated call without a Turnstile token once CAPTCHA is on (ADR 004).
type CaptchaOptions = { captchaToken?: string };

type Factor = {
  id: string;
  factor_type: string;
  status: string;
  friendly_name?: string;
  created_at?: string;
};

export interface TwoFactorEnrolment {
  factorId: string;
  qrCode: string;
  secret: string;
  replacingFactorIds: readonly string[];
}

// A small SDK boundary keeps session behavior testable without network requests.
export type VerifyCurrentPassword = (credentials: {
  email: string;
  password: string;
  options: CaptchaOptions;
}) => Promise<{ userId: string | null; error: AuthError | null }>;

export interface AuthClient extends SessionClient {
  refreshSession(): Promise<{ data: { session: Session | null }; error: AuthError | null }>;
  verifyCurrentPassword?: VerifyCurrentPassword;
  signInWithPassword(credentials: {
    email: string;
    password: string;
    options: CaptchaOptions;
  }): Promise<{ data: { session: Session | null }; error: AuthError | null }>;
  signOut(options: { scope: 'local' | 'others' }): Promise<{ error: AuthError | null }>;
  resetPasswordForEmail(
    email: string,
    options: CaptchaOptions
  ): Promise<{ error: AuthError | null }>;
  signUp(credentials: { email: string; password: string; options: CaptchaOptions }): Promise<{
    data: { session: Session | null };
    error: AuthError | null;
  }>;
  verifyOtp(params: {
    token_hash: string;
    // 'email' is Supabase's type for the signup confirmation link.
    type: 'recovery' | 'email';
  }): Promise<{ data: { session: Session | null }; error: AuthError | null }>;
  updateUser(attributes: { password: string }): Promise<{ error: AuthError | null }>;
  signInWithOAuth(credentials: {
    provider: 'google';
    options: { redirectTo: string };
  }): Promise<{ error: AuthError | null }>;
  exchangeCodeForSession(
    authCode: string
  ): Promise<{ data: { session: Session | null }; error: AuthError | null }>;
  mfa: {
    getAuthenticatorAssuranceLevel(): Promise<{
      data: { currentLevel: string | null; nextLevel: string | null } | null;
      error: AuthError | null;
    }>;
    listFactors(): Promise<
      { data: { all: Factor[] }; error: null } | { data: null; error: AuthError }
    >;
    enroll(params: {
      factorType: 'totp';
      issuer: string;
      friendlyName?: string;
    }): Promise<
      | { data: { id: string; totp: { qr_code: string; secret: string } }; error: null }
      | { data: null; error: AuthError }
    >;
    unenroll(params: { factorId: string }): Promise<{ error: AuthError | null }>;
    challengeAndVerify(params: {
      factorId: string;
      code: string;
    }): Promise<{ data: unknown; error: AuthError | null }>;
  };
}

export type VerifyResult =
  'verified' | 'invalid' | 'rate-limited' | 'unreachable' | 'signed-out' | 'factor-missing';

export type VerifyReplacementResult =
  | { status: 'verified'; factorId: string }
  | { status: 'failed'; reason: Exclude<VerifyResult, 'verified'> };

export type StartTwoFactorEnrolmentResult =
  | { status: 'started'; enrolment: TwoFactorEnrolment }
  | { status: 'already-enabled' }
  | { status: 'reauth-required' }
  | { status: 'refresh-failed'; userId: string; factorId: string };

export type EnrolmentCompleteResult =
  | { status: 'verified' }
  | { status: 'already-enabled' }
  | { status: 'failed'; reason: Exclude<VerifyResult, 'verified'> }
  | { status: 'cleanup-failed'; factorId: string; remainingOldFactorIds: readonly string[] }
  | { status: 'refresh-failed'; userId: string; factorId: string };

export type CleanupFactorsResult =
  | { status: 'done' }
  | { status: 'cleanup-failed'; remainingFactorIds: readonly string[] }
  | { status: 'refresh-failed'; userId: string }
  | { status: 'active-factor-missing' };

export type DisableTwoFactorResult =
  | { status: 'disabled' }
  | { status: 'failed'; reason: Exclude<VerifyResult, 'verified'> }
  | { status: 'partial'; remainingFactorIds: readonly string[] }
  | { status: 'refresh-failed'; userId: string };

export type TwoFactorRefreshExpectation =
  | { kind: 'disabled'; userId: string }
  | { kind: 'enabled'; userId: string; factorId: string; removedFactorIds?: readonly string[] };

export type RefreshTwoFactorResult =
  | { status: 'confirmed' }
  | { status: 'refresh-failed' }
  | { status: 'mismatch'; remainingFactorIds: readonly string[] }
  | { status: 'session-changed' };

const replacementProofTtlMs = 5 * 60_000;
const staleUnverifiedFactorAgeMs = 60 * 60_000;

const signedOutCodes = new Set(['session_not_found', 'session_expired', 'bad_jwt']);

const isSignedOut = (error: AuthError) =>
  error.status === 401 ||
  error.status === 403 ||
  (error.code !== undefined && signedOutCodes.has(error.code)) ||
  error.name === 'AuthSessionMissingError';

// A reload of the code page in the middle of a password reset must still know that this tab used
// the link, which works once.
const recoveredUserKey = 'ssm-usor:recovered-user';

function readRecoveredUser() {
  try {
    return sessionStorage.getItem(recoveredUserKey);
  } catch {
    return null;
  }
}

function storeRecoveredUser(userId: string | null) {
  try {
    if (userId) sessionStorage.setItem(recoveredUserKey, userId);
    else sessionStorage.removeItem(recoveredUserKey);
  } catch {
    // Without storage, a reload during the reset asks for a new link.
  }
}

export class SecondFactorError extends Error {
  constructor(readonly result: Exclude<VerifyResult, 'verified'>) {
    super(`The second factor was not verified: ${result}.`);
  }
}

export const verifiedSecondFactor = (session: Session | null) =>
  session ? verifiedTotp(session) : undefined;

export const hasSecondFactor = (session: Session | null) => Boolean(verifiedSecondFactor(session));

export function createAuthStore(
  client: AuthClient | null,
  queryClient: QueryClient,
  options?: { verifyCurrentPassword?: VerifyCurrentPassword; reportLimit?: AuthLimitReporter }
) {
  const refused = (error: AuthError, surface: AuthLimitSurface) => {
    options?.reportLimit?.(error, surface);
    return error;
  };

  // The account whose session a recovery link signed in, until it sets its new password.
  let recoveredUserId = readRecoveredUser();
  const setRecoveredUser = (userId: string | null) => {
    recoveredUserId = userId;
    storeRecoveredUser(userId);
  };

  let activeUserId: string | null = null;
  let replacementProof: {
    userId: string;
    factorId: string;
    snapshotVerifiedIds: readonly string[];
    verifiedAt: number;
  } | null = null;
  const ownedUnverifiedFactors = new Set<string>();

  const { store, publish, refreshSnapshot } = createSessionStore(client, queryClient, {
    onPublish: (session) => {
      const nextUserId = session?.user.id ?? null;
      if (nextUserId !== activeUserId) {
        activeUserId = nextUserId;
        replacementProof = null;
        ownedUnverifiedFactors.clear();
      }
      if (recoveredUserId !== null && nextUserId !== recoveredUserId) setRecoveredUser(null);
    },
  });
  const { ready } = store;
  const currentSession = () => store.getSnapshot().session;

  // The code can be exchanged once: a second exchange, from a re-render or a remount, fails
  // after the first one has signed the person in.
  const exchanges = new Map<string, Promise<void>>();

  // For the signed-in user. Other devices are signed out: whoever knew the old password
  // should not keep a session.
  //
  // Supabase refuses a password equal to the current one. After a recovery link that is not
  // a failure: the person is signed in and the account has the password they asked for, and
  // a distinct error would tell whoever holds the link that the guess was right.
  // `acceptCurrent` treats it as done; changing a password on purpose leaves it off.
  async function updatePassword(password: string, { acceptCurrent = false } = {}) {
    if (!client) throw new Error('Authentication is not configured.');
    const { error } = await client.updateUser({ password });
    if (error && !(acceptCurrent && error.code === 'same_password')) {
      throw refused(error, 'app_password_change');
    }
    setRecoveredUser(null);
    // The password is already changed; failing to end other sessions is not worth an error.
    await client.signOut({ scope: 'others' }).catch(() => undefined);
  }

  // Supabase Auth refuses a password change at aal1 to an account with a verified factor, and
  // ends its aal1 sessions whenever the factor is verified elsewhere, as in the admin app.
  async function needsSecondFactor() {
    await ready;
    if (!client || !currentSession()) return false;
    const { data } = await client.mfa.getAuthenticatorAssuranceLevel();
    return data?.currentLevel === 'aal1' && data.nextLevel === 'aal2';
  }

  function mapMfaError(error: AuthError): Exclude<VerifyResult, 'verified'> {
    refused(error, 'app_second_factor');
    if (
      unreachable(error) ||
      error.name === 'AuthRetryableFetchError' ||
      (error.status !== undefined && error.status >= 500)
    ) {
      return 'unreachable';
    }
    if (error.status === 429) return 'rate-limited';
    if (error.status === 404 || error.code === 'mfa_factor_not_found') return 'factor-missing';
    return isSignedOut(error) ? 'signed-out' : 'invalid';
  }

  const verifiedTotpsInSession = (session: Session | null) =>
    session ? verifiedTotps(session) : [];

  const verifiedTotpIdsInSession = (session: Session | null) =>
    verifiedTotpsInSession(session).map((factor) => factor.id);

  // Tries every verified TOTP factor (newest first) so an interrupted replacement that left two
  // verified factors never locks out a member who already switched to the new authenticator.
  async function verifyAnyVerifiedFactor(
    code: string,
    expectedUserId: string
  ): Promise<VerifyReplacementResult> {
    const current = currentSession();
    if (client && !current) return { status: 'failed', reason: 'signed-out' };
    if (!client || !current || current.user.id !== expectedUserId) {
      return { status: 'failed', reason: 'signed-out' };
    }
    const candidates = verifiedTotpsInSession(current);
    if (candidates.length === 0) return { status: 'failed', reason: 'unreachable' };

    let lastFailure: Exclude<VerifyResult, 'verified'> = 'invalid';
    for (const candidate of candidates) {
      if (!(await sessionStillMatchesUser(expectedUserId))) {
        return { status: 'failed', reason: 'signed-out' };
      }
      try {
        const { error } = await client.mfa.challengeAndVerify({ factorId: candidate.id, code });
        if (!(await sessionStillMatchesUser(expectedUserId))) {
          return { status: 'failed', reason: 'signed-out' };
        }
        if (!error) {
          return { status: 'verified', factorId: candidate.id };
        }
        const reason = mapMfaError(error);
        if (reason === 'rate-limited' || reason === 'unreachable' || reason === 'signed-out') {
          return { status: 'failed', reason };
        }
        lastFailure = reason;
      } catch {
        return { status: 'failed', reason: 'unreachable' };
      }
    }
    return { status: 'failed', reason: lastFailure };
  }

  async function listVerifiedTotpIds(): Promise<string[] | null> {
    if (!client) return null;
    try {
      const factors = await client.mfa.listFactors();
      if (factors.error) return null;
      return factors.data.all
        .filter((factor) => factor.factor_type === 'totp' && factor.status === 'verified')
        .map((factor) => factor.id);
    } catch {
      return null;
    }
  }

  async function sessionStillMatchesUser(expectedUserId: string): Promise<boolean> {
    if (!client || currentSession()?.user.id !== expectedUserId) return false;
    const { data, error } = await client.getSession();
    return !error && data.session?.user.id === expectedUserId;
  }

  // `mfa.unenroll` does not update the cached JWT or user.factors until the session is refreshed.
  async function refreshSessionFactors(): Promise<boolean> {
    if (!client) return false;
    try {
      const { data, error } = await client.refreshSession();
      if (error || !data.session) return false;
      publish(data.session);
      return true;
    } catch {
      return false;
    }
  }

  async function refreshTwoFactorSession(
    expected: TwoFactorRefreshExpectation
  ): Promise<RefreshTwoFactorResult> {
    if (!(await sessionStillMatchesUser(expected.userId))) {
      return { status: 'session-changed' };
    }
    const refreshed = await refreshSessionFactors();
    if (!refreshed) return { status: 'refresh-failed' };
    if (!(await sessionStillMatchesUser(expected.userId))) {
      return { status: 'session-changed' };
    }

    const liveVerified = await listVerifiedTotpIds();
    if (!liveVerified) return { status: 'refresh-failed' };
    if (!(await sessionStillMatchesUser(expected.userId))) {
      return { status: 'session-changed' };
    }
    const sessionVerified = verifiedTotpIdsInSession(currentSession());

    if (expected.kind === 'disabled') {
      if (liveVerified.length > 0) {
        // Only offer an immediate code retry when the refreshed session also sees a live factor;
        // otherwise require a refresh first so retry cannot fail with an empty session factor list.
        if (!liveVerified.some((id) => sessionVerified.includes(id))) {
          return { status: 'refresh-failed' };
        }
        return { status: 'mismatch', remainingFactorIds: liveVerified };
      }
      if (sessionVerified.length > 0) {
        return { status: 'refresh-failed' };
      }
      return { status: 'confirmed' };
    }

    const removed = expected.removedFactorIds ?? [];
    const stillLiveRemoved = removed.filter((id) => liveVerified.includes(id));
    if (stillLiveRemoved.length > 0) {
      return { status: 'mismatch', remainingFactorIds: stillLiveRemoved };
    }
    if (!liveVerified.includes(expected.factorId)) {
      return { status: 'mismatch', remainingFactorIds: [] };
    }
    if (
      !sessionVerified.includes(expected.factorId) ||
      removed.some((id) => sessionVerified.includes(id))
    ) {
      return { status: 'refresh-failed' };
    }
    return { status: 'confirmed' };
  }

  async function verifySecondFactor(code: string): Promise<VerifyResult> {
    const current = currentSession();
    if (client && !current) return 'signed-out';
    if (!client || !current) return 'unreachable';
    const verified = await verifyAnyVerifiedFactor(code, current.user.id);
    if (verified.status !== 'verified') return verified.reason;
    await refreshSnapshot();
    return 'verified';
  }

  async function verifyReplacementFactor(code: string): Promise<VerifyReplacementResult> {
    const current = currentSession();
    if (client && !current) return { status: 'failed', reason: 'signed-out' };
    if (!client || !current) return { status: 'failed', reason: 'unreachable' };
    const expectedUserId = current.user.id;
    const verified = await verifyAnyVerifiedFactor(code, expectedUserId);
    if (verified.status !== 'verified') return verified;
    await refreshSnapshot();
    if (!(await sessionStillMatchesUser(expectedUserId))) {
      return { status: 'failed', reason: 'signed-out' };
    }
    const liveVerifiedIds = await listVerifiedTotpIds();
    if (!liveVerifiedIds || !liveVerifiedIds.includes(verified.factorId)) {
      return { status: 'failed', reason: 'factor-missing' };
    }
    replacementProof = {
      userId: expectedUserId,
      factorId: verified.factorId,
      snapshotVerifiedIds: liveVerifiedIds,
      verifiedAt: Date.now(),
    };
    return { status: 'verified', factorId: verified.factorId };
  }

  async function startTwoFactorEnrolment(params?: {
    replacingFactorId?: string;
  }): Promise<StartTwoFactorEnrolmentResult> {
    if (!client) throw new Error('Authentication is not configured.');
    const current = currentSession();
    if (!current) throw { message: 'Session ended', status: 401, code: 'session_not_found' };
    const expectedUserId = current.user.id;

    let reservedProof: typeof replacementProof = null;
    if (params?.replacingFactorId) {
      const proof = replacementProof;
      const proofFresh =
        proof !== null &&
        proof.userId === expectedUserId &&
        proof.factorId === params.replacingFactorId &&
        Date.now() - proof.verifiedAt <= replacementProofTtlMs;
      if (!proofFresh) {
        replacementProof = null;
        await refreshSessionFactors();
        return { status: 'reauth-required' };
      }
      // Consume synchronously before any await so concurrent starts cannot share one proof.
      reservedProof = proof;
      replacementProof = null;
    }

    const factors = await client.mfa.listFactors();
    if (factors.error) throw factors.error;
    if (!(await sessionStillMatchesUser(expectedUserId))) {
      throw { message: 'Session changed', status: 401, code: 'session_not_found' };
    }
    const totpFactors = factors.data.all.filter((factor) => factor.factor_type === 'totp');
    const verifiedIds = totpFactors
      .filter((factor) => factor.status === 'verified')
      .map((factor) => factor.id);

    let replacingFactorIds: string[] = [];
    if (params?.replacingFactorId) {
      const snapshot = new Set(reservedProof?.snapshotVerifiedIds ?? []);
      const liveMatchesProof =
        reservedProof !== null &&
        verifiedIds.includes(params.replacingFactorId) &&
        verifiedIds.every((id) => snapshot.has(id));
      if (!liveMatchesProof) {
        await refreshSessionFactors();
        return { status: 'reauth-required' };
      }
      replacingFactorIds = verifiedIds;
    } else if (verifiedIds.length > 0) {
      // Another tab already activated 2FA: never silently replace a verified factor without proof,
      // and confirm the refreshed session reflects it before telling the UI it is active.
      const existingId = verifiedIds[0]!;
      const reconciled = await refreshTwoFactorSession({
        kind: 'enabled',
        userId: expectedUserId,
        factorId: existingId,
      });
      if (reconciled.status === 'session-changed') {
        throw { message: 'Session changed', status: 401, code: 'session_not_found' };
      }
      if (reconciled.status === 'confirmed') return { status: 'already-enabled' };
      return { status: 'refresh-failed', userId: expectedUserId, factorId: existingId };
    }

    const existingNames = new Set(
      totpFactors
        .map((factor) => factor.friendly_name)
        .filter((name): name is string => Boolean(name))
    );
    // Supabase rejects a second TOTP factor whose friendlyName collides with an existing one.
    const pickFriendlyName = () =>
      existingNames.has('SSM Ușor')
        ? `SSM Ușor (${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)})`
        : 'SSM Ușor';

    let enrolled = await client.mfa.enroll({
      factorType: 'totp',
      issuer: 'SSM Ușor',
      friendlyName: pickFriendlyName(),
    });

    // Never sweep live unverified factors proactively: a concurrent tab may verify its factor
    // between listFactors() and unenroll(). Only remove abandoned (>1h) factors on the factor cap.
    if (enrolled.error?.code === 'too_many_enrolled_mfa_factors') {
      const cutoff = Date.now() - staleUnverifiedFactorAgeMs;
      const staleUnverified = totpFactors.filter(
        (factor) =>
          factor.status !== 'verified' &&
          factor.created_at !== undefined &&
          Date.parse(factor.created_at) < cutoff
      );
      for (const factor of staleUnverified) {
        if (!(await sessionStillMatchesUser(expectedUserId))) {
          throw { message: 'Session changed', status: 401, code: 'session_not_found' };
        }
        await client.mfa.unenroll({ factorId: factor.id }).catch(() => undefined);
      }
      if (staleUnverified.length > 0) {
        if (!(await sessionStillMatchesUser(expectedUserId))) {
          throw { message: 'Session changed', status: 401, code: 'session_not_found' };
        }
        enrolled = await client.mfa.enroll({
          factorType: 'totp',
          issuer: 'SSM Ușor',
          friendlyName: pickFriendlyName(),
        });
      }
    }

    if (enrolled.error) throw enrolled.error;
    if (!(await sessionStillMatchesUser(expectedUserId))) {
      throw { message: 'Session changed', status: 401, code: 'session_not_found' };
    }
    ownedUnverifiedFactors.add(enrolled.data.id);
    return {
      status: 'started',
      enrolment: {
        factorId: enrolled.data.id,
        qrCode: enrolled.data.totp.qr_code,
        secret: enrolled.data.totp.secret,
        replacingFactorIds,
      },
    };
  }

  // Only removes an unverified factor created by this store that has not entered verification.
  async function cancelTwoFactorEnrolment(factorId: string) {
    if (!client || !ownedUnverifiedFactors.has(factorId)) return;
    const expectedUserId = currentSession()?.user.id;
    ownedUnverifiedFactors.delete(factorId);
    if (!expectedUserId) return;
    try {
      const factors = await client.mfa.listFactors();
      if (factors.error || !(await sessionStillMatchesUser(expectedUserId))) return;
      const target = factors.data.all.find((factor) => factor.id === factorId);
      if (!target || target.status === 'verified') return;
      await client.mfa.unenroll({ factorId });
    } catch {
      // Best-effort cleanup of an abandoned unverified factor.
    }
  }

  async function removeFactors(
    factorIds: readonly string[],
    expectedUserId: string
  ): Promise<{ remaining: string[]; aborted: boolean }> {
    if (!client) return { remaining: [...factorIds], aborted: false };
    const remaining: string[] = [];
    for (let i = 0; i < factorIds.length; i++) {
      const factorId = factorIds[i]!;
      if (!(await sessionStillMatchesUser(expectedUserId))) {
        return { remaining: [...remaining, ...factorIds.slice(i)], aborted: true };
      }
      try {
        const { error } = await client.mfa.unenroll({ factorId });
        if (error && error.status !== 404 && error.code !== 'mfa_factor_not_found') {
          remaining.push(factorId);
        }
      } catch {
        remaining.push(factorId);
      }
    }
    return { remaining, aborted: false };
  }

  async function completeTwoFactorEnrolment(
    factorId: string,
    code: string,
    replacingFactorIds: readonly string[] = []
  ): Promise<EnrolmentCompleteResult> {
    const current = currentSession();
    if (client && !current) return { status: 'failed', reason: 'signed-out' };
    if (!client || !current) return { status: 'failed', reason: 'unreachable' };
    const expectedUserId = current.user.id;

    ownedUnverifiedFactors.delete(factorId);

    if (replacingFactorIds.length === 0) {
      let factors;
      try {
        factors = await client.mfa.listFactors();
      } catch {
        ownedUnverifiedFactors.add(factorId);
        return { status: 'failed', reason: 'unreachable' };
      }
      if (factors.error) {
        const reason = mapMfaError(factors.error);
        if (reason !== 'signed-out' && reason !== 'factor-missing') {
          ownedUnverifiedFactors.add(factorId);
        }
        return { status: 'failed', reason };
      }
      if (!(await sessionStillMatchesUser(expectedUserId))) {
        return { status: 'failed', reason: 'signed-out' };
      }
      const otherVerifiedId = factors.data.all.find(
        (factor) =>
          factor.factor_type === 'totp' && factor.status === 'verified' && factor.id !== factorId
      )?.id;
      if (otherVerifiedId) {
        await client.mfa.unenroll({ factorId }).catch(() => undefined);
        const reconciled = await refreshTwoFactorSession({
          kind: 'enabled',
          userId: expectedUserId,
          factorId: otherVerifiedId,
        });
        if (reconciled.status === 'session-changed') {
          return { status: 'failed', reason: 'signed-out' };
        }
        if (reconciled.status === 'confirmed') return { status: 'already-enabled' };
        return { status: 'refresh-failed', userId: expectedUserId, factorId: otherVerifiedId };
      }
    }

    if (!(await sessionStillMatchesUser(expectedUserId))) {
      return { status: 'failed', reason: 'signed-out' };
    }
    let verifyAmbiguous = false;
    try {
      const { error } = await client.mfa.challengeAndVerify({ factorId, code });
      if (error) {
        const reason = mapMfaError(error);
        if (reason === 'unreachable') {
          verifyAmbiguous = true;
        } else {
          if (reason === 'invalid' || reason === 'rate-limited') {
            ownedUnverifiedFactors.add(factorId);
          }
          return { status: 'failed', reason };
        }
      }
    } catch {
      verifyAmbiguous = true;
    }

    if (verifyAmbiguous) {
      // A lost response may have arrived after Supabase activated the factor: check live state
      // before telling the user setup is still off.
      const liveAfter = await listVerifiedTotpIds();
      if (!(await sessionStillMatchesUser(expectedUserId))) {
        return { status: 'failed', reason: 'signed-out' };
      }
      if (!liveAfter) {
        return { status: 'refresh-failed', userId: expectedUserId, factorId };
      }
      if (!liveAfter.includes(factorId)) {
        ownedUnverifiedFactors.add(factorId);
        return { status: 'failed', reason: 'unreachable' };
      }
    }

    const toRemove = replacingFactorIds.filter((id) => id !== factorId);
    const removal = await removeFactors(toRemove, expectedUserId);
    if (removal.aborted) return { status: 'failed', reason: 'signed-out' };

    const reconciled = await refreshTwoFactorSession({
      kind: 'enabled',
      userId: expectedUserId,
      factorId,
      removedFactorIds: toRemove,
    });
    if (reconciled.status === 'session-changed') {
      return { status: 'failed', reason: 'signed-out' };
    }
    if (reconciled.status === 'confirmed') return { status: 'verified' };
    if (reconciled.status === 'mismatch') {
      if (reconciled.remainingFactorIds.length > 0) {
        return {
          status: 'cleanup-failed',
          factorId,
          remainingOldFactorIds: reconciled.remainingFactorIds,
        };
      }
      return { status: 'failed', reason: 'factor-missing' };
    }
    if (removal.remaining.length > 0) {
      return { status: 'cleanup-failed', factorId, remainingOldFactorIds: removal.remaining };
    }
    return { status: 'refresh-failed', userId: expectedUserId, factorId };
  }

  async function removeReplacedFactors(
    factorIds: readonly string[],
    expectedActiveFactorId: string
  ): Promise<CleanupFactorsResult> {
    const expectedUserId = currentSession()?.user.id;
    if (!expectedUserId) return { status: 'active-factor-missing' };

    // Confirm the replacement factor still exists before deleting any older authenticator.
    const liveBefore = await listVerifiedTotpIds();
    if (!liveBefore) return { status: 'cleanup-failed', remainingFactorIds: [...factorIds] };
    if (!(await sessionStillMatchesUser(expectedUserId))) {
      return { status: 'active-factor-missing' };
    }
    if (!liveBefore.includes(expectedActiveFactorId)) {
      await refreshSessionFactors();
      return { status: 'active-factor-missing' };
    }

    const toRemove = factorIds.filter((id) => id !== expectedActiveFactorId);
    const removal = await removeFactors(toRemove, expectedUserId);
    if (removal.aborted) return { status: 'active-factor-missing' };

    const reconciled = await refreshTwoFactorSession({
      kind: 'enabled',
      userId: expectedUserId,
      factorId: expectedActiveFactorId,
      removedFactorIds: toRemove,
    });
    if (reconciled.status === 'session-changed') return { status: 'active-factor-missing' };
    if (reconciled.status === 'confirmed') return { status: 'done' };
    if (reconciled.status === 'mismatch') {
      if (reconciled.remainingFactorIds.length > 0) {
        return { status: 'cleanup-failed', remainingFactorIds: reconciled.remainingFactorIds };
      }
      return { status: 'active-factor-missing' };
    }
    if (removal.remaining.length > 0) {
      return { status: 'cleanup-failed', remainingFactorIds: removal.remaining };
    }
    return { status: 'refresh-failed', userId: expectedUserId };
  }

  async function disableTwoFactor(code: string): Promise<DisableTwoFactorResult> {
    const current = currentSession();
    if (client && !current) return { status: 'failed', reason: 'signed-out' };
    if (!client || !current || verifiedTotpsInSession(current).length === 0) {
      return { status: 'failed', reason: 'unreachable' };
    }
    const expectedUserId = current.user.id;
    try {
      // Verifying first proves possession now and elevates the session to aal2, which Supabase
      // requires before unenrolling a verified factor.
      const verified = await verifyAnyVerifiedFactor(code, expectedUserId);
      if (verified.status !== 'verified') return verified;
      const verifiedFactorId = verified.factorId;

      const factors = await client.mfa.listFactors();
      if (factors.error) return { status: 'failed', reason: mapMfaError(factors.error) };
      if (!(await sessionStillMatchesUser(expectedUserId))) {
        return { status: 'failed', reason: 'signed-out' };
      }

      const verifiedTotps = factors.data.all.filter(
        (item) => item.factor_type === 'totp' && item.status === 'verified'
      );
      if (!verifiedTotps.some((item) => item.id === verifiedFactorId)) {
        return { status: 'failed', reason: 'factor-missing' };
      }

      // Unenroll other verified factors first and keep the freshly verified factor intact if any
      // secondary removal fails: removing the elevating factor drops the session to aal1 and
      // could leave the member locked behind an authenticator they no longer possess.
      const otherIds = verifiedTotps
        .filter((item) => item.id !== verifiedFactorId)
        .map((item) => item.id);
      if (otherIds.length > 0) {
        const others = await removeFactors(otherIds, expectedUserId);
        if (others.aborted) return { status: 'failed', reason: 'signed-out' };
        if (others.remaining.length > 0) {
          const liveAfterOthers = await listVerifiedTotpIds();
          if (!(await sessionStillMatchesUser(expectedUserId))) {
            return { status: 'failed', reason: 'signed-out' };
          }
          const stillPresentOthers = liveAfterOthers
            ? liveAfterOthers.filter((id) => id !== verifiedFactorId)
            : others.remaining;
          if (stillPresentOthers.length > 0) {
            const reconciled = await refreshTwoFactorSession({
              kind: 'disabled',
              userId: expectedUserId,
            });
            if (reconciled.status === 'session-changed') {
              return { status: 'failed', reason: 'signed-out' };
            }
            if (reconciled.status === 'confirmed') return { status: 'disabled' };
            if (reconciled.status === 'mismatch') {
              return { status: 'partial', remainingFactorIds: reconciled.remainingFactorIds };
            }
            return { status: 'refresh-failed', userId: expectedUserId };
          }
        }
      }

      const self = await removeFactors([verifiedFactorId], expectedUserId);
      if (self.aborted) return { status: 'failed', reason: 'signed-out' };

      const reconciled = await refreshTwoFactorSession({
        kind: 'disabled',
        userId: expectedUserId,
      });
      if (reconciled.status === 'session-changed') {
        return { status: 'failed', reason: 'signed-out' };
      }
      if (reconciled.status === 'confirmed') return { status: 'disabled' };
      if (reconciled.status === 'mismatch') {
        return { status: 'partial', remainingFactorIds: reconciled.remainingFactorIds };
      }
      return { status: 'refresh-failed', userId: expectedUserId };
    } catch {
      return { status: 'failed', reason: 'unreachable' };
    }
  }

  return {
    ...store,
    needsSecondFactor,
    verifySecondFactor,
    verifyReplacementFactor,
    startTwoFactorEnrolment,
    cancelTwoFactorEnrolment,
    completeTwoFactorEnrolment,
    removeReplacedFactors,
    disableTwoFactor,
    refreshTwoFactorSession,
    refreshAfterRecovery: refreshSessionFactors,
    isRecoverySession: (session: Session | null) =>
      recoveredUserId !== null && session?.user.id === recoveredUserId,
    async signIn(email: string, password: string, captchaToken?: string) {
      if (!client) throw new Error('Authentication is not configured.');
      await ready;
      const { data, error } = await client.signInWithPassword({
        email,
        password,
        options: { captchaToken },
      });
      if (error) throw refused(error, 'app_sign_in');
      if (!data.session) throw new Error('No session was returned.');
      publish(data.session);
    },
    // Supabase answers the same for an address that already has an account, and sends the
    // confirmation email through the API's hook. A session comes back only where
    // confirmations are off.
    async signUp(email: string, password: string, captchaToken?: string) {
      if (!client) throw new Error('Authentication is not configured.');
      const { data, error } = await client.signUp({ email, password, options: { captchaToken } });
      if (error) throw refused(error, 'app_sign_up');
      if (data.session) publish(data.session);
    },
    // Uses up the token from a confirmation email and signs its owner in. As with a recovery
    // link, call it on a button press, never on page load.
    async confirmEmail(tokenHash: string) {
      if (!client) throw new Error('Authentication is not configured.');
      await ready;
      const { data, error } = await client.verifyOtp({ token_hash: tokenHash, type: 'email' });
      if (error) throw refused(error, 'app_email_link');
      if (!data.session) throw new Error('No session was returned.');
      publish(data.session);
    },
    // Supabase answers the same whether or not the address has an account.
    async requestPasswordReset(email: string, captchaToken?: string) {
      if (!client) throw new Error('Authentication is not configured.');
      const { error } = await client.resetPasswordForEmail(email, { captchaToken });
      if (error) throw refused(error, 'app_password_reset');
    },
    // Uses up the token from a recovery email and signs its owner in. Call it only when
    // the person submits a new password, never on page load: mail scanners open links.
    async verifyRecovery(tokenHash: string) {
      if (!client) throw new Error('Authentication is not configured.');
      await ready;
      const { data, error } = await client.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
      if (error) throw refused(error, 'app_email_link');
      if (!data.session) throw new Error('No session was returned.');
      setRecoveredUser(data.session.user.id);
      publish(data.session);
    },
    updatePassword,
    // Leaves the page for Google; Supabase returns to `redirectTo` with a code.
    async signInWithGoogle(redirectTo: string) {
      if (!client) throw new Error('Authentication is not configured.');
      const { error } = await client.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (error) throw error;
    },
    completeOAuth(code: string) {
      if (!client) return Promise.reject(new Error('Authentication is not configured.'));
      let exchange = exchanges.get(code);
      if (!exchange) {
        exchange = ready
          .then(() => client.exchangeCodeForSession(code))
          .then(({ data, error }) => {
            if (error) throw refused(error, 'app_sign_in');
            if (!data.session) throw new Error('No session was returned.');
            publish(data.session);
          });
        exchanges.set(code, exchange);
      }
      return exchange;
    },
    // Proves the person at the keyboard knows the current password on an isolated client so the
    // active aal2 session is preserved and a wrong authenticator code stays inline (ADR 057).
    async changePassword(
      email: string,
      currentPassword: string,
      newPassword: string,
      captchaToken?: string,
      code?: string
    ) {
      if (!client) throw new Error('Authentication is not configured.');
      const verifyPassword = options?.verifyCurrentPassword ?? client.verifyCurrentPassword;
      if (!verifyPassword) throw new Error('Password verification is not configured.');

      const expectedUserId = currentSession()?.user.id;
      if (!expectedUserId) {
        throw { message: 'Session ended', status: 401, code: 'session_not_found' };
      }

      const { userId, error } = await verifyPassword({
        email,
        password: currentPassword,
        options: { captchaToken },
      });
      if (error) throw refused(error, 'app_password_change');
      if (userId !== expectedUserId || !(await sessionStillMatchesUser(expectedUserId))) {
        throw { message: 'Session changed', status: 401, code: 'session_not_found' };
      }

      if (code !== undefined) {
        const verified = await verifySecondFactor(code);
        if (verified !== 'verified') throw new SecondFactorError(verified);
        if (!(await sessionStillMatchesUser(expectedUserId))) {
          throw { message: 'Session changed', status: 401, code: 'session_not_found' };
        }
      }

      await updatePassword(newPassword);
    },
  };
}

export type AuthStore = ReturnType<typeof createAuthStore>;
