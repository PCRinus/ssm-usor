import type { CardExpiringEmail, MailService } from '@ssm-usor/contracts';
import type Stripe from 'stripe';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { stubFetch } from '../../test/upstream';
import {
  cardExpiryNoticeDue,
  scheduledCardExpiryNotices,
  sendCardExpiryNotices,
} from './card-expiry-notices';
import {
  createFake,
  env,
  type Fake,
  organizationId,
  owner,
  paidRow,
  stripeDown,
  stripeSubscription,
  subscriptionRow,
} from './upstream.fixture';

const otherOrganizationId = '22222222-0000-4000-8000-000000000002';
const start = { plan: 'start', step: 250, interval: 'month' } as const;
const morning = '2027-01-01T07:03:00Z';
const renewal = Date.parse('2027-02-14T10:00:00Z') / 1000;

const card = (exp_year = 2027, exp_month = 1, overrides: Record<string, unknown> = {}) => ({
  id: 'pm_1Card',
  object: 'payment_method',
  type: 'card',
  card: { brand: 'visa', last4: '4242', exp_month, exp_year, ...overrides },
});
const revolutPay = { id: 'pm_1Revolut', object: 'payment_method', type: 'revolut_pay' };

const subscription = (overrides: Record<string, unknown> = {}) =>
  ({
    ...stripeSubscription({ choice: start, periodEnd: renewal }),
    collection_method: 'charge_automatically',
    default_payment_method: card(),
    ...overrides,
  }) as unknown as Stripe.Subscription;

const customerPaying = (method: unknown) => ({
  id: 'cus_1Test',
  object: 'customer',
  invoice_settings: { default_payment_method: method },
});

const due = (overrides: Record<string, unknown> = {}, now = morning) =>
  cardExpiryNoticeDue(subscription(overrides), new Date(now));

function withMail() {
  const sent: CardExpiringEmail[] = [];
  const sendCardExpiring = vi.fn(async (input: CardExpiringEmail) => {
    sent.push(input);
    return { id: `msg_${sent.length}` };
  });
  const bindings = { ...env, MAIL: { sendCardExpiring } as unknown as MailService };
  const run = (now = morning) => sendCardExpiryNotices(bindings, { now: () => new Date(now) });
  return { bindings, run, sent, sendCardExpiring };
}

const stripeReads = (fake: Fake) => fake.calls.filter(({ url }) => url.host === 'api.stripe.com');

function addOtherOrganization(fake: Fake) {
  fake.tables.organizations!.push({ id: otherOrganizationId, name: 'Alt Serviciu SRL' });
  fake.tables.organization_members!.push({
    organization_id: otherOrganizationId,
    user_id: 'b7a1f5c2-0000-4000-8000-000000000002',
    role: 'owner',
  });
  fake.tables.subscriptions!.push(
    paidRow(start, {
      organization_id: otherOrganizationId,
      stripe_subscription_id: 'sub_2Other',
    })
  );
}

function paidFake() {
  const fake = createFake();
  fake.tables.subscriptions!.push(paidRow(start, { invoice_email: 'contabilitate@example.ro' }));
  fake.stripe['GET /v1/subscriptions/sub_1Test'] = () => subscription();
  fake.stripe['GET /v1/subscriptions/sub_2Other'] = () => subscription({ id: 'sub_2Other' });
  return fake;
}

stubFetch();

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

describe('cardExpiryNoticeDue', () => {
  it.each([
    { daysLeft: 31, now: '2026-12-31T07:03:00Z', name: undefined },
    { daysLeft: 30, now: '2027-01-01T07:03:00Z', name: 'card_expiring_30' },
    { daysLeft: 8, now: '2027-01-23T07:03:00Z', name: 'card_expiring_30' },
    { daysLeft: 7, now: '2027-01-24T07:03:00Z', name: 'card_expiring_7' },
    { daysLeft: 1, now: '2027-01-30T07:03:00Z', name: 'card_expiring_7' },
    { daysLeft: 0, now: '2027-01-31T07:03:00Z', name: 'card_expiring_7' },
    { daysLeft: -1, now: '2027-02-01T07:03:00Z', name: undefined },
  ])('gives $name with $daysLeft days left', ({ daysLeft, now, name }) => {
    const notice = due({}, now);
    expect(notice?.name).toBe(name);
    if (name) expect(notice?.content.daysLeft).toBe(daysLeft);
  });

  it('counts Romanian days, not UTC ones', () => {
    expect(due({}, '2026-12-31T21:59:00Z')).toBeNull();
    expect(due({}, '2026-12-31T22:01:00Z')?.content.daysLeft).toBe(30);
    expect(due({}, '2027-01-31T22:01:00Z')).toBeNull();
  });

  it.each([
    { year: 2027, month: 2, now: '2027-02-10T07:03:00Z', expiresOn: '2027-02-28' },
    { year: 2028, month: 2, now: '2028-02-10T07:03:00Z', expiresOn: '2028-02-29' },
    { year: 2026, month: 12, now: '2026-12-10T07:03:00Z', expiresOn: '2026-12-31' },
  ])('ends a card of $month/$year on $expiresOn', ({ year, month, now, expiresOn }) => {
    expect(due({ default_payment_method: card(year, month) }, now)?.content.expiresOn).toBe(
      expiresOn
    );
  });

  it('gives what the email says', () => {
    expect(due()?.content).toEqual({
      cardBrand: 'Visa',
      last4: '4242',
      daysLeft: 30,
      expiresOn: '2027-01-31',
      renewsOn: '2027-02-14',
    });
    const unnamed = card(2027, 1, { brand: 'unknown' });
    expect(due({ default_payment_method: unnamed })?.content.cardBrand).toBeNull();
  });

  it.each([
    { name: 'a cancellation already set', overrides: { cancel_at: renewal } },
    { name: 'a cancellation at the period end', overrides: { cancel_at_period_end: true } },
    { name: 'a past due subscription', overrides: { status: 'past_due' } },
    { name: 'a trial', overrides: { status: 'trialing' } },
    { name: 'an ended subscription', overrides: { status: 'canceled' } },
    { name: 'invoices paid by hand', overrides: { collection_method: 'send_invoice' } },
    { name: 'a paused collection', overrides: { pause_collection: { behavior: 'void' } } },
    { name: 'a subscription without a plan item', overrides: { items: { data: [] } } },
    {
      name: 'a customer Stripe did not expand',
      overrides: { default_payment_method: null, customer: 'cus_1Test' },
    },
    { name: 'Revolut Pay', overrides: { default_payment_method: revolutPay } },
    { name: 'a replaced card', overrides: { default_payment_method: card(2030, 5) } },
    {
      name: "Revolut Pay over the customer's expiring card",
      overrides: { default_payment_method: revolutPay, customer: customerPaying(card()) },
    },
    {
      name: 'no payment method at all',
      overrides: { default_payment_method: null, customer: customerPaying(null) },
    },
  ])('gives none for $name', ({ overrides }) => {
    expect(due(overrides)).toBeNull();
  });

  it("reads the customer's card when the subscription has no method of its own", () => {
    expect(due({ default_payment_method: null, customer: customerPaying(card()) })?.name).toBe(
      'card_expiring_30'
    );
  });
});

describe('sendCardExpiryNotices', () => {
  it('skips quietly without MAIL or Stripe', async () => {
    const fake = paidFake();
    const none = { sent: 0, skipped: 0, failed: 0 };

    expect(await sendCardExpiryNotices(env)).toEqual(none);
    expect(
      await sendCardExpiryNotices({ ...withMail().bindings, STRIPE_SECRET_KEY: undefined })
    ).toEqual(none);
    await expect(scheduledCardExpiryNotices(env)).resolves.toBeUndefined();
    expect(fake.calls).toEqual([]);
  });

  it('writes to the owner only, never to the invoice address, and once for repeated runs', async () => {
    const fake = paidFake();
    const { run, sent } = withMail();

    expect(await run()).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(await run()).toEqual({ sent: 0, skipped: 1, failed: 0 });

    expect(sent).toEqual([
      {
        to: owner.email,
        organizationName: 'Prevenție Activă SRL',
        cardBrand: 'Visa',
        last4: '4242',
        daysLeft: 30,
        expiresOn: '2027-01-31',
        renewsOn: '2027-02-14',
        subscriptionUrl: 'https://app.example.ro/organizatie/abonament',
      },
    ]);
    expect(fake.tables.subscription_changes).toEqual([
      expect.objectContaining({
        organization_id: organizationId,
        source: 'cron',
        change: 'customer_notified',
        details: {
          notice: 'card_expiring_30',
          stripe_subscription: 'sub_1Test',
          card_expiry_month: '2027-01',
          notice_key: 'card_expiring_30:sub_1Test:2027-01',
        },
      }),
    ]);
  });

  it('asks Stripe once, and only for the subscriptions it will charge again', async () => {
    const fake = paidFake();
    const elsewhere = (overrides: Record<string, unknown>) => ({
      organization_id: otherOrganizationId,
      stripe_subscription_id: 'sub_2Other',
      ...overrides,
    });
    fake.tables.subscriptions!.push(
      subscriptionRow({ organization_id: otherOrganizationId }),
      paidRow(start, elsewhere({ access_until: '2027-02-14T10:00:00Z' })),
      paidRow(start, elsewhere({ status: 'past_due', access_until: '2027-01-10T10:00:00Z' })),
      paidRow(start, elsewhere({ status: 'canceled', access_until: '2026-12-20T10:00:00Z' }))
    );
    const { run } = withMail();

    expect(await run()).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(stripeReads(fake).map(({ url }) => url.pathname)).toEqual([
      '/v1/subscriptions/sub_1Test',
    ]);
    expect([...stripeReads(fake)[0]!.url.searchParams.values()]).toEqual([
      'default_payment_method',
      'customer.invoice_settings.default_payment_method',
    ]);
  });

  it('follows a card to its expiry with two emails', async () => {
    paidFake();
    const { run, sent } = withMail();

    for (let day = 0; day < 40; day += 1) {
      await run(new Date(Date.parse('2026-12-28T07:03:00Z') + day * 86_400_000).toISOString());
    }

    expect(sent.map(({ daysLeft }) => daysLeft)).toEqual([30, 7]);
  });

  it('sends only the reminder when the earlier runs were missed', async () => {
    paidFake();
    const { run, sent } = withMail();

    await run('2027-01-28T07:03:00Z');
    await run('2027-01-29T07:03:00Z');

    expect(sent.map(({ daysLeft }) => daysLeft)).toEqual([3]);
  });

  it('stays silent after the card is replaced, until the new one is about to expire', async () => {
    const fake = paidFake();
    const { run, sent } = withMail();
    await run();

    fake.stripe['GET /v1/subscriptions/sub_1Test'] = () =>
      subscription({ default_payment_method: card(2027, 6, { last4: '1881' }) });
    await run('2027-01-25T07:03:00Z');
    expect(sent).toHaveLength(1);
    await run('2027-06-01T07:03:00Z');

    expect(sent[1]).toMatchObject({ last4: '1881', daysLeft: 29, expiresOn: '2027-06-30' });
  });

  it('goes on past an organization whose Stripe read fails', async () => {
    const fake = paidFake();
    addOtherOrganization(fake);
    fake.stripe['GET /v1/subscriptions/sub_1Test'] = stripeDown;
    const { run, sent } = withMail();

    expect(await run()).toEqual({ sent: 1, skipped: 0, failed: 1 });
    expect(sent.map(({ organizationName }) => organizationName)).toEqual(['Alt Serviciu SRL']);
  });

  it('goes on past a failed send, releases its claim and sends it on the next run', async () => {
    const fake = paidFake();
    addOtherOrganization(fake);
    const { run, sent, sendCardExpiring } = withMail();
    sendCardExpiring.mockRejectedValueOnce(new Error('mail down'));

    expect(await run()).toEqual({ sent: 1, skipped: 0, failed: 1 });
    expect(fake.tables.subscription_changes).toHaveLength(1);

    expect(await run()).toEqual({ sent: 1, skipped: 1, failed: 0 });
    expect(sent.map(({ organizationName }) => organizationName)).toEqual([
      'Alt Serviciu SRL',
      'Prevenție Activă SRL',
    ]);
  });

  it('releases the claim of an organization without an owner', async () => {
    const fake = paidFake();
    fake.tables.organization_members = [];
    const { run, sent } = withMail();

    expect(await run()).toEqual({ sent: 0, skipped: 0, failed: 1 });
    expect(sent).toEqual([]);
    expect(fake.tables.subscription_changes).toEqual([]);
  });
});
