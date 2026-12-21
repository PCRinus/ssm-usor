import { describe, expect, it } from 'vitest';

import {
  accessNoticeEmailSchema,
  billingPaymentNoticeEmailSchema,
  cardExpiringEmailSchema,
  organizationExportNoticeEmailSchema,
} from './mail';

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

describe('accessNoticeEmailSchema', () => {
  const trialEnding = {
    ...base,
    kind: 'trial_ending',
    daysLeft: 0,
    endsOn: '2026-12-23',
    readOnlyDays: 30,
  };
  const readOnly = {
    ...base,
    kind: 'read_only',
    ended: 'trial',
    endedOn: '2026-12-23',
    deletesOn: '2027-01-22',
  };

  it('accepts a trial ending and a read-only account', () => {
    expect(accessNoticeEmailSchema.parse(trialEnding)).toEqual(trialEnding);
    expect(accessNoticeEmailSchema.parse(readOnly)).toEqual(readOnly);
  });

  it('rejects a trial already over and a read-only account without a deletion day', () => {
    expect(() => accessNoticeEmailSchema.parse({ ...trialEnding, daysLeft: -1 })).toThrow();
    expect(() => accessNoticeEmailSchema.parse({ ...readOnly, deletesOn: null })).toThrow();
  });
});

describe('cardExpiringEmailSchema', () => {
  const expiring = {
    ...base,
    cardBrand: 'Visa',
    last4: '4242',
    daysLeft: 0,
    expiresOn: '2027-01-31',
    renewsOn: '2027-02-14',
  };

  it('accepts a card on its last valid day, of a brand without a name too', () => {
    expect(cardExpiringEmailSchema.parse(expiring)).toEqual(expiring);
    expect(cardExpiringEmailSchema.parse({ ...expiring, cardBrand: null }).cardBrand).toBeNull();
  });

  it('rejects an expired card and more than the last four digits', () => {
    expect(() => cardExpiringEmailSchema.parse({ ...expiring, daysLeft: -1 })).toThrow();
    expect(() =>
      cardExpiringEmailSchema.parse({ ...expiring, last4: '4242424242424242' })
    ).toThrow();
  });
});

describe('organizationExportNoticeEmailSchema', () => {
  const ready = {
    to: base.to,
    organizationName: base.organizationName,
    exportUrl: 'https://app.ssmusor.ro/organizatie/export-date',
    kind: 'ready',
    kinds: ['client_documentation', 'employees', 'library'],
    includeArchived: false,
    sizeBytes: 15_200_000,
    expiresOn: '2026-12-27',
  };
  const failed = {
    to: base.to,
    organizationName: base.organizationName,
    exportUrl: 'https://app.ssmusor.ro/organizatie/export-date',
    kind: 'failed',
  };

  it('accepts ready and failed archive notices', () => {
    expect(organizationExportNoticeEmailSchema.parse(ready)).toEqual(ready);
    expect(organizationExportNoticeEmailSchema.parse(failed)).toEqual(failed);
  });

  it('rejects empty kinds, duplicate kinds and negative sizes', () => {
    expect(() => organizationExportNoticeEmailSchema.parse({ ...ready, kinds: [] })).toThrow();
    expect(() =>
      organizationExportNoticeEmailSchema.parse({ ...ready, kinds: ['library', 'library'] })
    ).toThrow();
    expect(() => organizationExportNoticeEmailSchema.parse({ ...ready, sizeBytes: -1 })).toThrow();
  });
});
