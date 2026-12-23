import { expect, type Page, test } from '@playwright/test';

import {
  addEmployee,
  addressOf,
  api,
  chooseInAccountMenu,
  cleanUp,
  createProvider,
  inviteByEmail,
  isDesktop,
  lastSignInCode,
  openPlace,
  refuseAnalytics,
} from './support';

test.afterAll(cleanUp);

async function expectNothingOffScreen(page: Page) {
  await expect(page.getByTestId('page-loading')).toHaveCount(0);
  // A table too wide for the page scrolls in its own container, not in the document.
  const tooWide = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('[data-slot="table-container"]')]
      .filter((element) => element.scrollWidth > element.clientWidth)
      .map((element) => element.tagName)
  );
  expect(tooWide, `${page.url()} scrolls sideways`).toEqual([]);
}

test('an administrator who also works there uses the portal with a mouse and a keyboard', async ({
  page,
}) => {
  test.setTimeout(120_000);
  expect(isDesktop(page)).toBe(true);
  const email = addressOf('birou');
  const worker = { lastName: 'Mihăilescu-Constantinescu', firstName: 'Andrei-Cristian', email };
  const own = await createProvider('Prevenție Vest E2E', 'Brutăria Veche E2E S.R.L.');
  const other = await createProvider('Prevenție Nord E2E', 'Mobilă Bună E2E S.A.');
  const employeeId = await addEmployee(own, { ...worker, jobTitle: 'Brutar' });
  const otherEmployeeId = await addEmployee(other, { ...worker, jobTitle: 'Paznic' });
  await api(`/clients/${own.clientId}/trainings`, own.token, {
    method: 'POST',
    body: {
      domain: 'ssm',
      phase: 'periodic',
      heldOn: '2026-07-02',
      durationMinutes: 90,
      material: 'Instrucțiuni proprii pentru cuptoare.',
      trainer: { name: 'Ana Ionescu', jobTitle: 'Inspector SSM' },
      employeeIds: [employeeId],
    },
  });
  await api(`/clients/${own.clientId}/participant-invitations`, own.token, {
    method: 'POST',
    body: { employeeId, channel: 'email', address: email },
  });
  await inviteByEmail(other, otherEmployeeId, email);

  await page.goto('/sign-in');
  await page.getByTestId('sign-in-address').fill(email);
  await page.keyboard.press('Enter');
  await expect.poll(() => lastSignInCode(email).catch(() => null)).not.toBeNull();
  await page.getByTestId('sign-in-code').fill(await lastSignInCode(email));
  await page.keyboard.press('Enter');
  await page.getByTestId('participation-option').filter({ hasText: 'Brutăria' }).click();
  await page.getByTestId('privacy-notice-accept').click();
  await refuseAnalytics(page);
  await expect(page.getByTestId('portal-home')).toBeVisible();
  await expect(page.getByTestId('menu')).toBeHidden();
  await expectNothingOffScreen(page);

  for (const [place, path, content] of [
    ['documente', /\/documente$/, 'documents-page'],
    ['angajati', /\/angajati$/, 'employees-table'],
    ['instruiri', /\/instruiri$/, 'training-table'],
  ] as const) {
    await openPlace(page, place);
    await expect(page).toHaveURL(path);
    await expect(page.getByTestId(`place-${place}`)).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId(content)).toBeVisible();
    await expectNothingOffScreen(page);
  }

  await page
    .getByRole('row')
    .filter({ hasText: '2 iulie 2026' })
    .click({ position: { x: 700, y: 20 } });
  await expect(page).toHaveURL(/\/instruiri\/[0-9a-f-]+$/);
  await page.goBack();
  await openPlace(page, 'angajati');
  await page
    .getByTestId('employee-row')
    .first()
    .click({ position: { x: 700, y: 20 } });
  await expect(page.getByTestId('employee-page')).toBeVisible();
  await page.getByTestId('employee-training').first().click();
  await expect(page).toHaveURL(/\/angajati\/[0-9a-f-]+\/instruiri\/[0-9a-f-]+$/);

  await page.getByTestId('theme').click();
  await page.getByTestId('theme-dark').click();
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);

  await page.getByTestId('account-menu').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('account-menu-switch')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('account-menu-switch')).toHaveCount(0);
  await expect(page.getByTestId('account-menu')).toBeFocused();

  await chooseInAccountMenu(page, 'switch');
  await page.getByTestId('participation-option').filter({ hasText: 'Mobilă' }).click();
  await page.getByTestId('privacy-notice-accept').click();
  await expect(page.getByTestId('portal-home')).toContainText('Mobilă Bună E2E S.A.');
  await expect(page.getByTestId('place-angajati')).toHaveCount(0);

  await openPlace(page, 'account');
  await expect(page.getByTestId('account-page')).toBeVisible();
  await chooseInAccountMenu(page, 'sign-out');
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto('/documente');
  await expect(page).toHaveURL(/\/sign-in/);
});
