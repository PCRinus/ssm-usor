import { describe, expect, it } from 'vitest';

import WaitlistConfirmation, { subject } from './emails/waitlist-confirmation';
import { sendEmail } from './send';
import { captureProvider, testEnv } from './testing';

const confirmUrl = 'https://api.ssmusor.ro/waitlist/confirm?token=abc123';

async function sendWaitlistConfirmation() {
  const provider = captureProvider();
  const receipt = await sendEmail(
    testEnv,
    { to: 'ana@example.ro', subject, body: <WaitlistConfirmation confirmUrl={confirmUrl} /> },
    provider
  );

  return { receipt, email: provider.sent[0]! };
}

describe('sendEmail', () => {
  it('hands the provider the sender, recipient, and subject', async () => {
    const { receipt, email } = await sendWaitlistConfirmation();

    expect(receipt).toEqual({ id: 'msg_1' });
    expect(email).toMatchObject({
      from: testEnv.MAIL_FROM,
      replyTo: testEnv.MAIL_REPLY_TO,
      to: 'ana@example.ro',
      subject,
    });
  });

  it('renders the confirmation link into both the HTML and the plain text', async () => {
    const { email } = await sendWaitlistConfirmation();

    expect(email.html).toContain(`href="${confirmUrl}"`);
    expect(email.html).toContain('Confirmă abonarea');
    expect(email.text).toContain(confirmUrl);
  });

  it('uses the dark-mode-safe forest header with the light logo and keeps CSS out of plain text', async () => {
    const { email } = await sendWaitlistConfirmation();

    expect(email.html).toContain('https://ssmusor.ro/brand/logo-email-dark.png');
    expect(email.html).toContain('linear-gradient(#18342e, #18342e)');
    expect(email.html).toContain('name="color-scheme" content="light dark"');
    expect(email.html).toContain('prefers-color-scheme: dark');
    expect(email.text).not.toContain('prefers-color-scheme');
    expect(email.text).not.toContain('color-scheme');
  });
});
