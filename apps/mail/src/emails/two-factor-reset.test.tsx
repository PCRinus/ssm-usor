import { describe, expect, it } from 'vitest';

import { sentEmail } from '../testing';
import TwoFactorReset, { subject } from './two-factor-reset';

const securityUrl = 'https://app.ssmusor.ro/dashboard?setari=securitate';

describe('two-factor reset', () => {
  it('explains recovery-code reset and links to security settings', async () => {
    const email = await sentEmail({
      to: 'ion@example.ro',
      subject,
      body: <TwoFactorReset reason="recovery_code" securityUrl={securityUrl} />,
    });

    expect(email.subject).toBe(
      'Autentificarea în doi pași a contului tău SSM Ușor a fost resetată'
    );
    for (const body of [email.html, email.text]) {
      expect(body).toContain('codurile tale de recuperare');
      expect(body).toContain(securityUrl);
      expect(body).toContain('contact@ssmusor.ro');
    }
  });

  it('explains admin-assisted reset cleanly', async () => {
    const email = await sentEmail({
      to: 'ion@example.ro',
      subject,
      body: <TwoFactorReset reason="admin_reset" securityUrl={securityUrl} />,
    });

    for (const body of [email.html, email.text]) {
      expect(body).toContain('Echipa SSM Ușor');
      expect(body).toContain(securityUrl);
      expect(body).toContain('contact@ssmusor.ro');
    }
  });
});
