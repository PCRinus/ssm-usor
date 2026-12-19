import { createQueryClient } from '@ssm-usor/spa-runtime/query-client';
import { describe, expect, it, vi } from 'vitest';

import { fakeAuthClient } from '@/test/portal';

import { createAuthStore } from './auth-store';

const capped = {
  name: 'AuthApiError',
  status: 429,
  code: 'over_sms_send_rate_limit',
  message: 'SMS rate limit exceeded',
};

describe('a refusal at a Supabase Auth limit', () => {
  it('still reads as a code on its way, and is reported', async () => {
    const client = fakeAuthClient();
    client.signInWithOtp.mockResolvedValue({ error: capped as never });
    const reportLimit = vi.fn();
    const auth = createAuthStore(client, createQueryClient(), reportLimit);

    expect(await auth.requestCode({ phone: '+40721234567' })).toBe('requested');

    expect(reportLimit).toHaveBeenCalledWith(capped, 'portal_code_request');
    auth.dispose();
  });

  it('is reported from a code check', async () => {
    const limited = {
      ...capped,
      code: 'over_request_rate_limit',
      message: 'Request rate limit reached',
    };
    const client = fakeAuthClient();
    client.verifyOtp.mockResolvedValue({ data: { session: null }, error: limited } as never);
    const reportLimit = vi.fn();
    const auth = createAuthStore(client, createQueryClient(), reportLimit);

    expect(await auth.verifyCode({ email: 'ana@example.ro' }, '123456')).toBe('rate-limited');

    expect(reportLimit).toHaveBeenCalledWith(limited, 'portal_code_check');
    auth.dispose();
  });
});
