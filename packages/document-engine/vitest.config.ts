import { globSync, readFileSync } from 'node:fs';

import { defineConfig } from 'vitest/config';

const include = ['src/**/*.test.ts', 'tools/**/*.test.ts'];

const needsIsolation = (source: string) =>
  /\bvi\.(?:(?:do)?[mM]ock|stubEnv|stubGlobal|useFakeTimers|(?:reset|isolate)Modules)\(/.test(
    source
  ) ||
  /(?:\b(?:globalThis|global)\.[A-Za-z0-9_$]+|\bprocess\.env(?:\.[A-Za-z0-9_$]+|\[[^\]]+\]))\s*=(?!=)|delete\s+(?:process\.env|globalThis|global)\b/.test(
    source
  );

const isolated = globSync(include, { cwd: import.meta.dirname }).filter((file) =>
  needsIsolation(readFileSync(new URL(file, import.meta.url), 'utf8'))
);

export default defineConfig({
  test: {
    // Turbo starts every package's run at once; a cache shared at the root is cleared by one run
    // while another writes to it (ENOTEMPTY) whenever the lockfile changes.
    fsModuleCachePath: 'node_modules/.vitest-cache',
    // Most tests here render whole Word files, which take several seconds on a CI runner shared
    // by the parallel runs of a stack.
    testTimeout: 30_000,
    projects: [
      {
        extends: true,
        test: { name: '@ssm-usor/document-engine', include, exclude: isolated, isolate: false },
      },
      ...(isolated.length > 0
        ? [
            {
              extends: true,
              test: { name: '@ssm-usor/document-engine (isolated)', include: isolated },
            },
          ]
        : []),
    ],
  },
});
