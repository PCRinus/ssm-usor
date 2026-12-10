import { z } from 'zod';

import { pageRefSchema } from './pages-registry';

export const maxRecentItems = 5;

const recordSchema = {
  id: z.string(),
  title: z.string(),
  subtitle: z.string(),
};

const recentSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('client'), ...recordSchema }),
  z.object({ kind: z.literal('offer'), ...recordSchema }),
  z.object({ kind: z.literal('employee'), clientId: z.string(), ...recordSchema }),
  z.object({
    kind: z.literal('page'),
    ref: pageRefSchema,
  }),
]);

export type RecentItem = z.infer<typeof recentSchema>;

const storageKey = (userId: string) => `ssm-usor:search-recent:${userId}`;

export function recentKey(item: RecentItem) {
  return item.kind === 'page' ? `page:${JSON.stringify(item.ref)}` : `${item.kind}:${item.id}`;
}

export function readRecentItems(userId: string): RecentItem[] {
  try {
    const stored = localStorage.getItem(storageKey(userId));
    if (!stored) return [];
    const parsed = z.array(recentSchema).safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data.slice(0, maxRecentItems) : [];
  } catch {
    return [];
  }
}

export function withRecentItem(items: RecentItem[], item: RecentItem) {
  const key = recentKey(item);
  return [item, ...items.filter((entry) => recentKey(entry) !== key)].slice(0, maxRecentItems);
}

export function saveRecentItems(userId: string, items: RecentItem[]) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(items));
  } catch {
    // Blocked or full storage leaves the list in memory for this visit.
  }
}
