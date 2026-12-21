import { configDefaults, defineConfig } from 'vitest/config';

import { splitIsolatedProjects } from '../../scripts/lib/vitest-projects.mjs';

export default defineConfig({
  test: {
    // Turbo starts every package's run at once; a cache shared at the root is cleared by one run
    // while another writes to it (ENOTEMPTY) whenever the lockfile changes.
    fsModuleCachePath: 'node_modules/.vitest-cache',
    // Drawing whole posters and the editor takes over 5 seconds on a CI runner shared by the parallel
    // runs of a stack.
    testTimeout: 15_000,
    projects: splitIsolatedProjects({
      name: '@ssm-usor/evacuation-plan',
      cwd: import.meta.dirname,
      exclude: [...configDefaults.exclude],
    }),
  },
});
