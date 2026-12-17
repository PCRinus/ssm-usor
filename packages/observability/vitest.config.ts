import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    fsModuleCachePath: 'node_modules/.vitest-cache',
    // Inlined so that a test can load the SDK afresh, as a page does.
    server: { deps: { inline: ['posthog-js'] } },
    name: '@ssm-usor/observability',
  },
});
