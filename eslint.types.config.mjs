import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

// The rules that need type information, apart from eslint.config.mjs because every project holds
// about 3 GB: `pnpm lint:types` gives each its own process.
export default defineConfig([
  globalIgnores(['**/generated/**']),
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    // The other rules that inline comments turn off are not defined here.
    linterOptions: { noInlineConfig: true },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
]);
