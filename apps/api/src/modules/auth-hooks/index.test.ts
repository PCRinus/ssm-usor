import type { MailService, SmsService } from '@ssm-usor/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../app';
import { apiRequest } from '../../test/request';
import { createSmsUpstream, plainTrial, type SmsUpstream } from '../../test/sms';
import { callsTo, routeUpstream, stubFetch, testEnv, testSecretKey } from '../../test/upstream';

const sendPasswordReset = vi.fn<MailService['sendPasswordReset']>();
const sendSignupConfirmation = vi.fn<MailService['sendSignupConfirmation']>();
const sendPasswordChanged = vi.fn<MailService['sendPasswordChanged']>();
const sendSignInCodeEmail = vi.fn<MailService['sendSignInCode']>();
const sendSignInCodeSms = vi.fn<SmsService['sendSignInCode']>();

const base64 = (text: string) => btoa(text);
const key = base64('a-hook-signing-key-of-32-bytes!!');
const smsKey = base64('the-sms-hook-signing-key-32-byte');
const env = testEnv({
  SUPABASE_SECRET_KEY: testSecretKey,
  SUPABASE_AUTH_HOOK_SECRET: `v1,whsec_${key}`,
  SUPABASE_AUTH_SMS_HOOK_SECRET: `v1,whsec_${smsKey}`,
  APP_ORIGIN: 'https://app.example.ro',
  MAIL: {
    sendPasswordReset,
    sendSignupConfirmation,
    sendPasswordChanged,
    sendSignInCode: sendSignInCodeEmail,
  } as unknown as MailService,
  SMS: { sendSignInCode: sendSignInCodeSms } as unknown as SmsService,
});

const payload = (type = 'recovery', appMetadata: Record<string, unknown> = {}) => ({
  user: {
    id: '0f7c8d96-479c-47b3-b49e-01f4555a0221',
    email: 'ion@example.ro',
    app_metadata: { provider: 'email', providers: ['email'], ...appMetadata },
  },
  email_data: {
    token: '493027',
    token_hash: 'hash-abc',
    redirect_to: 'https://elsewhere.example/',
    email_action_type: type,
    site_url: 'https://app.example.ro',
  },
});

// Signed the way Standard Webhooks specifies, with `sign` where the code under test uses
// `verify`.
async function sign(body: string, { id = 'msg_1', at = Date.now(), withKey = key } = {}) {
  const timestamp = String(Math.floor(at / 1000));
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(atob(withKey), (char) => char.charCodeAt(0)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign(
    'HMAC',
    cryptoKey,
    new TextEncoder().encode(`${id}.${timestamp}.${body}`)
  );
  return {
    'webhook-id': id,
    'webhook-timestamp': timestamp,
    'webhook-signature': `v1,${btoa(String.fromCharCode(...new Uint8Array(mac)))}`,
  };
}

const hook = (path: string, body: string, headers: Record<string, string>, targetEnv = env) =>
  apiRequest(
    path,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body,
      token: null,
      client: null,
    },
    targetEnv
  );

const post = (body: string, headers: Record<string, string>, targetEnv = env) =>
  hook('/hooks/supabase/send-email', body, headers, targetEnv);

beforeEach(() => {
  sendPasswordReset.mockReset().mockResolvedValue({ id: 'msg_1' });
  sendSignupConfirmation.mockReset().mockResolvedValue({ id: 'msg_2' });
  sendPasswordChanged.mockReset().mockResolvedValue({ id: 'msg_3' });
  sendSignInCodeEmail.mockReset().mockResolvedValue({ id: 'msg_4' });
  sendSignInCodeSms.mockReset().mockResolvedValue({ id: 'SM1' });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('POST /hooks/supabase/send-email', () => {
  it('sends the recovery email with a link to the reset page of the SPA', async () => {
    const body = JSON.stringify(payload());

    const response = await post(body, await sign(body));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({});
    expect(sendPasswordReset).toHaveBeenCalledWith({
      to: 'ion@example.ro',
      resetUrl: 'https://app.example.ro/resetare-parola?token_hash=hash-abc',
      expiresInMinutes: 60,
    });
  });

  it('sends the signup confirmation with a link to the confirm page of the SPA', async () => {
    const body = JSON.stringify(payload('signup'));

    const response = await post(body, await sign(body));

    expect(response.status).toBe(200);
    expect(sendSignupConfirmation).toHaveBeenCalledWith({
      to: 'ion@example.ro',
      confirmUrl: 'https://app.example.ro/confirmare-email?token_hash=hash-abc',
      expiresInMinutes: 60,
    });
    expect(sendPasswordReset).not.toHaveBeenCalled();
  });

  it('sends the password changed notice, which carries no token, with the way to a reset', async () => {
    const notice = payload('password_changed_notification');
    // What Supabase sends for a notification: nothing to verify, so no token.
    const body = JSON.stringify({
      ...notice,
      email_data: { ...notice.email_data, token: '', token_hash: '' },
    });

    const response = await post(body, await sign(body));

    expect(response.status).toBe(200);
    expect(sendPasswordChanged).toHaveBeenCalledWith({
      to: 'ion@example.ro',
      forgotPasswordUrl: 'https://app.example.ro/parola-uitata',
    });
    expect(sendPasswordReset).not.toHaveBeenCalled();
  });

  it('refuses an email that needs a token and has none', async () => {
    const recovery = payload();
    const body = JSON.stringify({
      ...recovery,
      email_data: { ...recovery.email_data, token_hash: '' },
    });
    expect((await post(body, await sign(body))).status).toBe(400);
    expect(sendPasswordReset).not.toHaveBeenCalled();
  });

  it('ignores the redirect Supabase was asked for, so the link cannot leave the SPA', async () => {
    const body = JSON.stringify(payload());

    await post(body, await sign(body));

    expect(sendPasswordReset.mock.calls[0]![0].resetUrl).not.toContain('elsewhere');
  });

  it.each([
    [
      'a signature made with another key',
      (body: string) => sign(body, { withKey: base64('another-key') }),
    ],
    ['a signature for a different body', () => sign('{"tampered":true}')],
    [
      'a request older than five minutes',
      (body: string) => sign(body, { at: Date.now() - 6 * 60 * 1000 }),
    ],
    ['missing signature headers', () => ({})],
  ])('rejects %s', async (_, headersFor) => {
    const body = JSON.stringify(payload());

    const response = await post(body, (await headersFor(body)) as Record<string, string>);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { http_code: 401, message: 'Invalid signature.' },
    });
    expect(sendPasswordReset).not.toHaveBeenCalled();
  });

  it('accepts a signature made with either secret while one is being rotated', async () => {
    const body = JSON.stringify(payload());
    const oldKey = base64('the-previous-signing-key-32-byte');

    const response = await post(body, await sign(body, { withKey: oldKey }), {
      ...env,
      SUPABASE_AUTH_HOOK_SECRET: `v1,whsec_${key}|v1,whsec_${oldKey}`,
    });

    expect(response.status).toBe(200);
  });

  it("sends the portal's sign-in code, without a link, for a one-time code", async () => {
    const body = JSON.stringify(payload('magiclink'));

    const response = await post(body, await sign(body));

    expect(response.status).toBe(200);
    expect(sendSignInCodeEmail).toHaveBeenCalledWith({
      to: 'ion@example.ro',
      code: '493027',
      expiresInMinutes: 60,
    });
    expect(sendSignupConfirmation).not.toHaveBeenCalled();
  });

  it("sends the sign-in code for a participant's unconfirmed address, which Supabase words as a signup", async () => {
    const body = JSON.stringify(payload('signup', { participant: true }));

    const response = await post(body, await sign(body));

    expect(response.status).toBe(200);
    expect(sendSignInCodeEmail).toHaveBeenCalledWith({
      to: 'ion@example.ro',
      code: '493027',
      expiresInMinutes: 60,
    });
    expect(sendSignupConfirmation).not.toHaveBeenCalled();
  });

  it('keeps the registration confirmation for an account the participant flag is not on', async () => {
    const body = JSON.stringify(payload('signup', { participant: 'yes' }));

    await post(body, await sign(body));

    expect(sendSignupConfirmation).toHaveBeenCalledOnce();
    expect(sendSignInCodeEmail).not.toHaveBeenCalled();
  });

  it('refuses a code email whose payload carries no code', async () => {
    const magicLink = payload('magiclink');
    const body = JSON.stringify({
      ...magicLink,
      email_data: { ...magicLink.email_data, token: '' },
    });

    expect((await post(body, await sign(body))).status).toBe(400);
    expect(sendSignInCodeEmail).not.toHaveBeenCalled();
  });

  it.each(['email_change', 'invite', 'reauthentication'])(
    'refuses the %s email, which is not in use, instead of dropping it silently',
    async (type) => {
      const body = JSON.stringify(payload(type));

      const response = await post(body, await sign(body));

      expect(response.status).toBe(422);
      expect(sendPasswordReset).not.toHaveBeenCalled();
    }
  );

  it('answers 500 when the email cannot be sent, so Supabase reports the failure', async () => {
    sendPasswordReset.mockRejectedValue(new Error('Resend rejected the email'));
    const body = JSON.stringify(payload());

    const response = await post(body, await sign(body));

    expect(response.status).toBe(500);
  });

  it.each(['SUPABASE_AUTH_HOOK_SECRET', 'MAIL'] as const)(
    'answers 503 while %s is missing',
    async (missing) => {
      const body = JSON.stringify(payload());

      const response = await post(body, await sign(body), { ...env, [missing]: undefined });

      expect(response.status).toBe(503);
    }
  );

  it('rejects a signed payload of the wrong shape', async () => {
    const body = JSON.stringify({ user: {}, email_data: {} });

    const response = await post(body, await sign(body));

    expect(response.status).toBe(400);
  });

  it('stays out of the OpenAPI document and the generated client', async () => {
    const document = (await (await createApp().request('/openapi.json', {}, env)).json()) as {
      paths: Record<string, unknown>;
    };

    expect(Object.keys(document.paths)).not.toContain('/hooks/supabase/send-email');
  });
});

const smsPayload = (appMetadata: Record<string, unknown> = { participant: true }) => ({
  user: {
    id: '0f7c8d96-479c-47b3-b49e-01f4555a0221',
    phone: '40722123456',
    app_metadata: { provider: 'phone', providers: ['phone'], ...appMetadata },
  },
  sms: { otp: '493027', phone: '40722123456' },
});

const organizationA = '4d1c2a9e-7b3f-4e8a-9c5d-2f6b8a0e1c3d';
const organizationB = '5e2d3b0f-8c4a-4f9b-8d6e-3a7c9b1f2d4e';
let sms: SmsUpstream;
let invitedBy: { organization_id: string; last_sent_at: string }[];
let participatesIn: { organization_id: string; created_at: string }[];
const postSms = (body: string, headers: Record<string, string>, targetEnv = env) =>
  hook('/hooks/supabase/send-sms', body, headers, targetEnv);

describe('POST /hooks/supabase/send-sms', () => {
  stubFetch();

  beforeEach(() => {
    sms = createSmsUpstream();
    invitedBy = [{ organization_id: organizationA, last_sent_at: '2026-10-30T10:00:00Z' }];
    participatesIn = [];
    routeUpstream(
      { '/*': ({ url, init }) => sms.handle(url, init) ?? undefined },
      {
        '/rest/v1/participant_invitations': () => Response.json(invitedBy),
        '/rest/v1/client_participants': () => Response.json(participatesIn),
      }
    );
  });

  it('hands the code to the SMS Worker with the number in E.164', async () => {
    const body = JSON.stringify(smsPayload());

    const response = await postSms(body, await sign(body, { withKey: smsKey }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({});
    expect(sendSignInCodeSms).toHaveBeenCalledWith({
      to: '+40722123456',
      code: '493027',
      expiresInMinutes: 10,
    });
  });

  it("texts the number the code is for, which differs from the account's during a phone change", async () => {
    invitedBy = [{ organization_id: organizationA, last_sent_at: '2026-10-30T10:00:00Z' }];
    const body = JSON.stringify({ ...smsPayload(), sms: { otp: '493027', phone: '40733000111' } });

    await postSms(body, await sign(body, { withKey: smsKey }));

    expect(sendSignInCodeSms.mock.calls[0]![0].to).toBe('+40733000111');
  });

  it('logs the code against the organization that invited the number, uncounted', async () => {
    const body = JSON.stringify(smsPayload());

    await postSms(body, await sign(body, { withKey: smsKey }));

    expect(sms.claims).toEqual([
      expect.objectContaining({
        p_organization_id: organizationA,
        p_kind: 'sign_in_code',
        p_allowance: null,
      }),
    ]);
    expect(sms.updates).toEqual([expect.objectContaining({ provider_id: 'SM1' })]);
  });

  it('refuses a number outside Romania with a message Supabase shows', async () => {
    const body = JSON.stringify({ ...smsPayload(), sms: { otp: '493027', phone: '33612345678' } });

    const response = await postSms(body, await sign(body, { withKey: smsKey }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { http_code: 403, message: expect.stringContaining('+40') },
    });
    expect(sendSignInCodeSms).not.toHaveBeenCalled();
  });

  it('refuses a code when every organization of the participant is in a trial without a plan', async () => {
    sms.subscriptions.push(plainTrial(organizationA));
    const body = JSON.stringify(smsPayload());

    const response = await postSms(body, await sign(body, { withKey: smsKey }));

    expect(response.status).toBe(403);
    expect(sendSignInCodeSms).not.toHaveBeenCalled();
    expect(sms.claims).toEqual([]);
  });

  it('texts the code when another organization of the participant may, and logs it there', async () => {
    sms.subscriptions.push(plainTrial(organizationA));
    participatesIn = [{ organization_id: organizationB, created_at: '2026-09-01T10:00:00Z' }];
    const body = JSON.stringify(smsPayload());

    const response = await postSms(body, await sign(body, { withKey: smsKey }));

    expect(response.status).toBe(200);
    expect(sms.claims[0]).toMatchObject({ p_organization_id: organizationB });
    const participantsQuery = callsTo('/rest/v1/client_participants')[0]!.url;
    expect(participantsQuery.searchParams.get('user_id')).toBe(
      'eq.0f7c8d96-479c-47b3-b49e-01f4555a0221'
    );
  });

  it('logs against the most recent invitation when several organizations may text', async () => {
    invitedBy = [
      { organization_id: organizationB, last_sent_at: '2026-10-30T10:00:00Z' },
      { organization_id: organizationA, last_sent_at: '2026-10-01T10:00:00Z' },
    ];
    participatesIn = [{ organization_id: organizationA, created_at: '2026-10-02T10:00:00Z' }];
    const body = JSON.stringify(smsPayload());

    await postSms(body, await sign(body, { withKey: smsKey }));

    expect(sms.claims[0]).toMatchObject({ p_organization_id: organizationB });
  });

  it('refuses a code for an account no organization invited or keeps', async () => {
    invitedBy = [];
    const body = JSON.stringify(smsPayload());

    const response = await postSms(body, await sign(body, { withKey: smsKey }));

    expect(response.status).toBe(403);
    expect(sendSignInCodeSms).not.toHaveBeenCalled();
  });

  it("falls back to the account's number when the payload names none", async () => {
    const body = JSON.stringify({ ...smsPayload(), sms: { otp: '493027' } });

    await postSms(body, await sign(body, { withKey: smsKey }));

    expect(sendSignInCodeSms.mock.calls[0]![0].to).toBe('+40722123456');
  });

  it.each([
    ['without the participant flag', {}],
    ['with a flag that is not true', { participant: 'true' }],
  ])(
    'refuses to text an account made %s, as one made through Supabase directly is',
    async (_, appMetadata) => {
      const body = JSON.stringify(smsPayload(appMetadata));

      const response = await postSms(body, await sign(body, { withKey: smsKey }));

      expect(response.status).toBe(403);
      expect(sendSignInCodeSms).not.toHaveBeenCalled();
    }
  );

  it.each([
    ['a signature made with the email hook key', (body: string) => sign(body, { withKey: key })],
    ['a signature for a different body', () => sign('{"tampered":true}', { withKey: smsKey })],
    [
      'a request older than five minutes',
      (body: string) => sign(body, { withKey: smsKey, at: Date.now() - 6 * 60 * 1000 }),
    ],
    ['missing signature headers', () => ({})],
  ])('rejects %s', async (_, headersFor) => {
    const body = JSON.stringify(smsPayload());

    const response = await postSms(body, (await headersFor(body)) as Record<string, string>);

    expect(response.status).toBe(401);
    expect(sendSignInCodeSms).not.toHaveBeenCalled();
  });

  it.each([
    ['no phone at all', { user: { app_metadata: { participant: true } }, sms: { otp: '493027' } }],
    ['a code that is not digits', { ...smsPayload(), sms: { otp: 'abc', phone: '40722123456' } }],
    ['the wrong shape', { user: {}, email_data: {} }],
  ])('rejects a signed payload with %s', async (_, payload) => {
    const body = JSON.stringify(payload);

    const response = await postSms(body, await sign(body, { withKey: smsKey }));

    expect(response.status).toBe(400);
    expect(sendSignInCodeSms).not.toHaveBeenCalled();
  });

  it('answers 500 when the SMS cannot be sent, so Supabase reports the failure', async () => {
    sendSignInCodeSms.mockRejectedValue(new Error('Twilio rejected the message'));
    const body = JSON.stringify(smsPayload());

    const response = await postSms(body, await sign(body, { withKey: smsKey }));

    expect(response.status).toBe(500);
    expect(sms.deletes).toEqual(['eq.sms-1']);
  });

  it.each(['SUPABASE_AUTH_SMS_HOOK_SECRET', 'SMS'] as const)(
    'answers 503 while %s is missing',
    async (missing) => {
      const body = JSON.stringify(smsPayload());

      const response = await postSms(body, await sign(body, { withKey: smsKey }), {
        ...env,
        [missing]: undefined,
      });

      expect(response.status).toBe(503);
    }
  );

  it('stays out of the OpenAPI document and the generated client', async () => {
    const document = (await (await createApp().request('/openapi.json', {}, env)).json()) as {
      paths: Record<string, unknown>;
    };

    expect(Object.keys(document.paths)).not.toContain('/hooks/supabase/send-sms');
  });
});

describe('the Auth limit alerts', () => {
  stubFetch();

  const watched = { ...env, DISCORD_ALERTS_WEBHOOK: 'https://discord.com/api/webhooks/1/alerts' };

  beforeEach(() => {
    routeUpstream({
      'POST /rest/v1/rpc/record_auth_limit_event': () => ({
        hour: '2026-12-20T10:00:00+00:00',
        events: 1,
        alert_claimed: false,
      }),
    });
  });

  const recordedKinds = () =>
    callsTo('/rest/v1/rpc/record_auth_limit_event').map(
      (call) => (call.body as { p_kind: string }).p_kind
    );

  it('counts every signed email Supabase asks for against the hourly cap', async () => {
    const body = JSON.stringify(payload());

    const response = await post(body, await sign(body), watched);

    expect(response.status).toBe(200);
    await vi.waitFor(() => expect(recordedKinds()).toEqual(['email_sent']));
  });

  it('counts nothing for a request without a valid signature', async () => {
    const body = JSON.stringify(payload());

    const response = await post(body, await sign(body, { withKey: smsKey }), watched);

    expect(response.status).toBe(401);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(recordedKinds()).toEqual([]);
  });

  it('records a hook that answers 5xx, since the person is told a code is on its way', async () => {
    sendPasswordReset.mockRejectedValue(new Error('Resend rejected the email'));
    const body = JSON.stringify(payload());

    const response = await post(body, await sign(body), watched);

    expect(response.status).toBe(500);
    await vi.waitFor(() =>
      expect([...recordedKinds()].sort()).toEqual(['email_hook_failed', 'email_sent'])
    );
  });

  it('records a signed payload the hook does not understand', async () => {
    const body = JSON.stringify(payload('reauthentication'));

    const response = await post(body, await sign(body), watched);

    expect(response.status).toBe(422);
    await vi.waitFor(() =>
      expect([...recordedKinds()].sort()).toEqual(['email_hook_failed', 'email_sent'])
    );
  });
});
