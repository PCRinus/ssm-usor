import { describe, expect, it, vi } from 'vitest';

import { authLimitOf, createAuthLimitReporter } from './auth-limits';

const refusal = (code: string, message: string) => ({ status: 429, code, message });

describe('authLimitOf', () => {
  it('tells the hourly caps from the minute between two codes for one account', () => {
    expect(authLimitOf(refusal('over_email_send_rate_limit', 'email rate limit exceeded'))).toBe(
      'email'
    );
    expect(authLimitOf(refusal('over_sms_send_rate_limit', 'SMS rate limit exceeded'))).toBe('sms');
    expect(
      authLimitOf(
        refusal(
          'over_email_send_rate_limit',
          'For security purposes, you can only request this after 42 seconds.'
        )
      )
    ).toBeNull();
    expect(
      authLimitOf(
        refusal(
          'over_sms_send_rate_limit',
          'For security purposes, you can only request this after 42 seconds.'
        )
      )
    ).toBeNull();
  });

  it('takes every per-address request refusal', () => {
    expect(authLimitOf(refusal('over_request_rate_limit', 'Request rate limit reached'))).toBe(
      'requests'
    );
  });

  it('ignores anything else', () => {
    expect(authLimitOf(refusal('invalid_credentials', 'Invalid login credentials'))).toBeNull();
    expect(authLimitOf(new Error('offline'))).toBeNull();
    expect(authLimitOf(null)).toBeNull();
  });
});

describe('createAuthLimitReporter', () => {
  it('posts the limit and the page, without credentials or an address', () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));

    createAuthLimitReporter('https://api.ssmusor.ro', fetcher)(
      refusal('over_email_send_rate_limit', 'email rate limit exceeded'),
      'portal_code_request'
    );

    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe('https://api.ssmusor.ro/auth-limits/refusals');
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', keepalive: true });
    expect(JSON.parse(String(init?.body))).toEqual({
      limit: 'email',
      surface: 'portal_code_request',
    });
  });

  it('sends nothing for an error that is not a limit, or without an API', () => {
    const fetcher = vi.fn<typeof fetch>();

    createAuthLimitReporter('https://api.ssmusor.ro', fetcher)(
      refusal('invalid_credentials', 'Invalid login credentials'),
      'app_sign_in'
    );
    createAuthLimitReporter(undefined, fetcher)(
      refusal('over_request_rate_limit', 'Request rate limit reached'),
      'app_sign_in'
    );

    expect(fetcher).not.toHaveBeenCalled();
  });

  it('drops a report that cannot be sent', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => {
      throw new TypeError('Failed to fetch');
    });

    expect(() =>
      createAuthLimitReporter('https://api.ssmusor.ro', fetcher)(
        refusal('over_request_rate_limit', 'Request rate limit reached'),
        'portal_code_check'
      )
    ).not.toThrow();
    await Promise.resolve();
  });
});
