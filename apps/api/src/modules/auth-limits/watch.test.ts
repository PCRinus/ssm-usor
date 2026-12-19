import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AlertMessage, AlertSender } from '../../lib/alerts';
import { type AuthLimitStore, authLimitWatch } from './watch';

const hour = '2026-12-20T10:00:00+00:00';

function fakes({ claimed = true, posted = true, enabled = true } = {}) {
  const store = {
    record: vi.fn<AuthLimitStore['record']>(async () => ({ hour, events: 240, claimed })),
    release: vi.fn<AuthLimitStore['release']>(async () => undefined),
  };
  const sent: AlertMessage[] = [];
  const alerts: AlertSender = {
    enabled,
    send: vi.fn(async (message: AlertMessage) => {
      sent.push(message);
      return posted;
    }),
  };
  return { store, alerts, sent, watch: authLimitWatch({}, { store, alerts }) };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('authLimitWatch', () => {
  it('counts nothing while no alerts channel is set', async () => {
    const { store, watch } = fakes({ enabled: false });

    await watch.sent('email');
    await watch.refused('email', 'portal_code_request');

    expect(store.record).not.toHaveBeenCalled();
  });

  it('warns once 80 % of the hourly email cap is reached', async () => {
    const { store, sent, watch } = fakes();

    await watch.sent('email');

    expect(store.record).toHaveBeenCalledWith('email_sent', 240);
    expect(sent).toEqual([
      expect.objectContaining({
        severity: 'week',
        title: 'Emails sent by Supabase Auth near the hourly cap',
        lines: [
          expect.stringContaining('240 this hour of a cap of 300'),
          expect.stringContaining('the deploy workflow and AUTH_EMAILS_PER_HOUR'),
        ],
      }),
    ]);
  });

  it('warns at 160 SMS of the 200 an hour', async () => {
    const { store, watch } = fakes();

    await watch.sent('sms');

    expect(store.record).toHaveBeenCalledWith('sms_sent', 160);
  });

  it('posts nothing for an event the hour has already alerted on', async () => {
    const { sent, watch } = fakes({ claimed: false });

    await watch.sent('email');
    await watch.refused('sms', 'portal_code_request');

    expect(sent).toEqual([]);
  });

  it('alerts now on the first refusal of the hour, naming the page and never a person', async () => {
    const { store, sent, watch } = fakes();

    await watch.refused('requests', 'portal_code_check');

    expect(store.record).toHaveBeenCalledWith('refused_requests', 1);
    expect(sent).toEqual([
      {
        severity: 'now',
        title: 'Supabase Auth refused a request: per-IP request limit reached',
        lines: [
          'First report this hour from portal_code_check.',
          expect.stringContaining('code checks (`token_verifications`'),
          expect.stringContaining('training room'),
        ],
      },
    ]);
  });

  it('reads a filled authenticator bucket as retrying or guessing, not a busy room', async () => {
    const { sent, watch } = fakes();

    await watch.refused('requests', 'app_second_factor');

    expect(sent[0]?.lines).toEqual([
      'First report this hour from app_second_factor.',
      expect.stringContaining('15 a minute, fixed by Supabase'),
      expect.stringContaining('someone guessing codes'),
    ]);
  });

  it('says how to raise a cap that was reached', async () => {
    const { sent, watch } = fakes();

    await watch.refused('sms', 'portal_code_request');

    expect(sent[0]?.lines).toEqual([
      'First report this hour from portal_code_request.',
      expect.stringContaining('cap of 200'),
      expect.stringContaining('supabase/config.toml and AUTH_SMS_PER_HOUR'),
    ]);
  });

  it('alerts now on the first hook failure of the hour', async () => {
    const { store, sent, watch } = fakes();

    await watch.hookFailed('sms', 503);

    expect(store.record).toHaveBeenCalledWith('sms_hook_failed', 1);
    expect(sent[0]).toMatchObject({
      severity: 'now',
      title: 'Supabase Auth Send SMS hook did not send',
      lines: [expect.stringContaining('HTTP 503'), expect.stringContaining('Twilio')],
    });
  });

  it('gives the claim back when Discord does not take the post', async () => {
    const { store, watch } = fakes({ posted: false });

    await watch.refused('email', 'app_password_reset');

    expect(store.release).toHaveBeenCalledWith('refused_email', hour);
  });

  it('never throws when the count cannot be stored', async () => {
    const { store, sent, watch } = fakes();
    store.record.mockRejectedValue(new Error('record_auth_limit_event failed: 57014'));

    await expect(watch.sent('email')).resolves.toBeUndefined();
    expect(sent).toEqual([]);
  });
});
