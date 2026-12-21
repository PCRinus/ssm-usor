import { globSync, readFileSync } from 'node:fs';

import { defineConfig } from 'vitest/config';

const include = ['src/**/*.test.{ts,tsx}'];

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
    // Drawing whole posters and the editor takes over 5 seconds on a CI runner shared by the parallel
    // runs of a stack.
    testTimeout: 15_000,
    projects: [
      {
        extends: true,
        test: { name: '@ssm-usor/evacuation-plan', include, exclude: isolated, isolate: false },
      },
      ...(isolated.length > 0
        ? [
            {
              extends: true,
              test: { name: '@ssm-usor/evacuation-plan (isolated)', include: isolated },
            },
          ]
        : []),
    ],
  },
});
