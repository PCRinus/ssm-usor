import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

import { z } from 'zod';

import { clean, foldKey, type SectionKey } from '../src/dialect.js';
import { parseReleaseBody, renderUpdate, type Update, type UpdateFeature } from '../src/index.js';
import type { Contribution } from './release.js';

export const draftModel = 'claude-sonnet-5-6';

export const limits = {
  headline: 80,
  lead: 300,
  title: 120,
  text: 600,
  line: 300,
};

const sourceIds = z.array(z.string()).min(1);

export const draftSchema = z.object({
  headline: z.string(),
  lead: z.string().nullable(),
  features: z.array(z.object({ sources: sourceIds, title: z.string(), text: z.string() })),
  improvements: z.array(z.object({ sources: sourceIds, text: z.string() })),
  fixes: z.array(z.object({ sources: sourceIds, text: z.string() })),
});

export type ModelDraft = z.infer<typeof draftSchema>;

export interface DraftPrompt {
  system: string;
  user: string;
}

export type DraftCall = (prompt: DraftPrompt) => Promise<unknown>;

export type DraftOutcome =
  | { kind: 'silent' }
  | { kind: 'drafted'; model: string; update: Update }
  | { kind: 'fallback'; reason: string };

export interface DraftOptions {
  apiKey: string | undefined;
  call?: DraftCall;
}

export async function draftUpdate(
  contributions: Contribution[],
  options: DraftOptions
): Promise<DraftOutcome> {
  if (contributions.length === 0) return { kind: 'silent' };
  const apiKey = options.apiKey?.trim();
  if (!apiKey) return fallback('ANTHROPIC_API_KEY is not set');

  let answer: unknown;
  try {
    const call = options.call ?? (await import('./claude.js')).claudeCall(apiKey);
    answer = await call(draftPrompt(contributions));
  } catch (error) {
    return fallback(`the call failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  const result = validateDraft(answer, contributions);
  if (!result.ok) return fallback(`the draft was rejected: ${result.reason}`);
  return { kind: 'drafted', model: draftModel, update: result.update };
}

function fallback(reason: string): DraftOutcome {
  return { kind: 'fallback', reason };
}

interface SourceItem {
  id: string;
  section: SectionKey;
  feature: UpdateFeature | null;
  line: string | null;
}

const idPrefixes: Record<SectionKey, string> = { features: 'F', improvements: 'I', fixes: 'R' };

function sourceItems(contributions: Contribution[]): SourceItem[] {
  const counters: Record<SectionKey, number> = { features: 0, improvements: 0, fixes: 0 };
  const next = (section: SectionKey) => `${idPrefixes[section]}${++counters[section]}`;
  return contributions.flatMap(({ sections }) => [
    ...sections.features.map((feature) => ({
      id: next('features'),
      section: 'features' as const,
      feature,
      line: null,
    })),
    ...sections.improvements.map((line) => ({
      id: next('improvements'),
      section: 'improvements' as const,
      feature: null,
      line,
    })),
    ...sections.fixes.map((line) => ({
      id: next('fixes'),
      section: 'fixes' as const,
      feature: null,
      line,
    })),
  ]);
}

export type DraftValidation = { ok: true; update: Update } | { ok: false; reason: string };

export function validateDraft(answer: unknown, contributions: Contribution[]): DraftValidation {
  const parsed = draftSchema.safeParse(answer);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return reject(
      `it does not match the schema at ${issue?.path.join('.') || 'the root'}: ${issue?.message}`
    );
  }
  const draft = parsed.data;
  try {
    const items = new Map(sourceItems(contributions).map((item) => [item.id, item]));
    const used = new Set<string>();
    const take = (ids: string[], section: SectionKey): SourceItem[] =>
      ids.map((id) => {
        const item = items.get(id);
        if (item === undefined) throw new DraftError(`it cites ${id}, which no pull request wrote`);
        if (item.section !== section) throw new DraftError(`it moves ${id} out of its section`);
        if (used.has(id)) throw new DraftError(`it cites ${id} twice`);
        used.add(id);
        return item;
      });

    const features = draft.features.map(({ sources, title, text }): UpdateFeature => {
      const cited = take(sources, 'features').map((item) => item.feature!);
      if (cited.length === 1) return cited[0]!;
      return {
        title: written(title, limits.title, 'a merged feature title'),
        text: written(text, limits.text, 'a merged feature text'),
        where: cited.find((feature) => feature.where !== null)?.where ?? null,
        icon: cited.find((feature) => feature.icon !== null)?.icon ?? null,
      };
    });
    const list = (section: 'improvements' | 'fixes') =>
      draft[section].map(({ sources, text }) => {
        const cited = take(sources, section);
        if (cited.length === 1) return cited[0]!.line!;
        return written(text, limits.line, `a merged line under ${section}`);
      });
    const improvements = list('improvements');
    const fixes = list('fixes');

    const dropped = [...items.keys()].filter((id) => !used.has(id));
    if (dropped.length > 0) throw new DraftError(`it drops ${dropped.join(', ')}`);
    const counted = countSections(contributions);
    if (
      features.length > counted.features ||
      improvements.length > counted.improvements ||
      fixes.length > counted.fixes
    ) {
      throw new DraftError('it has more items than the pull requests wrote');
    }

    const headline = written(draft.headline, limits.headline, 'the headline');
    if (foldKey(headline).toLocaleLowerCase('ro-RO').startsWith('versiune')) {
      throw new DraftError('the headline names the version instead of a change');
    }
    const lead = clean(draft.lead ?? '');
    if (lead.length > limits.lead) {
      throw new DraftError(`the lead is ${lead.length} characters, over ${limits.lead}`);
    }

    const update: Update = { headline, lead: lead || null, features, improvements, fixes };
    const reparsed = parseReleaseBody(renderUpdate(update));
    if (reparsed.kind !== 'update' || !isDeepStrictEqual(reparsed.update, update)) {
      throw new DraftError('its text does not survive rendering and parsing back unchanged');
    }
    return { ok: true, update };
  } catch (error) {
    if (error instanceof DraftError) return reject(error.message);
    throw error;
  }
}

class DraftError extends Error {}

function reject(reason: string): DraftValidation {
  return { ok: false, reason };
}

function written(text: string, limit: number, what: string): string {
  const value = clean(text);
  if (value === '') throw new DraftError(`${what} is empty`);
  if (value.length > limit) {
    throw new DraftError(`${what} is ${value.length} characters, over ${limit}`);
  }
  return value;
}

function countSections(contributions: Contribution[]) {
  return contributions.reduce(
    (counts, { sections }) => ({
      features: counts.features + sections.features.length,
      improvements: counts.improvements + sections.improvements.length,
      fixes: counts.fixes + sections.fixes.length,
    }),
    { features: 0, improvements: 0, fixes: 0 }
  );
}

const promptPath = fileURLToPath(new URL('../prompts/update-draft.md', import.meta.url));

export const systemPrompt = readFileSync(promptPath, 'utf8')
  .replace(/^# .*\n(?:.*\n)*?(?=## Who reads it)/, '')
  .replaceAll('{{headline_limit}}', String(limits.headline))
  .replaceAll('{{lead_limit}}', String(limits.lead))
  .replaceAll('{{title_limit}}', String(limits.title))
  .replaceAll('{{text_limit}}', String(limits.text))
  .replaceAll('{{line_limit}}', String(limits.line))
  .trim();

export function draftPrompt(contributions: Contribution[]): DraftPrompt {
  const items = sourceItems(contributions).map(({ id, section, feature, line }) =>
    feature === null
      ? { id, section, text: line }
      : { id, section, title: feature.title, text: feature.text }
  );
  return {
    system: systemPrompt,
    user: JSON.stringify(items, null, 2),
  };
}
