import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { satteri } from '@astrojs/markdown-satteri';
import sitemap from '@astrojs/sitemap';
import { defineConfig, fontProviders } from 'astro/config';

import { drawingsPlugin } from './src/lib/blog/drawings.ts';
import { postLastmods, withPostLastmod } from './src/lib/blog/sitemap.ts';

function commitSha() {
  const configuredSha = process.env.GIT_COMMIT_SHA?.trim();
  if (configuredSha) return configuredSha;

  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'local';
  }
}

const postDates = postLastmods(fileURLToPath(new URL('./src/content/blog', import.meta.url)));

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || 'https://ssmusor.ro',
  output: 'static',
  build: { inlineStylesheets: 'always' },
  markdown: { processor: satteri({ mdastPlugins: [drawingsPlugin] }) },
  // Pages reached only from an emailed link stay out of the sitemap.
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/abonare/'),
      serialize: (item) => withPostLastmod(item, postDates),
    }),
  ],
  // Fetched from Google at build time and served from our own domain: no render-blocking
  // third-party stylesheet, and visitors' addresses no longer reach Google. Astro's own fallback
  // metrics come from the first file Google lists, the Latin Extended subset, which sized the
  // fallback 25% too wide; flux.css declares fallbacks measured on the Latin files instead.
  fonts: [
    {
      provider: fontProviders.google(),
      name: 'Inter',
      cssVariable: '--font-inter',
      weights: ['400 700'],
      styles: ['normal'],
      subsets: ['latin', 'latin-ext'],
      fallbacks: ['Inter Fallback', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      optimizedFallbacks: false,
    },
    {
      provider: fontProviders.google(),
      name: 'Inter Tight',
      cssVariable: '--font-inter-tight',
      weights: ['600 700'],
      styles: ['normal'],
      subsets: ['latin', 'latin-ext'],
      fallbacks: ['Inter Tight Fallback', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      optimizedFallbacks: false,
    },
    // latin-ext carries ș and ț with the comma below.
    {
      provider: fontProviders.google(),
      name: 'Bad Script',
      cssVariable: '--font-bad-script',
      weights: ['400'],
      styles: ['normal'],
      subsets: ['latin', 'latin-ext'],
      fallbacks: ['Bradley Hand', 'Segoe Script', 'cursive'],
      optimizedFallbacks: false,
    },
  ],
  vite: {
    define: {
      'import.meta.env.PUBLIC_COMMIT_SHA': JSON.stringify(commitSha()),
      'import.meta.env.PUBLIC_RELEASE_TAG': JSON.stringify(process.env.RELEASE_TAG?.trim() ?? ''),
    },
  },
});
