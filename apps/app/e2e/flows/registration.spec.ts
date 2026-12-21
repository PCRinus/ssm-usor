import { expect, test } from '@playwright/test';

import {
  addressOf,
  answerAnalytics,
  cleanUp,
  emailedLink,
  password,
  signInThroughForm,
  signOut,
} from './support';

test.afterAll(cleanUp);

test('the password meter keeps the registration layout steady', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/inregistrare');

  const submit = page.getByTestId('register-submit');
  const top = await submit.evaluate((element) => element.getBoundingClientRect().top);
  await page.getByTestId('register-password').fill('Password123');
  await expect(page.getByTestId('register-password-strength-label')).toHaveText('Slabă');
  expect(await submit.evaluate((element) => element.getBoundingClientRect().top)).toBe(top);

  await page.getByTestId('register-password').fill('');
  await expect(page.getByTestId('register-password-strength-label')).toHaveText('Necompletată');
  expect(await submit.evaluate((element) => element.getBoundingClientRect().top)).toBe(top);
});

test('a person registers, confirms their address, and sets up their organization', async ({
  page,
}) => {
  const email = addressOf('founder');

  await page.goto('/inregistrare');
  await page.getByTestId('register-email').fill(email);
  await expect(page.getByTestId('register-password-strength')).toContainText('Necompletată');
  await expect(page.getByRole('progressbar', { name: 'Puterea parolei' })).toHaveAttribute(
    'aria-valuenow',
    '0'
  );
  await page.getByTestId('register-password').fill('Password123');
  await expect(page.getByTestId('register-password-strength-label')).toHaveText('Slabă');
  await expect(page.getByTestId('register-password-strength')).toContainText(
    'Parola respectă cerințele minime.'
  );
  await page.getByTestId('register-password').fill('Briza7!Cais41?Altitudine');
  await expect(page.getByTestId('register-password-strength-label')).toHaveText('Puternică');
  await page.getByTestId('register-password').fill(password);
  await page.getByTestId('register-submit').click();
  await expect(page.getByTestId('register-sent')).toContainText(email);

  await signInThroughForm(page, email);
  await expect(page.getByTestId('login-auth-error')).toBeVisible();

  // Supabase handed the confirmation to the API's Send Email hook. Opening the link does
  // not confirm; pressing the button does, and signs the person in.
  const link = await emailedLink(email, 'signup-confirmation');
  expect(new URL(link).pathname).toBe('/confirmare-email');
  await page.goto(link);
  await page.reload();
  await page.getByTestId('confirm-submit').click();
  await expect(page).toHaveURL(/\/configurare$/);

  await page.goto('/clienti');
  await expect(page).toHaveURL(/\/configurare$/);

  await page.getByTestId('onboarding-full-name').fill('Felicia Fondatoare');
  await page.getByTestId('onboarding-cui').fill('RO1590082');
  await page.getByTestId('onboarding-organization').fill('Prevent SSM E2E SRL');
  await page.getByTestId('onboarding-submit').click();
  await expect(page.getByTestId('onboarding-terms-error')).toBeVisible();
  await page.getByTestId('onboarding-dpa').click();
  await page.getByTestId('onboarding-terms').click();
  await page.getByTestId('onboarding-submit').click();

  await expect(page).toHaveURL(/\/configurare\/cine-semneaza$/);
  await expect(page.getByTestId('onboarding-representative-name')).toHaveValue(
    'Felicia Fondatoare'
  );
  await page.getByTestId('onboarding-representative-role').fill('Administrator');
  await page.getByTestId('onboarding-professional-title').fill('Inspector SSM');
  await page.getByTestId('onboarding-continue').click();

  await expect(page).toHaveURL(/\/configurare\/contract$/);
  await page.reload();
  await expect(page).toHaveURL(/\/configurare\/contract$/);
  await page.getByTestId('onboarding-iban').fill('RO92 BTRL RONC RT05 8193 0101');
  await expect(page.getByTestId('onboarding-bank')).toHaveValue('Banca Transilvania');
  await page.getByTestId('onboarding-later').click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await answerAnalytics(page);
  await page.getByTestId('setup-guide').getByTestId('setup-guide-close').click();
  await expect(page.getByTestId('account-name')).toHaveText('Felicia Fondatoare');
  await expect(page.getByTestId('account-organization')).toHaveText('Prevent SSM E2E SRL');

  await page.getByTestId('nav-organization').click();
  await expect(page.getByTestId('invite-open')).toBeVisible();
  await expect(page.getByTestId('member-row')).toContainText('Admin');

  await page.goto('/organizatie/date-firma');
  await expect(page.getByTestId('company-cui')).toHaveValue('1590082');
  await expect(page.getByTestId('company-legalRepresentativeName')).toHaveValue(
    'Felicia Fondatoare'
  );
  await expect(page.getByTestId('company-legalRepresentativeRole')).toHaveValue('Administrator');
  await expect(page.getByTestId('company-iban')).toHaveValue('');

  await signOut(page);
  await page.goto(link);
  await page.getByTestId('confirm-submit').click();
  await expect(page.getByTestId('confirm-email-invalid')).toBeVisible();
});
