import { describe, expect, it } from 'vitest';

import { sentEmail } from '../testing';
import BillingPaymentNotice, {
  type BillingPaymentNoticeProps,
  subject,
} from './billing-payment-notice';

const base = {
  organizationName: 'Prevenire Plus SRL',
  subscriptionUrl: 'https://app.ssmusor.ro/organizatie/abonament',
};

async function sendNotice(props: BillingPaymentNoticeProps) {
  return sentEmail({
    to: 'olga@exemplu.example',
    subject: subject(props),
    body: <BillingPaymentNotice {...props} />,
  });
}

describe('billing payment notice', () => {
  it('explains a failed renewal with amount, 14-day full access deadline, automatic retries, and Abonament CTA', async () => {
    const email = await sendNotice({
      ...base,
      kind: 'payment_failed',
      reason: 'renewal',
      amountCents: 18029,
      currency: 'eur',
      accessUntil: '2026-12-25',
      nextStep: 'retry',
    });

    expect(email.subject).toBe('Plata pentru reînnoirea abonamentului SSM Ușor nu a reușit');
    for (const body of [email.html, email.text]) {
      expect(body).toContain(
        'Plata de 180,29 € (cu TVA) pentru reînnoirea abonamentului organizației Prevenire Plus SRL nu a putut fi încasată.'
      );
      expect(body).toContain('Reîncercăm plata automat în zilele următoare.');
      expect(body).toContain('până pe 25.12.2026 (14 zile de la prima plată nereușită)');
      expect(body).toContain('Actualizează metoda de plată');
      expect(body).toContain('https://app.ssmusor.ro/organizatie/abonament');
    }
  });

  it('asks for the confirmation a renewal waits for, with the button that leads to it', async () => {
    const email = await sendNotice({
      ...base,
      kind: 'payment_failed',
      reason: 'renewal',
      amountCents: 18029,
      currency: 'eur',
      accessUntil: '2026-12-25',
      nextStep: 'confirmation',
    });

    expect(email.subject).toBe(
      'Plata pentru reînnoirea abonamentului SSM Ușor așteaptă confirmarea ta'
    );
    for (const body of [email.html, email.text]) {
      expect(body).toContain('nu a trecut încă: banca sau aplicația de plată cere să o confirmi.');
      expect(body).toContain('dacă nu o confirmi până atunci, contul trece în modul doar pentru');
      expect(body).toContain('apasă „Confirmă plata”');
      expect(body).not.toContain('nu a reușit');
      expect(body).not.toContain('Actualizează metoda de plată');
    }
  });

  it('sends a plan change that waits for a confirmation back to the change', async () => {
    const email = await sendNotice({
      ...base,
      kind: 'payment_failed',
      reason: 'change',
      amountCents: 4719,
      currency: 'eur',
      accessUntil: '2026-12-25',
      nextStep: 'confirmation',
    });

    expect(email.subject).toBe(
      'Plata pentru modificarea abonamentului SSM Ușor așteaptă confirmarea ta'
    );
    for (const body of [email.html, email.text]) {
      expect(body).toContain('alege din nou modificarea: confirmi plata la ultimul pas.');
      expect(body).not.toContain('„Confirmă plata”');
    }
  });

  it('omits the past-due deadline when full access is not on a 14-day grace clock', async () => {
    const email = await sendNotice({
      ...base,
      kind: 'payment_failed',
      reason: 'change',
      amountCents: 3900,
      currency: 'eur',
      accessUntil: null,
      nextStep: 'none',
    });

    for (const body of [email.html, email.text]) {
      expect(body).toContain('Plata de 39 € (cu TVA)');
      expect(body).toContain('Această plată nu se mai reîncearcă automat.');
      expect(body).not.toContain('14 zile');
      expect(body).not.toContain('se reîncearcă pe loc');
      expect(body).toContain('pentru că această adresă este setată pentru facturi.');
    }
  });

  it('reminds the customer before full access ends and the account becomes read-only', async () => {
    const email = await sendNotice({
      ...base,
      kind: 'payment_failed_reminder',
      accessUntil: '2026-12-25',
    });

    expect(email.subject).toBe('Accesul complet în SSM Ușor se încheie pe 25.12.2026');
    for (const body of [email.html, email.text]) {
      expect(body).toContain(
        'Ai acces complet până pe 25.12.2026, după care contul trece în modul doar pentru citire.'
      );
      expect(body).toContain('nu se mai pot face modificări și nu se mai trimit SMS-uri');
      expect(body).toContain('Dacă banca sau aplicația de plată cere să confirmi plata');
      expect(body).toContain('„Schimbă metoda de plată”');
      expect(body).toContain('Rezolvă plata');
      expect(body).toContain('https://app.ssmusor.ro/organizatie/abonament');
    }
  });

  it('explains cancellation after failed retries, the 30-day read-only period and deletion, and how to subscribe again', async () => {
    const email = await sendNotice({
      ...base,
      kind: 'subscription_canceled_unpaid',
      accessUntil: '2026-12-25',
    });

    expect(email.subject).toBe('Abonamentul SSM Ușor a fost anulat după plăți nereușite');
    for (const body of [email.html, email.text]) {
      expect(body).toContain(
        'Abonamentul organizației Prevenire Plus SRL a fost anulat automat, fiindcă plata restantă nu a fost încasată.'
      );
      expect(body).toContain('25.12.2026');
      expect(body).toContain('timp de 30 de zile (până pe 24.01.2027)');
      expect(body).toContain('datele organizației sunt șterse definitiv');
      expect(body).toContain('Reactivează abonamentul');
      expect(body).toContain('https://app.ssmusor.ro/organizatie/abonament');
    }
  });
});
