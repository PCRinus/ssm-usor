import type { AuthLimit, AuthLimitSurface } from '@ssm-usor/contracts';

import { adminClient } from '../../lib/admin-db';
import { type AlertMessage, type AlertSender, alertSender } from '../../lib/alerts';
import type { ApiEnv } from '../../lib/env';

// Must match `[auth.rate_limit]` in supabase/config.toml and the deploy workflow's email cap.
export const AUTH_EMAILS_PER_HOUR = 300;
export const AUTH_SMS_PER_HOUR = 200;

// Supabase's own limiter is a bucket that refills, ours a clock hour, so the warning comes well
// before the cap rather than at it.
const warnAt = (cap: number) => Math.ceil(cap * 0.8);

export type AuthChannel = 'email' | 'sms';

type Kind = `${AuthChannel}_sent` | `${AuthChannel}_hook_failed` | `refused_${AuthLimit}`;

export interface AuthLimitStore {
  record(kind: Kind, alertAt: number): Promise<{ hour: string; events: number; claimed: boolean }>;
  release(kind: Kind, hour: string): Promise<void>;
}

export function authLimitStore(db: ReturnType<typeof adminClient>): AuthLimitStore {
  return {
    async record(kind, alertAt) {
      const { data, error } = await db
        .rpc('record_auth_limit_event', { p_kind: kind, p_alert_at: alertAt })
        .single();
      if (error) throw new Error(`record_auth_limit_event failed: ${error.code ?? 'unknown'}`);
      return { hour: data.hour, events: data.events, claimed: data.alert_claimed };
    },
    async release(kind, hour) {
      const { error } = await db.rpc('release_auth_limit_alert', { p_kind: kind, p_hour: hour });
      if (error) throw new Error(`release_auth_limit_alert failed: ${error.code ?? 'unknown'}`);
    },
  };
}

const channelName: Record<AuthChannel, string> = { email: 'Emails', sms: 'SMS' };

const capOf: Record<AuthChannel, number> = {
  email: AUTH_EMAILS_PER_HOUR,
  sms: AUTH_SMS_PER_HOUR,
};

const refusalTitle: Record<AuthLimit, string> = {
  email: 'Supabase Auth refused an email: hourly email cap reached',
  sms: 'Supabase Auth refused an SMS: hourly SMS cap reached',
  requests: 'Supabase Auth refused a request: per-IP request limit reached',
};

const raiseCap = (channel: AuthChannel) =>
  `To unblock now, raise it in Supabase under Authentication → Rate Limits, then set the same value in supabase/config.toml${channel === 'email' ? ', the deploy workflow' : ''} and ${channel === 'email' ? 'AUTH_EMAILS_PER_HOUR' : 'AUTH_SMS_PER_HOUR'}, or the next deploy puts the old cap back.`;

const capAdvice: Record<AuthChannel, string> = {
  email: `Nobody gets a sign-in code, reset link or confirmation by email until the hour's cap of ${AUTH_EMAILS_PER_HOUR} frees up; the portal still says a code is on its way.`,
  sms: `Nobody gets a sign-in code by SMS until the hour's cap of ${AUTH_SMS_PER_HOUR} frees up; the portal still says a code is on its way.`,
};

// Supabase keeps a bucket per IP address for each kind of request, so which one filled depends
// on the page; the authenticator's is fixed by Supabase and cannot be raised.
const requestBucket: Record<AuthLimitSurface, string> = {
  portal_code_request: 'code and link requests (`sign_in_sign_ups`, 150 per 5 minutes)',
  app_sign_up: 'code and link requests (`sign_in_sign_ups`, 150 per 5 minutes)',
  app_password_reset: 'code and link requests (`sign_in_sign_ups`, 150 per 5 minutes)',
  portal_code_check: 'code checks (`token_verifications`, 150 per 5 minutes)',
  app_email_link: 'code checks (`token_verifications`, 150 per 5 minutes)',
  app_sign_in: "password sign-ins (`token_refresh`, Supabase's default of 150 per 5 minutes)",
  app_password_change:
    'password sign-ins or changes (`token_refresh` or `sign_in_sign_ups`, 150 per 5 minutes)',
  app_second_factor: 'authenticator code checks (15 a minute, fixed by Supabase)',
};

function requestAdvice(surface: AuthLimitSurface) {
  const filled = `One IP address filled Supabase's bucket for ${requestBucket[surface]}.`;
  if (surface === 'app_second_factor') {
    return [
      filled,
      'More likely one person retrying, or someone guessing codes, than a busy room: look at the Auth logs for that account.',
    ];
  }
  return [
    filled,
    'A training room on one Wi-Fi looks like this. It clears within minutes; if it repeats during a session, raise that limit in supabase/config.toml.',
  ];
}

const hookAdvice = (channel: AuthChannel, status: number) =>
  status >= 500
    ? `Check the API's and the ${channel === 'email' ? 'mail' : 'SMS'} Worker's logs (wrangler tail) and ${channel === 'email' ? 'Resend' : 'Twilio'}.`
    : "The hook refused Supabase's payload (a shape or email type it does not handle): the API's log names the reason.";

function failureLabel(error: unknown) {
  return error instanceof Error ? error.message : 'unknown';
}

function optionalStore(env: ApiEnv['Bindings']): AuthLimitStore | null {
  try {
    return authLimitStore(adminClient(env));
  } catch {
    return null;
  }
}

export function authLimitWatch(
  env: ApiEnv['Bindings'],
  deps?: { alerts?: AlertSender; store?: AuthLimitStore | null }
) {
  const alerts = deps?.alerts ?? alertSender(env);
  const store = deps?.store !== undefined ? deps.store : alerts.enabled ? optionalStore(env) : null;

  // Never throws: it runs beside a hook that has five seconds and a page that must not change.
  async function count(kind: Kind, alertAt: number, message: (events: number) => AlertMessage) {
    if (!alerts.enabled || !store) return;
    try {
      const recorded = await store.record(kind, alertAt);
      if (!recorded.claimed) return;
      const posted = await alerts.send(message(recorded.events));
      if (!posted) await store.release(kind, recorded.hour);
    } catch (error) {
      console.error('Auth limit alert failed', { kind, error: failureLabel(error) });
    }
  }

  return {
    sent(channel: AuthChannel) {
      const cap = capOf[channel];
      return count(`${channel}_sent`, warnAt(cap), (events) => ({
        severity: 'week',
        title: `${channelName[channel]} sent by Supabase Auth near the hourly cap`,
        lines: [
          `${events} this hour of a cap of ${cap}; past the cap Supabase sends nothing, and the portal still says a code is on its way.`,
          raiseCap(channel),
        ],
      }));
    },

    hookFailed(channel: AuthChannel, status: number) {
      return count(`${channel}_hook_failed`, 1, () => ({
        severity: 'now',
        title: `Supabase Auth ${channel === 'email' ? 'Send Email' : 'Send SMS'} hook did not send`,
        lines: [
          `The hook answered HTTP ${status}; nothing was sent, and the portal still says a code is on its way.`,
          hookAdvice(channel, status),
        ],
      }));
    },

    refused(limit: AuthLimit, surface: AuthLimitSurface) {
      return count(`refused_${limit}`, 1, () => ({
        severity: 'now',
        title: refusalTitle[limit],
        lines: [
          `First report this hour from ${surface}.`,
          ...(limit === 'requests' ? requestAdvice(surface) : [capAdvice[limit], raiseCap(limit)]),
        ],
      }));
    },
  };
}

export type AuthLimitWatch = ReturnType<typeof authLimitWatch>;
