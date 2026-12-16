import { describe, expect, it } from 'vitest';

import { sentEmail } from '../testing';
import AccessNotice, { type AccessNoticeProps, subject } from './access-notice';

const base = {
  organizationName: 'Prevenire Plus SRL',
  subscriptionUrl: 'https://app.ssmusor.ro/organizatie/abonament',
};

async function sendNotice(props: AccessNoticeProps) {
  const email = await sentEmail({
    to: 'olga@exemplu.example',
    subject: subject(props),
    body: <AccessNotice {...props} />,
  });
  return { ...email, bodies: [email.html, email.text] };
}

const trialEnding = (daysLeft: number, endsOn: string) =>
  sendNotice({ ...base, kind: 'trial_ending', daysLeft, endsOn, readOnlyDays: 30 });

describe('access notice', () => {
  it('tells a week before that the trial ends, what a plan costs the trial and what follows without one', async () => {
    const email = await trialEnding(7, '2026-12-23');

    expect(email.subject).toBe('Perioada de probă SSM Ușor se încheie în 7 zile, pe 23.12.2026');
    for (const body of email.bodies) {
      expect(body).toContain(
        'Perioada de probă a organizației Prevenire Plus SRL se încheie pe 23.12.2026. Până atunci ai tot ce include Profesional.'
      );
      expect(body).toContain(
        'Plătești pe loc, iar plata încheie perioada de probă: zilele de probă rămase nu se păstrează.'
      );
      expect(body).toContain('contul rămâne 30 de zile doar pentru citire');
      expect(body).toContain('Apoi datele organizației se șterg definitiv.');
      expect(body).toContain('Alege un plan');
      expect(body).toContain(base.subscriptionUrl);
      expect(body).not.toContain('Exportă tot');
    }
  });

  it.each([
    { daysLeft: 5, when: 'în 5 zile, pe 23.12.2026', title: 'în 5 zile' },
    { daysLeft: 1, when: 'mâine, 23.12.2026', title: 'mâine' },
    { daysLeft: 0, when: 'azi, 23.12.2026', title: 'azi' },
  ])('says the trial ends $title with $daysLeft days left', async ({ daysLeft, when, title }) => {
    const email = await trialEnding(daysLeft, '2026-12-23');

    expect(email.subject).toBe(`Perioada de probă SSM Ușor se încheie ${when}`);
    expect(email.html).toContain(`Perioada de probă se încheie ${title}</h1>`);
    for (const body of email.bodies) {
      expect(body).toContain('Plătești pe loc, iar plata încheie perioada de probă');
    }
  });

  it('does not speak of remaining trial days on the last two', async () => {
    const email = await trialEnding(1, '2026-12-23');
    for (const body of email.bodies) expect(body).not.toContain('zilele de probă rămase');
  });

  it('tells that a trial ended without a plan, until when the data stays and how to go on', async () => {
    const email = await sendNotice({
      ...base,
      kind: 'read_only',
      ended: 'trial',
      endedOn: '2026-12-23',
      deletesOn: '2027-01-22',
    });

    expect(email.subject).toBe('Contul tău SSM Ușor este acum doar pentru citire');
    for (const body of email.bodies) {
      expect(body).toContain(
        'Perioada de probă a organizației Prevenire Plus SRL s-a încheiat pe 23.12.2026, fără un plan ales.'
      );
      expect(body).toContain('Până pe 22.01.2027, tu, colegii și clienții');
      expect(body).toContain('După această dată, datele organizației se șterg definitiv.');
      expect(body).toContain('Alege un plan');
      expect(body).not.toContain('Reactivează abonamentul');
      expect(body).not.toContain('Exportă tot');
    }
  });

  it('tells that a subscription ended without saying who ended it', async () => {
    const email = await sendNotice({
      ...base,
      kind: 'read_only',
      ended: 'subscription',
      endedOn: '2026-12-23',
      deletesOn: '2027-01-22',
    });

    for (const body of email.bodies) {
      expect(body).toContain(
        'Abonamentul organizației Prevenire Plus SRL s-a încheiat pe 23.12.2026.'
      );
      expect(body).toContain('Până pe 22.01.2027');
      expect(body).toContain('Reactivează abonamentul');
      expect(body).not.toContain('Perioada de probă');
      expect(body).not.toMatch(/anulat/i);
    }
  });
});
