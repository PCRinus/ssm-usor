import { searchGroupLimit } from '@ssm-usor/contracts';
import { helpArticles, helpTopics } from '@ssm-usor/help-topics/topics';

import { helpArticleHref } from '@/lib/help';

import { matchStaticItems } from './match';

export interface HelpResult {
  id: string;
  label: string;
  context?: string;
  href: string;
}

interface HelpEntry {
  label: string;
  context?: string;
  path: string;
}

const headings = new Map<string, HelpEntry>();
for (const target of Object.values(helpTopics)) {
  const path = `${target.path}#${target.anchor}`;
  if (!headings.has(path))
    headings.set(path, { label: target.heading, context: target.title, path });
}

const helpEntries: HelpEntry[] = [
  ...helpArticles.map((article) => ({ label: article.title, path: article.path })),
  ...headings.values(),
];

export function matchHelp(query: string): HelpResult[] {
  return matchStaticItems(helpEntries, query, searchGroupLimit).flatMap(
    ({ label, context, path }) => {
      const href = helpArticleHref(path);
      return href ? [{ id: `help:${path}`, label, context, href }] : [];
    }
  );
}
