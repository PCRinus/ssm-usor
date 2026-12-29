import { gunzipSync } from 'node:zlib';

import { type BrowserContext, expect, type Locator, type Page, test } from '@playwright/test';

type Sent = { event: string; properties: Record<string, unknown> };

// PostHog's stand-in for an identity when it may store nothing.
const NO_IDENTITY = '$posthog_cookieless';

// PostHog gathers a heatmap for five seconds, then holds it with the other events for three.
const ALL_SENT = 10_000;

function decode(body: Buffer): Sent[] {
  const text = (body[0] === 0x1f ? gunzipSync(body) : body).toString();
  const parsed = JSON.parse(text) as Sent | Sent[] | { batch: Sent[] };
  if ('batch' in parsed) return parsed.batch;
  return Array.isArray(parsed) ? parsed : [parsed];
}

async function listen(context: BrowserContext, analytics: 'on' | 'off' = 'on') {
  const sent: Sent[] = [];
  await context.addInitScript((value) => {
    Object.defineProperty(navigator, 'webdriver', { value: false });
    Object.defineProperty(navigator, 'userAgentData', { value: undefined });
    if (location.hostname) localStorage.setItem('ssmusor-analytics', value);
  }, analytics);
  await context.route('https://e.ssmusor.ro/**', async (route) => {
    const body = route.request().postDataBuffer();
    if (body) sent.push(...decode(body));
    await route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { status: 1 },
    });
  });
  return sent;
}

const card = (page: Page) => page.getByRole('region', { name: 'Ne lași să folosim cookie-uri?' });
const yes = (page: Page) => card(page).getByRole('button', { name: 'Da, accept' });
const no = (page: Page) => card(page).getByRole('button', { name: 'Nu, mulțumesc' });
const reopen = (page: Page) =>
  page.getByRole('contentinfo').getByRole('button', { name: 'Cookie-uri' });

async function stored(page: Page) {
  const browser = await page.evaluate(() => [
    ...Object.keys(localStorage),
    ...Object.keys(sessionStorage),
  ]);
  const cookies = await page.context().cookies();
  return [
    ...browser.filter((key) => key !== 'ssmusor-analytics'),
    ...cookies.map((cookie) => `cookie ${cookie.name} ${cookie.domain}`),
  ].sort();
}

const ANSWER = 'cookie ssmusor-cookies site.localhost';

async function visit(page: Page, sent: Sent[]) {
  await page.mouse.move(300, 300);
  await page.mouse.move(420, 360, { steps: 4 });
  await page.waitForTimeout(700);
  await page.mouse.click(20, 500);
  await page.locator('details summary').first().click();
  await page.waitForTimeout(ALL_SENT);
  expect(sent.map(({ event }) => event)).toContain('faq_opened');
}

const pageviews = (sent: Sent[]) => sent.filter(({ event }) => event === '$pageview');
const heatmaps = (sent: Sent[]) => sent.filter(({ properties }) => '$heatmap_data' in properties);

function expectAnonymous(sent: Sent[]) {
  expect(heatmaps(sent)).toEqual([]);
  expect(new Set(sent.map(({ properties }) => properties.distinct_id))).toEqual(
    new Set([NO_IDENTITY])
  );
}

test('before an answer nothing is stored and visits are counted without an identity', async ({
  page,
  context,
}) => {
  const sent = await listen(context);
  await page.goto('/');
  await expect(card(page)).toBeVisible();
  await expect(card(page).getByRole('button', { name: 'Închide' })).toBeHidden();
  await expect.poll(() => pageviews(sent)).toHaveLength(1);
  expect(await stored(page)).toEqual([]);

  await visit(page, sent);
  expectAnonymous(sent);
  expect(await stored(page)).toEqual([]);
});

test('a no is remembered, and the visit goes on without an identity', async ({ page, context }) => {
  const sent = await listen(context);
  await page.goto('/');
  await no(page).click();
  await expect(card(page)).toBeHidden();
  await expect.poll(() => stored(page)).toEqual([ANSWER]);

  await page.goto('/preturi/');
  await expect.poll(() => pageviews(sent)).toHaveLength(2);
  await visit(page, sent);
  expectAnonymous(sent);
  await expect(card(page)).toBeHidden();
  expect(await stored(page)).toEqual([ANSWER]);
});

test('a yes gives the visitor one identity across pages, and heatmaps', async ({
  page,
  context,
}) => {
  const sent = await listen(context);
  await page.goto('/');
  await expect.poll(() => pageviews(sent)).toHaveLength(1);
  await yes(page).click();
  await expect(card(page)).toBeHidden();
  await expect.poll(() => sent.some(({ event }) => event === '$opt_in')).toBe(true);
  await visit(page, sent);
  expect(heatmaps(sent).length).toBeGreaterThan(0);
  expect(sent.filter(({ properties }) => !properties.$geoip_disable)).toEqual([]);
  // The names of what is kept are the site's own, and the only cookie is the answer.
  const kept = await stored(page);
  expect(kept).toContain('ph_ssmusor-site');
  expect(kept.filter((key) => !/^(ph_)?ssmusor-site/.test(key))).toEqual([ANSWER]);

  const first = sent.find(({ event }) => event === '$opt_in')!.properties.distinct_id;
  expect(first).not.toBe(NO_IDENTITY);
  sent.length = 0;
  const later = await context.newPage();
  await later.goto('/confidentialitate/');
  await expect.poll(() => pageviews(sent)).toHaveLength(1);
  expect(pageviews(sent)[0]!.properties.distinct_id).toBe(first);
  expect(sent.some(({ event }) => event === '$opt_in')).toBe(false);
  await expect(card(later)).toBeHidden();
});

test('once the answer has expired, what was kept is erased and the card asks again', async ({
  page,
  context,
}) => {
  const sent = await listen(context);
  await page.goto('/');
  await yes(page).click();
  await expect.poll(() => stored(page)).toContain('ph_ssmusor-site');

  await context.clearCookies();
  sent.length = 0;
  await page.reload();
  await expect.poll(() => pageviews(sent)).toHaveLength(1);
  await expect(card(page)).toBeVisible();
  expect(await stored(page)).toEqual([]);
  expectAnonymous(sent);
});

test('the answer can be changed from the footer, and a no erases what was kept', async ({
  page,
  context,
}) => {
  const sent = await listen(context);
  await page.goto('/');
  await yes(page).click();
  await expect.poll(() => stored(page)).toContain('ph_ssmusor-site');

  await reopen(page).click();
  await expect(yes(page)).toHaveAttribute('aria-pressed', 'true');
  await card(page).getByRole('button', { name: 'Închide' }).click();
  await expect(card(page)).toBeHidden();
  await expect(reopen(page)).toBeFocused();
  expect(await stored(page)).toContain('ph_ssmusor-site');

  await reopen(page).click();
  await no(page).click();
  await expect.poll(() => stored(page)).toEqual([ANSWER]);
  // What was collected before the no may still be on its way.
  await page.waitForTimeout(ALL_SENT);
  sent.length = 0;
  await visit(page, sent);
  expectAnonymous(sent);
  expect(await stored(page)).toEqual([ANSWER]);

  await page.reload();
  await expect.poll(() => pageviews(sent)).toHaveLength(1);
  expect(await stored(page)).toEqual([ANSWER]);
  await reopen(page).click();
  await expect(no(page)).toHaveAttribute('aria-pressed', 'true');
});

test('a no in one tab holds in the others too', async ({ page, context }) => {
  const sent = await listen(context);
  await page.goto('/');
  await yes(page).click();
  await expect.poll(() => stored(page)).toContain('ph_ssmusor-site');
  const other = await context.newPage();
  await other.goto('/preturi/');
  await expect.poll(() => pageviews(sent)).toHaveLength(2);

  await reopen(page).click();
  await no(page).click();
  await expect.poll(() => stored(page)).toEqual([ANSWER]);
  await page.waitForTimeout(ALL_SENT);
  sent.length = 0;
  await visit(other, sent);
  expectAnonymous(sent);
  expect(await stored(other)).toEqual([ANSWER]);
  await reopen(other).click();
  await expect(no(other)).toHaveAttribute('aria-pressed', 'true');
});

test('a no in a tab that had not answered ends the yes of another', async ({ page, context }) => {
  const sent = await listen(context);
  const other = await context.newPage();
  await other.goto('/preturi/');
  await expect(card(other)).toBeVisible();
  await page.goto('/');
  await yes(page).click();
  await expect.poll(() => stored(page)).toContain('ph_ssmusor-site');

  await no(other).click();
  await expect.poll(() => stored(page)).toEqual([ANSWER]);
  await page.waitForTimeout(ALL_SENT);
  sent.length = 0;
  await visit(page, sent);
  expectAnonymous(sent);
  expect(await stored(page)).toEqual([ANSWER]);
});

test('on a phone the card waits for the first scroll', async ({ page, context }) => {
  const sent = await listen(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect.poll(() => pageviews(sent)).toHaveLength(1);
  await page.waitForTimeout(1000);
  await expect(card(page)).toBeHidden();
  await page.mouse.wheel(0, 300);
  await expect(card(page)).toBeVisible();
});

async function expectReachable(control: Locator) {
  await expect(control).toBeInViewport({ ratio: 1 });
  expect(
    await control.evaluate((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
    })
  ).toBe(true);
}

const waitlistSizes = [
  [320, 460],
  [320, 480],
  [320, 621],
  [320, 640],
  [320, 667],
  [360, 800],
  [390, 844],
  [480, 320],
  [568, 320],
  [590, 390],
  [640, 280],
  [640, 300],
  [667, 331],
  [667, 375],
  [844, 390],
  [1024, 768],
] as const;

for (const [width, height] of waitlistSizes) {
  for (const path of ['/', '/functionalitati/import-ai/']) {
    test(`the waitlist and cookie choices are reachable together on ${path} at ${width}×${height}`, async ({
      page,
      context,
    }) => {
      const sent = await listen(context);
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      await expect.poll(() => pageviews(sent)).toHaveLength(1);
      await page.locator('main a[href="#cont"]').first().click();
      await expect(page).toHaveURL(/#cont$/);
      await expect(card(page)).toBeVisible();

      const header = await page.getByRole('banner').boundingBox();
      const prompt = await card(page).boundingBox();
      const form = page.locator('#cont');
      for (const control of [
        form.getByRole('textbox', { name: 'Adresa ta de email' }),
        form.getByRole('button', { name: 'Anunță-mă' }),
      ]) {
        await expectReachable(control);
        const box = await control.boundingBox();
        expect(box!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
        expect(box!.y + box!.height).toBeLessThanOrEqual(prompt!.y);
      }
      await expectReachable(no(page));
      await expectReachable(yes(page));
      expect(await stored(page)).toEqual([]);
    });
  }
}

for (const [width, height] of [
  [320, 640],
  [568, 320],
  [667, 375],
  [844, 390],
] as const) {
  test(`reopening cookies keeps the close button clear of both answers at ${width}×${height}`, async ({
    page,
    context,
  }) => {
    await listen(context);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.mouse.wheel(0, 300);
    await no(page).click();
    await expect.poll(() => stored(page)).toEqual([ANSWER]);
    await reopen(page).click();
    await expect(no(page)).toHaveAttribute('aria-pressed', 'true');
    const close = card(page).getByRole('button', { name: 'Închide' });
    await expectReachable(close);
    const corner = await close.boundingBox();
    for (const choice of [yes(page), no(page)]) {
      await expectReachable(choice);
      const box = await choice.boundingBox();
      expect(box!.x + box!.width <= corner!.x || box!.y >= corner!.y + corner!.height).toBe(true);
    }
    await close.click();
    await expect(reopen(page)).toBeFocused();
    await expect.poll(() => stored(page)).toEqual([ANSWER]);
  });
}

test('a browser kept out of the numbers is neither asked nor counted', async ({
  page,
  context,
}) => {
  const sent = await listen(context, 'off');
  await page.goto('/');
  await page.waitForTimeout(3000);
  await expect(card(page)).toBeHidden();
  await reopen(page).click();
  await yes(page).click();
  await expect.poll(() => stored(page)).toEqual([ANSWER]);
  await page.locator('details summary').first().click();
  await page.waitForTimeout(ALL_SENT);
  expect(sent).toEqual([]);
});
