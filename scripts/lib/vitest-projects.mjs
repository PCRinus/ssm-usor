import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULT_INCLUDE = ['**/*.{test,spec}.{ts,tsx}'];
export const DEFAULT_EXCLUDE = [
  '**/node_modules/**',
  '**/.git/**',
  '**/dist/**',
  '**/.astro/**',
  '**/.wrangler/**',
  'e2e/**',
];

// A non-isolated Vitest worker reuses the module graph and environment across test files. Files
// that mock modules, stub globals or env vars, change timers or system time, or mutate
// process.env / globalThis run in an isolated project so those mutations cannot leak across files.
export function needsIsolation(source, extraPatterns = []) {
  return (
    /\bvi\.(?:(?:do)?(?:[mM]ock|[uU]nmock)(?:\s*<[^>]*>)?|stubEnv|stubGlobal|useFakeTimers|setSystemTime|(?:reset|isolate)Modules)\s*\(/.test(
      source
    ) ||
    /['"](?:@\/test\/api-mock|\.{1,2}\/(?:[^'"]*\/)?api-mock)['"]/.test(source) ||
    /(?:\b(?:globalThis|global)\.[A-Za-z0-9_$]+|\bprocess\.env(?:\.[A-Za-z0-9_$]+|\[[^\]]+\]))\s*=(?!=)|delete\s+(?:process\.env|globalThis|global)\b/.test(
      source
    ) ||
    extraPatterns.some((pattern) => pattern.test(source))
  );
}

export function splitIsolatedProjects({
  name,
  cwd,
  include = DEFAULT_INCLUDE,
  exclude = [],
  extraPatterns = [],
  test = {},
}) {
  const baseExclude = [...new Set([...DEFAULT_EXCLUDE, ...exclude])];
  const isolated = globSync(include, { cwd, exclude: baseExclude }).filter((file) =>
    needsIsolation(readFileSync(join(cwd, file), 'utf8'), extraPatterns)
  );
  return [
    {
      extends: true,
      test: {
        ...test,
        name,
        include,
        exclude: [...baseExclude, ...isolated],
        isolate: false,
      },
    },
    ...(isolated.length > 0
      ? [
          {
            extends: true,
            test: {
              ...test,
              name: `${name} (isolated)`,
              include: isolated,
              exclude: baseExclude,
            },
          },
        ]
      : []),
  ];
}
