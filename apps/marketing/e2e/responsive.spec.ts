import { expect, test } from '@playwright/test';

test('feature descriptions sit below the icon and heading on small tablets', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 900 });
  await page.goto('/functionalitati/legislatie/');
  await page.evaluate(() => document.fonts.ready);

  const items = page.locator('.band li');
  await expect(items.first()).toBeVisible();
  for (const item of await items.all()) {
    const headingBottom = await item
      .locator('h3')
      .evaluate((el) => el.getBoundingClientRect().bottom);
    const copyTop = await item.locator('p').evaluate((el) => el.getBoundingClientRect().top);
    expect(copyTop).toBeGreaterThanOrEqual(headingBottom);
  }
});

for (const menu of ['features', 'tools']) {
  test(`the last ${menu} link is reachable by keyboard in landscape`, async ({ page }) => {
    await page.setViewportSize({ width: 915, height: 412 });
    await page.goto('/');
    const trigger = page.locator(`[data-nav-trigger="${menu}"]`);
    const panel = page.locator(`[data-nav-panel="${menu}"]`);
    await trigger.press('Enter');
    await expect(panel).toBeVisible();
    const links = panel.getByRole('link');
    for (const link of await links.all()) {
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
    }
    await expect(links.last()).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(links.first()).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 932, height: 430 });
    await expect(links.last()).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(panel).toBeHidden();
    await trigger.press('Enter');
    await expect(links.first()).toBeInViewport({ ratio: 1 });
  });
}

test.describe('first visit in landscape', () => {
  test.use({ hasTouch: true });

  for (const [width, height, answer] of [
    [915, 412, 'no'],
    [932, 430, 'yes'],
  ] as const) {
    test(`menus and cookie choices are tappable at ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.route('https://e.ssmusor.ro/**', (route) => route.abort());
      await page.goto('/?analytics=on');
      const card = page.locator('[data-cookie-card]');
      await expect(card).toBeVisible();

      for (const menu of ['features', 'tools']) {
        const trigger = page.locator(`[data-nav-trigger="${menu}"]`);
        const panel = page.locator(`[data-nav-panel="${menu}"]`);
        const last = panel.getByRole('link').last();
        await trigger.tap();
        await last.tap({ trial: true });
        await trigger.tap();
        await expect(panel).toBeHidden();

        await trigger.press('Enter');
        await last.focus();
        await page.keyboard.press('Tab');
        await expect(panel).toBeHidden();
      }

      await card.locator(`[value="${answer}"]`).tap();
      await expect(card).toBeHidden();
    });
  }
});

for (const [path, selector] of [
  ['/', '.ctas'],
  ['/calculator-risc-incdpm/', '.card-actions, .bottom-actions'],
  ['/indicatoare-de-securitate/', '.bottom-actions'],
]) {
  test(`phone buttons and their labels fit on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);

    const buttons = page.locator(selector).getByRole('link');
    await expect(buttons.first()).toBeVisible();
    for (const button of await buttons.all()) {
      const overflow = await button.evaluate((link) =>
        Math.max(
          link.scrollWidth - link.clientWidth,
          link.getBoundingClientRect().right - link.parentElement!.getBoundingClientRect().right
        )
      );
      expect(overflow).toBeLessThanOrEqual(1);
    }
  });
}

test('the selected blog topic is visible without scrolling the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/blog/noutati/');
  await expect(page.locator('.topics [aria-current]')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
