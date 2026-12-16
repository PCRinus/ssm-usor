import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Parallel Turbo runs can clear a shared cache while another package writes to it (ENOTEMPTY).
    fsModuleCachePath: 'node_modules/.vitest-cache',
    name: '@ssm-usor/backup',
  },
});
