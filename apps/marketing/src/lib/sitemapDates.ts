import { legalUpdated } from '../components/site/legal';
import { blogLastmods } from './blog/sitemap';
import pageDates from './pageDates.json' with { type: 'json' };

export function sitemapDates(blogDirectory: string): Map<string, string> {
  return new Map([
    ...Object.entries(pageDates).map(([path, { updated }]) => [path, updated] as const),
    ...Object.entries(legalUpdated),
    ...blogLastmods(blogDirectory),
  ]);
}

export function withLastmod<Item extends { url: string; lastmod?: string }>(
  item: Item,
  dates: Map<string, string>
): Item {
  const lastmod = dates.get(new URL(item.url).pathname);
  return lastmod ? { ...item, lastmod } : item;
}
