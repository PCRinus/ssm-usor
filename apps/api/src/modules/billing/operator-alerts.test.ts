import { describe, expect, it } from 'vitest';

import { ApiError } from '../../lib/errors';
import { failsUntilFixed, failureCause, MissingCompanyDetails } from './invoices';
import { OblioRefused } from './oblio';
import { billingAlertMessage, ownCode, stripeEventStuckAlertMessage } from './operator-alerts';

describe('billingAlertMessage', () => {
  it("links to the live dashboard for a live account's invoice", () => {
    const message = billingAlertMessage({
      kind: 'payment_failed',
      organizationId: 'org-1',
      invoice: { id: 'in_1Live', number: null, accountId: 'acct_1Live', livemode: true },
      due: { cents: 4719, currency: 'eur' },
      accessUntil: null,
      next: 'retry',
    });

    expect(message.lines).toEqual([
      'Organizația: org-1',
      'Factura Stripe: fără număr · in_1Live',
      '<https://dashboard.stripe.com/acct_1Live/invoices/in_1Live>',
      'De plată: 47,19 EUR',
      'Stripe reîncearcă plata.',
      'Ce faci: nimic deocamdată; dacă plata nu trece, ia legătura cu clientul.',
    ]);
  });

  it('formats accessUntil using the Romanian calendar day, not UTC', () => {
    const message = billingAlertMessage({
      kind: 'canceled_unpaid',
      organizationId: 'org-1',
      subscription: { id: 'sub_1Live', accountId: 'acct_1Live', livemode: true },
      accessUntil: '2026-12-08T22:30:00Z',
    });

    expect(message.lines).toContain('Organizația trece pe doar citire la 2026-12-09.');
  });
});

describe('failureCause', () => {
  const quoting = 'Popescu Ion PFA, CUI 1234567, ion@example.ro';

  it('names a failure by its kind and our own code, never by its text', () => {
    expect(failureCause(new MissingCompanyDetails('org-1'))).toEqual({ kind: 'company_details' });
    expect(failureCause(new OblioRefused(400, quoting))).toEqual({
      kind: 'oblio_refused',
      status: 400,
    });
    expect(failureCause(new OblioRefused(503, quoting))).toEqual({ kind: 'oblio_unavailable' });
    expect(
      failureCause(new ApiError('service_unavailable', quoting, undefined, 'oblio_unavailable'))
    ).toEqual({ kind: 'oblio_unavailable' });
    expect(
      failureCause(new ApiError('service_unavailable', quoting, undefined, 'oblio_login_refused'))
    ).toEqual({ kind: 'other', code: 'ApiError/oblio_login_refused' });
    expect(failureCause(new TypeError(quoting))).toEqual({ kind: 'other', code: 'TypeError' });
  });

  it('tells a failure that waits for a person from one a retry may clear', () => {
    expect(failsUntilFixed(failureCause(new OblioRefused(400, quoting)))).toBe(true);
    expect(failsUntilFixed(failureCause(new MissingCompanyDetails('org-1')))).toBe(true);
    expect(failsUntilFixed({ kind: 'other', code: 'ApiError/oblio_login_refused' })).toBe(true);
    expect(failsUntilFixed(failureCause(new OblioRefused(503, quoting)))).toBe(false);
    expect(failsUntilFixed(failureCause(new Error(quoting)))).toBe(false);
  });

  it('keeps a code that is not ours out of the message', () => {
    expect(ownCode('StripeRateLimitError')).toBe('StripeRateLimitError');
    expect(ownCode('see https://x.example\n**bold**')).toBe('Error');
  });
});

describe('stripeEventStuckAlertMessage', () => {
  it('formats a failed live event with value-free fields and a live Stripe events link', () => {
    const message = stripeEventStuckAlertMessage({
      event: {
        id: 'evt_1LiveStuck',
        type: 'invoice.paid',
        accountId: 'acct_1Live',
        livemode: true,
      },
      attempts: 4,
      receivedAt: '2026-12-08T22:30:00Z',
      ageHours: 50,
      cause: { kind: 'failed', code: 'ApiError/oblio_login_refused' },
    });

    expect(message).toEqual({
      severity: 'now',
      title: 'Eveniment Stripe neprocesat după reîncercare',
      lines: [
        'Eveniment Stripe: invoice.paid · evt_1LiveStuck',
        '<https://dashboard.stripe.com/acct_1Live/events/evt_1LiveStuck>',
        'Primit la 2026-12-09 (acum 2 zile) · încercări: 4',
        'Motiv: eroare la procesare (`ApiError/oblio_login_refused`).',
        'Detalii în jurnalul Worker-ului, la evenimentul Stripe evt_1LiveStuck.',
        'Ce faci: verifică jurnalul Worker-ului și corectează cauza; cronul reîncearcă evenimentul din oră în oră timp de 30 de zile.',
      ],
    });
  });

  it('sanitizes untrusted codes and types and handles a missing account id', () => {
    const message = stripeEventStuckAlertMessage({
      event: {
        id: 'evt_1Test',
        type: 'bad type\n**inject**',
        accountId: null,
        livemode: false,
      },
      attempts: 2,
      receivedAt: '2026-12-10T10:00:00Z',
      ageHours: 1.5,
      cause: { kind: 'failed', code: 'Popescu Ion PFA CUI 1234567' },
    });

    expect(message.lines[0]).toBe('Eveniment Stripe: Error · evt_1Test');
    expect(message.lines[1]).toBe('<https://dashboard.stripe.com/test/events/evt_1Test>');
    expect(message.lines[2]).toBe('Primit la 2026-12-10 (acum 1 oră) · încercări: 2');
    expect(message.lines[3]).toBe('Motiv: eroare la procesare (`Error`).');
  });

  it('formats expired and missing Stripe events as unrecoverable', () => {
    const expired = stripeEventStuckAlertMessage({
      event: {
        id: 'evt_1Old',
        type: 'charge.refunded',
        accountId: 'acct_1Test',
        livemode: false,
      },
      attempts: 8,
      receivedAt: '2026-11-01T08:00:00Z',
      ageHours: 31 * 24,
      cause: { kind: 'expired' },
    });
    expect(expired.title).toBe('Eveniment Stripe neprocesat a expirat în Stripe');
    expect(expired.lines[2]).toBe('Primit la 2026-11-01 (acum 31 de zile) · încercări: 8');
    expect(expired.lines[3]).toContain('`stripe_event_expired`');
    expect(expired.lines.at(-1)).toContain('cronul nu mai poate relua evenimentul');

    const missing = stripeEventStuckAlertMessage({
      event: {
        id: 'evt_1Gone',
        type: 'invoice.paid',
        accountId: 'acct_1Test',
        livemode: false,
      },
      attempts: 3,
      receivedAt: '2026-12-10T08:00:00Z',
      ageHours: 20,
      cause: { kind: 'missing' },
    });
    expect(missing.title).toBe('Eveniment Stripe neprocesat nu mai există în Stripe');
    expect(missing.lines[2]).toBe('Primit la 2026-12-10 (acum 20 de ore) · încercări: 3');
    expect(missing.lines[3]).toContain('`resource_missing`');
    expect(missing.lines.at(-1)).toContain('cronul nu mai poate relua evenimentul');
  });
});
