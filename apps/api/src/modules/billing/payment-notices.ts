import type { BillingPaymentNoticeEmail, MailService } from '@ssm-usor/contracts';

import { type AdminClient, adminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import { type ApiEnv, subscriptionUrl } from '../../lib/env';
import { errorMessage } from '../../lib/errors';
import { romanianDay } from '../../lib/romanian';
import { ownerEmail } from './store';

export const reminderLeadMs = 3 * 86_400_000;

export type BillingPaymentNotice = {
  organizationId: string;
  invoiceEmail: string | null;
} & (
  | {
      kind: 'payment_failed';
      invoiceId: string;
      reason: 'renewal' | 'change';
      amountCents: number;
      currency: string;
      accessUntil: string | null;
      nextStep: 'retry' | 'confirmation' | 'none';
    }
  | {
      kind: 'payment_failed_reminder';
      subscriptionId: string;
      accessUntil: string;
    }
  | {
      kind: 'subscription_canceled_unpaid';
      subscriptionId: string;
      accessUntil: string | null;
    }
);

export interface BillingPaymentNotices {
  // Returns at once: the email send, and any Stripe read it depends on, run after the response and
  // never fail billing. A notice made as null is not sent.
  notify(notice: BillingPaymentNotice | (() => Promise<BillingPaymentNotice | null>)): void;
}

export function billingRecipients(owner: string | null, invoiceEmail: string | null): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of [owner, invoiceEmail]) {
    const email = raw?.trim();
    if (!email) continue;
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(email);
  }
  return result;
}

function claimDetails(notice: BillingPaymentNotice) {
  switch (notice.kind) {
    case 'payment_failed':
      return {
        notice: notice.kind,
        stripe_invoice: notice.invoiceId,
        notice_key: `payment_failed:${notice.invoiceId}`,
      };
    case 'payment_failed_reminder': {
      const accessUntilDay = romanianDay(notice.accessUntil);
      return {
        notice: notice.kind,
        stripe_subscription: notice.subscriptionId,
        access_until_day: accessUntilDay,
        notice_key: `payment_failed_reminder:${notice.subscriptionId}:${accessUntilDay}`,
      };
    }
    case 'subscription_canceled_unpaid':
      return {
        notice: notice.kind,
        stripe_subscription: notice.subscriptionId,
        notice_key: `canceled_unpaid:${notice.subscriptionId}`,
      };
  }
}

async function claim(db: AdminClient, notice: BillingPaymentNotice) {
  const { data, error } = await db
    .from('subscription_changes')
    .insert({
      organization_id: notice.organizationId,
      source: notice.kind === 'payment_failed_reminder' ? 'cron' : 'stripe',
      change: 'customer_notified',
      details: claimDetails(notice),
    })
    .select('id')
    .single();
  if (error?.code === '23505') return null;
  if (error) throw fromDatabaseError(error, 'billing customer notice claim');
  return data.id;
}

async function release(db: AdminClient, claimId: number) {
  const { error } = await db.from('subscription_changes').delete().eq('id', claimId);
  if (error) throw fromDatabaseError(error, 'billing customer notice release');
}

function emailPayload(
  notice: BillingPaymentNotice,
  to: string,
  organizationName: string,
  url: string
): BillingPaymentNoticeEmail {
  switch (notice.kind) {
    case 'payment_failed':
      return {
        kind: 'payment_failed',
        to,
        organizationName,
        subscriptionUrl: url,
        reason: notice.reason,
        amountCents: notice.amountCents,
        currency: notice.currency,
        accessUntil: notice.accessUntil ? romanianDay(notice.accessUntil) : null,
        nextStep: notice.nextStep,
      };
    case 'payment_failed_reminder':
      return {
        kind: 'payment_failed_reminder',
        to,
        organizationName,
        subscriptionUrl: url,
        accessUntil: romanianDay(notice.accessUntil),
      };
    case 'subscription_canceled_unpaid':
      return {
        kind: 'subscription_canceled_unpaid',
        to,
        organizationName,
        subscriptionUrl: url,
        accessUntil: notice.accessUntil ? romanianDay(notice.accessUntil) : null,
      };
  }
}

type DeliveryOutcome = 'sent' | 'duplicate' | 'unaddressed' | 'failed';

async function deliver(
  env: ApiEnv['Bindings'],
  db: AdminClient,
  mail: MailService,
  notice: BillingPaymentNotice
): Promise<DeliveryOutcome> {
  const claimId = await claim(db, notice);
  if (claimId === null) return 'duplicate';

  let delivered = 0;
  try {
    const [owner, organization] = await Promise.all([
      ownerEmail(db, notice.organizationId),
      db.from('organizations').select('name').eq('id', notice.organizationId).maybeSingle(),
    ]);
    if (organization.error) {
      throw fromDatabaseError(organization.error, 'billing customer notice organization');
    }
    const organizationName = organization.data?.name?.trim() || null;
    const recipients = billingRecipients(owner, notice.invoiceEmail);
    if (!organizationName || recipients.length === 0) {
      console.error(
        `Billing notice ${notice.kind} for ${notice.organizationId} has no recipient or organization name.`
      );
      await release(db, claimId).catch(() => {
        console.error(`Billing notice ${notice.kind} for ${notice.organizationId} stays claimed.`);
      });
      return 'unaddressed';
    }

    const url = subscriptionUrl(env);
    const results = await Promise.allSettled(
      recipients.map((to) =>
        mail.sendBillingPaymentNotice(emailPayload(notice, to, organizationName, url))
      )
    );
    for (const result of results) {
      if (result.status === 'fulfilled') {
        delivered += 1;
      } else {
        console.error(
          `Billing notice ${notice.kind} for ${notice.organizationId} failed: ${errorMessage(result.reason)}`
        );
      }
    }
    // Keep the claim if at least one recipient received the email so retries do not duplicate it;
    // release only when nothing was delivered.
    if (delivered > 0) return 'sent';
    await release(db, claimId).catch(() => {
      console.error(`Billing notice ${notice.kind} for ${notice.organizationId} stays claimed.`);
    });
    return 'failed';
  } catch (error) {
    if (delivered === 0) {
      await release(db, claimId).catch(() => {
        console.error(`Billing notice ${notice.kind} for ${notice.organizationId} stays claimed.`);
      });
    }
    throw error;
  }
}

export function billingPaymentNotices(
  env: ApiEnv['Bindings'],
  db: AdminClient,
  later: (work: Promise<unknown>) => void
): BillingPaymentNotices {
  const mail = env.MAIL;
  return {
    notify(notice) {
      if (!mail) return;
      const made = typeof notice === 'function' ? notice() : Promise.resolve(notice);
      later(
        made
          .then((ready) => (ready ? deliver(env, db, mail, ready) : undefined))
          .catch((error: unknown) => {
            const kind = typeof notice === 'function' ? '' : ` (${notice.kind})`;
            console.error(`A billing payment email${kind} was not sent: ${errorMessage(error)}`);
          })
      );
    },
  };
}

export type PaymentFailedReminderResult = {
  sent: number;
  skipped: number;
  failed: number;
};

export async function sendPaymentFailedReminders(
  env: ApiEnv['Bindings'],
  options: { db?: AdminClient; now?: () => Date } = {}
): Promise<PaymentFailedReminderResult> {
  const mail = env.MAIL;
  if (!mail) return { sent: 0, skipped: 0, failed: 0 };

  const db = options.db ?? adminClient(env);
  const now = (options.now ?? (() => new Date()))();
  const nowIso = now.toISOString();
  const windowEndIso = new Date(now.getTime() + reminderLeadMs).toISOString();

  const { data, error } = await db
    .from('subscriptions')
    .select('organization_id, stripe_subscription_id, access_until, invoice_email')
    .eq('status', 'past_due')
    .not('stripe_subscription_id', 'is', null)
    .gt('access_until', nowIso)
    .lte('access_until', windowEndIso);
  if (error) throw fromDatabaseError(error, 'past due subscriptions for reminders');

  const result: PaymentFailedReminderResult = { sent: 0, skipped: 0, failed: 0 };
  for (const row of data) {
    if (!row.stripe_subscription_id || !row.access_until) continue;
    try {
      const outcome = await deliver(env, db, mail, {
        kind: 'payment_failed_reminder',
        organizationId: row.organization_id,
        subscriptionId: row.stripe_subscription_id,
        accessUntil: row.access_until,
        invoiceEmail: row.invoice_email,
      });
      if (outcome === 'sent') result.sent += 1;
      else if (outcome === 'duplicate') result.skipped += 1;
      else result.failed += 1;
    } catch (failure) {
      result.failed += 1;
      console.error(
        `Payment failed reminder for ${row.organization_id} failed: ${errorMessage(failure)}`
      );
    }
  }
  return result;
}

export async function scheduledPaymentFailedReminders(env: ApiEnv['Bindings']) {
  if (!env.MAIL) return;
  try {
    const result = await sendPaymentFailedReminders(env);
    if (result.sent > 0) console.log(`Payment failed reminders sent: ${result.sent}.`);
  } catch (error) {
    console.error(`Payment failed reminder run failed: ${errorMessage(error)}`);
  }
}
