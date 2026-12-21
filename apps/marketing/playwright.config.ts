import { defineConfig } from '@playwright/test';

// What the site stores and sends for each answer to the cookie card, against a production build
// with a made-up PostHog token. The tests answer the requests to PostHog themselves.
//
//   pnpm --filter @ssm-usor/marketing test:e2e

const PORT = 4177;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    // A name with a dot, so a cookie meant for the subdomains too would show as one.
    baseURL: `http://site.localhost:${PORT}`,
    browserName: 'chromium',
    locale: 'ro-RO',
    // PostHog and the cookie library both ignore a browser that says it is driven by a script;
    // the tests also take away its other two signs.
    userAgent:
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 800 },
    // What a closing page sends goes past the tests' handler, so the address leads nowhere.
    launchOptions: { args: ['--host-resolver-rules=MAP e.ssmusor.ro ~NOTFOUND'] },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    // Astro sends its preview to the background when an agent runs it; with this flag it stays.
    command: `pnpm exec astro build --outDir dist-e2e && pnpm exec astro preview --outDir dist-e2e --port ${PORT} --ignore-lock`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: { PUBLIC_POSTHOG_PROJECT_TOKEN: 'phc_browser_tests' },
  },
});
