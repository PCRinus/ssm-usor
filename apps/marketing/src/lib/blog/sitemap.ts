import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse } from 'yaml';

import { blogPath, postPath, topicPath } from './routes';
import type { Topic } from './topics';

const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---/;

function day(value: unknown): string | undefined {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return undefined;
}

// The sitemap integration runs outside Astro's content layer, so the files are read directly.
export function blogLastmods(directory: string): Map<string, string> {
  const dates = new Map<string, string>();
  if (!existsSync(directory)) return dates;

  for (const file of readdirSync(directory)) {
    if (!file.endsWith('.md')) continue;
    const match = frontMatter.exec(readFileSync(join(directory, file), 'utf8'));
    if (!match) continue;
    const data = parse(match[1]) as {
      topic?: Topic;
      published?: unknown;
      updated?: unknown;
    } | null;
    const published = day(data?.published);
    const lastmod = day(data?.updated) ?? published;
    if (lastmod) dates.set(postPath(file.slice(0, -'.md'.length)), lastmod);

    // A list shows only titles and ledes, so a post's update leaves it as it was.
    if (!published) continue;
    for (const list of [blogPath, ...(data?.topic ? [topicPath(data.topic)] : [])]) {
      if (published > (dates.get(list) ?? '')) dates.set(list, published);
    }
  }
  return dates;
}
