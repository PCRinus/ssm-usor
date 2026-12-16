import type Stripe from 'stripe';

import { ApiError } from '../../lib/errors';
import { hasLiveSubscription, type StripeBilling } from './service';
import type { SubscriptionRow } from './store';
import { isStripeError } from './stripe';

// Four levels, the most Stripe expands, so it cannot be asked of a list.
export const withPaymentIntents = { expand: ['payments.data.payment.payment_intent'] };

const intentsOf = (invoice: Stripe.Invoice) =>
  (invoice.payments?.data ?? []).flatMap(({ payment }) =>
    payment.payment_intent && typeof payment.payment_intent === 'object'
      ? [payment.payment_intent]
      : []
  );

export const waitsForPayer = (invoice: Stripe.Invoice) =>
  intentsOf(invoice).some((intent) => intent.status === 'requires_action');

// A failed challenge takes the payment method off the intent, which then has nothing to confirm
// until the invoice is charged again.
const challengeFailed = (invoice: Stripe.Invoice) =>
  intentsOf(invoice).some(
    (intent) =>
      intent.status === 'requires_payment_method' &&
      intent.last_payment_error?.code === 'payment_intent_authentication_failure'
  );

export const asksForConfirmation = (error: unknown) =>
  isStripeError(error) && error.code === 'invoice_payment_intent_requires_action';

export async function renewalToConfirm(stripe: Stripe, subscriptionId: string) {
  const open = await stripe.invoices.list({
    subscription: subscriptionId,
    status: 'open',
    limit: 10,
  });
  for (const { id, billing_reason } of open.data) {
    if (billing_reason !== 'subscription_cycle') continue;
    const invoice = await stripe.invoices.retrieve(id, withPaymentIntents);
    if (invoice.status !== 'open') continue;
    if (waitsForPayer(invoice) || challengeFailed(invoice)) return invoice;
  }
  return null;
}

export async function startPaymentConfirmation(
  billing: StripeBilling,
  row: SubscriptionRow | null
) {
  const { stripe } = billing.access;
  const invoice =
    hasLiveSubscription(row) && row.status === 'past_due'
      ? await renewalToConfirm(stripe, row.stripe_subscription_id)
      : null;
  if (!invoice) {
    throw ApiError.conflict('no_payment_to_confirm', 'No renewal waits for a confirmation.');
  }
  if (!waitsForPayer(invoice)) {
    try {
      // Not `off_session: false`, though the owner is here: Revolut would then ask for a payment it
      // otherwise takes silently, and turning that down makes Stripe cancel the subscription.
      await stripe.invoices.pay(invoice.id);
      return { clientSecret: null, intent: null };
    } catch (error) {
      if (!asksForConfirmation(error)) throw error;
    }
  }
  const { confirmation_secret } = await stripe.invoices.retrieve(invoice.id, {
    expand: ['confirmation_secret'],
  });
  if (!confirmation_secret) {
    throw new Error(`Stripe invoice ${invoice.id} waits for a confirmation without a secret.`);
  }
  return { clientSecret: confirmation_secret.client_secret, intent: 'payment' as const };
}
