import { expect, type Page, test } from '@playwright/test';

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
  await signIn(page, email);

  const created = await api<{ case: { id: string } }>(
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
  await page.getByTestId('statement-notice-continue').click();
  await page.getByTestId('statement-text').fill('Am văzut cum a alunecat pe rampă și l-am ajutat.');
  await page.getByTestId('statement-parent-one').fill('Gheorghe');
  await page.getByTestId('statement-parent-two').fill('Elena');
  await page.getByTestId('statement-id-series').fill('CJ');
  await page.getByTestId('statement-id-number').fill('482913');
  await page.getByTestId('statement-missing-cnp').fill('2910622125784');
  await page.getByTestId('statement-confirm').click();
  if (!signing) return;
  await page.getByTestId('statement-sign').click();

  await expect(page.getByTestId('statement-address-hint')).toBeVisible();
  await expect.poll(() => lastSigningCode(email).catch(() => null)).not.toBeNull();

  await page.getByTestId('statement-code').fill(await lastSigningCode(email));
  await page.getByTestId('statement-code-sign').click();
  await expect(page.getByTestId('statement-done')).toBeVisible({ timeout: 60_000 });

  const signed = await api<Statements>(`${base}/statements`, provider.token, { method: 'GET' });
  expect(signed.statements[0]).toMatchObject({ state: 'signed', files: ['signed'] });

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
});
