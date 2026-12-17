import { describe, expect, it } from 'vitest';

import { sentEmail } from '../testing';
import CardExpiring, { type CardExpiringProps, subject } from './card-expiring';

async function sendNotice(overrides: Partial<CardExpiringProps> = {}) {
  const props = { ...CardExpiring.PreviewProps, ...overrides };
  const email = await sentEmail({
    to: 'olga@exemplu.example',
    subject: subject(props),
    body: <CardExpiring {...props} />,
  });
  return { ...email, bodies: [email.html, email.text] };
}

describe('card expiring', () => {
  it('names the card, its last valid day, the renewal after it and where to change it', async () => {
    const email = await sendNotice();

    expect(email.subject).toBe(
      'Cardul pentru abonamentul SSM Ușor expiră în 30 de zile, pe 31.01.2027'
    );
    expect(email.html).toContain('Cardul abonamentului expiră în 30 de zile</h1>');
    for (const body of email.bodies) {
      expect(body).toContain(
        'Abonamentul organizației Prevenire Plus SRL se plătește cu cardul Visa care se termină în 4242. Cardul este valabil până pe 31.01.2027, inclusiv.'
      );
      expect(body).toContain(
        'Abonamentul se reînnoiește pe 14.02.2027, după ce expiră cardul, iar banca poate refuza plata.'
      );
      expect(body).toContain('„Schimbă metoda de plată”');
      expect(body).toContain('Schimbă cardul');
      expect(body).toContain('https://app.ssmusor.ro/organizatie/abonament');
    }
  });

  it.each(['2027-01-14', '2027-01-31'])(
    'does not put the renewal of %s at risk, only the payments after the card expires',
    async (renewsOn) => {
      const email = await sendNotice({ renewsOn });
      for (const body of email.bodies) {
        expect(body).toContain('când cardul este încă valabil');
        expect(body).toContain('Plățile de după 31.01.2027 pot fi refuzate de bancă.');
        expect(body).not.toContain('după ce expiră cardul');
      }
    }
  );

  it.each([
    { daysLeft: 7, when: 'în 7 zile, pe 31.01.2027' },
    { daysLeft: 1, when: 'mâine, 31.01.2027' },
    { daysLeft: 0, when: 'azi, 31.01.2027' },
  ])('says when the card expires with $daysLeft days left', async ({ daysLeft, when }) => {
    const email = await sendNotice({ daysLeft });
    expect(email.subject).toBe(`Cardul pentru abonamentul SSM Ușor expiră ${when}`);
  });

  it('tells of a card of an unnamed brand by its digits', async () => {
    const email = await sendNotice({ cardBrand: null });
    for (const body of email.bodies) {
      expect(body).toContain('se plătește cu cardul care se termină în 4242.');
    }
  });
});
