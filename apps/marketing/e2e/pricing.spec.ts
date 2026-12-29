import { expect, test } from '@playwright/test';

test('extra rates fit each plan and the sticky labels leave a whole plan visible', async ({
  page,
}) => {
  await page.goto('/preturi/');
  await page.evaluate(() => document.fonts.ready);
  const comparison = page.locator('#compara').getByRole('region', { name: 'Compară planurile' });
  const row = comparison.getByRole('row', { name: /Extra, peste ce include planul/ });
  const rate = '0,10 € / SMS, 1,50 € / 100 de credite AI';
  await expect(row.getByRole('cell')).toHaveText([rate, rate, 'În ofertă']);

  for (const width of [320, 390, 768, 820, 900]) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await row
      .getByRole('cell')
      .evaluateAll((cells) => cells.some((cell) => cell.scrollWidth > cell.clientWidth));
    expect(overflow, `at ${width}px`).toBe(false);
  }

  await page.setViewportSize({ width: 320, height: 800 });
  await comparison.evaluate((region) => {
    region.scrollLeft = region.scrollWidth;
  });
  const label = await row.getByRole('rowheader').boundingBox();
  const last = await row.getByRole('cell').last().boundingBox();
  expect(label!.x).toBeGreaterThanOrEqual(0);
  expect(last!.x).toBeGreaterThanOrEqual(label!.x + label!.width);
  expect(last!.x + last!.width).toBeLessThanOrEqual(320);
});
