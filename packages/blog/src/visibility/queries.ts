import { readFileSync } from 'node:fs';

import { parse } from 'yaml';
import { z } from 'zod';

export const visibilityQuerySchema = z.object({
  id: z.string().min(1),
  group: z.enum(['product', 'tool', 'blog']),
  query: z.string().min(1),
});

export const visibilityConfigSchema = z.object({
  queries: z.array(visibilityQuerySchema).min(1),
});

export type VisibilityQuery = z.infer<typeof visibilityQuerySchema>;

export function parseVisibilityQueries(yamlText: string): VisibilityQuery[] {
  const parsed = visibilityConfigSchema.parse(parse(yamlText));
  const ids = new Set<string>();
  for (const entry of parsed.queries) {
    if (ids.has(entry.id)) throw new Error(`Duplicate visibility query id: ${entry.id}`);
    ids.add(entry.id);
  }
  return parsed.queries;
}

export function readVisibilityQueries(path: string | URL): VisibilityQuery[] {
  return parseVisibilityQueries(readFileSync(path, 'utf8'));
}
