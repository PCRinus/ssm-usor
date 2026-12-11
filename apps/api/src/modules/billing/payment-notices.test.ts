import type { BillingPaymentNoticeEmail, MailService } from '@ssm-usor/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stubFetch } from '../../test/upstream';
import {
  billingRecipients,
  scheduledPaymentFailedReminders,
  sendPaymentFailedReminders,
} from './payment-notices';
import { createFake, env, organizationId, owner, paidRow } from './upstream.fixture';

const dayMs = 86_400_000;
const pro = { plan: 'profesional', step: 1500, interval: 'month' } as const;
const fixedNow = new Date('2026-12-22T02:41:00.000Z');
const clock = () => new Date(fixedNow);

function withMail() {
  const sent: BillingPaymentNoticeEmail[] = [];
  const sendBillingPaymentNotice = vi.fn(async (input: BillingPaymentNoticeEmail) => {
    sent.push(input);
    return { id: `msg_${sent.length}` };
  });
  const mail = { sendBillingPaymentNotice } as unknown as MailService;
  return { bindings: { ...env, MAIL: mail }, sent, sendBillingPaymentNotice };
}

stubFetch();

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('billingRecipients', () => {
  it('returns owner and distinct invoice email, deduplicating case-insensitively', () => {
    expect(billingRecipients('ana@example.ro', null)).toEqual(['ana@example.ro']);
    expect(billingRecipients('ana@example.ro', 'contabilitate@example.ro')).toEqual([
      'ana@example.ro',
      'contabilitate@example.ro',
    ]);
    expect(billingRecipients('ana@example.ro', ' ANA@Example.RO ')).toEqual(['ana@example.ro']);
    expect(billingRecipients(null, 'contabilitate@example.ro')).toEqual([
      'contabilitate@example.ro',
    ]);
    expect(billingRecipients(null, '   ')).toEqual([]);
  });
});

describe('sendPaymentFailedReminders', () => {
  it('skips quietly when MAIL is not configured', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(
      paidRow(pro, {
        status: 'past_due',
        access_until: new Date(fixedNow.getTime() + 2 * dayMs).toISOString(),
      })
    );

    expect(await sendPaymentFailedReminders(env, { now: clock })).toEqual({
      sent: 0,
      skipped: 0,
      failed: 0,
    });
    await expect(scheduledPaymentFailedReminders(env)).resolves.toBeUndefined();
    expect(fake.calls).toEqual([]);
  });

  it('sends one reminder per (subscription, accessUntilDay) to owner and distinct invoice_email', async () => {
    const fake = createFake();
    const accessUntil = '2026-12-24T22:30:00.000Z'; // 2026-12-25 in Romania
    fake.tables.subscriptions!.push(
      paidRow(pro, {
        status: 'past_due',
        access_until: accessUntil,
        invoice_email: 'contabilitate@example.ro',
      })
    );
    const { bindings, sent } = withMail();

    const first = await sendPaymentFailedReminders(bindings, { now: clock });
    const second = await sendPaymentFailedReminders(bindings, { now: clock });

    expect(first).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(second).toEqual({ sent: 0, skipped: 1, failed: 0 });
    expect(sent).toEqual([
      {
        kind: 'payment_failed_reminder',
        to: owner.email,
        organizationName: 'Prevenție Activă SRL',
        accessUntil: '2026-12-25',
        subscriptionUrl: 'https://app.example.ro/organizatie/abonament',
      },
      {
        kind: 'payment_failed_reminder',
        to: 'contabilitate@example.ro',
        organizationName: 'Prevenție Activă SRL',
        accessUntil: '2026-12-25',
        subscriptionUrl: 'https://app.example.ro/organizatie/abonament',
      },
    ]);
    expect(fake.tables.subscription_changes).toEqual([
      expect.objectContaining({
        organization_id: organizationId,
        source: 'cron',
        change: 'customer_notified',
        details: {
          notice: 'payment_failed_reminder',
          stripe_subscription: 'sub_1Test',
          access_until_day: '2026-12-25',
          notice_key: 'payment_failed_reminder:sub_1Test:2026-12-25',
        },
      }),
    ]);
  });

  it('sends again for a later failure cycle with a new access_until day', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(
      paidRow(pro, {
        status: 'past_due',
        access_until: '2026-12-24T10:00:00.000Z',
        invoice_email: owner.email.toUpperCase(),
      })
    );
    const { bindings, sent } = withMail();

    expect(await sendPaymentFailedReminders(bindings, { now: clock })).toEqual({
      sent: 1,
      skipped: 0,
      failed: 0,
    });
    expect(sent).toHaveLength(1);

    const nextMonthNow = new Date('2027-01-22T02:41:00.000Z');
    fake.tables.subscriptions![0]!.access_until = '2027-01-24T10:00:00.000Z';

    expect(await sendPaymentFailedReminders(bindings, { now: () => nextMonthNow })).toEqual({
      sent: 1,
      skipped: 0,
      failed: 0,
    });
    expect(sent).toHaveLength(2);
    expect(sent[1]!.accessUntil).toBe('2027-01-24');
  });

  it('selects only past_due Stripe subscriptions whose access_until is within the next 3 days', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(
      paidRow(pro, {
        organization_id: organizationId,
        stripe_subscription_id: 'sub_due',
        status: 'past_due',
        access_until: new Date(fixedNow.getTime() + 3 * dayMs).toISOString(),
      }),
      paidRow(pro, {
        organization_id: '22222222-0000-4000-8000-000000000002',
        stripe_subscription_id: 'sub_too_far',
        status: 'past_due',
        access_until: new Date(fixedNow.getTime() + 3 * dayMs + 60_000).toISOString(),
      }),
      paidRow(pro, {
        organization_id: '33333333-0000-4000-8000-000000000003',
        stripe_subscription_id: 'sub_expired',
        status: 'past_due',
        access_until: fixedNow.toISOString(),
      }),
      paidRow(pro, {
        organization_id: '44444444-0000-4000-8000-000000000004',
        stripe_subscription_id: 'sub_active',
        status: 'active',
        access_until: new Date(fixedNow.getTime() + dayMs).toISOString(),
      }),
      paidRow(pro, {
        organization_id: '55555555-0000-4000-8000-000000000005',
        stripe_subscription_id: null,
        status: 'past_due',
        access_until: new Date(fixedNow.getTime() + dayMs).toISOString(),
      })
    );
    const { bindings, sent } = withMail();

    const result = await sendPaymentFailedReminders(bindings, { now: clock });

    expect(result).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(sent).toHaveLength(1);
    expect(fake.tables.subscription_changes).toEqual([
      expect.objectContaining({
        details: expect.objectContaining({ stripe_subscription: 'sub_due' }),
      }),
    ]);
  });

  it('releases the claim when sending fails so the next daily run retries it', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(
      paidRow(pro, {
        status: 'past_due',
        access_until: new Date(fixedNow.getTime() + 2 * dayMs).toISOString(),
      })
    );
    const { bindings, sendBillingPaymentNotice } = withMail();
    sendBillingPaymentNotice.mockRejectedValueOnce(new Error('mail down'));

    const first = await sendPaymentFailedReminders(bindings, { now: clock });
    expect(first).toEqual({ sent: 0, skipped: 0, failed: 1 });
    expect(fake.tables.subscription_changes).toEqual([]);

    const second = await sendPaymentFailedReminders(bindings, { now: clock });
    expect(second).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(fake.tables.subscription_changes).toHaveLength(1);
  });

  it('releases the claim when the organization has no recipient', async () => {
    const fake = createFake();
    fake.tables.organization_members = [];
    fake.tables.subscriptions!.push(
      paidRow(pro, {
        status: 'past_due',
        access_until: new Date(fixedNow.getTime() + 2 * dayMs).toISOString(),
        invoice_email: null,
      })
    );
    const { bindings, sent } = withMail();

    const result = await sendPaymentFailedReminders(bindings, { now: clock });

    expect(result).toEqual({ sent: 0, skipped: 0, failed: 1 });
    expect(sent).toEqual([]);
    expect(fake.tables.subscription_changes).toEqual([]);
  });
});
