import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import type { Article, HelpTopicTarget } from './articles';

function decodeAttribute(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal: string) => String.fromCodePoint(Number(decimal)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function idsInHtml(html: string): Set<string> {
  return new Set(
    [...html.matchAll(/\sid="([^"]*)"/g)].map((match) => decodeAttribute(match[1] ?? ''))
  );
}

export function missingAnchors(
  topics: Record<string, Pick<HelpTopicTarget, 'path' | 'anchor'>>,
  readPage: (path: string) => string | undefined
): string[] {
  const problems: string[] = [];
  for (const [id, { path, anchor }] of Object.entries(topics)) {
    const html = readPage(path);
    if (html === undefined) problems.push(`Topic "${id}": the built site has no page at ${path}.`);
    else if (!idsInHtml(html).has(anchor)) {
      problems.push(`Topic "${id}": the page ${path} has no heading with the id "${anchor}".`);
    }
  }
  return problems;
}

/** The links from one built page to another, to a heading or to a file, that lead nowhere. */
export function brokenLinks(
  pages: Map<string, string>,
  fileExists: (path: string) => boolean
): string[] {
  const ids = new Map([...pages].map(([path, html]) => [path, idsInHtml(html)]));
  const problems: string[] = [];
  for (const [page, html] of pages) {
    const links = new Set(
      [...html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)].map((match) => match[1])
    );
    for (const link of links) {
      const url = new URL(decodeAttribute(link ?? ''), `https://help.invalid${page}`);
      if (url.host !== 'help.invalid') continue;
      const path = decodeURIComponent(url.pathname);
      const anchor = decodeURIComponent(url.hash.slice(1));
      const target = ids.get(path);
      if (!target) {
        if (!fileExists(path)) {
          problems.push(`${page} links to ${path}, which is not a page or a file.`);
        }
      } else if (anchor && !target.has(anchor)) {
        problems.push(`${page} links to ${path}#${anchor}, which has no such heading.`);
      }
    }
  }
  return problems;
}

// Pagefind writes its index and fragments gzipped.
export function readBuiltText(file: string): string {
  const bytes = readFileSync(file);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return gunzipSync(bytes).toString('utf8');
  return bytes.toString('utf8');
}

export function builtTextFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...builtTextFiles(full));
    else if (/\.(html|js|json|pf_fragment|pf_index|pf_meta)$/.test(entry.name)) files.push(full);
  }
  return files;
}

export function leakedMetadata(
  articles: Article[],
  files: { name: string; text: string }[]
): string[] {
  const values = articles.flatMap((article) => [
    ...article.topics.map((topic) => ({ article: article.file, value: topic.id })),
    ...article.sources.map((source) => ({ article: article.file, value: source })),
  ]);
  const problems: string[] = [];
  for (const { article, value } of values) {
    for (const file of files) {
      if (file.text.includes(value)) {
        problems.push(`${file.name} shows "${value}" from the front matter of ${article}.`);
      }
    }
  }
  return problems;
}
