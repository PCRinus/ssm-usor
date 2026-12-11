import { describe, expect, it } from 'vitest';

import { billingPaymentNoticeEmailSchema } from './mail';

const base = {
  to: 'olga@exemplu.example',
  organizationName: 'Prevenire Plus SRL',
  subscriptionUrl: 'https://app.ssmusor.ro/organizatie/abonament',
};

describe('billingPaymentNoticeEmailSchema', () => {
  it('accepts a payment failed notice', () => {
    expect(
      billingPaymentNoticeEmailSchema.parse({
        ...base,
        kind: 'payment_failed',
        reason: 'renewal',
        amountCents: 18029,
        currency: 'eur',
        accessUntil: '2026-12-25',
        nextStep: 'retry',
      })
    ).toMatchObject({ kind: 'payment_failed', amountCents: 18029 });
  });

  it('accepts a payment failed reminder and a canceled unpaid notice', () => {
    expect(
      billingPaymentNoticeEmailSchema.parse({
        ...base,
        kind: 'payment_failed_reminder',
        accessUntil: '2026-12-25',
      })
    ).toMatchObject({ kind: 'payment_failed_reminder', accessUntil: '2026-12-25' });

    expect(
      billingPaymentNoticeEmailSchema.parse({
        ...base,
        kind: 'subscription_canceled_unpaid',
        accessUntil: null,
      })
    ).toMatchObject({ kind: 'subscription_canceled_unpaid', accessUntil: null });
  });

  it('rejects a zero amount or non-date accessUntil', () => {
    expect(() =>
      billingPaymentNoticeEmailSchema.parse({
        ...base,
        kind: 'payment_failed',
        reason: 'change',
        amountCents: 0,
        currency: 'eur',
        accessUntil: '2026-12-25',
        nextStep: 'confirmation',
      })
    ).toThrow();

    expect(() =>
      billingPaymentNoticeEmailSchema.parse({
        ...base,
        kind: 'payment_failed_reminder',
        accessUntil: '2026-12-25T10:00:00Z',
      })
    ).toThrow();
  });
});
