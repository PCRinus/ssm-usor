import { cardBrands, type CardExpiringEmail, type MailService } from '@ssm-usor/contracts';
import type Stripe from 'stripe';

import { type AdminClient, adminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import { type ApiEnv, subscriptionUrl } from '../../lib/env';
import { errorMessage } from '../../lib/errors';
import { calendarDaysBetween, romanianDay } from '../../lib/romanian';
import { sendOwnerNoticeOnce } from './customer-notices';
import { paymentMethodOf, type PaymentMethodView } from './payment-method';
import { stripeFor } from './stripe';
import { planItemOf } from './sync';

export const firstNoticeDays = 30;
export const reminderDays = 7;

type CardExpiryNotice = {
  name: 'card_expiring_30' | 'card_expiring_7';
  content: Omit<CardExpiringEmail, 'to' | 'organizationName' | 'subscriptionUrl'>;
};

// A card is valid through the last day of its expiry month; day 0 of the next month is that day.
const lastValidDay = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

// A subscription's own method is charged before the customer's, even one that has no expiry.
function chargedMethodOf(subscription: Stripe.Subscription): PaymentMethodView {
  if (subscription.default_payment_method) {
    return paymentMethodOf(subscription.default_payment_method);
  }
  const { customer } = subscription;
  if (typeof customer === 'string' || customer.deleted) return null;
  return paymentMethodOf(customer.invoice_settings.default_payment_method);
}

export function cardExpiryNoticeDue(
  subscription: Stripe.Subscription,
  now: Date
): CardExpiryNotice | null {
  const chargedAgain =
    subscription.status === 'active' &&
    !subscription.cancel_at &&
    !subscription.cancel_at_period_end &&
    !subscription.pause_collection &&
    subscription.collection_method !== 'send_invoice';
  const planItem = planItemOf(subscription);
  if (!chargedAgain || !planItem) return null;
  const method = chargedMethodOf(subscription);
  if (method?.type !== 'card') return null;

  const expiresOn = lastValidDay(method.expYear, method.expMonth);
  const daysLeft = calendarDaysBetween(romanianDay(now), expiresOn);
  if (daysLeft < 0 || daysLeft > firstNoticeDays) return null;
  return {
    name: daysLeft <= reminderDays ? 'card_expiring_7' : 'card_expiring_30',
    content: {
      cardBrand: cardBrands[method.brand]?.name ?? null,
      last4: method.last4,
      daysLeft,
      expiresOn,
      renewsOn: romanianDay(new Date(planItem.current_period_end * 1000)),
    },
  };
}

const deliver = (
  env: ApiEnv['Bindings'],
  db: AdminClient,
  mail: MailService,
  organizationId: string,
  subscriptionId: string,
  { name, content }: CardExpiryNotice
) => {
  const expiryMonth = content.expiresOn.slice(0, 7);
  return sendOwnerNoticeOnce(
    db,
    {
      organizationId,
      source: 'cron',
      details: {
        notice: name,
        stripe_subscription: subscriptionId,
        card_expiry_month: expiryMonth,
        notice_key: `${name}:${subscriptionId}:${expiryMonth}`,
      },
    },
    (recipient) =>
      mail.sendCardExpiring({ ...content, ...recipient, subscriptionUrl: subscriptionUrl(env) })
  );
};

export type CardExpiryNoticesResult = { sent: number; skipped: number; failed: number };

export async function sendCardExpiryNotices(
  env: ApiEnv['Bindings'],
  options: { db?: AdminClient; now?: () => Date } = {}
): Promise<CardExpiryNoticesResult> {
  const result: CardExpiryNoticesResult = { sent: 0, skipped: 0, failed: 0 };
  const mail = env.MAIL;
  if (!mail || !env.STRIPE_SECRET_KEY?.trim()) return result;

  const db = options.db ?? adminClient(env);
  const now = (options.now ?? (() => new Date()))();
  const { stripe } = stripeFor(env);

  // An active row has an end of access only once its cancellation is set.
  const { data, error } = await db
    .from('subscriptions')
    .select('organization_id, stripe_subscription_id')
    .eq('status', 'active')
    .not('stripe_subscription_id', 'is', null)
    .is('access_until', null);
  if (error) throw fromDatabaseError(error, 'subscriptions for card expiry notices');

  for (const { organization_id, stripe_subscription_id } of data) {
    if (!stripe_subscription_id) continue;
    try {
      const subscription = await stripe.subscriptions.retrieve(stripe_subscription_id, {
        expand: ['default_payment_method', 'customer.invoice_settings.default_payment_method'],
      });
      const notice = cardExpiryNoticeDue(subscription, now);
      if (!notice) continue;
      const outcome = await deliver(env, db, mail, organization_id, stripe_subscription_id, notice);
      if (outcome === 'sent') result.sent += 1;
      else result.skipped += 1;
    } catch (failure) {
      result.failed += 1;
      console.error(`Card expiry notice for ${organization_id} failed: ${errorMessage(failure)}`);
    }
  }
  return result;
}

export async function scheduledCardExpiryNotices(env: ApiEnv['Bindings']) {
  try {
    const result = await sendCardExpiryNotices(env);
    if (result.sent > 0) console.log(`Card expiry notices sent: ${result.sent}.`);
  } catch (error) {
    console.error(`Card expiry notice run failed: ${errorMessage(error)}`);
  }
}
