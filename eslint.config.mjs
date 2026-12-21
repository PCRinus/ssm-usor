import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import astro from 'eslint-plugin-astro';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const scriptFiles = ['**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}'];
const reactFiles = [
  'apps/app/**/*.{js,jsx,ts,tsx}',
  'apps/portal/**/*.{js,jsx,ts,tsx}',
  'apps/admin/src/**/*.{js,jsx,ts,tsx}',
  'packages/ui/**/*.{js,jsx,ts,tsx}',
  'packages/spa-runtime/**/*.{js,jsx,ts,tsx}',
  'packages/evacuation-plan/**/*.{js,jsx,ts,tsx}',
];

const orderedImports = {
  plugins: {
    'simple-import-sort': simpleImportSort,
  },
  rules: {
    'simple-import-sort/exports': 'error',
    'simple-import-sort/imports': 'error',
  },
};

export default defineConfig([
  globalIgnores([
    '**/.astro/**',
    '**/.cache/**',
    '**/.turbo/**',
    '**/.wrangler/**',
    '.claude/worktrees/**',
    '**/dist/**',
    '**/dist-e2e/**',
    'apps/app/src/api/generated/**',
    'apps/portal/src/api/generated/**',
    // The provider's originals, specs, and scratch previews; git ignores them too.
    'packages/document-engine/originals/**',
    'apps/app/src/routeTree.gen.ts',
    'apps/portal/src/routeTree.gen.ts',
    'apps/admin/src/routeTree.gen.ts',
    'apps/portal/src/locales/**',
    '**/node_modules/**',
    '**/playwright-report/**',
    '**/playwright-report-flows/**',
    '**/test-results/**',
    '**/test-results-flows/**',
  ]),
  {
    files: scriptFiles,
    extends: [js.configs.recommended, tseslint.configs.recommended],
    ...orderedImports,
  },
  ...astro.configs.recommended,
  {
    files: ['**/*.astro'],
    ...orderedImports,
    rules: {
      ...orderedImports.rules,
      'astro/jsx-a11y/alt-text': ['error', { img: ['Image', 'Picture'] }],
    },
  },
  {
    files: reactFiles,
    extends: [reactHooks.configs.flat['recommended-latest'], reactRefresh.configs.vite],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    files: ['packages/ui/**/*.{jsx,tsx}'],
    rules: {
      'react-refresh/only-export-components': [
        'error',
        { allowConstantExport: true, allowExportNames: ['buttonVariants', 'badgeVariants'] },
      ],
    },
  },
  {
    // Route components stay unexported so the router plugin can split them into lazy
    // chunks; the plugin adds its own Fast Refresh boundary to every route file.
    files: [
      'apps/app/src/routes/**/*.tsx',
      'apps/portal/src/routes/**/*.tsx',
      'apps/admin/src/routes/**/*.tsx',
    ],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    files: ['apps/api/src/modules/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../*/handlers', '../*/*-handlers', '../*/routes', '../*/*-routes'],
              message:
                "Another module's HTTP files are its own; import what it shares from a named domain file of it.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      '**/*.config.{js,mjs,cjs,ts,mts,cts}',
      'eslint.config.mjs',
      'scripts/**/*.mjs',
      'apps/*/scripts/**/*.mjs',
    ],
    languageOptions: {
      globals: globals.node,
    },
  },
]);
