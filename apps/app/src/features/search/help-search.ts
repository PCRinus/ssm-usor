import { searchGroupLimit } from '@ssm-usor/contracts';
import { helpArticles, type HelpTopic, helpTopics } from '@ssm-usor/help-topics/topics';

import { helpArticleHref } from '@/lib/help';

import { matchStaticItems } from './match';

export interface HelpResult {
  id: string;
  label: string;
  context?: string;
  href: string;
  topic?: HelpTopic;
}

interface HelpEntry {
  label: string;
  context?: string;
  path: string;
  topic?: HelpTopic;
}

const headings = new Map<string, HelpEntry>();
for (const [topic, target] of Object.entries(helpTopics) as [
  HelpTopic,
  (typeof helpTopics)[HelpTopic],
][]) {
  const path = `${target.path}#${target.anchor}`;
  if (!headings.has(path))
    headings.set(path, { label: target.heading, context: target.title, path, topic });
}

const helpEntries: HelpEntry[] = [
  ...helpArticles.map((article) => ({ label: article.title, path: article.path })),
  ...headings.values(),
];

export function matchHelp(query: string): HelpResult[] {
  return matchStaticItems(helpEntries, query, searchGroupLimit).flatMap(
    ({ label, context, path, topic }) => {
      const href = helpArticleHref(path);
      return href ? [{ id: `help:${path}`, label, context, href, topic }] : [];
    }
  );
}
