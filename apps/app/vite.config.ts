import { fileURLToPath } from 'node:url';

import posthogRollupPlugin from '@posthog/rollup-plugin';
import { commitSha, versionFile } from '@ssm-usor/spa-runtime/vite';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const commit = commitSha();

const posthogApiKey = process.env.POSTHOG_SOURCEMAPS_UPLOAD_KEY;
const posthogProjectId = process.env.POSTHOG_PROJECT_ID;

export default defineConfig({
  build: {
    sourcemap: posthogApiKey && posthogProjectId ? 'hidden' : false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              tags: ['$initial'],
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-tanstack',
              tags: ['$initial'],
              test: /[\\/]node_modules[\\/]@tanstack[\\/]/,
              priority: 25,
            },
            {
              name: 'vendor-auth',
              tags: ['$initial'],
              test: /[\\/]node_modules[\\/]@supabase[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-zod',
              tags: ['$initial'],
              test: /[\\/]node_modules[\\/]zod[\\/]/,
              priority: 15,
            },
            {
              name: 'vendor',
              tags: ['$initial'],
              test: /[\\/]node_modules[\\/]/,
              priority: 10,
            },
            {
              name: 'app-routes',
              tags: ['$initial'],
              test: /[\\/](?:src[\\/](?:routes|features|components|api|lib)|packages)[\\/]/,
              priority: 5,
            },
          ],
        },
      },
    },
  },
  define: {
    'import.meta.env.VITE_COMMIT_SHA': JSON.stringify(commit),
    'import.meta.env.VITE_RELEASE_TAG': JSON.stringify(process.env.RELEASE_TAG?.trim() ?? ''),
  },
  plugins: [
    // The router plugin must run before React so file routes are generated first.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    tailwindcss(),
    react({ compiler: true }),
    versionFile(commit),
    ...(posthogApiKey && posthogProjectId
      ? [
          posthogRollupPlugin({
            personalApiKey: posthogApiKey,
            projectId: posthogProjectId,
            host: 'https://eu.posthog.com',
            sourcemaps: { deleteAfterUpload: true },
          }),
        ]
      : []),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
