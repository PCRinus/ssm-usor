import { expect, test } from '@playwright/test';

test('login page renders and validates required fields', async ({ page }) => {
  await page.goto('/autentificare');
  await expect(page.getByTestId('login-page')).toBeVisible();
  await expect(page.getByTestId('login-email')).toBeVisible();
  await expect(page.getByTestId('login-password')).toBeVisible();
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('login-email')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('login-password')).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveURL(/\/autentificare$/);
});

test('login tabs from email to password while keeping the reset link beside its label', async ({
  page,
}) => {
  await page.goto('/autentificare');
  const email = page.getByTestId('login-email');
  const password = page.getByTestId('login-password');
  const resetLink = page.getByTestId('login-forgot-password');

  await email.focus();
  await page.keyboard.press('Tab');
  await expect(password).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Arată parola' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(resetLink).toBeFocused();

  const linkBounds = await resetLink.boundingBox();
  const passwordBounds = await password.boundingBox();
  expect(linkBounds).not.toBeNull();
  expect(passwordBounds).not.toBeNull();
  expect(linkBounds!.y).toBeLessThan(passwordBounds!.y);
});

test('direct dashboard navigation redirects signed-out users to login', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/autentificare$/);
  await expect(page.getByTestId('login-page')).toBeVisible();
});

test('login frame does not scroll into clipped backdrop overflow on validation error', async ({
  page,
}) => {
  await page.goto('/autentificare');
  const main = page.getByTestId('login-page');
  await expect(main).toBeVisible();

  await page.getByTestId('login-email').fill('ana.popescu@atelier-nord.ro');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('login-password')).toHaveAttribute('aria-invalid', 'true');
  // Mimics useRevealErrors scrolling an auth error near the bottom of the form into view.
  await page
    .getByTestId('login-submit')
    .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));

  const geometry = await main.evaluate((el) => {
    const backdrop = el.querySelector<HTMLElement>('.auth-backdrop');
    const mainRect = el.getBoundingClientRect();
    const backdropRect = backdrop?.getBoundingClientRect();
    return {
      scrollTop: el.scrollTop,
      scrollLeft: el.scrollLeft,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      backdropTop: backdropRect ? Math.round(backdropRect.top) : null,
      backdropBottom: backdropRect ? Math.round(backdropRect.bottom) : null,
      mainTop: Math.round(mainRect.top),
      mainBottom: Math.round(mainRect.bottom),
    };
  });

  expect(geometry.scrollTop).toBe(0);
  expect(geometry.scrollLeft).toBe(0);
  expect(geometry.scrollHeight).toBe(geometry.clientHeight);
  expect(geometry.scrollWidth).toBe(geometry.clientWidth);
  expect(geometry.backdropTop).toBe(geometry.mainTop);
  expect(geometry.backdropBottom).toBe(geometry.mainBottom);
});
