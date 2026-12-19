import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiRequest } from '../../test/request';
import { callsTo, routeUpstream, stubFetch, testEnv, testSecretKey } from '../../test/upstream';

const webhook = 'https://discord.com/api/webhooks/1/alerts';
const env = testEnv({
  SUPABASE_SECRET_KEY: testSecretKey,
  CORS_ORIGINS: 'https://app.ssmusor.ro,https://portal.ssmusor.ro',
  DISCORD_ALERTS_WEBHOOK: webhook,
});

const report = (body: unknown, origin = 'https://portal.ssmusor.ro') =>
  apiRequest(
    '/auth-limits/refusals',
    { method: 'POST', body, token: null, client: null, headers: { Origin: origin } },
    env
  );

stubFetch();

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  routeUpstream({
    'POST /rest/v1/rpc/record_auth_limit_event': () => ({
      hour: '2026-12-20T10:00:00+00:00',
      events: 1,
      alert_claimed: true,
    }),
    'POST /api/webhooks/1/alerts': () => new Response(null, { status: 204 }),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('POST /auth-limits/refusals', () => {
  it('takes a signed-out report from the portal and posts the alert', async () => {
    const response = await report({ limit: 'email', surface: 'portal_code_request' });

    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('https://portal.ssmusor.ro');
    await vi.waitFor(() => expect(callsTo('/api/webhooks/1/alerts', 'POST')).toHaveLength(1));
    expect(callsTo('/rest/v1/rpc/record_auth_limit_event')[0]?.body).toEqual({
      p_kind: 'refused_email',
      p_alert_at: 1,
    });
  });

  it('refuses anything but a known limit and page', async () => {
    for (const body of [
      { limit: 'everything', surface: 'portal_code_request' },
      { limit: 'email', surface: '@everyone' },
      { limit: 'email', surface: 'portal_code_request', email: 'ion@example.ro' },
    ]) {
      expect((await report(body)).status).toBe(400);
    }
    expect(callsTo('/rest/v1/rpc/record_auth_limit_event')).toHaveLength(0);
  });
});
