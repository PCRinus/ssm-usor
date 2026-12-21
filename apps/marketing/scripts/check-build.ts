import console from 'node:console';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { builtSitemap, datedPages, readPageDates } from './lib/builtSite';
import { metaDescriptionProblem } from './lib/metaDescriptions';
import { pageDateProblems } from './lib/pageDates';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const pages = globSync('**/*.html', { cwd: dist });
const descriptions = pages.flatMap((page) => {
  const problem = metaDescriptionProblem(readFileSync(join(dist, page), 'utf8'));
  return problem ? [`${page} ${problem}`] : [];
});
const sitemap = builtSitemap(dist);
const dates = pageDateProblems(readPageDates(), datedPages(dist));
const undated = sitemap.filter(({ lastmod }) => !lastmod).map(({ path }) => path);

if (!pages.length || !sitemap.length) {
  console.error('The marketing build has no pages or no sitemap to check.');
  process.exitCode = 1;
}
if (descriptions.length) {
  console.error(`The built marketing pages have invalid descriptions:\n${descriptions.join('\n')}`);
  process.exitCode = 1;
}
if (dates.length) {
  console.error(
    `The sitemap dates in src/lib/pageDates.json are out of step with the pages:\n${dates.join('\n')}\n` +
      'Run "pnpm --filter @ssm-usor/marketing update:page-dates" and commit the file.'
  );
  process.exitCode = 1;
} else if (undated.length) {
  console.error(`The sitemap gives no date for:\n${undated.join('\n')}`);
  process.exitCode = 1;
}
if (!process.exitCode) {
  console.log(`Checked the meta descriptions and the sitemap dates (${pages.length} pages).`);
}
