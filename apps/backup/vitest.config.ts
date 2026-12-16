import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    fsModuleCachePath: 'node_modules/.vitest-cache',
    name: '@ssm-usor/backup',
  },
});
