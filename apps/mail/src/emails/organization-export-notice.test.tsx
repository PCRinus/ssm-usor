import { describe, expect, it } from 'vitest';

import { sentEmail } from '../testing';
import OrganizationExportNotice, {
  formatArchiveSize,
  type OrganizationExportNoticeProps,
  subject,
} from './organization-export-notice';

const base = {
  organizationName: 'Prevenire Plus SRL',
  exportUrl: 'https://app.ssmusor.ro/organizatie/export-date',
};

async function sendNotice(props: OrganizationExportNoticeProps) {
  const email = await sentEmail({
    to: 'olga@exemplu.example',
    subject: subject(props),
    body: <OrganizationExportNotice {...props} />,
  });
  return { ...email, bodies: [email.html, email.text] };
}

describe('organization export notice', () => {
  it('tells the owner that the archive is ready, with its kinds, size, expiry and tab button', async () => {
    const email = await sendNotice({
      ...base,
      kind: 'ready',
      kinds: ['library', 'client_documentation', 'employees'],
      includeArchived: false,
      sizeBytes: 149_422_080,
      expiresOn: '2026-12-27',
    });

    expect(email.subject).toBe('Arhiva organizației e gata');
    expect(email.html).toContain('Arhiva organizației e gata</h1>');
    for (const body of email.bodies) {
      expect(body).toContain(
        'Arhiva pe care ai cerut-o pentru Prevenire Plus SRL e gata (142,5 MB).'
      );
      expect(body).toContain('Conține: Documentația clienților, Lucrătorii, Biblioteca ta.');
      expect(body).toContain('Expiră pe 27.12.2026.');
      expect(body).toContain('Deschide „Export date”');
      expect(body).toContain(base.exportUrl);
      expect(body).not.toContain('clienții arhivați');
    }
  });

  it('mentions archived clients and former employees when includeArchived is true', async () => {
    const email = await sendNotice({
      ...base,
      kind: 'ready',
      kinds: ['client_documentation', 'offers'],
      includeArchived: true,
      sizeBytes: 512 * 1024,
      expiresOn: '2026-12-27',
    });

    for (const body of email.bodies) {
      expect(body).toContain('(512 KB)');
      expect(body).toContain(
        'Conține: Documentația clienților, Ofertele, inclusiv clienții arhivați și lucrătorii plecați.'
      );
    }
  });

  it('tells the owner that preparing the archive failed', async () => {
    const email = await sendNotice({
      ...base,
      kind: 'failed',
    });

    expect(email.subject).toBe('Nu am reușit să pregătim arhiva');
    expect(email.html).toContain('Nu am reușit să pregătim arhiva</h1>');
    for (const body of email.bodies) {
      expect(body).toContain(
        'Nu am reușit să pregătim arhiva organizației Prevenire Plus SRL. Știm deja de problemă și ne ocupăm de ea.'
      );
      expect(body).toContain('Deschide „Export date”');
      expect(body).toContain(base.exportUrl);
    }
  });

  it('formats sizes in B, KB, MB and GB with Romanian decimal separator', () => {
    expect(formatArchiveSize(0)).toBe('0 B');
    expect(formatArchiveSize(850)).toBe('850 B');
    expect(formatArchiveSize(1536)).toBe('1,5 KB');
    expect(formatArchiveSize(2 * 1024 * 1024)).toBe('2 MB');
    expect(formatArchiveSize(1.4 * 1024 * 1024 * 1024)).toBe('1,4 GB');
  });
});
