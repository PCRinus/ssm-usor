import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { legalUpdated } from '../../src/components/site/legal';
import { blogPath } from '../../src/lib/blog/routes';
import { type PageDates, pageFingerprint, sitemapPages } from './pageDates';

export const pageDatesFile = fileURLToPath(
  new URL('../../src/lib/pageDates.json', import.meta.url)
);

export const readPageDates = () => JSON.parse(readFileSync(pageDatesFile, 'utf8')) as PageDates;

export const builtSitemap = (dist: string) =>
  globSync('sitemap-[0-9]*.xml', { cwd: dist }).flatMap((file) =>
    sitemapPages(readFileSync(join(dist, file), 'utf8'))
  );

/** The pages in `pageDates.json`: blog and legal pages carry a date of their own. */
export function datedPages(dist: string): Map<string, string> {
  return new Map(
    builtSitemap(dist)
      .filter(({ path }) => !path.startsWith(blogPath) && !(path in legalUpdated))
      .map(({ path }) => [
        path,
        pageFingerprint(readFileSync(join(dist, path, 'index.html'), 'utf8')),
      ])
  );
}
