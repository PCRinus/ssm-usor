import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const include = ['src/**/*.test.{ts,tsx}'];

// Without isolation a worker evaluates each module once and keeps one jsdom window for all the
// files it runs, which halves the run. Two kinds of file run isolated instead:
// - A `vi.mock` cannot replace a module an earlier file already loaded.
// - jsdom drives animation frames and focus fixup from one `setInterval` it starts on demand and
//   never restarts. If a fake clock is active when it starts, the loop dies with the fake clock,
//   and no later file in that window gets an animation frame.
const fakesSetInterval = (source: string) =>
  [...source.matchAll(/useFakeTimers\(([^)]*)\)/g)].some(
    ([, options = '']) => !options.includes('toFake') || options.includes('setInterval')
  );

const isolated = globSync(include, { cwd: import.meta.dirname }).filter((file) => {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  return /\bvi\.(do)?[mM]ock\(/.test(source) || fakesSetInterval(source);
});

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
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    environmentOptions: { jsdom: { url: 'http://localhost:5173/' } },
    // A test that mounts the whole app takes about 3 seconds on CI, close to the default 5.
    testTimeout: 15_000,
    projects: [
      {
        extends: true,
        test: { name: '@ssm-usor/app', include, exclude: isolated, isolate: false },
      },
      {
        extends: true,
        test: { name: '@ssm-usor/app (isolated)', include: isolated },
      },
    ],
  },
});
