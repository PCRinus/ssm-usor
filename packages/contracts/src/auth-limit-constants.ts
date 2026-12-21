// `email` and `sms` are the project's hourly caps, `requests` Supabase's per-IP request limits
// (#517).
export const authLimits = ['email', 'sms', 'requests'] as const;
export type AuthLimit = (typeof authLimits)[number];

export const authLimitSurfaces = [
  'app_sign_in',
  'app_sign_up',
  'app_password_reset',
  'app_email_link',
  'app_password_change',
  'app_second_factor',
  'portal_code_request',
  'portal_code_check',
] as const;
export type AuthLimitSurface = (typeof authLimitSurfaces)[number];

export interface AuthLimitRefusal {
  limit: AuthLimit;
  surface: AuthLimitSurface;
}

export const authLimitRefusalPath = '/auth-limits/refusals';
