import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse } from 'yaml';

import { postPath } from './routes';

const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---/;

function day(value: unknown): string | undefined {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return undefined;
}

// The sitemap integration runs outside Astro's content layer, so the files are read directly.
export function postLastmods(directory: string): Map<string, string> {
  const dates = new Map<string, string>();
  if (!existsSync(directory)) return dates;

  for (const file of readdirSync(directory)) {
    if (!file.endsWith('.md')) continue;
    const match = frontMatter.exec(readFileSync(join(directory, file), 'utf8'));
    if (!match) continue;
    const data = parse(match[1]) as { published?: unknown; updated?: unknown } | null;
    const lastmod = day(data?.updated) ?? day(data?.published);
    if (lastmod) dates.set(postPath(file.slice(0, -'.md'.length)), lastmod);
  }
  return dates;
}

export function withPostLastmod<Item extends { url: string; lastmod?: string }>(
  item: Item,
  dates: Map<string, string>
): Item {
  const lastmod = dates.get(new URL(item.url).pathname);
  return lastmod ? { ...item, lastmod } : item;
}
