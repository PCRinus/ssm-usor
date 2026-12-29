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

  for (const width of [390, 768, 820, 900, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    );
    const overflow = await row
      .getByRole('cell')
      .evaluateAll((cells) => cells.some((cell) => cell.scrollWidth > cell.clientWidth));
    expect(overflow, `at ${width}px`).toBe(false);
  }

  const edges = await comparison.evaluate((region) => {
    region.scrollLeft = region.scrollWidth;
    const left = region.getBoundingClientRect().left + region.clientLeft;
    return { left, right: left + region.clientWidth };
  });
  const label = await row.getByRole('rowheader').boundingBox();
  const last = await row.getByRole('cell').last().boundingBox();
  expect(label!.x).toBeGreaterThanOrEqual(edges.left);
  expect(last!.x).toBeGreaterThanOrEqual(label!.x + label!.width);
  expect(last!.x + last!.width).toBeLessThanOrEqual(edges.right);
});
