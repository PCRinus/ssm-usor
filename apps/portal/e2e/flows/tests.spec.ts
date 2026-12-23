import { expect, type Page, test } from '@playwright/test';

import {
  addEmployee,
  addressOf,
  answerKey,
  api,
  cleanUp,
  createProvider,
  inviteByEmail,
  isDesktop,
  openPlace,
  signIn,
} from './support';

// The test sheet is drawn up at the pass with the PDF converter, the signer container and the
// signing authority, and only then requested from the trainee: without GOTENBERG_URL, SIGNER_URL
// and the SIGNING_* values exported (docs/local-development.md#signing-locally) the flow stops at
// what the pages show of it.
const sheets = Boolean(
  process.env.GOTENBERG_URL && process.env.SIGNER_URL && process.env.SIGNING_CA_KEY
);

test.afterAll(cleanUp);

async function answer(page: Page, key: Map<string, string[]>, position: number) {
  await expect(page.getByTestId('focus-step')).toHaveText(`${position} din 10`);
  const question = (await page.getByTestId('test-question').textContent())!.trim();
  const correct = key.get(question);
  expect(correct, `the bank holds "${question}"`).toBeDefined();
  await expect(page.getByTestId(position === 10 ? 'test-submit' : 'test-next')).toBeDisabled();
  for (const text of correct!) {
    await page
      .getByTestId('test-option')
      .filter({ has: page.getByText(text, { exact: true }) })
      .click();
  }
  await page.getByTestId(position === 10 ? 'test-submit' : 'test-next').click();
}

test('an employee with an awaiting hiring test reads the study card, answers ten questions, passes and finds the test sheet to sign', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const provider = await createProvider('Prevenție Teste E2E', 'Atelier Teste E2E S.R.L.');
  const email = addressOf('testat');
  const employeeId = await addEmployee(provider, {
    lastName: 'Pop',
    firstName: 'Ana',
    email,
    jobTitle: 'Tâmplar',
  });
  await inviteByEmail(provider, employeeId, email);
  await api(`/clients/${provider.clientId}/trainings`, provider.token, {
    method: 'POST',
    body: {
      domain: 'ssm',
      phase: 'introductory_general',
      heldOn: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date()),
      durationMinutes: 240,
      material: 'Conform MISSMIG Art. 1 – 328',
      trainer: { name: 'Ana Ionescu', jobTitle: 'Inspector SSM' },
      verifier: { name: 'Ana Ionescu', jobTitle: 'Inspector SSM' },
      employeeIds: [employeeId],
    },
  });
  const key = await answerKey(provider.organizationId, 'ssm', 'hiring');

  await signIn(page, email);
  const awaiting = page.getByTestId('home-test');
  await expect(awaiting).toHaveCount(1);
  await expect(awaiting).toContainText('Susține testul la angajare SSM');
  await awaiting.click();

  await expect(page).toHaveURL(/\/instruiri\/test\/ssm\/hiring$/);
  await expect(page.getByTestId('menu')).toHaveCount(0);
  await expect(page.getByTestId('places')).toHaveCount(0);
  await expect(page.getByRole('banner')).toContainText('Testul la angajare SSM');
  await expect(page.getByTestId('study-card-explanation').first()).toBeVisible();
  await expect(page.getByTestId('test-material-missing')).toContainText(
    'Materialul de instruire nu este emis încă'
  );
  await expect(page.getByTestId('test-start')).toHaveText('Începe testul');
  await page.getByTestId('test-start').click();

  for (let position = 1; position <= 5; position += 1) await answer(page, key, position);
  await expect(page.getByTestId('focus-step')).toHaveText('6 din 10');

  await page.reload();
  await expect(page.getByTestId('test-start')).toHaveText('Continuă testul');
  await page.getByTestId('test-start').click();
  for (let position = 6; position <= 10; position += 1) await answer(page, key, position);

  const result = page.getByTestId('test-result');
  await expect(result).toHaveAttribute('data-passed', 'true');
  await expect(result.getByRole('heading', { level: 1 })).toHaveText('Ai promovat testul');
  await expect(page.getByTestId('test-score')).toHaveText('10 din 10 răspunsuri corecte.');
  if (sheets) {
    await expect(page.getByTestId('test-result-sheet')).toHaveAttribute(
      'href',
      /\/files\/download\?/
    );
    await expect(page.getByTestId('test-result-sign')).toHaveAttribute(
      'href',
      /^\/semneaza\?test=/
    );
  }

  await page.getByTestId('test-result-later').click();
  await openPlace(page, 'instruiri');
  const row = page.getByTestId('training-item').filter({ hasText: 'test' });
  await expect(row).toHaveCount(1);
  if (isDesktop(page)) {
    await expect(row.getByRole('cell')).toContainText([
      /\d{4}$/,
      'Testul la angajare',
      'SSM',
      '',
      sheets ? 'De semnat' : 'Promovat',
    ]);
  } else {
    await expect(row).toContainText(
      sheets ? 'Fișa de test la angajare SSM' : 'Testul la angajare SSM'
    );
    await expect(row).toContainText(sheets ? 'De semnat' : 'promovat');
  }

  await openPlace(page, 'home');
  await expect(page.getByTestId('home-todo')).toBeVisible();
  await expect(page.getByTestId('home-test')).toHaveCount(0);
  if (!sheets) return;

  await expect(page.getByTestId('home-sign')).toContainText('o fișă de test');

  await openPlace(page, 'documente');
  const sheet = page.getByTestId('documents-test-sheet');
  await expect(sheet).toContainText('De semnat');
  await expect(sheet).toHaveAttribute('href', /\/files\/download\?/);

  await openPlace(page, 'home');
  await page.getByTestId('home-sign').click();
  await expect(
    page.getByTestId('signing-item').filter({ hasText: 'Fișa de test la angajare SSM' })
  ).toHaveCount(1);
});
