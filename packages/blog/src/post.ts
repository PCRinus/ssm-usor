import { format, resolveConfig } from 'prettier';
import { isScalar, parseDocument, stringify } from 'yaml';

import type { BacklogEntry } from './backlog';
import type { Draft } from './checks';

export type PostImage = { src: string; alt: string; credit: string; sourceUrl: string };

// The repository's guard allows images only under an app's public/ or src/assets/.
export const postAssetsPath = 'apps/marketing/src/assets/blog/posts';
export const fromPost = (file: string) => `../../assets/blog/posts/${file}`;
export const photoFile = (slug: string, ext: string) => `${slug}.${ext}`;

export function postMarkdown(
  entry: BacklogEntry,
  draft: Draft,
  published: string,
  image?: PostImage
) {
  const frontMatter = {
    title: draft.title,
    description: draft.description,
    lede: draft.lede,
    topics: entry.topics,
    published,
    sources: entry.sources.map((source) => ({
      act: source.act,
      portalId: source.portalId,
      articles: source.articles,
    })),
    ...(image ? { image } : {}),
  };
  // Plain scalars where YAML allows them, so the date stays a date for Astro's collection.
  const yaml = stringify(frontMatter, { lineWidth: 0 });
  return `---\n${yaml}---\n\n${draft.body.trim()}\n`;
}

const frontMatterPattern = /^---\n([\s\S]*?\n)?---\n/;

export function readFrontMatter(post: string): Record<string, unknown> {
  const match = frontMatterPattern.exec(post.replace(/\r\n/g, '\n'));
  if (!match) throw new Error('The post has no front matter.');
  const value: unknown = parseDocument(match[1] ?? '').toJS();
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

// Edited in place, so the order, the comments and the plain dates of a post written by hand stay.
export function withImage(post: string, image: PostImage) {
  const text = post.replace(/\r\n/g, '\n');
  const match = frontMatterPattern.exec(text);
  if (!match) throw new Error('The post has no front matter.');
  const document = parseDocument(match[1] ?? '');
  document.set('image', document.createNode(image));
  const yaml = document.toString({ lineWidth: 0 });
  return `---\n${yaml}---\n${text.slice(match[0].length)}`;
}

// Only the lede's own characters are replaced, so a backdated date, the sources and the image stay
// byte for byte as they were written.
export function withLede(post: string, lede: string) {
  const text = post.replace(/\r\n/g, '\n');
  const match = frontMatterPattern.exec(text);
  if (!match) throw new Error('The post has no front matter.');
  const yaml = match[1] ?? '';
  const quoted = `'${lede.replace(/'/g, "''")}'`;
  const node = parseDocument(yaml).get('lede', true);
  if (isScalar(node) && node.value === lede) return text;
  if (!isScalar(node) || !node.range)
    return `---\n${yaml}lede: ${quoted}\n---\n${text.slice(match[0].length)}`;
  const [start, valueEnd] = node.range;
  // A block scalar's (>- or |) range ends after its line break, which the next key still needs.
  let end = valueEnd;
  while (end > start && yaml[end - 1] === '\n') end--;
  const updated = `${yaml.slice(0, start)}${quoted}${yaml.slice(end)}`;
  return `---\n${updated}---\n${text.slice(match[0].length)}`;
}

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!isoDatePattern.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// Replaces only the published scalar's characters so the rest of the front matter stays byte for
// byte as written.
export function withPublished(post: string, published: string) {
  if (!isIsoDate(published)) throw new Error(`${published} is not an ISO date like 2026-12-09.`);
  const text = post.replace(/\r\n/g, '\n');
  const match = frontMatterPattern.exec(text);
  if (!match) throw new Error('The post has no front matter.');
  const yaml = match[1] ?? '';
  const node = parseDocument(yaml).get('published', true);
  if (isScalar(node) && String(node.value) === published) return post;
  if (!isScalar(node) || !node.range) {
    return `---\n${yaml}published: ${published}\n---\n${text.slice(match[0].length)}`;
  }
  const [start, valueEnd] = node.range;
  let end = valueEnd;
  while (end > start && yaml[end - 1] === '\n') end--;
  const updated = `${yaml.slice(0, start)}${published}${yaml.slice(end)}`;
  return `---\n${updated}---\n${text.slice(match[0].length)}`;
}

export function withBody(post: string, body: string) {
  const text = post.replace(/\r\n/g, '\n');
  const match = frontMatterPattern.exec(text);
  if (!match) throw new Error('The post has no front matter.');
  return `${match[0]}\n${body.trim()}\n`;
}

export function bodyOf(post: string) {
  const text = post.replace(/\r\n/g, '\n');
  const match = frontMatterPattern.exec(text);
  if (!match) throw new Error('The post has no front matter.');
  return text.slice(match[0].length).trim();
}

// lint runs Prettier over the whole repository, so the post is written in its layout or the pull
// request fails CI.
export async function formatPost(markdown: string, path: string) {
  const config = (await resolveConfig(path)) ?? {};
  return format(markdown, { ...config, plugins: [], filepath: path, parser: 'markdown' });
}
