import type { BillingPaymentNoticeEmail, MailService } from '@ssm-usor/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../app';
import { adminClient } from '../../lib/admin-db';
import { sha256 } from '../../lib/hash';
import { romanianDay } from '../../lib/romanian';
import { stubFetch } from '../../test/upstream';
import { recordChange } from './store';
import {
  accountId,
  billingWebhook,
  confirmationRequired,
  createFake,
  discordPosts,
  env,
  type Fake,
  oblioWrites,
  organizationId,
  owner,
  paidRow,
  priceIdOf,
  signedEvent,
  stripeDown,
  stripeList,
  stripeSubscription,
  stripeWrites,
  subscriptionRow,
} from './upstream.fixture';

const day = 86_400;
const now = () => Math.floor(Date.now() / 1000);
const pro = { plan: 'profesional', step: 1500, interval: 'month' } as const;
const start = { plan: 'start', step: 500, interval: 'month' } as const;

async function deliver(event: Record<string, unknown>, bindings = env, signature?: string) {
  const signed = await signedEvent(event);
  const later: Promise<unknown>[] = [];
  const context = {
    waitUntil: (work: Promise<unknown>) => void later.push(work),
    passThroughOnException: () => {},
    props: {},
  } as unknown as ExecutionContext;
  const response = await createApp().request(
    '/billing/stripe-webhook',
    {
      method: 'POST',
      headers: { 'stripe-signature': signature ?? signed.signature },
      body: signed.payload,
    },
    bindings,
    context
  );
  await Promise.all(later);
  return response;
}

const subscriptionEvent = (type: string, id = 'evt_1') => ({
  id,
  type,
  data: { object: { id: 'sub_1Test', object: 'subscription' } },
});

const alerting = { ...env, DISCORD_BILLING_WEBHOOK: billingWebhook, ENVIRONMENT: 'production' };

const row = (fake: Fake) => fake.tables.subscriptions![0]!;
const changes = (fake: Fake) => fake.tables.subscription_changes!;
const gifts = (fake: Fake) => fake.tables['rpc/grant_welcome_gift'] ?? [];

const vat = (amount: number) => ({
  amount,
  type: 'tax_rate_details',
  tax_behavior: 'exclusive',
  tax_rate_details: { tax_rate: 'txr_vat' },
});

function paidInvoice(overrides: Record<string, unknown> = {}) {
  const paidAt = now();
  return {
    id: 'in_1Paid',
    object: 'invoice',
    customer: 'cus_1Test',
    customer_email: 'stripe@example.ro',
    currency: 'eur',
    subtotal: 14900,
    total: 18029,
    created: paidAt,
    status: 'paid',
    billing_reason: 'subscription_cycle',
    status_transitions: { paid_at: paidAt },
    parent: { type: 'subscription_details', subscription_details: { subscription: 'sub_1Test' } },
    payments: stripeList([
      { status: 'paid', payment: { type: 'payment_intent', payment_intent: 'pi_1Paid' } },
    ]),
    lines: stripeList([
      {
        id: 'il_1',
        object: 'line_item',
        amount: 14900,
        quantity: 1,
        taxes: [vat(3129)],
        description: '1 × SSM Ușor Profesional (at €149.00 / month)',
        period: { start: paidAt, end: paidAt + 30 * day },
        pricing: {
          type: 'price_details',
          price_details: {
            price: priceIdOf('profesional_1500_monthly_v2'),
            product: 'ssm_usor_profesional',
          },
        },
        parent: {
          type: 'subscription_item_details',
          subscription_item_details: { proration: false, subscription_item: 'si_0' },
        },
      },
    ]),
    ...overrides,
  };
}

function unpaidInvoice(
  intentStatus: string,
  nextAttempt: number | null,
  overrides: Record<string, unknown> = {}
) {
  return {
    ...paidInvoice({ status: 'open', number: 'YZSR1GVQ-0031', amount_due: 18029 }),
    id: 'in_1Open',
    status_transitions: { paid_at: null },
    next_payment_attempt: nextAttempt,
    payments: stripeList([
      {
        status: 'open',
        payment: {
          type: 'payment_intent',
          payment_intent: { id: 'pi_1Open', object: 'payment_intent', status: intentStatus },
        },
      },
    ]),
    ...overrides,
  };
}

const retrying = () => unpaidInvoice('requires_payment_method', now() + day);

stubFetch();

describe('POST /billing/stripe-webhook', () => {
  it('refuses a request whose signature does not match, before touching anything', async () => {
    const fake = createFake();

    const response = await deliver(
      subscriptionEvent('customer.subscription.updated'),
      env,
      't=1,v1=bad'
    );

    expect(response.status).toBe(400);
    expect(fake.calls).toEqual([]);
  });

  it('refuses a live event on a test key', async () => {
    const fake = createFake();

    const response = await deliver({
      ...subscriptionEvent('customer.subscription.updated'),
      livemode: true,
    });

    expect(response.status).toBe(400);
    expect(fake.tables.stripe_events).toEqual([]);
  });

  it('answers 503 while the signing secret is not set', async () => {
    createFake();

    const response = await deliver(subscriptionEvent('customer.subscription.updated'), {
      ...env,
      STRIPE_WEBHOOK_SECRET: undefined,
    });

    expect(response.status).toBe(503);
  });

  it('does nothing for an event it has already handled', async () => {
    const fake = createFake();
    fake.tables.stripe_events!.push({
      id: 'evt_1',
      type: 'customer.subscription.updated',
      processed_at: '2026-10-27T10:00:00Z',
    });

    const response = await deliver(subscriptionEvent('customer.subscription.updated'));

    expect(response.status).toBe(200);
    expect(fake.calls.filter((call) => call.url.host === 'api.stripe.com')).toEqual([]);
  });

  it('does nothing for an event marked given_up_at, blocking Stripe redeliveries and dashboard resends', async () => {
    const fake = createFake();
    fake.tables.stripe_events!.push({
      id: 'evt_1',
      type: 'invoice.paid',
      processed_at: null,
      given_up_at: '2026-12-11T10:00:00Z',
    });

    const response = await deliver({
      id: 'evt_1',
      type: 'invoice.paid',
      data: { object: { id: 'in_1Paid', object: 'invoice' } },
    });

    expect(response.status).toBe(200);
    expect(fake.calls.filter((call) => call.url.host === 'api.stripe.com')).toEqual([]);
  });

  it('records a failure and answers 500, so Stripe delivers it again', async () => {
    const fake = createFake();
    fake.stripe['GET /v1/subscriptions/sub_1Test'] = stripeDown;

    const response = await deliver(subscriptionEvent('customer.subscription.updated'));

    expect(response.status).toBe(500);
    expect(fake.tables.stripe_events).toEqual([
      expect.objectContaining({
        id: 'evt_1',
        processed_at: null,
        attempted_at: null,
        attempts: 1,
        error: expect.any(String),
      }),
    ]);
  });

  it('reclaims a failed event as a retry once the failure clears its lease', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(paidRow(pro));
    fake.stripe['GET /v1/subscriptions/sub_1Test'] = stripeDown;

    const failed = await deliver(subscriptionEvent('customer.subscription.updated', 'evt_retry'));
    expect(failed.status).toBe(500);
    expect(fake.tables.stripe_events![0]).toMatchObject({
      id: 'evt_retry',
      processed_at: null,
      attempted_at: null,
      attempts: 1,
      error: expect.any(String),
    });

    fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
      stripeSubscription({ status: 'past_due', choice: pro });
    const retried = await deliver(subscriptionEvent('customer.subscription.updated', 'evt_retry'));

    expect(retried.status).toBe(200);
    expect(fake.tables.stripe_events![0]).toMatchObject({
      id: 'evt_retry',
      processed_at: expect.any(String),
      attempted_at: expect.any(String),
      attempts: 2,
      error: null,
    });
    expect(changes(fake)).toHaveLength(1);
  });

  it('reclaims an unprocessed event as a retry once its lease has expired', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(paidRow(pro));
    fake.tables.stripe_events!.push({
      id: 'evt_stale',
      type: 'customer.subscription.updated',
      received_at: new Date(Date.now() - 400_000).toISOString(),
      attempted_at: new Date(Date.now() - 301_000).toISOString(),
      attempts: 1,
      processed_at: null,
      error: null,
    });
    fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
      stripeSubscription({ status: 'past_due', choice: pro });

    const response = await deliver(subscriptionEvent('customer.subscription.updated', 'evt_stale'));

    expect(response.status).toBe(200);
    expect(fake.tables.stripe_events![0]).toMatchObject({
      id: 'evt_stale',
      processed_at: expect.any(String),
      attempts: 2,
      error: null,
    });
    expect(changes(fake)).toHaveLength(1);
  });

  it('answers 503 for a concurrent delivery of invoice.payment_action_required while the first is in flight', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(paidRow(pro));
    let releaseFirst!: () => void;
    let firstInFlight!: () => void;
    const paused = new Promise<void>((resolve) => {
      firstInFlight = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let subscriptionReads = 0;
    fake.beforeDatabase = async (call) => {
      if (call.method === 'GET' && call.url.pathname === '/rest/v1/subscriptions') {
        subscriptionReads += 1;
        if (subscriptionReads === 1) {
          firstInFlight();
          await gate;
        }
      }
    };
    const event = {
      id: 'evt_action_race',
      type: 'invoice.payment_action_required',
      data: { object: { id: 'in_1Action', object: 'invoice', customer: 'cus_1Test' } },
    };

    const firstPromise = deliver(event);
    await paused;
    const activeLease = fake.tables.stripe_events![0]!.attempted_at;

    const second = await deliver(event);
    expect(second.status).toBe(503);
    expect(subscriptionReads).toBe(1);
    expect(fake.tables.stripe_events![0]).toMatchObject({
      id: 'evt_action_race',
      attempted_at: activeLease,
      attempts: 1,
      processed_at: null,
      error: null,
    });
    expect(changes(fake)).toEqual([]);

    releaseFirst();
    const first = await firstPromise;
    expect(first.status).toBe(200);
    expect(changes(fake)).toEqual([
      expect.objectContaining({
        source: 'stripe',
        change: 'payment_action_required',
        details: { stripe_event: 'evt_action_race', stripe_invoice: 'in_1Action' },
      }),
    ]);

    const afterDone = await deliver(event);
    expect(afterDone.status).toBe(200);
    expect(subscriptionReads).toBe(1);
    expect(changes(fake)).toHaveLength(1);
  });

  it('answers 503 for a concurrent delivery of customer.subscription.updated while the first is in flight', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(paidRow(pro));
    let releaseFirst!: () => void;
    let firstInFlight!: () => void;
    const paused = new Promise<void>((resolve) => {
      firstInFlight = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let stripeReads = 0;
    fake.stripe['GET /v1/subscriptions/sub_1Test'] = async () => {
      stripeReads += 1;
      firstInFlight();
      await gate;
      return stripeSubscription({ status: 'past_due', choice: pro });
    };
    const event = subscriptionEvent('customer.subscription.updated', 'evt_sub_race');

    const firstPromise = deliver(event);
    await paused;
    const activeLease = fake.tables.stripe_events![0]!.attempted_at;

    const second = await deliver(event);
    expect(second.status).toBe(503);
    expect(stripeReads).toBe(1);
    expect(fake.tables.stripe_events![0]).toMatchObject({
      id: 'evt_sub_race',
      attempted_at: activeLease,
      attempts: 1,
      processed_at: null,
      error: null,
    });

    releaseFirst();
    const first = await firstPromise;
    expect(first.status).toBe(200);
    expect(changes(fake)).toHaveLength(1);
    expect(changes(fake)[0]).toMatchObject({
      source: 'stripe',
      change: 'customer.subscription.updated',
      details: expect.objectContaining({ stripe_event: 'evt_sub_race' }),
    });

    const afterDone = await deliver(event);
    expect(afterDone.status).toBe(200);
    expect(stripeReads).toBe(1);
    expect(changes(fake)).toHaveLength(1);
  });

  it('treats duplicate recordChange writes for the same Stripe event and change as idempotent', async () => {
    const fake = createFake();
    const db = adminClient(env);

    await recordChange(db, organizationId, {
      source: 'stripe',
      change: 'payment_action_required',
      details: { stripe_event: 'evt_dup_change', stripe_invoice: 'in_1' },
    });
    await recordChange(db, organizationId, {
      source: 'stripe',
      change: 'payment_action_required',
      details: { stripe_event: 'evt_dup_change', stripe_invoice: 'in_1' },
    });
    await recordChange(db, organizationId, {
      source: 'stripe',
      change: 'payment_action_required',
      details: { stripe_event: 'evt_other_change', stripe_invoice: 'in_1' },
    });

    expect(changes(fake)).toHaveLength(2);
  });

  describe('a subscription event', () => {
    it('leaves the trial as it is while the first payment of a plan chosen in it is incomplete', async () => {
      const fake = createFake();
      const trial = subscriptionRow({ stripe_customer_id: 'cus_1Test' });
      fake.tables.subscriptions!.push(trial);
      let status = 'incomplete';
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ status, choice: start });

      await deliver(subscriptionEvent('customer.subscription.created', 'evt_created'));
      await deliver({
        id: 'evt_action',
        type: 'invoice.payment_action_required',
        data: {
          object: {
            id: 'in_1First',
            object: 'invoice',
            customer: 'cus_1Test',
            billing_reason: 'subscription_create',
          },
        },
      });
      await deliver({
        id: 'evt_failed',
        type: 'invoice.payment_failed',
        data: {
          object: {
            id: 'in_1First',
            object: 'invoice',
            customer: 'cus_1Test',
            billing_reason: 'subscription_create',
            parent: {
              type: 'subscription_details',
              subscription_details: { subscription: 'sub_1Test' },
            },
          },
        },
      });
      status = 'incomplete_expired';
      await deliver(subscriptionEvent('customer.subscription.updated', 'evt_expired'));

      expect(row(fake)).toEqual(trial);
      expect(gifts(fake)).toEqual([]);
    });

    it('ends the trial when the first payment of a plan chosen in it goes through', async () => {
      const fake = createFake();
      const trial = subscriptionRow({ stripe_customer_id: 'cus_1Test' });
      fake.tables.subscriptions!.push(trial);
      const paidFrom = now() - 60;
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ choice: start, startDate: paidFrom, anchor: paidFrom });

      await deliver(subscriptionEvent('customer.subscription.updated'));

      expect(row(fake)).toMatchObject({
        plan: 'start',
        status: 'active',
        stripe_subscription_id: 'sub_1Test',
        employee_step: 500,
        trial_ends_at: new Date(paidFrom * 1000).toISOString(),
        access_until: null,
        billing_anchor_at: new Date(paidFrom * 1000).toISOString(),
      });
      expect(gifts(fake)).toEqual([]);
    });

    it('keeps the end of a trial that Stripe ran to its end, for a plan chosen before 2026-11-14', async () => {
      const fake = createFake();
      const trialEnd = now() - 60;
      fake.tables.subscriptions!.push(
        paidRow(start, {
          status: 'trialing',
          trial_ends_at: new Date(trialEnd * 1000).toISOString(),
          first_paid_at: null,
        })
      );
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ choice: start, trialEnd, startDate: trialEnd - 20 * day });

      await deliver(subscriptionEvent('customer.subscription.updated'));

      expect(row(fake)).toMatchObject({
        status: 'active',
        trial_ends_at: new Date(trialEnd * 1000).toISOString(),
      });
    });

    it('records a plan chosen during the trial before 2026-11-14, which Stripe keeps on trial until its end', async () => {
      const fake = createFake();
      const trialEnd = now() + 12 * day;
      fake.tables.subscriptions!.push(subscriptionRow());
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ status: 'trialing', choice: start, trialEnd, periodEnd: trialEnd });

      const response = await deliver(subscriptionEvent('customer.subscription.created'));

      expect(response.status).toBe(200);
      expect(row(fake)).toMatchObject({
        plan: 'start',
        status: 'trialing',
        stripe_account: accountId,
        stripe_customer_id: 'cus_1Test',
        stripe_subscription_id: 'sub_1Test',
        billing_interval: 'month',
        price_version: 'v2',
        employee_step: 500,
        trial_ends_at: new Date(trialEnd * 1000).toISOString(),
        access_until: new Date((trialEnd + 14 * day) * 1000).toISOString(),
      });
      expect(changes(fake)).toEqual([
        expect.objectContaining({ source: 'stripe', change: 'customer.subscription.created' }),
      ]);
      expect(fake.tables.stripe_events).toEqual([
        expect.objectContaining({ id: 'evt_1', processed_at: expect.any(String), error: null }),
      ]);
      expect(gifts(fake)).toEqual([]);
    });

    it('grants no welcome credits on moving up a step or a plan after the first payment', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(paidRow({ ...start, step: 250 }));
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ choice: { ...start, step: 750 } });
      await deliver(subscriptionEvent('customer.subscription.updated', 'evt_step'));
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () => stripeSubscription({ choice: pro });
      await deliver(subscriptionEvent('customer.subscription.updated', 'evt_plan'));

      expect(row(fake)).toMatchObject({ plan: 'profesional', employee_step: 1500 });
      expect(gifts(fake)).toEqual([]);
    });

    it('reads a v1 subscription back as the step that covers its packs', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(paidRow({ ...start, step: 500 }, { price_version: 'v1' }));
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({
          choice: start,
          lines: [
            { lookupKey: 'start_monthly_v1', quantity: 1 },
            { lookupKey: 'employees50_monthly_v1', quantity: 7 },
            { lookupKey: 'sms_overage_monthly_v1', quantity: undefined },
          ],
        });

      await deliver(subscriptionEvent('customer.subscription.updated'));

      expect(row(fake)).toMatchObject({ price_version: 'v1', employee_step: 750 });
    });

    it("keeps Stripe's billing anchor, which starts the SMS month", async () => {
      const fake = createFake();
      const trialEnd = now() + 12 * day;
      fake.tables.subscriptions!.push(subscriptionRow());
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ status: 'trialing', choice: start, trialEnd, anchor: trialEnd });

      await deliver(subscriptionEvent('customer.subscription.created'));

      expect(row(fake).billing_anchor_at).toBe(new Date(trialEnd * 1000).toISOString());
    });

    it('ignores a subscription of an organization this database does not have', async () => {
      const fake = createFake();
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({
          choice: start,
          metadata: { organization_id: '99999999-0000-4000-8000-000000000009' },
        });

      const response = await deliver(subscriptionEvent('customer.subscription.created'));

      expect(response.status).toBe(200);
      expect(fake.tables.subscriptions).toEqual([]);
      expect(fake.tables.stripe_events).toEqual([
        expect.objectContaining({ id: 'evt_1', processed_at: expect.any(String) }),
      ]);
    });

    it('logs nothing when the state is what the row already holds', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(paidRow(pro, { current_period_end: null }));
      const subscription = stripeSubscription({ choice: pro });
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () => subscription;
      row(fake).current_period_end = new Date(
        subscription.items.data[0]!.current_period_end * 1000
      ).toISOString();

      await deliver(subscriptionEvent('customer.subscription.updated'));

      expect(changes(fake)).toEqual([]);
    });

    it('ends full access at the period paid once a cancellation is set', async () => {
      const fake = createFake();
      const cancelAt = now() + 20 * day;
      fake.tables.subscriptions!.push(paidRow(pro));
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ choice: pro, cancelAt });

      await deliver(subscriptionEvent('customer.subscription.updated'));

      expect(row(fake)).toMatchObject({
        status: 'active',
        access_until: new Date(cancelAt * 1000).toISOString(),
      });
    });

    it('marks an ended subscription canceled, read-only from its end', async () => {
      const fake = createFake();
      const endedAt = now() - day;
      fake.tables.subscriptions!.push(paidRow(pro));
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ status: 'canceled', choice: pro, endedAt });

      await deliver(subscriptionEvent('customer.subscription.deleted'));

      expect(row(fake)).toMatchObject({
        status: 'canceled',
        access_until: new Date(endedAt * 1000).toISOString(),
      });
    });

    it('turns the extras off once the subscription has ended, so a new one starts with them off', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(paidRow(pro));
      fake.tables.usage_extras = [
        { organization_id: organizationId, kind: 'sms', ceiling_cents: 1000 },
        { organization_id: organizationId, kind: 'credits', ceiling_cents: 1500 },
      ];
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ status: 'canceled', choice: pro, endedAt: now() - day });

      await deliver(subscriptionEvent('customer.subscription.deleted'));

      expect(fake.tables.usage_extras).toEqual([]);
      expect(fake.tables.subscription_changes).toContainEqual(
        expect.objectContaining({ change: 'extras_ended', details: { kinds: ['sms', 'credits'] } })
      );
    });

    it('keeps the extras the owner set while a payment is overdue', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(paidRow(pro));
      fake.tables.usage_extras = [
        { organization_id: organizationId, kind: 'sms', ceiling_cents: 1000 },
      ];
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ status: 'past_due', choice: pro });

      await deliver(subscriptionEvent('customer.subscription.updated'));

      expect(fake.tables.usage_extras).toHaveLength(1);
    });

    it("leaves the organization alone for another subscription's late event", async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(paidRow(pro, { stripe_subscription_id: 'sub_2Newer' }));
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ status: 'canceled', choice: start, endedAt: now() });

      await deliver(subscriptionEvent('customer.subscription.deleted'));

      expect(row(fake)).toMatchObject({ status: 'active', stripe_subscription_id: 'sub_2Newer' });
    });

    it('adopts a paid subscription for an organization that was read-only', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(
        paidRow(pro, {
          status: 'canceled',
          access_until: new Date(Date.now() - 1e9).toISOString(),
          stripe_subscription_id: 'sub_0Old',
        })
      );
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () => stripeSubscription({ choice: start });

      await deliver(subscriptionEvent('customer.subscription.updated'));

      expect(row(fake)).toMatchObject({
        status: 'active',
        plan: 'start',
        access_until: null,
        stripe_subscription_id: 'sub_1Test',
      });
    });
  });

  describe('invoice.payment_failed', () => {
    const failed = (id: string) => ({
      id,
      type: 'invoice.payment_failed',
      data: { object: { ...paidInvoice({ status: 'open' }), id: 'in_1Open' } },
    });

    it('keeps full access 14 days from the first failure, not from each retry', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(paidRow(pro));
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ status: 'past_due', choice: pro });
      const first = await deliver(failed('evt_fail1'));
      expect(first.status).toBe(200);
      const until = row(fake).access_until as string;
      expect(Date.parse(until) - Date.now()).toBeGreaterThan(13.9 * day * 1000);

      await deliver(failed('evt_fail2'));

      expect(row(fake)).toMatchObject({ status: 'past_due', access_until: until });
      expect(fake.calls.some((call) => call.url.pathname.startsWith('/v1/invoices'))).toBe(false);
    });

    it('leaves a first charge that failed in the browser alone', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(subscriptionRow());
      const event = failed('evt_fail3');
      (event.data.object as Record<string, unknown>).billing_reason = 'subscription_create';

      await deliver(event);

      expect(row(fake)).toMatchObject({ status: 'trialing' });
      expect(fake.calls.some((call) => call.url.pathname.startsWith('/v1/subscriptions'))).toBe(
        false
      );
    });
  });

  describe('invoice.paid', () => {
    const paidEvent = {
      id: 'evt_paid',
      type: 'invoice.paid',
      data: { object: { id: 'in_1Paid', object: 'invoice' } },
    };

    function paying(fake: Fake, invoice = paidInvoice()) {
      fake.tables.subscriptions!.push(paidRow(pro));
      fake.stripe['GET /v1/invoices/in_1Paid'] = () => invoice;
    }

    it('issues the Oblio invoice to the owner and keeps a copy of its PDF', async () => {
      const fake = createFake();
      paying(fake);

      const response = await deliver(paidEvent);

      expect(response.status).toBe(200);
      const [issued] = oblioWrites(fake, '/api/docs/invoice');
      expect(issued).toMatchObject({
        cif: 'RO99999999',
        seriesName: 'SSMUSOR',
        idempotencyKey: 'in_1Paid',
        sendEmail: 1,
        client: { name: 'Prevenție Activă SRL', cif: '12345678', email: owner.email, vatPayer: 1 },
        products: [
          {
            name: 'SSM Ușor Profesional, până la 1.500 de lucrători',
            price: 149,
            quantity: 1,
            vatPercentage: 21,
          },
        ],
        collect: { type: 'Card', documentNumber: 'pi_1Paid', value: 180.29 },
      });
      expect(fake.tables.billing_invoices).toEqual([
        expect.objectContaining({
          stripe_invoice_id: 'in_1Paid',
          organization_id: organizationId,
          stripe_account: accountId,
          kind: 'invoice',
          amount_cents: 18029,
          subtotal_cents: 14900,
          oblio_series: 'SSMUSOR',
          oblio_number: '0001',
          pdf_path: fake.uploads[0]!.path,
        }),
      ]);
      expect(fake.uploads).toHaveLength(1);
      const publication = fake.calls.find(
        (call) => call.url.pathname === '/rest/v1/rpc/publish_billing_invoice_pdf'
      )!;
      const args = JSON.parse(publication.body!) as { p_upload_id: string };
      expect(args).toEqual({
        p_organization_id: organizationId,
        p_stripe_invoice_id: 'in_1Paid',
        p_upload_id: expect.any(String),
        p_sha256: await sha256('%PDF-'),
        p_size_bytes: 5,
      });
      expect(fake.uploads[0]!.path).toBe(`${organizationId}/in_1Paid-${args.p_upload_id}.pdf`);
    });

    it.each(['production', 'non-prod'])(
      'schedules only the committed backup ID in %s',
      async (environment) => {
        const fake = createFake();
        paying(fake);
        const versionId = crypto.randomUUID();
        const send = vi.fn().mockRejectedValue(new Error('queue down'));
        fake.invoicePublication = () =>
          Response.json({
            stored_path: fake.uploads[0]!.path,
            backup_version_id: versionId,
          });
        const response = await deliver(paidEvent, {
          ...env,
          ENVIRONMENT: environment,
          FILE_BACKUPS: { send },
        });
        expect(response.status).toBe(200);
        expect(send.mock.calls).toEqual(environment === 'production' ? [[{ versionId }]] : []);
      }
    );

    it.each([
      () => new Response(null, { status: 504 }),
      () => Response.json({ stored_path: 'wrong.pdf', backup_version_id: null }),
    ])('retains the upload after an inconclusive publication (%#)', async (answer) => {
      const fake = createFake();
      paying(fake);
      fake.invoicePublication = answer;
      const response = await deliver(paidEvent);
      expect(response.status).toBeGreaterThanOrEqual(500);
      expect(fake.uploads).toHaveLength(1);
      expect(fake.calls.some((call) => call.method === 'DELETE')).toBe(false);
      expect(fake.tables.stripe_events![0]!.processed_at).toBeNull();
    });

    it('discards only the losing upload after a concurrent publication', async () => {
      const fake = createFake();
      paying(fake);
      const winner = `${organizationId}/in_1Paid-${crypto.randomUUID()}.pdf`;
      fake.invoicePublication = () =>
        Response.json({ stored_path: winner, backup_version_id: null });
      expect((await deliver(paidEvent)).status).toBe(200);
      expect(fake.uploads[0]!.path).not.toBe(winner);
      const removed = fake.calls.filter((call) => call.method === 'DELETE');
      expect(removed.map((call) => JSON.parse(call.body!))).toEqual([
        { prefixes: [fake.uploads[0]!.path] },
      ]);
    });

    function firstPaymentOfTrial(fake: Fake) {
      fake.tables.subscriptions!.push(subscriptionRow({ stripe_customer_id: 'cus_1Test' }));
      const paidFrom = now() - 60;
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ choice: start, startDate: paidFrom, anchor: paidFrom });
      fake.stripe['GET /v1/invoices/in_1Paid'] = () =>
        paidInvoice({
          billing_reason: 'subscription_create',
          subtotal: 5900,
          total: 7139,
          lines: stripeList([
            {
              ...paidInvoice().lines.data[0]!,
              amount: 5900,
              taxes: [vat(1239)],
              pricing: {
                type: 'price_details',
                price_details: {
                  price: priceIdOf('start_500_monthly_v2'),
                  product: 'ssm_usor_start',
                },
              },
            },
          ]),
          parent: {
            type: 'subscription_details',
            subscription_details: {
              subscription: 'sub_1Test',
              metadata: { organization_id: organizationId },
            },
          },
        });
      return paidFrom;
    }

    const startGift = expect.objectContaining({
      p_organization_id: organizationId,
      p_credits: 5000,
    });

    it("grants the paid step's welcome credits when the first payment's event comes before the subscription's", async () => {
      const fake = createFake();
      const paidFrom = firstPaymentOfTrial(fake);

      await deliver(paidEvent);

      expect(row(fake)).toMatchObject({
        plan: 'start',
        status: 'active',
        employee_step: 500,
        trial_ends_at: new Date(paidFrom * 1000).toISOString(),
        first_paid_at: expect.any(String),
      });
      expect(gifts(fake)).toEqual([startGift]);
    });

    it("grants the paid step's welcome credits when the subscription's event comes first", async () => {
      const fake = createFake();
      firstPaymentOfTrial(fake);

      await deliver(subscriptionEvent('customer.subscription.updated'));
      expect(gifts(fake)).toEqual([]);
      await deliver(paidEvent);

      expect(row(fake)).toMatchObject({ plan: 'start', status: 'active', employee_step: 500 });
      expect(gifts(fake)).toEqual([startGift]);
    });

    it('records no first payment and no welcome credits while the subscription paid for is not followed yet, and takes them on the redelivery', async () => {
      const fake = createFake();
      firstPaymentOfTrial(fake);
      const paid = fake.stripe['GET /v1/subscriptions/sub_1Test']!;
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ status: 'incomplete', choice: start });

      const first = await deliver(paidEvent);

      expect(first.status).toBe(500);
      expect(row(fake)).toMatchObject({ status: 'trialing', first_paid_at: null });
      expect(gifts(fake)).toEqual([]);
      expect(oblioWrites(fake, '/api/docs/invoice')).toHaveLength(1);

      fake.stripe['GET /v1/subscriptions/sub_1Test'] = paid;
      const again = await deliver(paidEvent);

      expect(again.status).toBe(200);
      expect(row(fake)).toMatchObject({ status: 'active', first_paid_at: expect.any(String) });
      expect(gifts(fake)).toEqual([startGift]);
      expect(oblioWrites(fake, '/api/docs/invoice')).toHaveLength(1);
    });

    it('posts no billing alert when the first invoice, already issued, waits for its subscription', async () => {
      const fake = createFake();
      firstPaymentOfTrial(fake);
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ status: 'incomplete', choice: start });

      const response = await deliver(paidEvent, alerting);

      expect(response.status).toBe(500);
      expect(oblioWrites(fake, '/api/docs/invoice')).toHaveLength(1);
      expect(discordPosts(fake)).toEqual([]);
    });

    it('records the first payment once', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(paidRow(pro, { first_paid_at: null }));
      fake.stripe['GET /v1/invoices/in_1Paid'] = () => paidInvoice();

      await deliver(paidEvent);
      const first = row(fake).first_paid_at;
      await deliver({ ...paidEvent, id: 'evt_paid_again' });

      expect(first).toEqual(expect.any(String));
      expect(row(fake).first_paid_at).toBe(first);
      expect(changes(fake).filter((change) => change.change === 'first_payment')).toHaveLength(1);
    });

    it("asks for the step's welcome credits with the first payment and again on a retry, which the database grants once", async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(paidRow(start, { first_paid_at: null }));
      fake.stripe['GET /v1/invoices/in_1Paid'] = () => paidInvoice();

      await deliver(paidEvent);
      await deliver({ ...paidEvent, id: 'evt_paid_again' });

      const gift = expect.objectContaining({ p_organization_id: organizationId, p_credits: 5000 });
      expect(gifts(fake)).toEqual([gift, gift]);
    });

    it('grants no gift for an invoice of zero', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(paidRow(start, { first_paid_at: null }));
      fake.stripe['GET /v1/invoices/in_1Paid'] = () => paidInvoice({ total: 0, subtotal: 0 });

      await deliver(paidEvent);

      expect(gifts(fake)).toEqual([]);
    });

    it('issues the first invoice paid before the checkout saved the customer', async () => {
      const fake = createFake();
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () => stripeSubscription({ choice: pro });
      fake.stripe['GET /v1/invoices/in_1Paid'] = () =>
        paidInvoice({
          billing_reason: 'subscription_create',
          parent: {
            type: 'subscription_details',
            subscription_details: {
              subscription: 'sub_1Test',
              metadata: { organization_id: organizationId },
            },
          },
        });

      const response = await deliver(paidEvent);

      expect(response.status).toBe(200);
      expect(oblioWrites(fake, '/api/docs/invoice')).toHaveLength(1);
      expect(fake.tables.billing_invoices![0]).toMatchObject({
        organization_id: organizationId,
        stripe_account: accountId,
      });
    });

    it('ignores a paid invoice of an organization this database does not have', async () => {
      const fake = createFake();
      fake.stripe['GET /v1/invoices/in_1Paid'] = () =>
        paidInvoice({
          parent: {
            type: 'subscription_details',
            subscription_details: {
              subscription: 'sub_1Test',
              metadata: { organization_id: '99999999-0000-4000-8000-000000000009' },
            },
          },
        });

      const response = await deliver(paidEvent);

      expect(response.status).toBe(200);
      expect(fake.tables.billing_invoices).toEqual([]);
      expect(fake.calls.some((call) => call.url.host === 'www.oblio.eu')).toBe(false);
    });

    it("sends it to the organization's email for invoices when one is set", async () => {
      const fake = createFake();
      paying(fake);
      row(fake).invoice_email = 'contabil@example.ro';

      await deliver(paidEvent);

      expect(oblioWrites(fake, '/api/docs/invoice')[0]).toMatchObject({
        client: { email: 'contabil@example.ro' },
      });
    });

    it('issues a TEST proforma to the fixed test client outside production', async () => {
      const fake = createFake();
      paying(fake);

      await deliver(paidEvent, { ...env, OBLIO_DOCUMENTS: 'proforma' });

      expect(oblioWrites(fake, '/api/docs/invoice')).toEqual([]);
      expect(oblioWrites(fake, '/api/docs/proforma')[0]).toMatchObject({
        seriesName: 'TEST',
        sendEmail: 0,
        client: { name: 'Client test SSM Ușor (non-prod)' },
      });
      expect(fake.tables.billing_invoices).toEqual([
        expect.objectContaining({
          kind: 'proforma',
          oblio_series: 'TEST',
          pdf_path: fake.uploads[0]!.path,
        }),
      ]);
    });

    it('records nothing for an invoice of zero', async () => {
      const fake = createFake();
      paying(fake, paidInvoice({ total: 0, subtotal: 0 }));

      const response = await deliver(paidEvent);

      expect(response.status).toBe(200);
      expect(fake.tables.billing_invoices).toEqual([]);
      expect(fake.calls.some((call) => call.url.host === 'www.oblio.eu')).toBe(false);
    });

    it('finishes a retried event without issuing the invoice twice', async () => {
      const fake = createFake();
      paying(fake);
      fake.tables.billing_invoices!.push({
        stripe_invoice_id: 'in_1Paid',
        organization_id: organizationId,
        stripe_account: accountId,
        kind: 'invoice',
        amount_cents: 18029,
        currency: 'eur',
        issued_at: '2026-10-27T10:00:00Z',
        oblio_series: 'SSMUSOR',
        oblio_number: '0001',
        oblio_link: 'https://www.oblio.eu/utils/show_file/?ic=1&id=1',
        storno_of: null,
        pdf_path: null,
      });

      await deliver(paidEvent);

      expect(oblioWrites(fake, '/api/docs/invoice')).toEqual([]);
      expect(fake.tables.billing_invoices![0]).toMatchObject({
        pdf_path: fake.uploads[0]!.path,
      });
      expect(fake.tables.billing_invoices![0]!.subtotal_cents).toBeUndefined();
    });

    it('names a prorated credit as such, as a negative quantity', async () => {
      const fake = createFake();
      const at = now();
      const invoice = paidInvoice({ subtotal: 12940, total: 15657 });
      invoice.lines.data.push({
        id: 'il_2',
        object: 'line_item',
        amount: -1960,
        quantity: 1,
        taxes: [vat(-412)],
        description: 'Unused time on SSM Ușor Start',
        period: { start: at, end: at + 15 * day },
        pricing: {
          type: 'price_details',
          price_details: { price: priceIdOf('start_500_monthly_v2'), product: 'ssm_usor_start' },
        },
        parent: {
          type: 'subscription_item_details',
          subscription_item_details: { proration: true, subscription_item: 'si_0' },
        },
      });
      paying(fake, invoice);

      await deliver(paidEvent);

      expect(oblioWrites(fake, '/api/docs/invoice')[0]!.products).toContainEqual(
        expect.objectContaining({
          name: 'SSM Ușor Start, până la 500 de lucrători: credit pentru perioada nefolosită',
          price: 19.6,
          quantity: -1,
        })
      );
    });

    it('records the amount without VAT the issued document prints, a cent off Stripe’s on an extras line Oblio splits itself', async () => {
      const fake = createFake();
      const at = now();
      const invoice = paidInvoice({ subtotal: 15200, total: 18393 });
      invoice.lines.data.push({
        id: 'il_2',
        object: 'line_item',
        amount: 300,
        quantity: 2,
        taxes: [vat(64)],
        description: '2 × Credite AI (at €1.50 / month)',
        period: { start: at, end: at + 30 * day },
        pricing: {
          type: 'price_details',
          price_details: { price: priceIdOf('credits_extra_monthly_v2'), product: 'credits' },
        },
        parent: {
          type: 'subscription_item_details',
          subscription_item_details: { proration: false, subscription_item: 'si_1' },
        },
      });
      paying(fake, invoice);

      expect((await deliver(paidEvent)).status).toBe(200);
      expect(oblioWrites(fake, '/api/docs/invoice')[0]!.products).toContainEqual(
        expect.objectContaining({ price: 3.64, quantity: 1, vatIncluded: 1 })
      );
      expect(fake.tables.billing_invoices![0]).toMatchObject({
        amount_cents: 18393,
        subtotal_cents: 14900 + 301,
      });
    });

    it('records, loudly, an Oblio document whose total is not what Stripe charged', async () => {
      const fake = createFake();
      paying(fake);
      fake.oblio['GET /api/docs/invoice/list'] = () => ({
        status: 200,
        data: [{ seriesName: 'SSMUSOR', number: '0001', total: '180.2800' }],
      });
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

      const response = await deliver(paidEvent);

      expect(response.status).toBe(200);
      expect(changes(fake)).toContainEqual(
        expect.objectContaining({
          change: 'oblio_total_mismatch',
          details: {
            stripe_invoice: 'in_1Paid',
            oblio_document: 'SSMUSOR-0001',
            stripe_total_cents: 18029,
            oblio_total_cents: 18028,
          },
        })
      );
      expect(logged).toHaveBeenCalledWith(
        expect.stringMatching(/SSMUSOR 0001 totals 18028.*in_1Paid charged 18029/)
      );
      expect(fake.tables.billing_invoices![0]).toMatchObject({
        oblio_number: '0001',
        pdf_path: expect.any(String),
      });
      logged.mockRestore();
    });

    it('records an Oblio document whose total could not be read back', async () => {
      const fake = createFake();
      paying(fake);
      fake.oblio['GET /api/docs/invoice/list'] = () => ({ status: 503, data: undefined });
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

      const response = await deliver(paidEvent);

      expect(response.status).toBe(200);
      expect(changes(fake)).toContainEqual(
        expect.objectContaining({
          change: 'oblio_total_unchecked',
          details: {
            stripe_invoice: 'in_1Paid',
            oblio_document: 'SSMUSOR-0001',
            stripe_total_cents: 18029,
          },
        })
      );
      expect(logged).toHaveBeenCalledWith(expect.stringMatching(/could not be checked/));
      logged.mockRestore();
    });

    it('records nothing when the totals agree', async () => {
      const fake = createFake();
      paying(fake);

      await deliver(paidEvent);

      expect(changes(fake).map((change) => change.change)).not.toContain('oblio_total_mismatch');
    });

    it('issues nothing when the lines and their VAT do not make the amount charged', async () => {
      const fake = createFake();
      paying(fake, paidInvoice({ total: 18030 }));
      vi.spyOn(console, 'error').mockImplementation(() => {});

      const response = await deliver(paidEvent);

      expect(response.status).toBe(500);
      expect(oblioWrites(fake, '/api/docs/invoice')).toEqual([]);
      vi.mocked(console.error).mockRestore();
    });
  });

  describe('charge.refunded', () => {
    const refundEvent = {
      id: 'evt_refund',
      type: 'charge.refunded',
      data: {
        object: { id: 'ch_1', object: 'charge', refunded: true, payment_intent: 'pi_1Paid' },
      },
    };

    function refunding(
      fake: Fake,
      kind: 'invoice' | 'proforma',
      subtotalCents: number | null = 14900
    ) {
      fake.tables.billing_invoices!.push({
        stripe_invoice_id: 'in_1Paid',
        organization_id: organizationId,
        stripe_account: accountId,
        kind,
        amount_cents: 18029,
        subtotal_cents: subtotalCents,
        currency: 'eur',
        issued_at: '2026-10-27T10:00:00Z',
        oblio_series: kind === 'invoice' ? 'SSMUSOR' : 'TEST',
        oblio_number: '0001',
        oblio_link: 'https://www.oblio.eu/utils/show_file/?ic=1&id=1',
        storno_of: null,
        pdf_path: `${organizationId}/SSMUSOR-0001.pdf`,
      });
      fake.stripe['GET /v1/invoice_payments'] = () => stripeList([{ invoice: 'in_1Paid' }]);
      fake.stripe['GET /v1/refunds'] = () =>
        stripeList([{ id: 're_1Refund', object: 'refund', created: now() }]);
    }

    it('issues a storno of the original invoice, stored as a negative row', async () => {
      const fake = createFake();
      refunding(fake, 'invoice');
      fake.oblio['POST /api/docs/invoice'] = () => ({
        status: 200,
        data: {
          seriesName: 'SSMUSOR',
          number: '0002',
          link: 'https://www.oblio.eu/utils/show_file/?ic=1&id=2',
        },
      });

      const response = await deliver(refundEvent);

      expect(response.status).toBe(200);
      expect(oblioWrites(fake, '/api/docs/invoice')[0]).toMatchObject({
        referenceDocument: { type: 'Factura', seriesName: 'SSMUSOR', number: '0001', refund: 1 },
        idempotencyKey: 're_1Refund',
      });
      expect(fake.tables.billing_invoices![1]).toMatchObject({
        stripe_invoice_id: 're_1Refund',
        storno_of: 'in_1Paid',
        amount_cents: -18029,
        subtotal_cents: -14900,
        oblio_number: '0002',
        pdf_path: expect.stringContaining(`${organizationId}/re_1Refund-`),
      });
    });

    it("leaves the storno's amount without VAT empty when the original's is", async () => {
      const fake = createFake();
      refunding(fake, 'invoice', null);
      fake.oblio['POST /api/docs/invoice'] = () => ({
        status: 200,
        data: {
          seriesName: 'SSMUSOR',
          number: '0002',
          link: 'https://www.oblio.eu/utils/show_file/?ic=1&id=2',
        },
      });

      expect((await deliver(refundEvent)).status).toBe(200);
      expect(fake.tables.billing_invoices![1]).toMatchObject({
        stripe_invoice_id: 're_1Refund',
        amount_cents: -18029,
        subtotal_cents: null,
      });
    });

    it('cancels the proforma outside production', async () => {
      const fake = createFake();
      refunding(fake, 'proforma');

      await deliver(refundEvent);

      expect(
        fake.calls.filter((call) => call.url.pathname === '/api/docs/proforma/cancel')
      ).toHaveLength(1);
      expect(fake.tables.billing_invoices).toHaveLength(1);
    });

    it('fails, to be delivered again, when the invoice is not issued yet', async () => {
      const fake = createFake();
      refunding(fake, 'invoice');
      Object.assign(fake.tables.billing_invoices![0]!, {
        issued_at: null,
        oblio_series: null,
        oblio_number: null,
      });

      const response = await deliver(refundEvent);

      expect(response.status).toBe(500);
      expect(fake.calls.some((call) => call.url.host === 'www.oblio.eu')).toBe(false);
      expect(fake.tables.stripe_events![0]).toMatchObject({ processed_at: null });
    });

    it('fails too when the paid invoice is not recorded yet', async () => {
      const fake = createFake();
      refunding(fake, 'invoice');
      fake.tables.subscriptions!.push(paidRow(pro));
      fake.tables.billing_invoices = [];
      fake.stripe['GET /v1/invoices/in_1Paid'] = () => paidInvoice();

      const response = await deliver(refundEvent);

      expect(response.status).toBe(500);
      expect(fake.calls.some((call) => call.url.host === 'www.oblio.eu')).toBe(false);
    });

    it('ignores a refund of an organization this database does not have', async () => {
      const fake = createFake();
      refunding(fake, 'invoice');
      fake.tables.billing_invoices = [];
      fake.stripe['GET /v1/invoices/in_1Paid'] = () => paidInvoice();

      const response = await deliver(refundEvent);

      expect(response.status).toBe(200);
      expect(fake.calls.some((call) => call.url.host === 'www.oblio.eu')).toBe(false);
    });

    it('leaves a partial refund alone', async () => {
      const fake = createFake();
      refunding(fake, 'invoice');

      await deliver({
        ...refundEvent,
        data: { object: { ...refundEvent.data.object, refunded: false } },
      });

      expect(fake.calls.some((call) => call.url.host === 'www.oblio.eu')).toBe(false);
    });
  });

  describe('customer.updated', () => {
    const cardEvent = (previous: Record<string, unknown>) => ({
      id: 'evt_card',
      type: 'customer.updated',
      data: {
        object: {
          id: 'cus_1Test',
          object: 'customer',
          invoice_settings: {
            default_payment_method: 'pm_new',
            'payment_settings[payment_method_types][0]': 'card',
            'payment_settings[payment_method_types][1]': 'revolut_pay',
          },
        },
        previous_attributes: previous,
      },
    });

    const currentCustomer = (paymentMethod: string) => ({
      id: 'cus_1Test',
      object: 'customer',
      invoice_settings: { default_payment_method: paymentMethod },
    });

    it('moves the subscription to the new card and pays the invoice a renewal left open', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(
        paidRow(pro, { status: 'past_due', access_until: new Date().toISOString() })
      );
      fake.stripe['GET /v1/customers/cus_1Test'] = () => currentCustomer('pm_new');
      fake.stripe['POST /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ status: 'past_due', choice: pro });
      fake.stripe['GET /v1/invoices'] = () =>
        stripeList([
          {
            id: 'in_1Open',
            object: 'invoice',
            status: 'open',
            billing_reason: 'subscription_cycle',
            attempted: true,
            attempt_count: 2,
          },
        ]);
      fake.stripe['POST /v1/invoices/in_1Open/pay'] = () => ({
        id: 'in_1Open',
        object: 'invoice',
        status: 'paid',
      });

      const response = await deliver(
        cardEvent({ invoice_settings: { default_payment_method: 'pm_old' } })
      );

      expect(response.status).toBe(200);
      expect(stripeWrites(fake, '/v1/subscriptions/sub_1Test')).toEqual([
        {
          default_payment_method: 'pm_new',
          'payment_settings[payment_method_types][0]': 'card',
          'payment_settings[payment_method_types][1]': 'revolut_pay',
        },
      ]);
      expect(stripeWrites(fake, '/v1/invoices/in_1Open/pay')).toEqual([
        { payment_method: 'pm_new' },
      ]);
    });

    it('uses the card the customer has now, not the one a late event names', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(paidRow(pro));
      fake.stripe['GET /v1/customers/cus_1Test'] = () => currentCustomer('pm_newest');
      fake.stripe['POST /v1/subscriptions/sub_1Test'] = () => stripeSubscription({ choice: pro });

      await deliver(cardEvent({ invoice_settings: { default_payment_method: 'pm_old' } }));

      expect(stripeWrites(fake, '/v1/subscriptions/sub_1Test')).toEqual([
        {
          default_payment_method: 'pm_newest',
          'payment_settings[payment_method_types][0]': 'card',
          'payment_settings[payment_method_types][1]': 'revolut_pay',
        },
      ]);
    });

    it('ignores a customer change that is not the card', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(
        paidRow(pro, { status: 'past_due', access_until: new Date().toISOString() })
      );

      await deliver(cardEvent({ name: 'Old name' }));

      expect(stripeWrites(fake, '/v1/subscriptions/sub_1Test')).toEqual([]);
    });

    it('records card_payment_declined for every open invoice the new card fails to pay', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(
        paidRow(pro, { status: 'past_due', access_until: new Date().toISOString() })
      );
      fake.stripe['GET /v1/customers/cus_1Test'] = () => currentCustomer('pm_new');
      fake.stripe['POST /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ status: 'past_due', choice: pro });
      fake.stripe['GET /v1/invoices'] = () =>
        stripeList([
          {
            id: 'in_1OpenA',
            object: 'invoice',
            status: 'open',
            billing_reason: 'subscription_cycle',
            attempted: true,
            attempt_count: 1,
          },
          {
            id: 'in_1OpenB',
            object: 'invoice',
            status: 'open',
            billing_reason: 'subscription_cycle',
            attempted: true,
            attempt_count: 2,
          },
        ]);
      const cardDeclined = () =>
        new Response(
          JSON.stringify({
            error: { type: 'card_error', code: 'card_declined', message: 'Card declined' },
          }),
          { status: 402, headers: { 'content-type': 'application/json' } }
        );
      fake.stripe['POST /v1/invoices/in_1OpenA/pay'] = cardDeclined;
      fake.stripe['POST /v1/invoices/in_1OpenB/pay'] = cardDeclined;

      const response = await deliver(
        cardEvent({ invoice_settings: { default_payment_method: 'pm_old' } })
      );

      expect(response.status).toBe(200);
      expect(
        changes(fake)
          .filter((row) => row.change === 'card_payment_declined')
          .map((row) => row.details)
      ).toEqual([
        { stripe_event: 'evt_card', stripe_invoice: 'in_1OpenA' },
        { stripe_event: 'evt_card', stripe_invoice: 'in_1OpenB' },
      ]);
    });

    const openInvoice = (id: string, overrides: Record<string, unknown> = {}) => ({
      id,
      object: 'invoice',
      status: 'open',
      billing_reason: 'subscription_cycle',
      attempted: true,
      attempt_count: 0,
      next_payment_attempt: null,
      ...overrides,
    });

    function savingANewMethod(invoices: unknown[]) {
      const fake = createFake();
      fake.tables.subscriptions!.push(
        paidRow(pro, { status: 'past_due', access_until: new Date().toISOString() })
      );
      fake.stripe['GET /v1/customers/cus_1Test'] = () => currentCustomer('pm_new');
      fake.stripe['POST /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({ status: 'past_due', choice: pro });
      fake.stripe['GET /v1/invoices'] = () => stripeList(invoices);
      return fake;
    }
    const newMethodSaved = cardEvent({ invoice_settings: { default_payment_method: 'pm_old' } });
    const charged = (fake: Fake) =>
      fake.calls
        .map((call) => call.url.pathname)
        .filter((path) => path.endsWith('/pay') && path.startsWith('/v1/invoices/'));

    it('pays a renewal that waited for a confirmation, which Stripe counts as no attempt', async () => {
      const fake = savingANewMethod([openInvoice('in_1Waiting')]);
      fake.stripe['POST /v1/invoices/in_1Waiting/pay'] = () => ({
        id: 'in_1Waiting',
        object: 'invoice',
        status: 'paid',
      });

      const response = await deliver(newMethodSaved);

      expect(response.status).toBe(200);
      expect(stripeWrites(fake, '/v1/invoices/in_1Waiting/pay')).toEqual([
        { payment_method: 'pm_new' },
      ]);
    });

    it('leaves alone the invoice Stripe is about to charge itself, a change waiting in the browser and a first payment', async () => {
      const fake = savingANewMethod([
        openInvoice('in_1Finalized', { attempted: false, next_payment_attempt: now() + 60 }),
        openInvoice('in_1Change', { billing_reason: 'subscription_update' }),
        openInvoice('in_1First', { billing_reason: 'subscription_create', attempt_count: 1 }),
      ]);

      const response = await deliver(newMethodSaved);

      expect(response.status).toBe(200);
      expect(charged(fake)).toEqual([]);
    });

    it('takes a new method that asks for a confirmation itself as neither a failure nor a refusal', async () => {
      const fake = savingANewMethod([openInvoice('in_1WaitingA'), openInvoice('in_1WaitingB')]);
      fake.stripe['POST /v1/invoices/in_1WaitingA/pay'] = confirmationRequired;
      fake.stripe['POST /v1/invoices/in_1WaitingB/pay'] = confirmationRequired;

      const response = await deliver(newMethodSaved);

      expect(response.status).toBe(200);
      expect(charged(fake)).toHaveLength(2);
      expect(changes(fake).some((row) => row.change === 'card_payment_declined')).toBe(false);
    });
  });

  describe('billing alerts on Discord', () => {
    const paidEvent = {
      id: 'evt_paid',
      type: 'invoice.paid',
      data: { object: { id: 'in_1Paid', object: 'invoice' } },
    };
    const marks = (fake: Fake) =>
      changes(fake).filter((change) => change.change === 'operator_alerted');

    function paying(fake: Fake, invoice = paidInvoice({ number: 'YZSR1GVQ-0025' })) {
      fake.tables.subscriptions!.push(paidRow(pro));
      fake.stripe['GET /v1/invoices/in_1Paid'] = () => invoice;
    }

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
      vi.mocked(console.error).mockRestore();
    });

    it('tells the operator once that a paid invoice was not issued because its lines do not make the total', async () => {
      const fake = createFake();
      paying(fake, paidInvoice({ number: 'YZSR1GVQ-0025', total: 18030 }));

      const first = await deliver(paidEvent, alerting);
      const retried = await deliver(paidEvent, alerting);

      expect([first.status, retried.status]).toEqual([500, 500]);
      expect(oblioWrites(fake, '/api/docs/invoice')).toEqual([]);
      expect(discordPosts(fake)).toEqual([
        [
          '🔴 **Plată fără factură: liniile nu dau totalul plătit** · production',
          `Organizația: ${organizationId}`,
          'Factura Stripe: YZSR1GVQ-0025 · in_1Paid',
          `<https://dashboard.stripe.com/${accountId}/test/invoices/in_1Paid>`,
          'Total Stripe: 180,30 EUR · liniile cu TVA: 180,29 EUR',
          'Motiv: liniile cu TVA nu dau totalul plătit.',
          'Detalii în jurnalul Worker-ului, la evenimentul Stripe evt_paid.',
          'Clientul a plătit și nu are factură; reîncercările lui Stripe și ale cronului (din oră în oră, 30 de zile) vor eșua la fel.',
          'Ce faci: corectează cauza și lasă cronul să reîncerce, sau emite-o manual în Oblio după ce oprești reîncercările (setează `given_up_at` în `stripe_events` pentru evt_paid).',
        ].join('\n'),
      ]);
      expect(marks(fake)).toEqual([
        expect.objectContaining({
          organization_id: organizationId,
          details: {
            alert: 'invoice_not_issued',
            stripe_invoice: 'in_1Paid',
            cause: 'lines_total',
            alert_key: 'invoice_not_issued:in_1Paid:lines_total',
          },
        }),
      ]);
    });

    it('posts to the webhook as given, mentioning no one and naming no email', async () => {
      const fake = createFake();
      paying(fake, paidInvoice({ total: 18030 }));

      await deliver(paidEvent, alerting);

      const posted = fake.calls.find((call) => call.url.host === 'discord.example')!;
      expect(posted.url.href).toBe(billingWebhook);
      expect(JSON.parse(posted.body!)).toMatchObject({ allowed_mentions: { parse: [] } });
      expect(posted.body).not.toContain('@');
      expect(posted.body).not.toContain('Prevenție');
      expect(posted.body).not.toContain('12345678');
    });

    it("tells the operator when Oblio refuses the document, without Oblio's own text", async () => {
      const fake = createFake();
      paying(fake);
      fake.oblio['POST /api/docs/invoice'] = () =>
        new Response(
          JSON.stringify({ status: 400, statusMessage: `Email invalid: ${owner.email}` }),
          { status: 400, headers: { 'content-type': 'application/json' } }
        );

      await deliver(paidEvent, alerting);

      const [posted] = discordPosts(fake);
      expect(posted).toMatch(
        /^🔴 \*\*Plată fără factură: documentul nu a putut fi emis\*\* · production\n/
      );
      expect(posted).toContain('Total Stripe: 180,29 EUR\n');
      expect(posted).toContain('Motiv: Oblio a refuzat cererea (HTTP 400).\n');
      expect(posted).not.toContain('Email invalid');
      expect(posted).not.toContain(owner.email);
      expect(posted).toContain('dacă o reîncercare reușește, documentul se emite singur');
      expect(posted).toContain('Nu o emite manual cât timp Stripe sau cronul reîncearcă');
    });

    it('waits for a redelivery before telling the operator of a failure that may pass, and posts a later, different one again', async () => {
      const fake = createFake();
      paying(fake);
      fake.oblio['POST /api/docs/invoice'] = () =>
        new Response(JSON.stringify({ status: 503, statusMessage: 'Maintenance' }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        });

      await deliver(paidEvent, alerting);
      expect(discordPosts(fake)).toEqual([]);

      await deliver(paidEvent, alerting);
      await deliver(paidEvent, alerting);
      expect(discordPosts(fake)).toEqual([
        expect.stringContaining('Motiv: Oblio nu a putut fi contactat.\n'),
      ]);

      fake.tables.organizations![0]!.cui = null;
      await deliver(paidEvent, alerting);

      expect(discordPosts(fake)).toHaveLength(2);
      expect(discordPosts(fake)[1]).toContain(
        'Motiv: lipsesc numele firmei, CUI-ul sau emailul pentru factură.'
      );
    });

    it('tells the operator when the paid invoice fails before it reaches Oblio, once a redelivery fails too', async () => {
      const fake = createFake();
      fake.tables.subscriptions!.push(subscriptionRow({ stripe_customer_id: 'cus_1Test' }));
      fake.stripe['GET /v1/invoices/in_1Paid'] = () =>
        paidInvoice({ billing_reason: 'subscription_create' });
      fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
        stripeSubscription({
          choice: pro,
          lines: [{ lookupKey: 'sms_overage_monthly_v2', quantity: undefined }],
        });

      const response = await deliver(paidEvent, alerting);

      expect(response.status).toBe(500);
      expect(discordPosts(fake)).toEqual([]);

      await deliver(paidEvent, alerting);

      expect(discordPosts(fake)).toEqual([
        expect.stringMatching(
          /documentul nu a putut fi emis[\s\S]*Motiv: altă eroare \(`Error`\)\./
        ),
      ]);
    });

    it('posts nothing when the document is issued and only its PDF copy failed', async () => {
      const fake = createFake();
      paying(fake);
      fake.tables.billing_invoices!.push({
        stripe_invoice_id: 'in_1Paid',
        organization_id: organizationId,
        stripe_account: accountId,
        kind: 'invoice',
        amount_cents: 18029,
        currency: 'eur',
        issued_at: '2026-11-15T10:00:00Z',
        oblio_series: 'SSMUSOR',
        oblio_number: '0001',
        oblio_link: 'https://www.oblio.eu/utils/missing',
        pdf_path: null,
      });
      fake.oblio['GET /utils/missing'] = () => new Response('gone', { status: 404 });

      const response = await deliver(paidEvent, alerting);

      expect(response.status).toBe(500);
      expect(discordPosts(fake)).toEqual([]);
    });

    it('tells the operator when the company details are missing', async () => {
      const fake = createFake();
      paying(fake);
      fake.tables.organizations![0]!.cui = null;

      await deliver(paidEvent, alerting);

      expect(discordPosts(fake)).toEqual([
        expect.stringContaining('Motiv: lipsesc numele firmei, CUI-ul sau emailul pentru factură.'),
      ]);
    });

    it('names a proforma outside production', async () => {
      const fake = createFake();
      paying(fake, paidInvoice({ total: 18030 }));

      await deliver(paidEvent, {
        ...alerting,
        OBLIO_DOCUMENTS: 'proforma',
        ENVIRONMENT: 'non-prod',
      });

      expect(discordPosts(fake)[0]).toMatch(
        /^🔴 \*\*Plată fără proformă: liniile nu dau totalul plătit\*\* · non-prod\n/
      );
    });

    it('tells the operator that an issued document does not total what Stripe charged', async () => {
      const fake = createFake();
      paying(fake);
      fake.oblio['GET /api/docs/invoice/list'] = () => ({
        status: 200,
        data: [{ seriesName: 'SSMUSOR', number: '0001', total: '180.2800' }],
      });

      const response = await deliver(paidEvent, alerting);

      expect(response.status).toBe(200);
      expect(discordPosts(fake)).toEqual([
        [
          '🔴 **Documentul emis are alt total decât plata** · production',
          `Organizația: ${organizationId}`,
          'Factura Stripe: YZSR1GVQ-0025 · in_1Paid',
          `<https://dashboard.stripe.com/${accountId}/test/invoices/in_1Paid>`,
          'Document Oblio: factura SSMUSOR 0001',
          'Total Stripe: 180,29 EUR · total Oblio: 180,28 EUR',
          'Documentul a plecat deja la client și, dacă e factură, în SPV.',
          'Ce faci: stornează-l în Oblio și emite unul cu totalul plătit.',
        ].join('\n'),
      ]);
    });

    it('tells the operator that an issued document could not be checked', async () => {
      const fake = createFake();
      paying(fake);
      fake.oblio['GET /api/docs/invoice/list'] = () =>
        new Response(JSON.stringify({ status: 503, statusMessage: 'Maintenance' }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        });

      await deliver(paidEvent, alerting);

      expect(discordPosts(fake)).toEqual([
        expect.stringMatching(
          /^🔴 \*\*Totalul documentului emis nu a putut fi verificat\*\*[\s\S]*Document Oblio: factura SSMUSOR 0001\nTotal Stripe: 180,29 EUR\nMotiv: Oblio nu a putut fi contactat\.\nDetalii în jurnalul Worker-ului, la factura Stripe in_1Paid\./
        ),
      ]);
    });

    it('posts nothing when the document is issued and its total agrees', async () => {
      const fake = createFake();
      paying(fake);

      await deliver(paidEvent, alerting);

      expect(discordPosts(fake)).toEqual([]);
      expect(marks(fake)).toEqual([]);
    });

    it('posts nothing, and still fails the event as before, without a webhook', async () => {
      const fake = createFake();
      paying(fake, paidInvoice({ total: 18030 }));

      const response = await deliver(paidEvent, { ...alerting, DISCORD_BILLING_WEBHOOK: ' ' });

      expect(response.status).toBe(500);
      expect(fake.calls.some((call) => call.url.host === 'discord.example')).toBe(false);
      expect(marks(fake)).toEqual([]);
    });

    it('never lets a Discord that is down change the answer', async () => {
      const fake = createFake();
      paying(fake);
      fake.oblio['GET /api/docs/invoice/list'] = () => ({
        status: 200,
        data: [{ seriesName: 'SSMUSOR', number: '0001', total: '180.2800' }],
      });
      fake.discord = () => {
        throw new TypeError('fetch failed');
      };

      const response = await deliver(paidEvent, alerting);

      expect(response.status).toBe(200);
      expect(fake.tables.billing_invoices![0]).toMatchObject({ oblio_number: '0001' });
      expect(marks(fake)).toEqual([]);
      expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/was not posted/));
    });

    it('posts the lost alert of an unissued invoice on the next delivery once Discord answers', async () => {
      const fake = createFake();
      paying(fake, paidInvoice({ total: 18030 }));
      fake.discord = () => new Response('unavailable', { status: 503 });

      await deliver(paidEvent, alerting);
      expect(marks(fake)).toEqual([]);

      fake.discord = () => new Response(null, { status: 204 });
      await deliver(paidEvent, alerting);
      await deliver(paidEvent, alerting);

      expect(discordPosts(fake)).toHaveLength(2);
      expect(marks(fake)).toHaveLength(1);
    });

    describe('renewals', () => {
      const failed = (id: string, overrides: Record<string, unknown> = {}) => ({
        id,
        type: 'invoice.payment_failed',
        data: {
          object: {
            ...paidInvoice({ status: 'open', number: 'YZSR1GVQ-0031', amount_due: 18029 }),
            id: 'in_1Open',
            ...overrides,
          },
        },
      });

      it('tells the operator once that a renewal payment failed, not on each retry', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro));
        fake.stripe['GET /v1/invoices/in_1Open'] = retrying;
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({ status: 'past_due', choice: pro });

        await deliver(failed('evt_fail1'), alerting);
        await deliver(failed('evt_fail2'), alerting);

        const until = romanianDay(row(fake).access_until as string);
        expect(discordPosts(fake)).toEqual([
          [
            '🟡 **Plata unei reînnoiri sau modificări a eșuat** · production',
            `Organizația: ${organizationId}`,
            'Factura Stripe: YZSR1GVQ-0031 · in_1Open',
            `<https://dashboard.stripe.com/${accountId}/test/invoices/in_1Open>`,
            'De plată: 180,29 EUR',
            `Stripe reîncearcă plata; acces complet până la ${until}.`,
            'Ce faci: nimic deocamdată; dacă plata nu trece, ia legătura cu clientul.',
          ].join('\n'),
        ]);
      });

      it('leaves the date out when the subscription is not past due', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro));
        fake.stripe['GET /v1/invoices/in_1Open'] = retrying;
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({ status: 'active', choice: pro, cancelAt: now() + 5 * day });

        await deliver(failed('evt_late'), alerting);

        expect(row(fake)).toMatchObject({ status: 'active', access_until: expect.any(String) });
        expect(discordPosts(fake)).toEqual([
          expect.stringContaining('De plată: 180,29 EUR\nStripe reîncearcă plata.\nCe faci:'),
        ]);
      });

      it('says that a renewal waiting for the client to confirm it is not retried', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro));
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({ status: 'past_due', choice: pro });
        fake.stripe['GET /v1/invoices/in_1Open'] = () => unpaidInvoice('requires_action', null);

        await deliver(
          failed('evt_action', { attempt_count: 0, next_payment_attempt: null }),
          alerting
        );

        const until = romanianDay(row(fake).access_until as string);
        expect(discordPosts(fake)).toEqual([
          expect.stringContaining(
            [
              'De plată: 180,29 EUR',
              `Banca cere ca clientul să confirme plata, iar Stripe nu o reîncearcă singur; acces complet până la ${until}.`,
              'Ce faci: dacă plata nu e confirmată în câteva zile, ia legătura cu clientul; o confirmă din pagina Abonament.',
            ].join('\n')
          ),
        ]);
        const read = fake.calls.find((call) => call.url.pathname === '/v1/invoices/in_1Open');
        expect(read?.url.searchParams.getAll('expand[0]')).toEqual([
          'payments.data.payment.payment_intent',
        ]);
      });

      it('says when Stripe will not retry a declined payment', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro));
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({ status: 'past_due', choice: pro });
        fake.stripe['GET /v1/invoices/in_1Open'] = () =>
          unpaidInvoice('requires_payment_method', null);

        await deliver(failed('evt_last'), alerting);

        expect(discordPosts(fake)).toEqual([
          expect.stringMatching(
            /\nStripe nu reîncearcă plata; acces complet până la [\d-]+\.\nCe faci: ia legătura cu clientul\.$/
          ),
        ]);
      });

      // Stripe's events of 2026-12-02 for an annual upgrade paid with Revolut Pay: the payment
      // failed while it waited for the redirect, before the invoice had a number, and was paid
      // five seconds later.
      const change = (id: string) =>
        failed(id, {
          billing_reason: 'subscription_update',
          number: null,
          attempt_count: 0,
          next_payment_attempt: null,
        });

      it('posts nothing for a change that waits for the owner to confirm it in the browser', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro));
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({
            choice: pro,
            latestInvoice: 'in_1Open',
            pendingUpdate: { expires_at: now() + day, subscription_items: [] },
          });

        const response = await deliver(change('evt_change1'), alerting);

        expect(response.status).toBe(200);
        expect(row(fake)).toMatchObject({ status: 'active', access_until: null });
        expect(discordPosts(fake)).toEqual([]);
      });

      it('posts a failed change whose invoice is not the one a pending update waits for', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro));
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({
            choice: pro,
            latestInvoice: 'in_1Other',
            pendingUpdate: { expires_at: now() + day, subscription_items: [] },
          });
        fake.stripe['GET /v1/invoices/in_1Open'] = retrying;

        await deliver(change('evt_change4'), alerting);

        expect(discordPosts(fake)).toHaveLength(1);
      });

      it('posts nothing for a payment the browser confirmed before the event was handled', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro));
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({ choice: pro, latestInvoice: 'in_1Open' });
        fake.stripe['GET /v1/invoices/in_1Open'] = () =>
          unpaidInvoice('succeeded', null, { status: 'paid' });

        await deliver(change('evt_change2'), alerting);

        expect(discordPosts(fake)).toEqual([]);
      });

      it('posts a change that failed after its pending update lapsed, with the number Stripe gave it', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro));
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({ choice: pro, latestInvoice: 'in_1Open' });
        fake.stripe['GET /v1/invoices/in_1Open'] = retrying;

        await deliver(change('evt_change3'), alerting);

        expect(discordPosts(fake)).toEqual([
          expect.stringContaining('Factura Stripe: YZSR1GVQ-0031 · in_1Open'),
        ]);
      });

      it('answers the event and logs the alert it could not make when Stripe is down', async () => {
        const fake = createFake();
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        fake.tables.subscriptions!.push(paidRow(pro));
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({ status: 'past_due', choice: pro });
        fake.stripe['GET /v1/invoices/in_1Open'] = stripeDown;

        const response = await deliver(failed('evt_down'), alerting);

        expect(response.status).toBe(200);
        expect(row(fake)).toMatchObject({ status: 'past_due' });
        expect(discordPosts(fake)).toEqual([]);
        expect(logged).toHaveBeenCalledWith(expect.stringMatching(/was not posted/));
      });

      it('posts nothing for a first charge that failed in the browser', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(subscriptionRow());

        await deliver(failed('evt_fail3', { billing_reason: 'subscription_create' }), alerting);

        expect(discordPosts(fake)).toEqual([]);
      });

      const deleted = (reason: string) => () => ({
        ...stripeSubscription({ status: 'canceled', choice: pro, endedAt: now() }),
        cancellation_details: { reason, comment: null, feedback: null },
      });

      it('tells the operator once that Stripe cancelled a subscription after failed payments', async () => {
        const fake = createFake();
        const until = new Date(Date.now() + 2 * day * 1000).toISOString();
        fake.tables.subscriptions!.push(paidRow(pro, { status: 'past_due', access_until: until }));
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = deleted('payment_failed');

        await Promise.all([
          deliver(subscriptionEvent('customer.subscription.deleted', 'evt_del1'), alerting),
          deliver(subscriptionEvent('customer.subscription.updated', 'evt_del2'), alerting),
        ]);
        await deliver(subscriptionEvent('customer.subscription.updated', 'evt_del3'), alerting);

        expect(row(fake)).toMatchObject({ status: 'canceled', access_until: until });
        expect(discordPosts(fake)).toEqual([
          [
            '🟡 **Abonament anulat de Stripe după plăți eșuate** · production',
            `Organizația: ${organizationId}`,
            'Abonament Stripe: sub_1Test',
            `<https://dashboard.stripe.com/${accountId}/test/subscriptions/sub_1Test>`,
            `Organizația trece pe doar citire la ${romanianDay(until)}.`,
            'Ce faci: ia legătura cu clientul, dacă vrei să-l păstrezi.',
          ].join('\n'),
        ]);
      });

      it('posts nothing when the owner cancelled', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro));
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = deleted('cancellation_requested');

        await deliver(subscriptionEvent('customer.subscription.deleted'), alerting);

        expect(row(fake)).toMatchObject({ status: 'canceled' });
        expect(discordPosts(fake)).toEqual([]);
      });
    });

    describe('customer payment emails', () => {
      const failed = (id: string, overrides: Record<string, unknown> = {}) => ({
        id,
        type: 'invoice.payment_failed',
        data: {
          object: {
            ...paidInvoice({ status: 'open', number: 'YZSR1GVQ-0031', amount_due: 18029 }),
            id: 'in_1Open',
            ...overrides,
          },
        },
      });
      const deleted = (reason: string) => () => ({
        ...stripeSubscription({ status: 'canceled', choice: pro, endedAt: now() }),
        cancellation_details: { reason, comment: null, feedback: null },
      });
      const notices = (fake: Fake) =>
        changes(fake).filter((change) => change.change === 'customer_notified');

      function withMail(baseBindings = env) {
        const sent: BillingPaymentNoticeEmail[] = [];
        const sendBillingPaymentNotice = vi.fn(async (input: BillingPaymentNoticeEmail) => {
          sent.push(input);
          return { id: `msg_${sent.length}` };
        });
        const mail = { sendBillingPaymentNotice } as unknown as MailService;
        return { bindings: { ...baseBindings, MAIL: mail }, sent, sendBillingPaymentNotice };
      }

      it('emails the owner and distinct invoice_email once per failed renewal, not on Stripe retries', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(
          paidRow(pro, { invoice_email: 'contabilitate@example.ro' })
        );
        fake.stripe['GET /v1/invoices/in_1Open'] = retrying;
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({ status: 'past_due', choice: pro });
        const { bindings, sent } = withMail();

        await deliver(failed('evt_mail_fail1'), bindings);
        await deliver(failed('evt_mail_fail2'), bindings);

        const until = romanianDay(row(fake).access_until as string);
        expect(sent).toEqual([
          {
            kind: 'payment_failed',
            to: owner.email,
            organizationName: 'Prevenție Activă SRL',
            reason: 'renewal',
            amountCents: 18029,
            currency: 'eur',
            accessUntil: until,
            nextStep: 'retry',
            subscriptionUrl: 'https://app.example.ro/organizatie/abonament',
          },
          {
            kind: 'payment_failed',
            to: 'contabilitate@example.ro',
            organizationName: 'Prevenție Activă SRL',
            reason: 'renewal',
            amountCents: 18029,
            currency: 'eur',
            accessUntil: until,
            nextStep: 'retry',
            subscriptionUrl: 'https://app.example.ro/organizatie/abonament',
          },
        ]);
        expect(notices(fake)).toEqual([
          expect.objectContaining({
            source: 'stripe',
            change: 'customer_notified',
            details: {
              notice: 'payment_failed',
              stripe_invoice: 'in_1Open',
              notice_key: 'payment_failed:in_1Open',
            },
          }),
        ]);
      });

      it('deduplicates invoice_email case-insensitively and shares one Stripe invoice read with Discord alerts', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro, { invoice_email: owner.email.toUpperCase() }));
        fake.stripe['GET /v1/invoices/in_1Open'] = () => unpaidInvoice('requires_action', null);
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({ status: 'past_due', choice: pro });
        const { bindings, sent } = withMail(alerting);

        await deliver(failed('evt_shared_read'), bindings);

        expect(sent).toHaveLength(1);
        expect(sent[0]).toMatchObject({
          kind: 'payment_failed',
          to: owner.email,
          nextStep: 'confirmation',
        });
        expect(discordPosts(fake)).toHaveLength(1);
        expect(
          fake.calls.filter((call) => call.url.pathname === '/v1/invoices/in_1Open')
        ).toHaveLength(1);
      });

      it('emails and posts a renewal that waits for a confirmation once, though another method asks for one too', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro));
        fake.stripe['GET /v1/invoices/in_1Open'] = () => unpaidInvoice('requires_action', null);
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({ status: 'past_due', choice: pro });
        const { bindings, sent } = withMail(alerting);

        await deliver(failed('evt_first_method'), bindings);
        await deliver(failed('evt_second_method'), bindings);

        expect(sent).toHaveLength(1);
        expect(discordPosts(fake)).toHaveLength(1);
      });

      it('emails a failed plan change without pending_update and omits accessUntil while active', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro));
        fake.stripe['GET /v1/invoices/in_1Open'] = () =>
          unpaidInvoice('requires_payment_method', null);
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({ status: 'active', choice: pro, latestInvoice: 'in_1Open' });
        const { bindings, sent } = withMail();

        await deliver(
          failed('evt_mail_change', { billing_reason: 'subscription_update' }),
          bindings
        );

        expect(sent).toEqual([
          expect.objectContaining({
            kind: 'payment_failed',
            reason: 'change',
            accessUntil: null,
            nextStep: 'none',
          }),
        ]);
      });

      it('skips subscription_create, browser-confirmed pending_update changes, and already-paid invoices', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro));
        const { bindings, sent } = withMail();

        await deliver(
          failed('evt_skip_create', { billing_reason: 'subscription_create' }),
          bindings
        );

        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({
            choice: pro,
            latestInvoice: 'in_1Open',
            pendingUpdate: { expires_at: now() + day, subscription_items: [] },
          });
        await deliver(
          failed('evt_skip_pending', { billing_reason: 'subscription_update' }),
          bindings
        );

        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({ choice: pro, latestInvoice: 'in_1Open' });
        fake.stripe['GET /v1/invoices/in_1Open'] = () =>
          unpaidInvoice('succeeded', null, { status: 'paid' });
        await deliver(failed('evt_skip_paid', { billing_reason: 'subscription_update' }), bindings);

        expect(sent).toEqual([]);
        expect(notices(fake)).toEqual([]);
      });

      it('never fails the webhook when mail sending fails and releases the claim for a retry', async () => {
        const fake = createFake();
        fake.tables.subscriptions!.push(paidRow(pro));
        fake.stripe['GET /v1/invoices/in_1Open'] = retrying;
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
          stripeSubscription({ status: 'past_due', choice: pro });
        const { bindings, sent, sendBillingPaymentNotice } = withMail();
        sendBillingPaymentNotice.mockRejectedValueOnce(new Error('Resend unavailable'));

        const first = await deliver(failed('evt_mail_err1'), bindings);
        expect(first.status).toBe(200);
        expect(notices(fake)).toEqual([]);

        const second = await deliver(failed('evt_mail_err2'), bindings);
        expect(second.status).toBe(200);
        expect(sent).toHaveLength(1);
        expect(notices(fake)).toHaveLength(1);
      });

      it('emails once when Stripe cancels a subscription for failed payments, ignoring owner cancellations', async () => {
        const fake = createFake();
        const until = new Date(Date.now() + 2 * day * 1000).toISOString();
        fake.tables.subscriptions!.push(
          paidRow(pro, {
            status: 'past_due',
            access_until: until,
            invoice_email: 'facturi@example.ro',
          })
        );
        fake.stripe['GET /v1/subscriptions/sub_1Test'] = deleted('payment_failed');
        const { bindings, sent } = withMail();

        await Promise.all([
          deliver(subscriptionEvent('customer.subscription.deleted', 'evt_mail_del1'), bindings),
          deliver(subscriptionEvent('customer.subscription.updated', 'evt_mail_del2'), bindings),
        ]);

        expect(sent).toEqual([
          {
            kind: 'subscription_canceled_unpaid',
            to: owner.email,
            organizationName: 'Prevenție Activă SRL',
            accessUntil: romanianDay(until),
            subscriptionUrl: 'https://app.example.ro/organizatie/abonament',
          },
          {
            kind: 'subscription_canceled_unpaid',
            to: 'facturi@example.ro',
            organizationName: 'Prevenție Activă SRL',
            accessUntil: romanianDay(until),
            subscriptionUrl: 'https://app.example.ro/organizatie/abonament',
          },
        ]);
        expect(notices(fake)).toEqual([
          expect.objectContaining({
            details: {
              notice: 'subscription_canceled_unpaid',
              stripe_subscription: 'sub_1Test',
              notice_key: 'subscription_ended:sub_1Test',
            },
          }),
        ]);

        const fakeOwnerCancel = createFake();
        fakeOwnerCancel.tables.subscriptions!.push(paidRow(pro));
        fakeOwnerCancel.stripe['GET /v1/subscriptions/sub_1Test'] =
          deleted('cancellation_requested');
        const ownerCancelMail = withMail();

        await deliver(
          subscriptionEvent('customer.subscription.deleted', 'evt_owner_cancel'),
          ownerCancelMail.bindings
        );

        expect(ownerCancelMail.sent).toEqual([]);
      });
    });
  });
});
