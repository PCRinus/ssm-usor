import { expect, type Page, test } from '@playwright/test';

import {
  addEmployee,
  addressOf,
  addWorkplace,
  api,
  cleanUp,
  createProvider,
  inviteAdministratorByEmail,
  inviteByEmail,
  lastSigningCode,
  openPlace,
  signIn,
} from './support';

// Signing needs Gotenberg, the signer container and the signing authority, which CI's flow job
// does not have: without GOTENBERG_URL, SIGNER_URL and the SIGNING_* values exported
// (docs/local-development.md#signing-locally) the flow checks what the lists show and stops
// before asking for a code.
const signing = Boolean(
  process.env.GOTENBERG_URL && process.env.SIGNER_URL && process.env.SIGNING_CA_KEY
);

test.afterAll(cleanUp);

async function typeSigningCode(page: Page, email: string) {
  await expect(page.getByTestId('signing-address-hint')).toBeVisible();
  await expect(page.getByTestId('signing-address-hint')).not.toHaveText(email);
  await expect.poll(() => lastSigningCode(email).catch(() => null)).not.toBeNull();
  await page.getByTestId('signing-code').fill(await lastSigningCode(email));
  await page.getByTestId('signing-sign').click();
}

test('an employee signs the agreement and a training with one code, and the client administrator countersigns the agreement', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const provider = await createProvider('Prevenție Vest E2E', 'Tipografia Nouă E2E S.R.L.');
  const workplaceId = await addWorkplace(provider, 'Atelierul din Lugoj');
  const email = addressOf('semnatar');
  const administratorEmail = addressOf('resurse-umane');
  const employeeId = await addEmployee(provider, {
    lastName: 'Pop',
    firstName: 'Ana',
    email,
    jobTitle: 'Tipograf',
    workplaceId,
    commuteRoute: 'Pe jos, pe strada Lungă',
  });
  await inviteByEmail(provider, employeeId, email);
  await inviteAdministratorByEmail(provider, 'Elena Dobre', administratorEmail);

  await signIn(page, email);
  // The agreement awaits the employee from the first sign-in, before any member records it.
  await expect(page.getByTestId('home-todo-item')).toHaveCount(1);
  await expect(page.getByTestId('home-sign')).toContainText('Semnează un document');
  await expect(page.getByTestId('home-sign')).toContainText('Un act adițional');

  await api(`/clients/${provider.clientId}/trainings`, provider.token, {
    method: 'POST',
    body: {
      domain: 'ssm',
      phase: 'periodic',
      heldOn: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date()),
      durationMinutes: 90,
      material: 'Instrucțiuni proprii pentru utilizarea ghilotinei de hârtie.',
      trainer: { name: 'Ana Ionescu', jobTitle: 'Inspector SSM' },
      employeeIds: [employeeId],
      signers: { trainer: provider.userId },
    },
  });

  await page.reload();
  await expect(page.getByTestId('home-sign')).toContainText('Semnează 2 documente');
  await expect(page.getByTestId('home-sign')).toContainText('Un act adițional și o instruire');

  await page.getByTestId('home-sign').click();
  const items = page.getByTestId('signing-item');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText('Actul adițional');
  await expect(items.nth(1)).toContainText('Instruire periodică SSM');
  const checks = page.getByTestId('signing-item-check');
  await expect(checks).toHaveCount(2);
  await expect(checks.nth(0)).toBeChecked();
  await expect(checks.nth(1)).toBeChecked();

  if (signing) {
    await page.getByTestId('signing-send').click();
    await typeSigningCode(page, email);
    await expect(page.getByTestId('signing-result-summary')).toHaveAttribute(
      'data-outcome',
      'signed',
      { timeout: 120_000 }
    );
    await expect(page.getByTestId('signing-result-summary')).toContainText('Ai semnat 2 documente');

    await page.getByTestId('signing-home').click();
    await openPlace(page, 'instruiri');
    await expect(page.getByTestId('training-item')).toHaveCount(1);
    await expect(page.getByTestId('training-todo')).toHaveCount(0);
    await page.getByTestId('training-item').click();
    await expect(
      page.getByTestId('training-record-signature').filter({ hasText: /Semnat electronic pe/ })
    ).toHaveCount(1);

    await openPlace(page, 'documente');
    await expect(page.getByTestId('documents-agreement')).toContainText(
      'Așteaptă semnătura angajatorului.'
    );
    const open = page.getByTestId('documents-sheet-ssm');
    await expect(open).toContainText('1 instruire, semnată electronic');
    // The link opens in a tab of its own, so the test reads what it serves.
    await expect(open).toHaveAttribute('href', /\/files\/download\?/);
    await expect(open).toHaveAttribute('target', '_blank');
    const sheet = await page.request.get((await open.getAttribute('href'))!);
    expect(sheet.status()).toBe(200);
    expect(sheet.headers()['content-type']).toBe('application/pdf');
    expect(sheet.headers()['content-disposition']).toMatch(
      /^inline; filename="Fisa-SSM-Pop-Ana\.pdf"/
    );
    expect((await sheet.body()).subarray(0, 5).toString()).toBe('%PDF-');

    await openPlace(page, 'home');
    await expect(page.getByTestId('home-todo')).toContainText('Ai terminat tot');
  } else {
    await page.getByTestId('focus-close').click();
    await openPlace(page, 'documente');
    await expect(page.getByTestId('documents-agreement')).toContainText('De semnat');
  }
  await openPlace(page, 'account');
  await page.getByTestId('sign-out').click();
  await expect(page).toHaveURL(/\/sign-in$/);

  await signIn(page, administratorEmail);
  // The trainer's request, addressed to the specialist, waits whatever the employee did.
  await expect(page.getByTestId('home-client-signatures')).toContainText(
    signing ? 'Așteptăm o semnătură' : 'Așteptăm 2 semnături'
  );
  await page.getByTestId('home-client-signatures').click();
  await expect(page.getByTestId('client-pending-employee')).toContainText('Pop Ana');

  if (!signing) {
    await expect(page.getByTestId('agreements-none')).toBeVisible();
    return;
  }
  const row = page.getByTestId('agreement-row');
  await expect(row).toHaveAttribute('data-awaiting', 'true');
  await expect(row).toContainText('Pop Ana');
  await row.getByTestId('agreement-sign').click();
  await expect(page.getByTestId('signing-item-check')).toHaveCount(1);
  await expect(page.getByTestId('signing-item')).toContainText('Pop Ana');
  await expect(page.getByTestId('signing-page')).toContainText('Tu semnezi ca angajator.');
  await page.getByTestId('signing-send').click();
  await typeSigningCode(page, administratorEmail);
  await expect(page.getByTestId('signing-result-summary')).toHaveAttribute(
    'data-outcome',
    'signed',
    { timeout: 120_000 }
  );

  await page.goto('/angajati/semnaturi');
  await expect(page.getByTestId('agreements-none')).toBeVisible();
  await expect(page.getByTestId('agreements')).toContainText(
    'Un act adițional semnat electronic de ambele părți'
  );
});
