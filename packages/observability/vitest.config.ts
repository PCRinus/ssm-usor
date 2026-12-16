import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    fsModuleCachePath: 'node_modules/.vitest-cache',
    name: '@ssm-usor/observability',
  },
});
