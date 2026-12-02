import { z } from 'zod';

import { costOf, type Models, newsModel } from '../gateway';
import type { StepCost } from '../report';
import { type NewsItem, sourceNames } from './items';

export const classificationSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      relevant: z.boolean(),
      reason: z.string(),
      officialDocument: z.string().nullable(),
    })
  ),
});

export type Verdict = { relevant: boolean; reason: string; officialDocument: string | null };

export type Classified =
  { item: NewsItem; verdict: Verdict } | { item: NewsItem; unclassified: string };

export const batchSize = 25;
// A week has brought about a hundred items; more means a source misbehaves, not more news.
export const maxItems = 200;

const linksOf = (item: NewsItem) => [
  ...new Set([...(item.official ? [item.official] : []), ...(item.documents ?? [])]),
];

export function classificationUser(batch: NewsItem[]) {
  const items = batch.map((item, index) => ({
    id: String(index + 1),
    source: item.from ? `${sourceNames[item.source]}: ${item.from}` : sourceNames[item.source],
    date: item.date,
    title: item.title,
    excerpt: item.excerpt?.slice(0, 400),
    links: linksOf(item),
  }));
  return `<items>\n${JSON.stringify(items, null, 2)}\n</items>`;
}

// Every item gets its own verdict back, or none: a verdict for an unknown or repeated id, or a
// missing one, would put a reason on the wrong item.
export function readVerdicts(batch: NewsItem[], raw: string): Classified[] {
  const parsed = classificationSchema.parse(JSON.parse(raw));
  const byId = new Map<string, (typeof parsed.items)[number]>();
  for (const answer of parsed.items) {
    if (byId.has(answer.id)) throw new Error(`the answer repeats item ${answer.id}`);
    byId.set(answer.id, answer);
  }
  return batch.map((item, index) => {
    const answer = byId.get(String(index + 1));
    if (!answer) return { item, unclassified: 'the model left it out' };
    const links = linksOf(item);
    // A news article only points to the official document; a URL the model was not given is
    // one it made up.
    const named = answer.officialDocument && links.includes(answer.officialDocument);
    return {
      item,
      verdict: {
        relevant: answer.relevant,
        reason: answer.reason.trim(),
        officialDocument: named ? answer.officialDocument : (item.official ?? null),
      },
    };
  });
}

const monitorReason =
  'Monitorul legislativ a găsit o formă consolidată nouă a unui act pe care îl urmărește.';

export async function classifyItems({
  models,
  system,
  items,
  log = () => {},
  clock = Date.now,
  cap = maxItems,
}: {
  models: Models;
  system: string;
  items: NewsItem[];
  log?: (line: string) => void;
  clock?: () => number;
  cap?: number;
}) {
  const steps: StepCost[] = [];
  const results: Classified[] = [];
  // The monitor's changes are to the acts the app cites, so they are shown without a model's say.
  for (const item of items.filter((each) => each.source === 'monitor')) {
    results.push({
      item,
      verdict: { relevant: true, reason: monitorReason, officialDocument: item.official ?? null },
    });
  }
  const rest = items.filter((each) => each.source !== 'monitor');
  for (const item of rest.slice(cap)) {
    results.push({ item, unclassified: `over the cap of ${cap} items a run` });
  }
  const capped = rest.slice(0, cap);
  for (let start = 0; start < capped.length; start += batchSize) {
    const batch = capped.slice(start, start + batchSize);
    const step = `classify ${start / batchSize + 1}`;
    const started = clock();
    try {
      const answer = await models.structured({
        model: newsModel,
        system,
        user: classificationUser(batch),
        schema: classificationSchema,
        effort: 'low',
        step,
      });
      steps.push({
        step,
        model: newsModel,
        usage: answer.usage,
        cost: costOf(newsModel, answer.usage),
        seconds: (clock() - started) / 1000,
      });
      results.push(...readVerdicts(batch, answer.raw));
      log(`${step}: ${batch.length} items, ${answer.usage.input} in, ${answer.usage.output} out.`);
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      log(`${step}: failed, so its ${batch.length} items stay unclassified: ${why}`);
      results.push(...batch.map((item) => ({ item, unclassified: why.slice(0, 200) })));
    }
  }
  const order = new Map(items.map((item, index) => [item, index]));
  results.sort((a, b) => order.get(a.item)! - order.get(b.item)!);
  return { results, steps };
}
