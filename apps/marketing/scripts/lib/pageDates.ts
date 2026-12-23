import { createHash } from 'node:crypto';

import { metaContents } from './metaDescriptions';

export type PageDates = Record<string, { updated: string; content: string }>;

interface SitemapPage {
  path: string;
  lastmod?: string;
}

// The waitlist form becomes a mail link in a build without a Turnstile key, and links lead to each
// environment's own hosts: neither may tell one build of the same page from another.
const waitlist =
  /<form\b[^>]*\bclass="waitlist\b[\s\S]*?<\/form>|<p\b[^>]*\bclass="waitlist-fallback\b[\s\S]*?<\/p>/g;
// Publishing a post must not fail the build of every page that lists it, and a publish does not
// refresh these dates.
const blogGuides = /<section\b[^>]*\bclass="blog-guides\b[\s\S]*?<\/section>/g;
const ownHosts = /https?:\/\/(?:(?:[\w-]+\.)*ssmusor\.ro|(?:localhost|127\.0\.0\.1)(?::\d+)?)/g;

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * The title, the description and the main content with its links. The structured data stays out: it
 * repeats the page, except for the plans on every feature page, where a reworded plan would date
 * them all.
 */
export function pageFingerprint(html: string): string {
  const page = html.replace(ownHosts, '');
  const main = (/<main\b[^>]*>([\s\S]*)<\/main>/.exec(page)?.[1] ?? '')
    .replace(waitlist, '')
    .replace(blogGuides, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');
  const matches = (source: string, pattern: RegExp) =>
    [...source.matchAll(pattern)].map((match) => match[1]);

  const content = [
    ...matches(page, /<title\b[^>]*>([^<]*)<\/title>/g).slice(0, 1),
    ...metaContents(page, 'description'),
    collapse(main.replace(/<[^>]+>/g, ' ')),
    ...matches(main, /<a\b[^>]*\shref="([^"]*)"/g),
    ...matches(main, /<img\b[^>]*\salt="([^"]*)"/g),
  ];
  return createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 16);
}

export function sitemapPages(xml: string): SitemapPage[] {
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, url]) => ({
    path: new URL(/<loc>([^<]+)<\/loc>/.exec(url)![1]).pathname,
    lastmod: /<lastmod>([^<]+)<\/lastmod>/.exec(url)?.[1],
  }));
}

export function refreshPageDates(
  saved: PageDates,
  fingerprints: Map<string, string>,
  today: string
): PageDates {
  return Object.fromEntries(
    [...fingerprints]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([path, content]) => [
        path,
        saved[path]?.content === content ? saved[path] : { updated: today, content },
      ])
  );
}

export function pageDateProblems(saved: PageDates, fingerprints: Map<string, string>): string[] {
  return [
    ...[...fingerprints].flatMap(([path, content]) => {
      if (!saved[path]) return [`${path} has no date`];
      return saved[path].content === content ? [] : [`${path} changed after its date`];
    }),
    ...Object.keys(saved)
      .filter((path) => !fingerprints.has(path))
      .map((path) => `${path} has a date and is not in the sitemap`),
  ];
}
