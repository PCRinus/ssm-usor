import type Stripe from 'stripe';

import { type AdminClient, adminClient } from '../../lib/admin-db';
import { alertSender } from '../../lib/alerts';
import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError, errorMessage } from '../../lib/errors';
import { OblioRefused } from './oblio';
import {
  billingAlerts,
  ownCode,
  type StripeEventAlertCause,
  stripeEventStuckAlertMessage,
} from './operator-alerts';
import { billingPaymentNotices } from './payment-notices';
import {
  assertStripeEventScope,
  isStripeError,
  type StripeAccess,
  stripeCatalogue,
  stripeFor,
  WebhookRefused,
} from './stripe';
import { claimStripeEvent, handleEvent } from './webhook';

const retryAfterMs = 60 * 60_000;
// Stripe keeps events readable through events.retrieve for 30 days.
const retentionWindowMs = 30 * 86_400_000;
const batchLimit = 25;

export type StripeEventRetryResult = {
  processed: number;
  failed: number;
  skipped: number;
  expired: number;
  alerted: number;
};

export type StripeEventRetryOptions = {
  db?: AdminClient;
  access?: StripeAccess;
  now?: () => Date;
  fetcher?: typeof fetch;
};

const emptyResult = (): StripeEventRetryResult => ({
  processed: 0,
  failed: 0,
  skipped: 0,
  expired: 0,
  alerted: 0,
});

function isMissingStripeEvent(error: unknown) {
  return isStripeError(error) && (error.statusCode === 404 || error.code === 'resource_missing');
}

export function stripeEventErrorCode(error: unknown): string {
  if (error instanceof ApiError) return ownCode(`ApiError/${error.reason ?? error.code}`);
  if (error instanceof OblioRefused) return ownCode(`OblioRefused/${error.status}`);
  if (error instanceof WebhookRefused) return 'WebhookRefused';
  if (isStripeError(error)) {
    if (error.code) {
      const combined = `${error.type}/${error.code}`;
      if (ownCode(combined) === combined) return combined;
    }
    return ownCode(error.type);
  }
  if (error instanceof Error) return ownCode(error.constructor.name || error.name);
  return 'Error';
}

async function loadRetryCandidates(db: AdminClient, now: Date) {
  const retryCutoff = new Date(now.getTime() - retryAfterMs).toISOString();
  const retentionCutoff = new Date(now.getTime() - retentionWindowMs).toISOString();
  // Lowest attempts first prevents permanently failing events from starving newly failed ones.
  const { data, error } = await db
    .from('stripe_events')
    .select('id, type, received_at, attempts, alerted_at')
    .is('processed_at', null)
    .is('given_up_at', null)
    .lte('received_at', retryCutoff)
    .gt('received_at', retentionCutoff)
    .order('attempts', { ascending: true })
    .order('received_at', { ascending: true })
    .limit(batchLimit);
  if (error) throw fromDatabaseError(error, 'unprocessed stripe events');
  return data;
}

async function loadExpiredUnalerted(db: AdminClient, now: Date) {
  const retentionCutoff = new Date(now.getTime() - retentionWindowMs).toISOString();
  const { data, error } = await db
    .from('stripe_events')
    .select('id, type, received_at, attempts, alerted_at')
    .is('processed_at', null)
    .is('given_up_at', null)
    .is('alerted_at', null)
    .lte('received_at', retentionCutoff)
    .order('received_at', { ascending: true })
    .limit(batchLimit);
  if (error) throw fromDatabaseError(error, 'expired stripe events');
  return data;
}

async function markAlerted(db: AdminClient, id: string, now: Date) {
  const { error } = await db
    .from('stripe_events')
    .update({ alerted_at: now.toISOString() })
    .eq('id', id)
    .is('processed_at', null)
    .is('alerted_at', null);
  if (error) {
    console.error(`Stripe event ${id} alerted_at was not saved: ${errorMessage(error)}`);
    return false;
  }
  return true;
}

export async function retryUnprocessedStripeEvents(
  env: ApiEnv['Bindings'],
  options: StripeEventRetryOptions = {}
): Promise<StripeEventRetryResult> {
  if (!options.access && !env.STRIPE_SECRET_KEY?.trim()) return emptyResult();
  const db = options.db ?? adminClient(env);
  const access = options.access ?? stripeFor(env);
  const now = options.now ?? (() => new Date());
  const sender = alertSender(env, options.fetcher, env.DISCORD_BILLING_WEBHOOK);

  const startedAt = now();
  const [candidates, expiredRows] = await Promise.all([
    loadRetryCandidates(db, startedAt),
    sender.enabled ? loadExpiredUnalerted(db, startedAt) : Promise.resolve([]),
  ]);
  if (candidates.length === 0 && expiredRows.length === 0) return emptyResult();

  const pendingLater: Promise<unknown>[] = [];
  const collectLater = (work: Promise<unknown>) => {
    pendingLater.push(work);
  };
  const alerts = billingAlerts(env, db, collectLater, options.fetcher);
  const notices = billingPaymentNotices(env, db, collectLater);
  const result = emptyResult();

  async function notifyStuck(
    row: { id: string; type: string; received_at: string; alerted_at: string | null },
    attempts: number,
    accountId: string | null,
    cause: StripeEventAlertCause
  ): Promise<boolean> {
    if (row.alerted_at !== null) return true;
    if (!sender.enabled) return false;
    const at = now();
    const posted = await sender.send(
      stripeEventStuckAlertMessage({
        event: { id: row.id, type: row.type, accountId, livemode: access.livemode },
        attempts,
        receivedAt: row.received_at,
        ageHours: (at.getTime() - Date.parse(row.received_at)) / 3_600_000,
        cause,
      })
    );
    if (posted && (await markAlerted(db, row.id, at))) {
      result.alerted += 1;
      return true;
    }
    return false;
  }

  try {
    for (const row of candidates) {
      const claimed = await claimStripeEvent(db, row.id, row.type);
      if (claimed === 'done' || claimed === 'in_progress') {
        result.skipped += 1;
        continue;
      }

      let accountId: string | null = null;
      let missing = false;
      try {
        const catalogue = await stripeCatalogue(access);
        accountId = catalogue.accountId;
        let event: Stripe.Event;
        try {
          event = await access.stripe.events.retrieve(row.id);
        } catch (error) {
          if (isMissingStripeEvent(error)) missing = true;
          throw error;
        }
        assertStripeEventScope(event, access);
        await handleEvent({
          env,
          db,
          access,
          catalogue,
          event,
          alerts,
          notices,
          scheduleLater: collectLater,
          delivery: { eventId: event.id, redelivered: true },
        });
        const done = await db
          .from('stripe_events')
          .update({ processed_at: now().toISOString(), error: null })
          .eq('id', row.id);
        if (done.error) throw fromDatabaseError(done.error, 'stripe event done');
        result.processed += 1;
      } catch (error) {
        const message = errorMessage(error);
        console.error(`Stripe event retry ${row.id} (${row.type}) failed: ${message}`);
        const updated = await db
          .from('stripe_events')
          .update({
            error: message.slice(0, 2000),
            processed_at: null,
            attempted_at: null,
          })
          .eq('id', row.id)
          .is('processed_at', null)
          .select('attempts')
          .maybeSingle();
        if (updated.error) {
          console.error(
            `Stripe event ${row.id} failed update was not saved: ${errorMessage(updated.error)}`
          );
        }
        const attempts = updated.data?.attempts ?? row.attempts + 1;
        result.failed += 1;
        const notified = await notifyStuck(
          row,
          attempts,
          accountId,
          missing ? { kind: 'missing' } : { kind: 'failed', code: stripeEventErrorCode(error) }
        );
        // Stop retrying a missing event only once the alert landed (or when alerting is off), so a
        // transient Discord outage does not swallow the alert forever.
        if (missing && (!sender.enabled || notified)) {
          const stopped = await db
            .from('stripe_events')
            .update({ given_up_at: now().toISOString() })
            .eq('id', row.id)
            .is('processed_at', null)
            .is('given_up_at', null);
          if (stopped.error) {
            console.error(
              `Stripe event ${row.id} given_up_at was not saved: ${errorMessage(stopped.error)}`
            );
          }
        }
      }
    }

    if (expiredRows.length > 0) {
      const accountId = await stripeCatalogue(access).then(
        (catalogue) => catalogue.accountId,
        () => null
      );
      for (const row of expiredRows) {
        await notifyStuck(row, row.attempts, accountId, { kind: 'expired' });
        result.expired += 1;
      }
    }
  } finally {
    await Promise.allSettled(pendingLater);
  }

  return result;
}

export async function scheduledStripeEventRetries(env: ApiEnv['Bindings']) {
  if (!env.STRIPE_SECRET_KEY?.trim()) return;
  try {
    const result = await retryUnprocessedStripeEvents(env);
    if (result.processed || result.failed || result.expired) {
      console.log(
        `Stripe events retried: ${result.processed} processed, ${result.failed} failed, ${result.expired} expired, ${result.skipped} skipped.`
      );
    }
  } catch (error) {
    console.error(`Stripe event retry run failed: ${errorMessage(error)}`);
  }
}
