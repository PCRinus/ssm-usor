import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const appInclude = ['src/**/*.test.{ts,tsx}'];

const needsIsolation = (source: string) =>
  /\bvi\.(?:(?:do)?[mM]ock|stubEnv|stubGlobal|useFakeTimers|(?:reset|isolate)Modules)\(/.test(
    source
  ) ||
  /(?:\b(?:globalThis|global)\.[A-Za-z0-9_$]+|\bprocess\.env(?:\.[A-Za-z0-9_$]+|\[[^\]]+\]))\s*=(?!=)|delete\s+(?:process\.env|globalThis|global)\b/.test(
    source
  );

const appIsolated = globSync(appInclude, { cwd: import.meta.dirname }).filter((file) =>
  needsIsolation(readFileSync(new URL(file, import.meta.url), 'utf8'))
);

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
      {
        extends: true,
        test: {
          name: '@ssm-usor/admin',
          include: appInclude,
          exclude: appIsolated,
          isolate: false,
          environment: 'jsdom',
          setupFiles: ['./src/test/setup.ts'],
          environmentOptions: { jsdom: { url: 'http://localhost:5176/' } },
        },
      },
      ...(appIsolated.length > 0
        ? [
            {
              extends: true,
              test: {
                name: '@ssm-usor/admin (isolated)',
                include: appIsolated,
                environment: 'jsdom',
                setupFiles: ['./src/test/setup.ts'],
                environmentOptions: { jsdom: { url: 'http://localhost:5176/' } },
              },
            },
          ]
        : []),
      {
        extends: true,
        test: {
          name: '@ssm-usor/admin-worker',
          include: ['worker/**/*.test.ts'],
          environment: 'node',
        },
      },
    ],
  },
});
