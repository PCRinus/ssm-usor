import { expect, test } from '@playwright/test';

import {
  cleanUp,
  createAccount,
  createOrganization,
  emailedLink,
  password,
  signInThroughForm,
  signOut,
} from './support';

test.afterAll(cleanUp);

// Each account owns an organization: without one it would land on onboarding, not in the app.

const newPassword = 'Alta-parola-e2e-2';

test('the forgot-password form emails a recovery link, which sets a new password that then replaces the old one', async ({
  page,
}) => {
  const account = await createAccount('forgetful', 'Flavia Uitucă');
  await createOrganization('Parole forgetful E2E', account.id);

  await page.goto('/autentificare');
  await page.getByTestId('login-forgot-password').click();
  await page.getByTestId('forgot-email').fill(account.email);
  await page.getByTestId('forgot-submit').click();
  await expect(page.getByTestId('forgot-password-sent')).toBeVisible();

  // Sent through the Send Email hook. Opening it must not use the token up.
  const link = await emailedLink(account.email, 'password-reset');
  expect(new URL(link).pathname).toBe('/resetare-parola');
  await page.goto(link);
  await page.reload();

  await page.getByTestId('reset-password').fill('prea-slaba');
  await page.getByTestId('reset-submit').click();
  await expect(page.getByTestId('reset-password-error')).toContainText('literă mare');

  await page.getByTestId('reset-password').fill(newPassword);
  await page.getByTestId('reset-submit').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText('Parola a fost schimbată.')).toBeVisible();
  // Changed from the settings, the notice goes out as well.
  expect(await emailedLink(account.email, 'password-changed')).toMatch(/\/parola-uitata$/);
  await signOut(page);

  await page.goto(link);
  await page.getByTestId('reset-password').fill(newPassword);
  await page.getByTestId('reset-submit').click();
  await expect(page.getByTestId('reset-password-invalid')).toBeVisible();

  await signInThroughForm(page, account.email);
  await expect(page.getByTestId('login-auth-error')).toBeVisible();
  await signInThroughForm(page, account.email, newPassword);
  await expect(page).toHaveURL(/\/dashboard$/);

  // The owner of the account is told, in case it was not them, with the way to a reset.
  expect(await emailedLink(account.email, 'password-changed')).toMatch(/\/parola-uitata$/);
});

test('the settings change the password after checking the current one', async ({ page }) => {
  const account = await createAccount('careful', 'Corina Atentă');
  await createOrganization('Parole careful E2E', account.id);

  await signInThroughForm(page, account.email);
  await page.getByTestId('account-menu').click();
  await page.getByTestId('account-settings').click();
  await page.getByRole('link', { name: 'Securitate' }).click();

  await page.getByTestId('current-password').fill('Nu-e-parola-mea-1');
  await page.getByTestId('new-password').fill(newPassword);
  await page.getByTestId('change-password-save').click();
  await expect(page.getByTestId('current-password-error')).toBeVisible();

  await page.getByTestId('current-password').fill(password);
  await page.getByTestId('change-password-save').click();
  await expect(page.getByText('Parola a fost schimbată.')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings-window')).toHaveCount(0);
  await signOut(page);
  await signInThroughForm(page, account.email, newPassword);
  await expect(page).toHaveURL(/\/dashboard$/);
});
