import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

import { splitIsolatedProjects } from '../../scripts/lib/vitest-projects.mjs';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    // Turbo starts every package's run at once; a cache shared at the root is cleared by one run
    // while another writes to it (ENOTEMPTY) whenever the lockfile changes.
    fsModuleCachePath: 'node_modules/.vitest-cache',
    projects: [
      ...splitIsolatedProjects({
        name: '@ssm-usor/admin',
        cwd: import.meta.dirname,
        include: ['src/**/*.{test,spec}.{ts,tsx}'],
        exclude: [...configDefaults.exclude],
        test: {
          environment: 'jsdom',
          setupFiles: ['./src/test/setup.ts'],
          environmentOptions: { jsdom: { url: 'http://localhost:5176/' } },
        },
      }),
      {
        extends: true,
        test: {
          name: '@ssm-usor/admin-worker',
          include: ['worker/**/*.{test,spec}.{ts,tsx}'],
          environment: 'node',
        },
      },
    ],
  },
});
