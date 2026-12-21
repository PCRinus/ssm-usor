import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it } from 'vitest';

import { legalUpdated } from '../components/site/legal';
import pageDates from './pageDates.json' with { type: 'json' };
import { sitemapDates, withLastmod } from './sitemapDates';

const dates = sitemapDates(join(tmpdir(), 'no-such-blog-folder'));

it('takes the saved date of a page and the date a legal page shows', () => {
  expect(dates.get('/')).toBe(pageDates['/'].updated);
  expect(dates.get('/termeni/')).toBe(legalUpdated['/termeni/']);
});

it('leaves a page without a date as the sitemap made it', () => {
  const page = { url: 'https://ssmusor.ro/necunoscuta/' };
  expect(withLastmod(page, dates)).toEqual(page);
  expect(withLastmod({ url: 'https://ssmusor.ro/termeni/' }, dates)).toEqual({
    url: 'https://ssmusor.ro/termeni/',
    lastmod: legalUpdated['/termeni/'],
  });
});
