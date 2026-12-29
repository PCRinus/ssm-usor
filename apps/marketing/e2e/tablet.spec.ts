import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce', viewport: { width: 768, height: 1024 } });

test('the hero keeps the action and product in view across tablet widths', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const action = page.locator('.hero .primary');
  const measure = async (width: number) => {
    await page.setViewportSize({ width, height: 768 });
    // Chromium can report the previous viewport's vw-based sizes until the next paint.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    );
    const size = await page
      .getByRole('heading', { level: 1 })
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    const top = await action.evaluate((el) => el.getBoundingClientRect().top);
    return { size, top };
  };
  for (const width of [760, 1080]) {
    const before = await measure(width);
    const after = await measure(width + 1);
    expect(Math.abs(after.size - before.size)).toBeLessThan(1);
    expect(Math.abs(after.top - before.top)).toBeLessThan(10);
  }
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(action).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.hero .stage')).toBeInViewport({ ratio: 0.95 });
});

test('all three plans stay alongside the recommendation on portrait tablets', async ({ page }) => {
  await page.goto('/preturi/');
  const plans = page.locator('[data-plan-cards]');
  const cards = plans.locator('[data-plan]');
  await expect(cards).toHaveCount(3);
  const tops = await cards.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
  expect(new Set(tops).size).toBe(1);
  const slider = plans.getByRole('slider');
  await slider.press('End');
  await expect(plans.locator('[data-plan="enterprise"] .badge')).toBeVisible();
  await slider.press('ArrowLeft');
  await expect(plans.locator('[data-plan="profesional"] .badge')).toBeVisible();
  await plans.getByRole('button', { name: 'Lunar' }).click();
  await expect(plans.locator('[data-plan="profesional"] [data-yearly]')).toBeEmpty();
});

test('the calculator keeps the live total beside its inputs on portrait tablets', async ({
  page,
}) => {
  await page.goto('/preturi/calculator/');
  const total = page.locator('[data-total]');
  await expect(total).toBeInViewport({ ratio: 1 });
  const initial = await total.innerText();
  await page.getByRole('button', { name: 'Lunar' }).click();
  await expect(total).not.toHaveText(initial);
  await page.getByRole('slider').press('End');
  await expect(total).toHaveText('Ofertă personalizată');
  await expect(total).toBeInViewport({ ratio: 1 });
});
