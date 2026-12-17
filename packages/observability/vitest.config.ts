import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    fsModuleCachePath: 'node_modules/.vitest-cache',
    // Inlined so that a test can load the SDK afresh, as a page does.
    server: { deps: { inline: ['posthog-js'] } },
    // The first test to load the inlined SDK also waits for its transform, which took more than
    // the default five seconds on a busy CI runner.
    testTimeout: 30_000,
    name: '@ssm-usor/observability',
  },
});
