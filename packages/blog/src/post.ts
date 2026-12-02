import { format, resolveConfig } from 'prettier';
import { stringify } from 'yaml';

import type { BacklogEntry } from './backlog';
import type { Draft } from './checks';

export function postMarkdown(entry: BacklogEntry, draft: Draft, published: string) {
  const frontMatter = {
    title: draft.title,
    description: draft.description,
    topic: entry.topic,
    published,
    sources: entry.sources.map((source) => ({
      act: source.act,
      portalId: source.portalId,
      articles: source.articles,
    })),
  };
  // Plain scalars where YAML allows them, so the date stays a date for Astro's collection.
  const yaml = stringify(frontMatter, { lineWidth: 0 });
  return `---\n${yaml}---\n\n${draft.body.trim()}\n`;
}

// lint runs Prettier over the whole repository, so the post is written in its layout or the pull
// request fails CI.
export async function formatPost(markdown: string, path: string) {
  const config = (await resolveConfig(path)) ?? {};
  return format(markdown, { ...config, plugins: [], filepath: path, parser: 'markdown' });
}
