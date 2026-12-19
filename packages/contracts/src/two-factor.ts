import { z } from 'zod';

const timestamp = z.iso.datetime({ offset: true });

export const recoveryCodeCount = 10;

// Unambiguous Crockford-style base32 alphabet (no 0/O/1/I) grouped as XXXXX-XXXXX.
export const recoveryCodeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeRecoveryCode(raw: string): string {
  return raw.replace(/[\s-]+/g, '').toUpperCase();
}

export const twoFactorRecoveryStatusSchema = z.object({
  remaining: z.int().min(0),
  generatedAt: timestamp.nullable(),
});

export type TwoFactorRecoveryStatus = z.infer<typeof twoFactorRecoveryStatusSchema>;

export const twoFactorRecoveryCodesResponseSchema = z.object({
  codes: z.array(z.string().regex(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/)).length(recoveryCodeCount),
  remaining: z.int().min(0),
  generatedAt: timestamp,
});

export type TwoFactorRecoveryCodesResponse = z.infer<typeof twoFactorRecoveryCodesResponseSchema>;

export const twoFactorRecoverRequestSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .transform(normalizeRecoveryCode)
    .pipe(z.string().regex(/^[A-Z2-9]{10}$/)),
});

export type TwoFactorRecoverRequest = z.infer<typeof twoFactorRecoverRequestSchema>;

export const twoFactorRecoverResponseSchema = z.object({
  recovered: z.literal(true),
});

export type TwoFactorRecoverResponse = z.infer<typeof twoFactorRecoverResponseSchema>;

export const twoFactorErrorReasons = {
  invalidRecoveryCode: 'invalid_recovery_code',
  recoveryRateLimited: 'recovery_rate_limited',
  mfaNotEnrolled: 'mfa_not_enrolled',
} as const;
