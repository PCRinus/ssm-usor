import { writeFile } from 'node:fs/promises';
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
  inviteAdministratorByEmail,
  inviteByEmail,
  lastSignInCode,
  lastSigningCode,
} from './support';

// Without Gotenberg, the signer and the signing authority, as in CI, the flow stops at signing:
// a statement's code is sent only after the statement is drawn, which needs them.
const signing = Boolean(
  process.env.GOTENBERG_URL && process.env.SIGNER_URL && process.env.SIGNING_CA_KEY
);

test.afterAll(cleanUp);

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

type Statements = { statements: { id: string; state: string; files: string[] }[] };

test('a witness writes and signs an accident statement, and a commission member puts it in the dossier', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const provider = await createProvider('Siguranța Muncii E2E', 'Rapid Livrări E2E S.R.L.');
  const workplaceId = await addWorkplace(provider, 'Depozit Cluj');
  const victimId = await addEmployee(provider, {
    lastName: 'Mihăilescu',
    firstName: 'Andrei',
    email: addressOf('victima'),
    jobTitle: 'Șofer',
    workplaceId,
  });
  const email = addressOf('martora');
  const witnessId = await addEmployee(provider, {
    lastName: 'Pătrașcu',
    firstName: 'Ioana',
    email,
    jobTitle: 'Gestionar',
    workplaceId,
  });
  await inviteByEmail(provider, witnessId, email);
  const administratorEmail = addressOf('administrator');
  await inviteAdministratorByEmail(provider, 'Elena Dobre', administratorEmail);
  const admin = stackClient(process.env.E2E_SUPABASE_URL!, process.env.E2E_SUPABASE_SECRET_KEY!);
  const oldAgreement = await admin.from('employee_signing_agreements').insert({
    employee_id: witnessId,
    organization_id: provider.organizationId,
    client_id: provider.clientId,
    state: 'signed_on_paper',
    signed_at: new Date().toISOString(),
  });
  if (oldAgreement.error) throw oldAgreement.error;
  const record = await admin
    .from('employees')
    .update({ birth_place: 'Turda', home_address: 'Str. Fabricii nr. 12, Cluj-Napoca, jud. Cluj' })
    .eq('id', witnessId);
  if (record.error) throw record.error;
  await signIn(page, email);

  const created = await api<{ case: { id: string; updatedAt: string } }>(
    `/clients/${provider.clientId}/work-accidents`,
    provider.token,
    {
      method: 'POST',
      body: {
        start: 'event',
        kind: 'accident',
        occurredAt: '2026-11-14T08:40:00Z',
        place: { type: 'client_workplace', workplaceId },
        description: 'A alunecat pe rampa de descărcare.',
        victims: [
          {
            person: { type: 'employee', employeeId: victimId },
            consequence: 'minor',
            incapacityPeriods: [],
          },
        ],
      },
    }
  );
  const caseId = created.case.id;
  const base = `/clients/${provider.clientId}/work-accidents/${caseId}`;
  await api(`${base}/commission`, provider.token, {
    method: 'PUT',
    body: {
      expectedUpdatedAt: created.case.updatedAt,
      members: [
        { role: 'chair', person: { type: 'organization_member', userId: provider.userId } },
        { role: 'member', person: { type: 'named', name: 'Florin Stan', jobTitle: 'Șef de tură' } },
        { role: 'member', person: { type: 'named', name: 'Elena Dobre', jobTitle: 'Gestionar' } },
      ],
    },
  });
  const asked = await api<Statements & { unreached: string[] }>(
    `${base}/statements`,
    provider.token,
    {
      method: 'POST',
      body: { requests: [{ employeeId: witnessId, role: 'witness', victimId: null }] },
    }
  );
  expect(asked.unreached).toEqual([]);
  const statementId = asked.statements[0]!.id;

  await page.reload();
  await expect(page.getByTestId('home-statement')).toHaveCount(1);
  await page.getByTestId('home-statement-write').click();
  const folder = process.env.STATEMENT_SCREENSHOT_DIR;
  if (folder) await screenshots(page, folder, 'portal-informare', true);
  await page.getByTestId('statement-notice-continue').click();
  const agreement = page.getByTestId('statement-agreement');
  await expect(agreement).toContainText('Semnează-l mai întâi.');
  await expect(page.getByTestId('statement-sign')).toHaveCount(0);
  if (folder) {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      await page.screenshot({ path: join(folder, `portal-acord-${width}.png`) });
    }
  }
  if (!signing) return;
  const statementUrl = page.url();
  await agreement.getByTestId('account-agreement-sign').click();
  await page.getByTestId('signing-send').click();
  await enterAgreementCode(page, email);
  const nextStatementCode = Date.now() + 61_000;
  await page.goto(statementUrl);
  await page.getByTestId('statement-notice-continue').click();
  await expect(agreement).toContainText('Angajatorul trebuie să contrasemneze');

  const employer = await page.context().browser()!.newPage({ locale: 'ro-RO' });
  try {
    await signIn(employer, administratorEmail);
    await employer.goto('/angajati/semnaturi');
    await employer.getByTestId('agreement-row').getByTestId('agreement-sign').click();
    await employer.getByTestId('signing-send').click();
    await enterAgreementCode(employer, administratorEmail);
  } finally {
    await employer.close();
  }
  await page.goto(statementUrl);
  await page.getByTestId('statement-notice-continue').click();
  await page.getByTestId('statement-text').fill('Am văzut cum a alunecat pe rampă și l-am ajutat.');
  await expect(page.getByTestId('statement-domicile-locality')).toHaveValue('Cluj-Napoca');
  await expect(page.getByTestId('statement-domicile-county')).toHaveValue('Cluj');
  await page.getByTestId('statement-sign').click();
  await expect(page.getByText('Completează sau bifează „nu e cazul”.')).toHaveCount(4);
  await expect(page.getByText('Completează această rubrică.')).toHaveCount(2);
  await expect(page.getByText('Scrie seria cărții de identitate.')).toBeVisible();
  if (folder) await screenshots(page, folder, 'portal-rubrici-lipsa', true);
  await page.getByTestId('statement-parent-one').fill('Gheorghe');
  await page.getByTestId('statement-absent-parentTwo').click();
  await page.getByTestId('statement-id-series').fill('CJ');
  await page.getByTestId('statement-id-number').fill('482913');
  await page.getByTestId('statement-id-issuer').fill('SPCLEP Turda');
  await page.getByTestId('statement-id-issued-on').fill('2021-05-04');
  await page.getByTestId('statement-birth-county').selectOption('Cluj');
  await page.getByTestId('statement-missing-cnp').fill('2910622125784');
  await page.getByTestId('statement-absent-profession').click();
  await page.getByTestId('statement-confirm').click();
  if (folder) await screenshots(page, folder, 'portal-rubrici-completate', true);
  const previous = await lastSigningCode(email);
  const wait = nextStatementCode - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  await page.getByTestId('statement-sign').click();

  await expect(page.getByTestId('statement-address-hint')).toBeVisible();
  await expect.poll(() => lastSigningCode(email)).not.toBe(previous);

  await page.getByTestId('statement-code').fill(await lastSigningCode(email));
  await page.getByTestId('statement-code-sign').click();
  await expect(page.getByTestId('statement-done')).toBeVisible({ timeout: 60_000 });

  const signed = await api<Statements>(`${base}/statements`, provider.token, { method: 'GET' });
  expect(signed.statements[0]).toMatchObject({
    state: 'signed',
    files: ['signed'],
    pageCount: expect.any(Number),
  });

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
  const inDossier = await api<Statements>(`${base}/statements`, provider.token, { method: 'GET' });
  expect(inDossier.statements[0]).toMatchObject({
    state: 'in_dossier',
    files: ['signed', 'typed_copy'],
  });
  const dossier = await api<{ document: { revisions: { hasPdf: boolean }[] } }>(
    `${base}/documents/accident_dossier/generate`,
    provider.token,
    { method: 'POST', body: {} }
  );
  expect(dossier.document.revisions[0]?.hasPdf).toBe(true);
  if (folder) {
    const { url } = await api<{ url: string }>(
      `${base}/statements/${statementId}/files/signed`,
      provider.token,
      { method: 'GET' }
    );
    const original = await fetch(new URL(url, process.env.E2E_API_URL));
    expect(original.ok).toBe(true);
    await writeFile(
      join(folder, 'declaratie-originala-semnata.pdf'),
      Buffer.from(await original.arrayBuffer())
    );
  }
});

async function screenshots(page: Page, folder: string, name: string, fullPage = false) {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.screenshot({
      path: join(folder, `${name}-${width}.png`),
      fullPage,
      // A full-page capture otherwise paints the sticky header and the phone's bottom bar over the form.
      style: fullPage ? 'header, header * { position: static !important; }' : undefined,
    });
  }
}

async function enterAgreementCode(page: Page, email: string) {
  await expect(page.getByTestId('signing-address-hint')).toBeVisible();
  await expect.poll(() => lastSigningCode(email).catch(() => null)).not.toBeNull();
  await page.getByTestId('signing-code').fill(await lastSigningCode(email));
  await page.getByTestId('signing-sign').click();
  await expect(page.getByTestId('signing-result-summary')).toHaveAttribute(
    'data-outcome',
    'signed',
    {
      timeout: 60_000,
    }
  );
}
