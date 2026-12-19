import type { RouteHandler } from '@hono/zod-openapi';
import {
  normalizeRecoveryCode,
  recoveryCodeAlphabet,
  recoveryCodeCount,
  twoFactorErrorReasons,
  type TwoFactorRecoverResponse,
  type TwoFactorRecoveryCodesResponse,
  type TwoFactorRecoveryStatus,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';

import { createAdminClient } from '../../lib/admin-db';
import { createDataClient, fromDatabaseError } from '../../lib/db';
import { type ApiEnv, appOrigin } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { sha256 } from '../../lib/hash';
import type {
  clearTwoFactorRecoveryCodesRoute,
  generateTwoFactorRecoveryCodesRoute,
  getTwoFactorRecoveryCodesRoute,
  recoverTwoFactorRoute,
} from './routes';

const codeLength = 10;

function generateRecoveryCode(): string {
  // Alphabet has 32 chars (power of two), so masking with 31 is uniform with zero modulo bias.
  const bytes = crypto.getRandomValues(new Uint8Array(codeLength));
  let raw = '';
  for (const byte of bytes) {
    raw += recoveryCodeAlphabet[byte & 31]!;
  }
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

export function hashRecoveryCode(userId: string, code: string) {
  return sha256(`${userId}:${normalizeRecoveryCode(code)}`);
}

async function assertSessionActive(c: Context<ApiEnv>) {
  const { data: active, error } = await createDataClient(c).rpc('session_is_active');
  if (error) throw fromDatabaseError(error, 'check active session');
  if (!active) throw new ApiError('unauthorized');
}

async function listUserTotpFactors(admin: ReturnType<typeof createAdminClient>, userId: string) {
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
  if (error || !data) {
    throw new ApiError('service_unavailable', 'Authentication service is temporarily unavailable.');
  }
  return data.factors.filter((factor) => factor.factor_type === 'totp');
}

export const getTwoFactorRecoveryCodes: RouteHandler<
  typeof getTwoFactorRecoveryCodesRoute,
  ApiEnv
> = async (c) => {
  await assertSessionActive(c);
  if (!c.get('aal2')) {
    throw new ApiError(
      'forbidden',
      'Two-factor verification is required.',
      undefined,
      'aal2_required'
    );
  }
  const userId = c.get('user').id;
  const admin = createAdminClient(c);
  const { data, error } = await admin.rpc('mfa_recovery_status', { p_user_id: userId });
  if (error) throw fromDatabaseError(error, 'read recovery code status');
  const row = data[0];
  return c.json(
    {
      remaining: row?.remaining ?? 0,
      generatedAt: row?.generated_at ? new Date(row.generated_at).toISOString() : null,
    } satisfies TwoFactorRecoveryStatus,
    200
  );
};

export const generateTwoFactorRecoveryCodes: RouteHandler<
  typeof generateTwoFactorRecoveryCodesRoute,
  ApiEnv
> = async (c) => {
  await assertSessionActive(c);
  if (!c.get('aal2')) {
    throw new ApiError(
      'forbidden',
      'Two-factor verification is required.',
      undefined,
      'aal2_required'
    );
  }
  const userId = c.get('user').id;
  const admin = createAdminClient(c);
  const factors = await listUserTotpFactors(admin, userId);
  if (!factors.some((factor) => factor.status === 'verified')) {
    throw new ApiError(
      'conflict',
      'Two-factor authentication must be enabled before generating recovery codes.',
      undefined,
      twoFactorErrorReasons.mfaNotEnrolled
    );
  }

  const codes = Array.from({ length: recoveryCodeCount }, () => generateRecoveryCode());
  const hashes = await Promise.all(codes.map((code) => hashRecoveryCode(userId, code)));
  const { data, error } = await admin.rpc('replace_mfa_recovery_codes', {
    p_user_id: userId,
    p_code_hashes: hashes,
  });
  if (error) throw fromDatabaseError(error, 'store recovery codes');
  const row = data[0];
  return c.json(
    {
      codes,
      remaining: row?.remaining ?? codes.length,
      generatedAt: new Date(row?.generated_at ?? Date.now()).toISOString(),
    } satisfies TwoFactorRecoveryCodesResponse,
    201
  );
};

export const clearTwoFactorRecoveryCodes: RouteHandler<
  typeof clearTwoFactorRecoveryCodesRoute,
  ApiEnv
> = async (c) => {
  await assertSessionActive(c);
  const userId = c.get('user').id;
  const admin = createAdminClient(c);
  // Refuse clearing while a verified factor is still active, so an aal1 session cannot wipe them.
  const factors = await listUserTotpFactors(admin, userId);
  if (factors.some((factor) => factor.status === 'verified')) {
    throw new ApiError('forbidden', 'Disable two-factor authentication before clearing codes.');
  }
  const { error } = await admin.rpc('clear_mfa_recovery_codes', { p_user_id: userId });
  if (error) throw fromDatabaseError(error, 'clear recovery codes');
  return c.body(null, 204);
};

export const recoverTwoFactor: RouteHandler<typeof recoverTwoFactorRoute, ApiEnv> = async (c) => {
  await assertSessionActive(c);
  const { code } = c.req.valid('json');
  const user = c.get('user');
  const admin = createAdminClient(c);

  const factors = await listUserTotpFactors(admin, user.id);
  if (!factors.some((factor) => factor.status === 'verified')) {
    throw new ApiError(
      'conflict',
      'Two-factor authentication is not enabled on this account.',
      undefined,
      twoFactorErrorReasons.mfaNotEnrolled
    );
  }

  const hash = await hashRecoveryCode(user.id, code);
  const { data, error } = await admin.rpc('consume_mfa_recovery_code', {
    p_user_id: user.id,
    p_code_hash: hash,
  });
  if (error) throw fromDatabaseError(error, 'consume recovery code');
  const outcome = data[0];
  if (outcome?.status === 'rate_limited') {
    throw new ApiError(
      'unprocessable',
      'Too many recovery attempts. Try again later.',
      undefined,
      twoFactorErrorReasons.recoveryRateLimited,
      undefined,
      { retryAfterSeconds: Math.max(1, outcome.retry_after_seconds) }
    );
  }
  if (outcome?.status !== 'consumed') {
    throw new ApiError(
      'unprocessable',
      'The recovery code is invalid or has already been used.',
      undefined,
      twoFactorErrorReasons.invalidRecoveryCode
    );
  }

  for (const factor of factors) {
    const deleted = await admin.auth.admin.mfa.deleteFactor({ userId: user.id, id: factor.id });
    if (deleted.error && deleted.error.status !== 404) {
      throw new ApiError(
        'service_unavailable',
        'Could not remove the authenticator factor. Try again.'
      );
    }
  }

  // Remaining codes belonged to the removed authenticator; a fresh set is generated on re-enrolment.
  const { error: clearError } = await admin.rpc('clear_mfa_recovery_codes', { p_user_id: user.id });
  if (clearError) throw fromDatabaseError(clearError, 'clear recovery codes');

  if (user.email && c.env.MAIL) {
    try {
      const securityUrl = `${appOrigin(c.env)}/dashboard?setari=securitate`;
      await c.env.MAIL.sendTwoFactorReset({
        to: user.email,
        reason: 'recovery_code',
        securityUrl,
      });
    } catch (failure: unknown) {
      console.error(
        'Two-factor recovery notification email failed:',
        failure instanceof Error ? failure.message : failure
      );
    }
  }

  return c.json({ recovered: true } satisfies TwoFactorRecoverResponse, 200);
};
