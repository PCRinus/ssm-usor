import { z } from 'zod';

// `email` and `sms` are the project's hourly caps, `requests` Supabase's per-IP request limits
// (#517).
export const authLimitSchema = z.enum(['email', 'sms', 'requests']);
export type AuthLimit = z.infer<typeof authLimitSchema>;

export const authLimitSurfaceSchema = z.enum([
  'app_sign_in',
  'app_sign_up',
  'app_password_reset',
  'app_email_link',
  'app_password_change',
  'app_second_factor',
  'portal_code_request',
  'portal_code_check',
]);
export type AuthLimitSurface = z.infer<typeof authLimitSurfaceSchema>;

export const authLimitRefusalSchema = z.strictObject({
  limit: authLimitSchema,
  surface: authLimitSurfaceSchema,
});
export type AuthLimitRefusal = z.infer<typeof authLimitRefusalSchema>;

export const authLimitRefusalPath = '/auth-limits/refusals';
