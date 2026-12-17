import type { BillingPaymentNoticeEmail, MailService } from '@ssm-usor/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { romanianDay } from '../../lib/romanian';
import { stubFetch } from '../../test/upstream';
import { retryUnprocessedStripeEvents, scheduledStripeEventRetries } from './event-retries';
import {
  accountId,
  billingWebhook,
  createFake,
  discordPosts,
  env,
  type Fake,
  oblioWrites,
  paidRow,
  priceIdOf,
  stripeDown,
  stripeList,
  stripeSubscription,
} from './upstream.fixture';

const hourMs = 60 * 60_000;
const dayMs = 86_400_000;
const pro = { plan: 'profesional', step: 1500, interval: 'month' } as const;
const alerting = { ...env, DISCORD_BILLING_WEBHOOK: billingWebhook, ENVIRONMENT: 'production' };

const fixedNow = new Date('2026-12-11T16:00:00.000Z');
const clock = () => new Date(fixedNow);

function stripeEventRow(id: string, type: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    type,
    received_at: new Date(fixedNow.getTime() - 2 * hourMs).toISOString(),
    attempted_at: null,
    attempts: 1,
    processed_at: null,
    alerted_at: null,
    given_up_at: null,
    error: 'previous failure',
    ...overrides,
  };
}

function stripeEventPayload(
  id: string,
  type: string,
  object: Record<string, unknown>,
  overrides: Record<string, unknown> = {}
) {
  return {
    id,
    object: 'event',
    type,
    livemode: false,
    created: Math.floor(fixedNow.getTime() / 1000) - 7200,
    data: { object },
    ...overrides,
  };
}

const vat = (amount: number) => ({
  amount,
  type: 'tax_rate_details',
  tax_behavior: 'exclusive',
  tax_rate_details: { tax_rate: 'txr_vat' },
});

function paidInvoice(overrides: Record<string, unknown> = {}) {
  const paidAt = Math.floor(fixedNow.getTime() / 1000) - 7200;
  return {
    id: 'in_1Paid',
    object: 'invoice',
    number: 'YZSR1GVQ-0025',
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
        period: { start: paidAt, end: paidAt + 30 * 86_400 },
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

const rowOf = (fake: Fake, id: string) =>
  fake.tables.stripe_events!.find((entry) => entry.id === id);

stubFetch();

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('retryUnprocessedStripeEvents', () => {
  it('skips quietly when Stripe is not configured', async () => {
    const fake = createFake();
    const unset = { ...env, STRIPE_SECRET_KEY: ' ' };

    await expect(scheduledStripeEventRetries(unset)).resolves.toBeUndefined();
    await expect(retryUnprocessedStripeEvents(unset, { now: clock })).resolves.toEqual({
      processed: 0,
      failed: 0,
      skipped: 0,
      expired: 0,
      alerted: 0,
    });
    expect(fake.calls).toEqual([]);
  });

  it('ignores processed events and events received less than an hour ago', async () => {
    const fake = createFake();
    fake.tables.stripe_events!.push(
      stripeEventRow('evt_done', 'customer.subscription.updated', {
        processed_at: new Date(fixedNow.getTime() - 3 * hourMs).toISOString(),
        error: null,
      }),
      stripeEventRow('evt_fresh', 'customer.subscription.updated', {
        received_at: new Date(fixedNow.getTime() - 30 * 60_000).toISOString(),
      })
    );

    const result = await retryUnprocessedStripeEvents(alerting, { now: clock });

    expect(result).toEqual({ processed: 0, failed: 0, skipped: 0, expired: 0, alerted: 0 });
    expect(fake.calls.some((call) => call.url.host === 'api.stripe.com')).toBe(false);
  });

  it('re-runs a failed invoice.paid event, issues the Oblio invoice, and awaits billing alerts', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(paidRow(pro));
    fake.tables.stripe_events!.push(stripeEventRow('evt_paid1', 'invoice.paid'));
    fake.stripe['GET /v1/events/evt_paid1'] = () =>
      stripeEventPayload('evt_paid1', 'invoice.paid', { id: 'in_1Paid', object: 'invoice' });
    fake.stripe['GET /v1/invoices/in_1Paid'] = () => paidInvoice();
    fake.oblio['GET /api/docs/invoice/list'] = () => ({
      status: 200,
      data: [{ seriesName: 'SSMUSOR', number: '0001', total: '180.2800' }],
    });

    const versionId = crypto.randomUUID();
    const send = vi.fn().mockResolvedValue(undefined);
    fake.invoicePublication = () =>
      Response.json({
        stored_path: fake.uploads[0]!.path,
        backup_version_id: versionId,
      });
    const result = await retryUnprocessedStripeEvents(
      { ...alerting, FILE_BACKUPS: { send } },
      { now: clock }
    );

    expect(send.mock.calls).toEqual([[{ versionId }]]);
    expect(result).toEqual({ processed: 1, failed: 0, skipped: 0, expired: 0, alerted: 0 });
    expect(oblioWrites(fake, '/api/docs/invoice')).toHaveLength(1);
    expect(rowOf(fake, 'evt_paid1')).toMatchObject({
      processed_at: fixedNow.toISOString(),
      error: null,
      attempts: 2,
      alerted_at: null,
    });
    expect(discordPosts(fake)).toEqual([
      expect.stringContaining('Documentul emis are alt total decât plata'),
    ]);
  });

  it('skips an event whose lease is currently held by a concurrent delivery', async () => {
    const fake = createFake();
    const activeLease = new Date().toISOString();
    fake.tables.stripe_events!.push(
      stripeEventRow('evt_busy', 'customer.subscription.updated', {
        attempted_at: activeLease,
        attempts: 2,
      })
    );

    const result = await retryUnprocessedStripeEvents(alerting, { now: clock });

    expect(result).toEqual({ processed: 0, failed: 0, skipped: 1, expired: 0, alerted: 0 });
    expect(fake.calls.some((call) => call.url.pathname === '/v1/events/evt_busy')).toBe(false);
    expect(rowOf(fake, 'evt_busy')).toMatchObject({
      attempted_at: activeLease,
      attempts: 2,
      processed_at: null,
      alerted_at: null,
    });
  });

  it('records failure, clears the lease, alerts Discord once with value-free data, and never repeats hourly', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(paidRow(pro));
    const receivedAt = new Date(fixedNow.getTime() - 3 * hourMs).toISOString();
    fake.tables.stripe_events!.push(
      stripeEventRow('evt_fail1', 'customer.subscription.updated', {
        received_at: receivedAt,
        attempts: 2,
      })
    );
    fake.stripe['GET /v1/events/evt_fail1'] = () =>
      stripeEventPayload('evt_fail1', 'customer.subscription.updated', {
        id: 'sub_1Test',
        object: 'subscription',
      });
    fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
      new Response(
        JSON.stringify({
          error: {
            type: 'api_error',
            message: 'Prevenție Activă SRL CUI 12345678 secret@example.ro',
          },
        }),
        {
          status: 500,
          headers: { 'content-type': 'application/json', 'stripe-should-retry': 'false' },
        }
      );

    const first = await retryUnprocessedStripeEvents(alerting, { now: clock });

    expect(first).toEqual({ processed: 0, failed: 1, skipped: 0, expired: 0, alerted: 1 });
    expect(rowOf(fake, 'evt_fail1')).toMatchObject({
      processed_at: null,
      attempted_at: null,
      attempts: 3,
      alerted_at: fixedNow.toISOString(),
      error: expect.stringContaining('Prevenție Activă SRL'),
    });
    expect(discordPosts(fake)).toEqual([
      [
        '🔴 **Eveniment Stripe neprocesat după reîncercare** · production',
        'Eveniment Stripe: customer.subscription.updated · evt_fail1',
        `<https://dashboard.stripe.com/${accountId}/test/events/evt_fail1>`,
        `Primit la ${romanianDay(receivedAt)} (acum 3 ore) · încercări: 3`,
        'Motiv: eroare la procesare (`StripeAPIError`).',
        'Detalii în jurnalul Worker-ului, la evenimentul Stripe evt_fail1.',
        'Ce faci: verifică jurnalul Worker-ului și corectează cauza; cronul reîncearcă evenimentul din oră în oră timp de 30 de zile.',
      ].join('\n'),
    ]);
    expect(discordPosts(fake)[0]).not.toContain('Prevenție Activă');
    expect(discordPosts(fake)[0]).not.toContain('12345678');
    expect(discordPosts(fake)[0]).not.toContain('secret@example.ro');

    const second = await retryUnprocessedStripeEvents(alerting, { now: clock });

    expect(second).toEqual({ processed: 0, failed: 1, skipped: 0, expired: 0, alerted: 0 });
    expect(discordPosts(fake)).toHaveLength(1);
    expect(rowOf(fake, 'evt_fail1')).toMatchObject({ attempts: 4 });
  });

  it('leaves alerted_at null when Discord refuses the alert and retries posting on the next run', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(paidRow(pro));
    fake.tables.stripe_events!.push(stripeEventRow('evt_discord', 'customer.subscription.updated'));
    fake.stripe['GET /v1/events/evt_discord'] = () =>
      stripeEventPayload('evt_discord', 'customer.subscription.updated', {
        id: 'sub_1Test',
        object: 'subscription',
      });
    fake.stripe['GET /v1/subscriptions/sub_1Test'] = stripeDown;
    fake.discord = () => new Response('unavailable', { status: 503 });

    const first = await retryUnprocessedStripeEvents(alerting, { now: clock });

    expect(first).toEqual({ processed: 0, failed: 1, skipped: 0, expired: 0, alerted: 0 });
    expect(rowOf(fake, 'evt_discord')).toMatchObject({ alerted_at: null });

    fake.discord = () => new Response(null, { status: 204 });
    const second = await retryUnprocessedStripeEvents(alerting, { now: clock });

    expect(second).toEqual({ processed: 0, failed: 1, skipped: 0, expired: 0, alerted: 1 });
    expect(rowOf(fake, 'evt_discord')).toMatchObject({ alerted_at: fixedNow.toISOString() });
    expect(discordPosts(fake)).toHaveLength(2);
  });

  it('refuses a retrieved event of the wrong livemode or from a connected account', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(paidRow(pro));
    fake.tables.stripe_events!.push(
      stripeEventRow('evt_live', 'customer.subscription.updated'),
      stripeEventRow('evt_connect', 'customer.subscription.updated')
    );
    fake.stripe['GET /v1/events/evt_live'] = () =>
      stripeEventPayload(
        'evt_live',
        'customer.subscription.updated',
        { id: 'sub_1Test', object: 'subscription' },
        { livemode: true }
      );
    fake.stripe['GET /v1/events/evt_connect'] = () =>
      stripeEventPayload(
        'evt_connect',
        'customer.subscription.updated',
        { id: 'sub_1Test', object: 'subscription' },
        { account: 'acct_1Connected' }
      );

    const result = await retryUnprocessedStripeEvents(alerting, { now: clock });

    expect(result).toEqual({ processed: 0, failed: 2, skipped: 0, expired: 0, alerted: 2 });
    expect(fake.calls.some((call) => call.url.pathname.startsWith('/v1/subscriptions'))).toBe(
      false
    );
    expect(discordPosts(fake)).toEqual([
      expect.stringContaining('Motiv: eroare la procesare (`WebhookRefused`).'),
      expect.stringContaining('Motiv: eroare la procesare (`WebhookRefused`).'),
    ]);
  });

  it('alerts once on Stripe 404 resource_missing, sets given_up_at, stops retrying it, and keeps processing the rest of the batch', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(paidRow(pro));
    fake.tables.stripe_events!.push(
      stripeEventRow('evt_missing', 'customer.subscription.updated', {
        received_at: new Date(fixedNow.getTime() - 4 * hourMs).toISOString(),
      }),
      stripeEventRow('evt_ok', 'customer.subscription.updated', {
        received_at: new Date(fixedNow.getTime() - 2 * hourMs).toISOString(),
      })
    );
    fake.stripe['GET /v1/events/evt_missing'] = () =>
      new Response(
        JSON.stringify({
          error: {
            type: 'invalid_request_error',
            code: 'resource_missing',
            message: 'No such event: evt_missing',
          },
        }),
        { status: 404, headers: { 'content-type': 'application/json' } }
      );
    fake.stripe['GET /v1/events/evt_ok'] = () =>
      stripeEventPayload('evt_ok', 'customer.subscription.updated', {
        id: 'sub_1Test',
        object: 'subscription',
      });
    fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
      stripeSubscription({ status: 'past_due', choice: pro });

    const result = await retryUnprocessedStripeEvents(alerting, { now: clock });

    expect(result).toEqual({ processed: 1, failed: 1, skipped: 0, expired: 0, alerted: 1 });
    expect(rowOf(fake, 'evt_missing')).toMatchObject({
      processed_at: null,
      attempted_at: null,
      alerted_at: fixedNow.toISOString(),
      given_up_at: fixedNow.toISOString(),
    });
    expect(rowOf(fake, 'evt_ok')).toMatchObject({
      processed_at: fixedNow.toISOString(),
      error: null,
    });
    expect(discordPosts(fake)).toEqual([
      expect.stringMatching(
        /Eveniment Stripe neprocesat nu mai există în Stripe[\s\S]*`resource_missing`/
      ),
    ]);

    const second = await retryUnprocessedStripeEvents(alerting, { now: clock });
    expect(second).toEqual({ processed: 0, failed: 0, skipped: 0, expired: 0, alerted: 0 });
    expect(
      fake.calls.filter((call) => call.url.pathname === '/v1/events/evt_missing')
    ).toHaveLength(1);
  });

  it('keeps retrying a resource_missing alert while Discord fails, then stamps given_up_at once posted', async () => {
    const fake = createFake();
    fake.tables.stripe_events!.push(
      stripeEventRow('evt_missing_retry', 'invoice.paid', {
        received_at: new Date(fixedNow.getTime() - 3 * hourMs).toISOString(),
      })
    );
    fake.stripe['GET /v1/events/evt_missing_retry'] = () =>
      new Response(
        JSON.stringify({
          error: {
            type: 'invalid_request_error',
            code: 'resource_missing',
            message: 'No such event',
          },
        }),
        { status: 404, headers: { 'content-type': 'application/json' } }
      );
    fake.discord = () => new Response('unavailable', { status: 503 });

    const first = await retryUnprocessedStripeEvents(alerting, { now: clock });
    expect(first).toEqual({ processed: 0, failed: 1, skipped: 0, expired: 0, alerted: 0 });
    expect(rowOf(fake, 'evt_missing_retry')).toMatchObject({
      alerted_at: null,
      given_up_at: null,
    });

    fake.discord = () => new Response(null, { status: 204 });
    const second = await retryUnprocessedStripeEvents(alerting, { now: clock });
    expect(second).toEqual({ processed: 0, failed: 1, skipped: 0, expired: 0, alerted: 1 });
    expect(rowOf(fake, 'evt_missing_retry')).toMatchObject({
      alerted_at: fixedNow.toISOString(),
      given_up_at: fixedNow.toISOString(),
    });

    const third = await retryUnprocessedStripeEvents(alerting, { now: clock });
    expect(third).toEqual({ processed: 0, failed: 0, skipped: 0, expired: 0, alerted: 0 });
    expect(
      fake.calls.filter((call) => call.url.pathname === '/v1/events/evt_missing_retry')
    ).toHaveLength(2);
  });

  it('alerts once on an event past the 30-day retention window without calling events.retrieve, then stops selecting it', async () => {
    const fake = createFake();
    const expiredAt = new Date(fixedNow.getTime() - 31 * dayMs).toISOString();
    fake.tables.stripe_events!.push(
      stripeEventRow('evt_expired', 'charge.refunded', {
        received_at: expiredAt,
        attempts: 5,
        error: 'Oblio refused earlier',
      })
    );

    const first = await retryUnprocessedStripeEvents(alerting, { now: clock });

    expect(first).toEqual({ processed: 0, failed: 0, skipped: 0, expired: 1, alerted: 1 });
    expect(fake.calls.some((call) => call.url.pathname === '/v1/events/evt_expired')).toBe(false);
    expect(rowOf(fake, 'evt_expired')).toMatchObject({
      attempts: 5,
      error: 'Oblio refused earlier',
      processed_at: null,
      alerted_at: fixedNow.toISOString(),
    });
    expect(discordPosts(fake)).toEqual([
      expect.stringMatching(
        /Eveniment Stripe neprocesat a expirat în Stripe[\s\S]*`stripe_event_expired`/
      ),
    ]);

    const second = await retryUnprocessedStripeEvents(alerting, { now: clock });

    expect(second).toEqual({ processed: 0, failed: 0, skipped: 0, expired: 0, alerted: 0 });
    expect(discordPosts(fake)).toHaveLength(1);
  });

  it('does not loop on expired events when DISCORD_BILLING_WEBHOOK is unset', async () => {
    const fake = createFake();
    fake.tables.stripe_events!.push(
      stripeEventRow('evt_expired_no_hook', 'charge.refunded', {
        received_at: new Date(fixedNow.getTime() - 31 * dayMs).toISOString(),
      })
    );

    const result = await retryUnprocessedStripeEvents(env, { now: clock });

    expect(result).toEqual({ processed: 0, failed: 0, skipped: 0, expired: 0, alerted: 0 });
    expect(fake.calls.some((call) => call.url.host === 'api.stripe.com')).toBe(false);
  });

  it('bounds each run to 25 events ordered oldest received_at first', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(paidRow(pro));
    for (let index = 0; index < 30; index += 1) {
      const id = `evt_batch${String(index).padStart(2, '0')}`;
      fake.tables.stripe_events!.push(
        stripeEventRow(id, 'invoice.upcoming', {
          received_at: new Date(fixedNow.getTime() - (40 - index) * hourMs).toISOString(),
        })
      );
      fake.stripe[`GET /v1/events/${id}`] = () =>
        stripeEventPayload(id, 'invoice.upcoming', { id: `in_${index}`, object: 'invoice' });
    }

    const first = await retryUnprocessedStripeEvents(alerting, { now: clock });
    expect(first).toEqual({ processed: 25, failed: 0, skipped: 0, expired: 0, alerted: 0 });
    expect(rowOf(fake, 'evt_batch00')?.processed_at).toBe(fixedNow.toISOString());
    expect(rowOf(fake, 'evt_batch24')?.processed_at).toBe(fixedNow.toISOString());
    expect(rowOf(fake, 'evt_batch25')?.processed_at).toBeNull();

    const second = await retryUnprocessedStripeEvents(alerting, { now: clock });
    expect(second).toEqual({ processed: 5, failed: 0, skipped: 0, expired: 0, alerted: 0 });
    expect(rowOf(fake, 'evt_batch29')?.processed_at).toBe(fixedNow.toISOString());
  });

  it('orders by attempts before received_at so permanently failing events cannot starve newer ones', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(paidRow(pro));
    for (let index = 0; index < 30; index += 1) {
      const id = `evt_stuck${String(index).padStart(2, '0')}`;
      fake.tables.stripe_events!.push(
        stripeEventRow(id, 'customer.subscription.updated', {
          received_at: new Date(fixedNow.getTime() - (50 - index) * hourMs).toISOString(),
          attempts: 5,
          alerted_at: new Date(fixedNow.getTime() - 24 * hourMs).toISOString(),
        })
      );
      fake.stripe[`GET /v1/events/${id}`] = () =>
        stripeEventPayload(id, 'customer.subscription.updated', {
          id: 'sub_1Test',
          object: 'subscription',
        });
    }
    fake.tables.stripe_events!.push(
      stripeEventRow('evt_fresh', 'invoice.upcoming', {
        received_at: new Date(fixedNow.getTime() - 2 * hourMs).toISOString(),
        attempts: 1,
      })
    );
    fake.stripe['GET /v1/events/evt_fresh'] = () =>
      stripeEventPayload('evt_fresh', 'invoice.upcoming', { id: 'in_fresh', object: 'invoice' });
    fake.stripe['GET /v1/subscriptions/sub_1Test'] = stripeDown;

    const result = await retryUnprocessedStripeEvents(alerting, { now: clock });

    expect(result.processed).toBe(1);
    expect(result.failed).toBe(24);
    expect(rowOf(fake, 'evt_fresh')?.processed_at).toBe(fixedNow.toISOString());
  });

  it('does not let expired unalerted events starve live retries when Discord refuses posts', async () => {
    const fake = createFake();
    fake.discord = () => new Response('unavailable', { status: 503 });
    for (let index = 0; index < 30; index += 1) {
      const id = `evt_old${String(index).padStart(2, '0')}`;
      fake.tables.stripe_events!.push(
        stripeEventRow(id, 'charge.refunded', {
          received_at: new Date(fixedNow.getTime() - (35 + index) * dayMs).toISOString(),
          attempts: 4,
        })
      );
    }
    fake.tables.stripe_events!.push(
      stripeEventRow('evt_live_ok', 'invoice.upcoming', {
        received_at: new Date(fixedNow.getTime() - 2 * hourMs).toISOString(),
        attempts: 1,
      })
    );
    fake.stripe['GET /v1/events/evt_live_ok'] = () =>
      stripeEventPayload('evt_live_ok', 'invoice.upcoming', { id: 'in_ok', object: 'invoice' });

    const result = await retryUnprocessedStripeEvents(alerting, { now: clock });

    expect(result).toEqual({ processed: 1, failed: 0, skipped: 0, expired: 25, alerted: 0 });
    expect(rowOf(fake, 'evt_live_ok')?.processed_at).toBe(fixedNow.toISOString());
  });

  it('awaits customer payment-failed emails scheduled during a retried Stripe event', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(paidRow(pro));
    fake.tables.stripe_events!.push(stripeEventRow('evt_retry_mail', 'invoice.payment_failed'));
    const failedInvoice = {
      ...paidInvoice({ status: 'open', number: 'YZSR1GVQ-0099', amount_due: 18029 }),
      id: 'in_1RetryOpen',
      status_transitions: { paid_at: null },
      next_payment_attempt: Math.floor(fixedNow.getTime() / 1000) + 86_400,
      payments: stripeList([
        {
          status: 'open',
          payment: {
            type: 'payment_intent',
            payment_intent: {
              id: 'pi_1RetryOpen',
              object: 'payment_intent',
              status: 'requires_payment_method',
            },
          },
        },
      ]),
    };
    fake.stripe['GET /v1/events/evt_retry_mail'] = () =>
      stripeEventPayload('evt_retry_mail', 'invoice.payment_failed', failedInvoice);
    fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
      stripeSubscription({ status: 'past_due', choice: pro });
    fake.stripe['GET /v1/invoices/in_1RetryOpen'] = () => failedInvoice;

    const sent: BillingPaymentNoticeEmail[] = [];
    const mail = {
      sendBillingPaymentNotice: vi.fn(async (input: BillingPaymentNoticeEmail) => {
        sent.push(input);
        return { id: 'msg_retry_1' };
      }),
    } as unknown as MailService;

    const result = await retryUnprocessedStripeEvents({ ...env, MAIL: mail }, { now: clock });

    expect(result).toEqual({ processed: 1, failed: 0, skipped: 0, expired: 0, alerted: 0 });
    expect(sent).toEqual([
      expect.objectContaining({
        kind: 'payment_failed',
        reason: 'renewal',
        amountCents: 18029,
        nextStep: 'retry',
      }),
    ]);
  });
});
