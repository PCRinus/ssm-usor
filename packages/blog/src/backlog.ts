import { existsSync, readFileSync } from 'node:fs';

import { parse } from 'yaml';
import { z } from 'zod';

export const topics = ['servicii-externe', 'ssm', 'su-psi', 'noutati'] as const;

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const leiCurrencySchema = z.enum(['old', 'new']);
export type LeiCurrency = z.infer<typeof leiCurrencySchema>;

export const lawSourceSchema = z.object({
  act: z.string().regex(/^[a-z]+-[0-9a-z]+-\d{4}$/),
  portalId: z.number().int().positive(),
  articles: z.array(z.string().min(1)).min(1),
  lei: leiCurrencySchema.optional(),
});

export const backlogEntrySchema = z.object({
  slug: z.string().regex(slugPattern),
  topics: z
    .array(z.enum(topics))
    .min(1)
    .max(2)
    .refine((list) => new Set(list).size === list.length, { message: 'a topic is listed twice' }),
  phrase: z.string().min(1),
  related: z.array(z.string().min(1)).default([]),
  reader: z.string().min(1),
  outcome: z.string().min(1),
  outline: z.array(z.string().min(1)).min(1),
  sources: z.array(lawSourceSchema).min(1),
});

export type BacklogEntry = z.infer<typeof backlogEntrySchema>;
export type LawSource = z.infer<typeof lawSourceSchema>;

export function parseBacklog(text: string): BacklogEntry[] {
  const entries = z.array(backlogEntrySchema).parse(parse(text));
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.slug)) throw new Error(`The backlog lists ${entry.slug} twice.`);
    seen.add(entry.slug);
  }
  return entries;
}

export function readBacklog(file: URL): BacklogEntry[] {
  return parseBacklog(readFileSync(file, 'utf8'));
}

export const postFile = (contentDir: URL, slug: string) => new URL(`${slug}.md`, contentDir);

export function pickEntry(
  entries: BacklogEntry[],
  hasPost: (slug: string) => boolean,
  slug?: string
): BacklogEntry | null {
  if (slug !== undefined) {
    const entry = entries.find((each) => each.slug === slug);
    if (!entry) throw new Error(`The backlog has no entry ${slug}.`);
    return entry;
  }
  return entries.find((entry) => !hasPost(entry.slug)) ?? null;
}

export const postExistsIn = (contentDir: URL) => (slug: string) =>
  existsSync(postFile(contentDir, slug));

export function briefOf(entry: BacklogEntry) {
  const related =
    entry.related.length > 0 ? ` (related searches: ${entry.related.join(', ')})` : '';
  return [
    '## Brief',
    '',
    `- Search phrase: "${entry.phrase}"${related}.`,
    `- Reader: ${entry.reader}`,
    `- What the reader should leave with: ${entry.outcome}`,
    `- Suggested outline (adapt freely): ${entry.outline.join('; ')}.`,
  ].join('\n');
}
