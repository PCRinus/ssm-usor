import {
  type AuthLimit,
  type AuthLimitRefusal,
  authLimitRefusalPath,
  type AuthLimitSurface,
} from '@ssm-usor/contracts/auth-limit-constants';

// Supabase Auth gives the per-account minute between two codes the same error codes as the
// project's hourly caps; only the caps' messages say "rate limit exceeded".
export function authLimitOf(error: unknown): AuthLimit | null {
  if (typeof error !== 'object' || error === null) return null;
  const { code, message } = error as { code?: unknown; message?: unknown };
  const capReached = typeof message === 'string' && /rate limit exceeded/i.test(message);
  if (code === 'over_email_send_rate_limit') return capReached ? 'email' : null;
  if (code === 'over_sms_send_rate_limit') return capReached ? 'sms' : null;
  if (code === 'over_request_rate_limit') return 'requests';
  return null;
}

export type AuthLimitReporter = (error: unknown, surface: AuthLimitSurface) => void;

// A report must never change or delay what the page shows: it is sent without waiting and its
// failure is dropped.
export function createAuthLimitReporter(
  baseUrl: string | undefined,
  fetcher: typeof fetch = (...args) => fetch(...args)
): AuthLimitReporter {
  return (error, surface) => {
    const limit = authLimitOf(error);
    if (!limit || !baseUrl) return;
    let url: URL;
    try {
      url = new URL(authLimitRefusalPath.slice(1), `${baseUrl.replace(/\/$/, '')}/`);
    } catch {
      return;
    }
    const refusal: AuthLimitRefusal = { limit, surface };
    fetcher(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(refusal),
      credentials: 'omit',
      keepalive: true,
    }).catch(() => undefined);
  };
}
