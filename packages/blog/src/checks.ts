import { plainNumber, superscriptDigits } from './law';
import { parseTimeline, timelineBlocks, timelineFence } from './timeline';

export const limits = {
  title: 65,
  description: 155,
  lede: 160,
  minWords: 900,
  maxWords: 1_400,
} as const;

export type Draft = { title: string; description: string; lede: string; body: string };

export type Correction = { kind: 'cedilla' | 'quotes' | 'superscript'; count: number };

const cedillas: Record<string, string> = { ş: 'ș', Ş: 'Ș', ţ: 'ț', Ţ: 'Ț' };

function countedReplace(
  text: string,
  pattern: RegExp,
  replace: (match: string, ...groups: string[]) => string
) {
  let count = 0;
  const result = text.replace(pattern, (match: string, ...groups: string[]) => {
    count++;
    return replace(match, ...groups);
  });
  return { result, count };
}

export function correctText(
  text: string,
  { quotes: fixQuotes = true } = {}
): { text: string; corrections: Correction[] } {
  const corrections: Correction[] = [];
  const cedilla = countedReplace(text, /[şŞţŢ]/g, (match) => cedillas[match]!);
  const quotes = fixQuotes
    ? countedReplace(
        cedilla.result,
        /"([^"\n]+)"|“([^”\n]+)”/g,
        (_, straight, curly) => `„${straight ?? curly}”`
      )
    : { result: cedilla.result, count: 0 };
  const superscript = countedReplace(
    quotes.result,
    /(\d)\^(\d+)/g,
    (_, digit, raised) => `${digit}${superscriptDigits(raised)}`
  );
  if (cedilla.count) corrections.push({ kind: 'cedilla', count: cedilla.count });
  if (quotes.count) corrections.push({ kind: 'quotes', count: quotes.count });
  if (superscript.count) corrections.push({ kind: 'superscript', count: superscript.count });
  return { text: superscript.result, corrections };
}

const closedTimeline = new RegExp(
  String.raw`(^\`\`\`${timelineFence}[ \t]*\n[\s\S]*?^\`\`\`[ \t]*$)`,
  'm'
);

export const withoutTimelines = (body: string) =>
  body
    .split(closedTimeline)
    .filter((_, index) => index % 2 === 0)
    .join('\n');

export function correctDraft(draft: Draft): { draft: Draft; corrections: Correction[] } {
  const totals = new Map<Correction['kind'], number>();
  const fix = (text: string, options?: { quotes: boolean }) => {
    const corrected = correctText(text, options);
    for (const { kind, count } of corrected.corrections) {
      totals.set(kind, (totals.get(kind) ?? 0) + count);
    }
    return corrected.text;
  };
  // Romanian quotes inside a timeline would change its YAML: "a: b" is a quoted string there.
  const body = draft.body
    .split(closedTimeline)
    .map((part, index) => (index % 2 === 0 ? fix(part) : fix(part, { quotes: false })))
    .join('');
  const corrected = {
    title: fix(draft.title),
    description: fix(draft.description),
    lede: fix(draft.lede),
    body,
  };
  return {
    draft: corrected,
    corrections: [...totals].map(([kind, count]) => ({ kind, count })),
  };
}

export function wordCount(body: string) {
  return withoutTimelines(body)
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word) && !/^\d+[.)]$/.test(word)).length;
}

const number = String.raw`\d+(?:\^\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)?`;
const articleStart = /\b(?:art\.|articolul|articolele)\s*/giu;
const numberAt = new RegExp(`^${number}`, 'u');
const rangeAt = new RegExp(`^\\s*[–-]\\s*(${number})`, 'u');
const listAt = new RegExp(`^\\s*(?:,|și)\\s*(${number})`, 'u');

// "(art. 28, 31 și 36)" cites three articles; in "(art. 39 alin. 2 lit. e–g)" and "(art. 42
// alin. 1–2)" everything after the first number belongs to the article, so reading stops there.
export function citedArticles(body: string): string[] {
  const cited: string[] = [];
  for (const start of body.matchAll(articleStart)) {
    let rest = body.slice(start.index + start[0].length);
    const first = numberAt.exec(rest);
    if (!first) continue;
    cited.push(plainNumber(first[0]));
    rest = rest.slice(first[0].length);
    for (;;) {
      const next = rangeAt.exec(rest) ?? listAt.exec(rest);
      if (!next) break;
      cited.push(plainNumber(next[1]!));
      rest = rest.slice(next[0].length);
    }
  }
  return [...new Set(cited)];
}

export type Finding =
  | { kind: 'title_length'; length: number }
  | { kind: 'description_length'; length: number }
  | { kind: 'lede_missing' }
  | { kind: 'lede_length'; length: number }
  | { kind: 'timeline'; index: number; errors: string[] }
  | { kind: 'timeline_count'; count: number }
  | { kind: 'timeline_unclosed' }
  | { kind: 'word_count'; words: number }
  | { kind: 'unfetched_article'; article: string }
  | { kind: 'link'; text: string }
  | { kind: 'product_name'; text: string }
  | { kind: 'citation_tail'; text: string }
  | { kind: 'h1_heading'; text: string };

const firstMatch = (body: string, pattern: RegExp) => pattern.exec(body)?.[0] ?? null;

export function checkDraft(draft: Draft, fetchedArticles: Set<string>): Finding[] {
  const findings: Finding[] = [];
  const title = [...draft.title].length;
  const description = [...draft.description].length;
  if (title > limits.title) findings.push({ kind: 'title_length', length: title });
  if (description > limits.description) {
    findings.push({ kind: 'description_length', length: description });
  }
  const lede = [...draft.lede.trim()].length;
  if (lede === 0) findings.push({ kind: 'lede_missing' });
  else if (lede > limits.lede) findings.push({ kind: 'lede_length', length: lede });
  const blocks = timelineBlocks(draft.body);
  const opened = draft.body.match(new RegExp(`^\`\`\`${timelineFence}\\b`, 'gm'))?.length ?? 0;
  if (opened > blocks.length) findings.push({ kind: 'timeline_unclosed' });
  if (blocks.length > 1) findings.push({ kind: 'timeline_count', count: blocks.length });
  blocks.forEach((block, index) => {
    const parsed = parseTimeline(block);
    if (!parsed.ok) findings.push({ kind: 'timeline', index: index + 1, errors: parsed.errors });
  });
  const words = wordCount(draft.body);
  if (words < limits.minWords || words > limits.maxWords) {
    findings.push({ kind: 'word_count', words });
  }
  for (const article of citedArticles(draft.body)) {
    if (!fetchedArticles.has(article)) findings.push({ kind: 'unfetched_article', article });
  }
  const link = firstMatch(draft.body, /\[[^\]]*\]\([^)]*\)|https?:\/\/\S+|\bwww\.\S+/i);
  if (link) findings.push({ kind: 'link', text: link });
  const name = firstMatch(draft.body, /\bSSM\s+U[șşs]or\b/i);
  if (name) findings.push({ kind: 'product_name', text: name });
  const tail = firstMatch(
    draft.body,
    /\b(?:conform|potrivit)\s+(?:art\.|articolului|articolelor)[^.\n]*/i
  );
  if (tail) findings.push({ kind: 'citation_tail', text: tail });
  const heading = firstMatch(withoutTimelines(draft.body), /^#[ \t].*$/m);
  if (heading) findings.push({ kind: 'h1_heading', text: heading });
  return findings;
}

export function describeFinding(finding: Finding) {
  switch (finding.kind) {
    case 'title_length':
      return `The title has ${finding.length} characters; the limit is ${limits.title}.`;
    case 'description_length':
      return `The description has ${finding.length} characters; the limit is ${limits.description}.`;
    case 'lede_missing':
      return 'The post has no lede (LEAD).';
    case 'lede_length':
      return `The lede has ${finding.length} characters; the limit is ${limits.lede}.`;
    case 'timeline':
      return `Timeline ${finding.index} does not match its format: ${finding.errors.join('; ')}`;
    case 'timeline_count':
      return `The body has ${finding.count} timelines; a post carries at most one.`;
    case 'timeline_unclosed':
      return 'A timeline block is opened with ```timeline and never closed with ```.';
    case 'word_count':
      return `The body has ${finding.words} words, outside ${limits.minWords}–${limits.maxWords}.`;
    case 'unfetched_article':
      return `The body cites art. ${finding.article}, which was not among the articles read.`;
    case 'link':
      return `The body holds a link: ${finding.text}`;
    case 'product_name':
      return `The body names the product: ${finding.text}`;
    case 'citation_tail':
      return `The body cites with "conform/potrivit art.": ${finding.text}`;
    case 'h1_heading':
      return `The body has a # heading: ${finding.text}`;
  }
}

export function describeCorrection(correction: Correction) {
  const what = {
    cedilla: 'ş/ţ with a cedilla made ș/ț',
    quotes: 'quotes made „…”',
    superscript: 'article numbers raised (80^1 → 80¹)',
  }[correction.kind];
  return `${what}: ${correction.count}`;
}
