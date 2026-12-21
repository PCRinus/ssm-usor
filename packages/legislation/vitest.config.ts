import { configDefaults, defineConfig } from 'vitest/config';

import { splitIsolatedProjects } from '../../scripts/lib/vitest-projects.mjs';

export default defineConfig({
  test: {
    // Turbo starts every package's run at once; a cache shared at the root is cleared by one run
    // while another writes to it (ENOTEMPTY) whenever the lockfile changes.
    fsModuleCachePath: 'node_modules/.vitest-cache',
    projects: splitIsolatedProjects({
      name: '@ssm-usor/legislation-check',
      cwd: import.meta.dirname,
      exclude: [...configDefaults.exclude],
    }),
  },
});
