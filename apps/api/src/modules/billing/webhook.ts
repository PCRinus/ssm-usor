import { paymentMethodTypes } from '@ssm-usor/contracts';
import type { Context } from 'hono';
import type Stripe from 'stripe';

import { type AdminClient, adminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError, errorMessage } from '../../lib/errors';
import { later } from '../../lib/later';
import { asksForConfirmation, waitsForPayer, withPaymentIntents } from './confirmation';
import { handleChargeRefunded, handleInvoicePaid } from './invoices';
import { type BillingAlerts, billingAlerts, type PaymentNextStep } from './operator-alerts';
import { type BillingPaymentNotices, billingPaymentNotices } from './payment-notices';
import { findSubscriptionByCustomer, recordChange } from './store';
import {
  idOf,
  isStripeError,
  type StripeAccess,
  type StripeCatalogue,
  stripeCatalogue,
  verifyWebhook,
  WebhookRefused,
} from './stripe';
import { syncSubscription } from './sync';

type Handling = {
  env: ApiEnv['Bindings'];
  db: AdminClient;
  access: StripeAccess;
  catalogue: StripeCatalogue;
  event: Stripe.Event;
  alerts: BillingAlerts;
  notices: BillingPaymentNotices;
  scheduleLater: (work: Promise<unknown>) => void;
  delivery: { eventId: string; redelivered: boolean };
};

const subscriptionOfInvoice = (invoice: Stripe.Invoice) =>
  idOf(invoice.parent?.subscription_details?.subscription);

async function syncById(handling: Handling, subscriptionId: string, failedAt?: Date) {
  const subscription = await handling.access.stripe.subscriptions.retrieve(subscriptionId);
  const row = await syncSubscription(handling.db, subscription, {
    accountId: handling.catalogue.accountId,
    now: new Date(),
    failedAt,
    record: {
      source: 'stripe',
      change: handling.event.type,
      details: { stripe_event: handling.event.id },
    },
  });
  if (
    row?.stripe_subscription_id === subscription.id &&
    row.status === 'canceled' &&
    subscription.cancellation_details?.reason === 'payment_failed'
  ) {
    handling.alerts.notify({
      kind: 'canceled_unpaid',
      organizationId: row.organization_id,
      subscription: {
        id: subscription.id,
        accountId: handling.catalogue.accountId,
        livemode: handling.access.livemode,
      },
      accessUntil: row.access_until,
    });
    handling.notices.notify({
      kind: 'subscription_canceled_unpaid',
      organizationId: row.organization_id,
      subscriptionId: subscription.id,
      accessUntil: row.access_until,
      invoiceEmail: row.invoice_email,
    });
  }
  return { row, subscription };
}

function nextStep(invoice: Stripe.Invoice): PaymentNextStep {
  if (waitsForPayer(invoice)) return 'confirmation';
  return invoice.next_payment_attempt ? 'retry' : null;
}

// The first charge of a new subscription is confirmed in the browser and fails there, not as a
// renewal: only a renewal or a change starts the 14 days.
async function paymentFailed(handling: Handling, invoice: Stripe.Invoice) {
  const subscriptionId = subscriptionOfInvoice(invoice);
  if (!subscriptionId || invoice.billing_reason === 'subscription_create') return;
  const { row, subscription } = await syncById(
    handling,
    subscriptionId,
    new Date(handling.event.created * 1000)
  );
  if (row?.stripe_subscription_id !== subscriptionId) return;
  // Stripe reports a payment that waits for the payer, for 3-D Secure or Revolut Pay, as failed.
  // A change charged now waits in the owner's browser (ADR 029) and, if it never goes through,
  // lapses with the subscription as it was.
  if (
    invoice.billing_reason === 'subscription_update' &&
    subscription.pending_update &&
    idOf(subscription.latest_invoice) === invoice.id
  ) {
    return;
  }
  const { stripe, livemode } = handling.access;
  const { accountId } = handling.catalogue;
  const organizationId = row.organization_id;
  const accessUntil = row.status === 'past_due' ? row.access_until : null;
  const reason = invoice.billing_reason === 'subscription_update' ? 'change' : 'renewal';
  const invoiceEmail = row.invoice_email;
  let invoiceRead: Promise<Stripe.Invoice | null> | null = null;
  const openInvoice = () =>
    (invoiceRead ??= stripe.invoices
      .retrieve(invoice.id, withPaymentIntents)
      .then((current) => (current.status === 'open' ? current : null)));

  handling.alerts.notify(async () => {
    // The event's copy is as it was when sent: the browser may have paid it since, and Stripe
    // numbers an invoice only once it is finalized.
    const current = await openInvoice();
    if (!current) return null;
    return {
      kind: 'payment_failed',
      organizationId,
      invoice: { id: current.id, number: current.number, accountId, livemode },
      due: { cents: current.amount_due, currency: current.currency },
      accessUntil,
      next: nextStep(current),
    };
  });
  if (row.status !== 'canceled') {
    handling.notices.notify(async () => {
      const current = await openInvoice();
      if (!current || current.amount_due <= 0) return null;
      return {
        kind: 'payment_failed',
        organizationId,
        invoiceId: current.id,
        reason,
        amountCents: current.amount_due,
        currency: current.currency,
        accessUntil,
        nextStep: nextStep(current) ?? 'none',
        invoiceEmail,
      };
    });
  }
}

async function paymentActionRequired(handling: Handling, invoice: Stripe.Invoice) {
  const customerId = idOf(invoice.customer);
  const row = customerId ? await findSubscriptionByCustomer(handling.db, customerId) : null;
  if (!row) return;
  await recordChange(handling.db, row.organization_id, {
    source: 'stripe',
    change: 'payment_action_required',
    details: { stripe_event: handling.event.id, stripe_invoice: invoice.id },
  });
}

// An invoice not attempted yet is one Stripe is about to charge itself. One that waits for the
// payer's confirmation, or failed it, was attempted, though its `attempt_count` can still be 0. A
// change's invoice at 0 waits in the owner's browser instead, where it may have been given up.
const payableByNewMethod = (invoice: Stripe.Invoice) =>
  invoice.billing_reason === 'subscription_update'
    ? invoice.attempt_count > 0
    : invoice.billing_reason !== 'subscription_create' && invoice.attempted;

// Stripe's portal makes a new payment method the customer's default only, and the subscription's
// own default, which the checkout set, would win over it: the subscription takes the new method
// too, and an invoice left open by a failed renewal is paid with it at once (ADR 029). The method
// is read from the customer as it is now, since an older event delivered late names one that has
// since been replaced.
async function defaultCardChanged(handling: Handling, changed: Stripe.Customer) {
  const previous = (handling.event.data.previous_attributes ?? {}) as {
    invoice_settings?: { default_payment_method?: unknown };
  };
  if (!previous.invoice_settings || !('default_payment_method' in previous.invoice_settings)) {
    return;
  }
  const { stripe } = handling.access;
  const row = await findSubscriptionByCustomer(handling.db, changed.id);
  if (!row?.stripe_subscription_id || row.status === 'canceled') return;
  const customer = await stripe.customers.retrieve(changed.id);
  if (customer.deleted) return;
  const paymentMethod = idOf(customer.invoice_settings.default_payment_method);
  if (!paymentMethod) return;
  const customerId = customer.id;
  await stripe.subscriptions.update(row.stripe_subscription_id, {
    default_payment_method: paymentMethod,
    // A subscription made while the checkout took cards alone would refuse to charge Revolut Pay.
    payment_settings: { payment_method_types: [...paymentMethodTypes] },
  });
  if (row.status !== 'past_due') return;

  const open = await stripe.invoices.list({
    customer: customerId,
    subscription: row.stripe_subscription_id,
    status: 'open',
    limit: 10,
  });
  for (const invoice of open.data) {
    if (!payableByNewMethod(invoice)) continue;
    try {
      await stripe.invoices.pay(invoice.id, { payment_method: paymentMethod });
    } catch (error) {
      // The owner confirms it on the Abonament tab; `invoice.payment_action_required` records it.
      if (asksForConfirmation(error)) continue;
      // A declined card is the client's to fix; retrying the event would not change it.
      if (!isStripeError(error) || error.type !== 'StripeCardError') throw error;
      await recordChange(handling.db, row.organization_id, {
        source: 'stripe',
        change: 'card_payment_declined',
        details: { stripe_event: handling.event.id, stripe_invoice: invoice.id },
      });
    }
  }
}

export async function handleEvent(handling: Handling) {
  const { event } = handling;
  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      await syncById(handling, event.data.object.id);
      return;
    case 'invoice.paid':
      await handleInvoicePaid(handling, event.data.object.id);
      return;
    case 'invoice.payment_failed':
      await paymentFailed(handling, event.data.object);
      return;
    case 'invoice.payment_action_required':
      await paymentActionRequired(handling, event.data.object);
      return;
    case 'charge.refunded':
      await handleChargeRefunded(handling, event.data.object);
      return;
    case 'customer.updated':
      await defaultCardChanged(handling, event.data.object);
      return;
    default:
      return;
  }
}

export type ClaimResult = 'new' | 'retry' | 'done' | 'in_progress';

export async function claimStripeEvent(
  db: AdminClient,
  id: string,
  type: string
): Promise<ClaimResult> {
  const { data, error } = await db.rpc('claim_stripe_event', {
    p_id: id,
    p_type: type,
  });
  if (error) throw fromDatabaseError(error, 'stripe event');
  if (data === 'new' || data === 'retry' || data === 'done' || data === 'in_progress') {
    return data;
  }
  throw new ApiError('internal_error');
}

export async function stripeWebhook(c: Context<ApiEnv>) {
  let verified: Awaited<ReturnType<typeof verifyWebhook>>;
  try {
    verified = await verifyWebhook(c.env, await c.req.text(), c.req.header('stripe-signature'));
  } catch (error) {
    if (error instanceof WebhookRefused) {
      return c.json({ error: 'validation_error', message: error.message }, 400);
    }
    throw error;
  }
  const { event, access } = verified;
  const db = adminClient(c.env);

  const claimed = await claimStripeEvent(db, event.id, event.type);
  if (claimed === 'done') return c.json({ received: true }, 200);
  if (claimed === 'in_progress') {
    return c.json(
      { error: 'service_unavailable', message: 'Stripe event is already being processed.' },
      503
    );
  }

  try {
    const catalogue = await stripeCatalogue(access);
    const scheduleLater = (work: Promise<unknown>) => later(c, work);
    const alerts = billingAlerts(c.env, db, scheduleLater);
    const notices = billingPaymentNotices(c.env, db, scheduleLater);
    const delivery = { eventId: event.id, redelivered: claimed === 'retry' };
    await handleEvent({
      env: c.env,
      db,
      access,
      catalogue,
      event,
      alerts,
      notices,
      delivery,
      scheduleLater,
    });
  } catch (error) {
    const message = errorMessage(error);
    console.error(`Stripe event ${event.id} (${event.type}) failed: ${message}`);
    await db
      .from('stripe_events')
      .update({ error: message.slice(0, 2000), processed_at: null, attempted_at: null })
      .eq('id', event.id)
      .is('processed_at', null);
    // Stripe retries a failed delivery for three days.
    throw error instanceof ApiError ? error : new ApiError('internal_error');
  }

  const done = await db
    .from('stripe_events')
    .update({ processed_at: new Date().toISOString(), error: null })
    .eq('id', event.id);
  if (done.error) throw fromDatabaseError(done.error, 'stripe event done');
  return c.json({ received: true }, 200);
}
