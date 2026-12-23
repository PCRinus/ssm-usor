import { type ActReading, plainNumber, superscriptDigits } from './law';
import { extractLeiAmounts, formatLei, oldLeiMention, redenominationFactor } from './lei';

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

export function correctText(text: string): { text: string; corrections: Correction[] } {
  const corrections: Correction[] = [];
  const cedilla = countedReplace(text, /[şŞţŢ]/g, (match) => cedillas[match]!);
  const quotes = countedReplace(
    cedilla.result,
    /"([^"\n]+)"|“([^”\n]+)”/g,
    (_, straight, curly) => `„${straight ?? curly}”`
  );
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

export function correctDraft(draft: Draft): { draft: Draft; corrections: Correction[] } {
  const totals = new Map<Correction['kind'], number>();
  const fix = (text: string) => {
    const corrected = correctText(text);
    for (const { kind, count } of corrected.corrections) {
      totals.set(kind, (totals.get(kind) ?? 0) + count);
    }
    return corrected.text;
  };
  const corrected = {
    title: fix(draft.title),
    description: fix(draft.description),
    lede: fix(draft.lede),
    body: fix(draft.body),
  };
  return {
    draft: corrected,
    corrections: [...totals].map(([kind, count]) => ({ kind, count })),
  };
}

export function wordCount(body: string) {
  return body.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word) && !/^\d+[.)]$/.test(word))
    .length;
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
  | { kind: 'word_count'; words: number }
  | { kind: 'unfetched_article'; article: string }
  | { kind: 'link'; text: string }
  | { kind: 'product_name'; text: string }
  | { kind: 'citation_tail'; text: string }
  | { kind: 'h1_heading'; text: string }
  | { kind: 'em_dash'; field: keyof Draft; count: number; text: string }
  | { kind: 'spaced_en_dash'; count: number; text: string }
  | { kind: 'old_lei_amount'; amount: string; converted: string }
  | { kind: 'unmatched_lei_amount'; amount: string }
  | { kind: 'old_lei_mention'; text: string };

const firstMatch = (body: string, pattern: RegExp) => pattern.exec(body)?.[0] ?? null;

const assetImage =
  /!\[(?:\\.|[^\]\\])*\]\(\.\.\/\.\.\/assets\/[^\s)]+(?:\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'))?\)/g;
// The link text is optional here, so a target is still read when the text holds brackets.
const markdownLink = /(?:\[[^[\]]*)?\]\(([^)]*)\)/g;
const sitePage =
  /^\/(?:blog(?:\/[a-z0-9-]+)?|functionalitati\/[a-z0-9-]+|calculator-risc-incdpm|calculator-stingatoare|plan-de-evacuare|indicatoare-de-securitate)\/(?:#[\p{L}\p{M}\p{N}_-]+)?$/u;

const links = (body: string) => [...body.replace(assetImage, '').matchAll(markdownLink)];

export const linkTargets = (body: string) => links(body).map((link) => link[1]!);

function forbiddenLink(body: string) {
  const link = links(body).find((found) => !sitePage.test(found[1]!));
  if (link) return link[0];
  // Addresses written out, reference definitions and HTML anchors never pass, whatever they name.
  return firstMatch(
    body,
    /https?:\/\/\S+|\bwww\.\S+|\bmailto:\S+|^[ \t]*\[[^\]]+\]:.+|<a\s[^>]*>/im
  );
}

const around = (text: string, index: number) =>
  text
    .slice(Math.max(0, index - 30), index + 31)
    .replace(/\s+/g, ' ')
    .trim();

// style.md allows the en dash only unspaced, between numbers: "1–3", "art. 12–13", "alin. (1)–(3)".
export function dashFindings(draft: Draft): Finding[] {
  const findings: Finding[] = [];
  for (const field of ['title', 'description', 'lede', 'body'] as const) {
    const dashes = [...draft[field].matchAll(/—/g)];
    if (dashes.length > 0) {
      findings.push({
        kind: 'em_dash',
        field,
        count: dashes.length,
        text: around(draft[field], dashes[0]!.index),
      });
    }
  }
  const spaced = [...draft.body.matchAll(/(?<=\s)–(?=\s)/g)];
  if (spaced.length > 0) {
    findings.push({
      kind: 'spaced_en_dash',
      count: spaced.length,
      text: around(draft.body, spaced[0]!.index),
    });
  }
  return findings;
}

const hasAmount = (values: number[], target: number) =>
  values.some((value) => Math.abs(value - target) < 1e-6);

export function leiFindings(draft: Draft, readings: ActReading[]): Finding[] {
  const oldReadings = readings.filter((reading) => reading.lei === 'old');
  if (oldReadings.length === 0) return [];
  const oldLawValues = oldReadings.flatMap((reading) =>
    reading.passages.flatMap((passage) => extractLeiAmounts(passage.text).map((item) => item.value))
  );
  const newLawValues = readings
    .filter((reading) => reading.lei !== 'old')
    .flatMap((reading) =>
      reading.passages.flatMap((passage) =>
        extractLeiAmounts(passage.text).map((item) => item.value)
      )
    );

  const findings: Finding[] = [];
  const combined = `${draft.title}\n${draft.description}\n${draft.lede}\n${draft.body}`;
  const mention = oldLeiMention(combined);
  if (mention) findings.push({ kind: 'old_lei_mention', text: mention });

  const seen: number[] = [];
  for (const { raw, value } of extractLeiAmounts(combined)) {
    if (hasAmount(seen, value)) continue;
    seen.push(value);
    if (hasAmount(oldLawValues, value * redenominationFactor) || hasAmount(newLawValues, value)) {
      continue;
    }
    const amount = value === 1 ? '1 leu' : `${raw} lei`;
    if (hasAmount(oldLawValues, value)) {
      findings.push({
        kind: 'old_lei_amount',
        amount,
        converted: formatLei(value / redenominationFactor),
      });
    } else {
      findings.push({ kind: 'unmatched_lei_amount', amount });
    }
  }
  return findings;
}

export function checkDraft(
  draft: Draft,
  fetchedArticles: Set<string>,
  readings: ActReading[] = []
): Finding[] {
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
  const words = wordCount(draft.body);
  if (words < limits.minWords || words > limits.maxWords) {
    findings.push({ kind: 'word_count', words });
  }
  for (const article of citedArticles(draft.body)) {
    if (!fetchedArticles.has(article)) findings.push({ kind: 'unfetched_article', article });
  }
  const link = forbiddenLink(draft.body);
  if (link) findings.push({ kind: 'link', text: link });
  const name = firstMatch(draft.body, /\bSSM\s+U[șşs]or\b/i);
  if (name) findings.push({ kind: 'product_name', text: name });
  const tail = firstMatch(
    draft.body,
    /\b(?:conform|potrivit)\s+(?:art\.|articolului|articolelor)[^.\n]*/i
  );
  if (tail) findings.push({ kind: 'citation_tail', text: tail });
  const heading = firstMatch(draft.body, /^#[ \t].*$/m);
  if (heading) findings.push({ kind: 'h1_heading', text: heading });
  findings.push(...dashFindings(draft));
  findings.push(...leiFindings(draft, readings));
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
    case 'word_count':
      return `The body has ${finding.words} words, outside ${limits.minWords}–${limits.maxWords}.`;
    case 'unfetched_article':
      return `The body cites art. ${finding.article}, which was not among the articles read.`;
    case 'link':
      return `The body holds a link it may not have: ${finding.text}. Only a Markdown link to a page of the site, such as [text](/blog/slug/) or [text](/plan-de-evacuare/), is allowed.`;
    case 'product_name':
      return `The body names the product: ${finding.text}`;
    case 'citation_tail':
      return `The body cites with "conform/potrivit art.": ${finding.text}`;
    case 'h1_heading':
      return `The body has a # heading: ${finding.text}`;
    case 'em_dash':
      return `The ${finding.field} has ${finding.count} em dash(es) (—), first in „${finding.text}”; use a comma, a colon, parentheses or a new sentence.`;
    case 'spaced_en_dash':
      return `The body uses a spaced en dash ( – ) as punctuation ${finding.count} time(s), first in „${finding.text}”; an en dash belongs only in a range, unspaced, as in 1–3.`;
    case 'old_lei_amount':
      return `The post states an old-lei amount (${finding.amount}); write only the converted amount (${finding.converted}).`;
    case 'unmatched_lei_amount':
      return `The post states ${finding.amount}, which has no matching amount in the law text (neither an old-lei figure divided by 10.000 nor a current-lei figure).`;
    case 'old_lei_mention':
      return `The post mentions old currency or redenomination („${finding.text}”); state only today's lei amount.`;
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
