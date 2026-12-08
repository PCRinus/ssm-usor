import { createHash } from 'node:crypto';
import { join } from 'node:path';

import { expect, type Page, test } from '@playwright/test';
import { stackClient } from '@ssm-usor/spa-runtime/testing/e2e-stack';

import {
  addEmployee,
  addressOf,
  addWorkplace,
  api,
  cleanUp,
  createProvider,
  inviteByEmail,
  lastSignInCode,
  lastSigningCode,
} from './support';

// A statement's code is sent only after it is drawn, which needs Gotenberg, the signer and the
// signing authority.
const signing = Boolean(
  process.env.GOTENBERG_URL && process.env.SIGNER_URL && process.env.SIGNING_CA_KEY
);
const folder = process.env.ACCIDENT_PORTAL_SCREENSHOT_DIR;
const admin = stackClient(process.env.E2E_SUPABASE_URL!, process.env.E2E_SUPABASE_SECRET_KEY!);

test.skip(!signing, 'Needs Gotenberg, the signer and the signing authority.');
test.afterAll(cleanUp);

type Provider = Awaited<ReturnType<typeof createProvider>>;
type Statements = { statements: { id: string; state: string; files: string[] }[] };
type Created = { case: { id: string; updatedAt: string; victims: { id: string }[] } };

async function signIn(page: Page, email: string) {
  await page.goto('/sign-in');
  await page.getByTestId('sign-in-address').fill(email);
  await page.getByTestId('sign-in-request').click();
  await expect.poll(() => lastSignInCode(email).catch(() => null)).not.toBeNull();
  await page.getByTestId('sign-in-code').fill(await lastSignInCode(email));
  await page.getByTestId('sign-in-code').press('Enter');
  await page.getByTestId('privacy-notice-accept').click();
  await expect(page.getByTestId('portal-home')).toBeVisible();
}

async function screenshots(page: Page, name: string, fullPage = false) {
  if (!folder) return;
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.screenshot({
      path: join(folder, `${name}-${width}.png`),
      fullPage,
      style: fullPage ? 'header, header * { position: static !important; }' : undefined,
    });
  }
}

async function injuredWorker(provider: Provider, label: string) {
  const workplaceId = await addWorkplace(provider, 'Depozit Cluj');
  const email = addressOf(label);
  const employeeId = await addEmployee(provider, {
    lastName: 'Mihăilescu',
    firstName: 'Andrei',
    email,
    jobTitle: 'Șofer',
    workplaceId,
  });
  await inviteByEmail(provider, employeeId, email);
  const agreement = await admin.from('employee_signing_agreements').insert({
    employee_id: employeeId,
    organization_id: provider.organizationId,
    client_id: provider.clientId,
    state: 'signed_on_paper',
    text_version: 2,
    signed_at: new Date().toISOString(),
  });
  if (agreement.error) throw agreement.error;
  return { workplaceId, email, employeeId };
}

async function openCase(
  provider: Provider,
  worker: { workplaceId: string; employeeId: string },
  start: 'event' | 'medical_certificate'
) {
  const created = await api<Created>(
    `/clients/${provider.clientId}/work-accidents`,
    provider.token,
    {
      method: 'POST',
      body: {
        start,
        kind: 'accident',
        occurredAt: '2026-11-14T08:40:00Z',
        place: { type: 'client_workplace', workplaceId: worker.workplaceId },
        description: 'S-a lovit la mână la rampa de descărcare.',
        victims: [
          {
            person: { type: 'employee', employeeId: worker.employeeId },
            consequence: 'temporary_incapacity',
            incapacityPeriods: [],
          },
        ],
      },
    }
  );
  return {
    ...created.case,
    base: `/clients/${provider.clientId}/work-accidents/${created.case.id}`,
  };
}

test('a worker with a medical certificate writes and signs the art. 134 declaration', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const provider = await createProvider('Siguranța Muncii E2E', 'Rapid Livrări E2E S.R.L.');
  const worker = await injuredWorker(provider, 'declarant');
  const accident = await openCase(provider, worker, 'medical_certificate');
  const asked = await api<Statements & { unreached: string[] }>(
    `${accident.base}/statements`,
    provider.token,
    {
      method: 'POST',
      body: {
        requests: [{ employeeId: worker.employeeId, role: 'medical_declaration', victimId: null }],
      },
    }
  );
  expect(asked.unreached).toEqual([]);

  await signIn(page, worker.email);
  const panel = page.getByTestId('home-statements');
  await expect(panel).toContainText('pentru certificatul medical');
  await page.getByTestId('home-statement-write').click();
  await expect(page.getByTestId('statement-privacy-notice')).toContainText('art. 134');
  await screenshots(page, 'portal-declaratie-informare', true);
  await page.getByTestId('statement-notice-continue').click();
  await expect(page.getByTestId('statement-form')).toBeVisible();
  await expect(page.getByTestId('statement-id-block')).toHaveCount(0);
  await expect(page.getByTestId('statement-domicile')).toHaveCount(0);
  await page
    .getByTestId('statement-text')
    .fill(
      'Pe 14.11.2026, la ora 8:40, descărcam un palet la rampa din Depozit Cluj. Paletul a alunecat de pe transpalet și m-a lovit la mâna stângă.'
    );
  await page.getByTestId('statement-confirm').click();
  await screenshots(page, 'portal-declaratie-formular', true);
  await page.getByTestId('statement-sign').click();
  await expect(page.getByTestId('statement-address-hint')).toBeVisible();
  await expect.poll(() => lastSigningCode(worker.email).catch(() => null)).not.toBeNull();
  await page.getByTestId('statement-code').fill(await lastSigningCode(worker.email));
  await page.getByTestId('statement-code-sign').click();
  await expect(page.getByTestId('statement-done')).toContainText('Angajatorul o primește acum', {
    timeout: 60_000,
  });

  const signed = await api<Statements>(`${accident.base}/statements`, provider.token, {
    method: 'GET',
  });
  expect(signed.statements[0]).toMatchObject({ state: 'signed', files: ['signed'] });
  const steps = await api<{ case: { steps: { step: string; state: string }[] } }>(
    accident.base,
    provider.token,
    { method: 'GET' }
  );
  expect(steps.case.steps).toContainEqual(
    expect.objectContaining({ step: 'medical_declaration', state: 'done' })
  );
});

const pdf = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'
);
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

// The FIAM's own making is the app flow's to test; here it only has to be issued and approved.
async function approvedFiam(provider: Provider, accident: { id: string }, victimId: string) {
  const document = await admin
    .from('client_documents')
    .insert({
      organization_id: provider.organizationId,
      client_id: provider.clientId,
      type_key: 'work_accident_fiam',
      title: 'FIAM',
      document_group: 'other',
      work_accident_case_id: accident.id,
      work_accident_victim_id: victimId,
    })
    .select('id')
    .single();
  if (document.error) throw document.error;
  const docxPath = `${provider.organizationId}/${provider.clientId}/${document.data.id}/1.docx`;
  const pdfPath = docxPath.replace(/\.docx$/, '.pdf');
  const upload = await admin.storage
    .from('documents')
    .upload(pdfPath, pdf, { contentType: 'application/pdf' });
  if (upload.error) throw upload.error;
  const revision = await admin
    .from('document_revisions')
    .insert({
      organization_id: provider.organizationId,
      document_id: document.data.id,
      revision: 1,
      status: 'issued',
      docx_path: docxPath,
      docx_sha256: sha256(pdf),
      pdf_path: pdfPath,
      pdf_sha256: sha256(pdf),
      issued_at: '2026-11-20T09:00:00Z',
      issued_by: provider.userId,
    })
    .select('id')
    .single();
  if (revision.error) throw revision.error;
  const sending = await admin
    .from('work_accident_sendings')
    .insert({
      organization_id: provider.organizationId,
      client_id: provider.clientId,
      case_id: accident.id,
      step: 'fiam',
      victim_id: victimId,
      sent_on: '2026-11-20',
      recipient: 'ITM Cluj',
      channel: 'online_form',
      answer: 'approved',
    })
    .select('id')
    .single();
  if (sending.error) throw sending.error;
  const carried = await admin.from('work_accident_sending_documents').insert({
    organization_id: provider.organizationId,
    client_id: provider.clientId,
    case_id: accident.id,
    sending_id: sending.data.id,
    revision_id: revision.data.id,
  });
  if (carried.error) throw carried.error;
}

test('the injured worker downloads their filed statement and the approved FIAM', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const provider = await createProvider('Siguranța Muncii E2E', 'Rapid Livrări E2E S.R.L.');
  const worker = await injuredWorker(provider, 'accidentat');
  const accident = await openCase(provider, worker, 'event');
  const victimId = accident.victims[0]!.id;
  await api(`${accident.base}/commission`, provider.token, {
    method: 'PUT',
    body: {
      expectedUpdatedAt: accident.updatedAt,
      members: [
        { role: 'chair', person: { type: 'organization_member', userId: provider.userId } },
        { role: 'member', person: { type: 'named', name: 'Florin Stan', jobTitle: 'Șef de tură' } },
        { role: 'member', person: { type: 'named', name: 'Elena Dobre', jobTitle: 'Gestionar' } },
      ],
    },
  });
  const paper = await api<Statements>(`${accident.base}/statements/paper`, provider.token, {
    method: 'POST',
    body: {
      statementId: null,
      declarant: { type: 'employee', employeeId: worker.employeeId },
      role: 'victim',
      victimId,
      statementText: 'Paletul a alunecat de pe transpalet și m-a lovit la mâna stângă.',
      pageCount: 1,
    },
  });
  const statementId = paper.statements[0]!.id;
  const original = await fetch(
    new URL(
      `${accident.base}/statements/${statementId}/paper-original?fileName=declaratie.pdf`,
      process.env.E2E_API_URL
    ),
    {
      method: 'PUT',
      headers: { Authorization: `Bearer ${provider.token}`, 'Content-Type': 'application/pdf' },
      body: pdf,
    }
  );
  expect(original.ok, await original.clone().text()).toBe(true);
  const session = await api<{ sessionId: string }>('/me/signing-sessions', provider.token, {
    method: 'POST',
    body: { requestIds: [], statementIds: [statementId] },
  });
  await expect.poll(() => lastSigningCode(provider.email).catch(() => null)).not.toBeNull();
  const filed = await api<{ statements: { statementId: string; signed: boolean }[] }>(
    `/me/signing-sessions/${session.sessionId}/sign`,
    provider.token,
    { method: 'POST', body: { code: await lastSigningCode(provider.email) } }
  );
  expect(filed.statements).toEqual([{ statementId, signed: true, reason: null }]);
  await approvedFiam(provider, accident, victimId);

  await signIn(page, worker.email);
  const section = page.getByTestId('home-accident-documents');
  await expect(section.getByTestId('home-accident-case')).toContainText(
    'Evenimentul din 14.11.2026'
  );
  const rows = section.getByTestId('home-accident-document');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Declarația ta');
  await expect(rows.nth(1)).toContainText('Formularul de înregistrare (FIAM)');
  await screenshots(page, 'portal-documente-accident', true);

  for (const [index, name] of [
    [0, 'Declarația ta - evenimentul din 14.11.2026.pdf'],
    [1, 'FIAM - evenimentul din 14.11.2026.pdf'],
  ] as const) {
    const link = rows.nth(index).getByTestId('home-accident-document-download');
    await expect(link).toHaveAttribute('href', /\/files\/download\?/);
    const download = page.waitForEvent('download');
    await link.click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(name);
    const saved = await file.path();
    expect(saved).toBeTruthy();
  }
});
