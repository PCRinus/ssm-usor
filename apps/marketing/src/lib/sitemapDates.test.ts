import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

import { legalUpdated } from '../components/site/legal';
import pageDates from './pageDates.json' with { type: 'json' };
import { sitemapDates, withLastmod } from './sitemapDates';

const dates = sitemapDates(fileURLToPath(new URL('../content/blog', import.meta.url)));

it('joins the saved dates, the dates legal pages show and the dates of the blog', () => {
  expect(dates.get('/')).toBe(pageDates['/'].updated);
  expect(dates.get('/termeni/')).toBe(legalUpdated['/termeni/']);
  expect(dates.get('/blog/')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

it('leaves a page without a date as the sitemap made it', () => {
  const page = { url: 'https://ssmusor.ro/necunoscuta/' };
  expect(withLastmod(page, dates)).toEqual(page);
  expect(withLastmod({ url: 'https://ssmusor.ro/termeni/' }, dates)).toEqual({
    url: 'https://ssmusor.ro/termeni/',
    lastmod: legalUpdated['/termeni/'],
  });
});
