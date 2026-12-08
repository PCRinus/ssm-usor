import { describe, expect, it } from 'vitest';

import { sentEmail } from '../testing';
import StatementCorrection, { subject as correctionSubject } from './statement-correction';
import StatementRequest, { subject } from './statement-request';

describe('statement request', () => {
  it('sends the worker to the portal and names nothing of the event', async () => {
    const email = await sentEmail({
      to: 'ioana@example.ro',
      subject,
      body: (
        <StatementRequest organizationName="Protect SSM" portalUrl="https://portal.ssmusor.ro" />
      ),
    });

    expect(email.html).toContain('href="https://portal.ssmusor.ro"');
    expect(email.text).toContain('O scrii și o semnezi în portalul SSM Ușor');
    expect(email.text).not.toMatch(/accident|victim/i);
  });
});

describe('statement correction', () => {
  it('names who reported it and keeps what they wrote in the app', async () => {
    const email = await sentEmail({
      to: 'daniela@example.ro',
      subject: correctionSubject('Rapid Livrări S.R.L.'),
      body: (
        <StatementCorrection
          declarantName="Ioana Pătrașcu"
          clientName="Rapid Livrări S.R.L."
          caseUrl="https://app.ssmusor.ro/clienti/1"
        />
      ),
    });

    expect(email.subject).toBe('Date de corectat într-o declarație – Rapid Livrări S.R.L.');
    expect(email.text).toContain('Ioana Pătrașcu, de la Rapid Livrări S.R.L.');
    expect(email.text).toContain('Ce a scris vezi în aplicație');
  });
});
