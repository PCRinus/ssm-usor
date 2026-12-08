import {
  type ActText,
  type ActUnit,
  type FetchedActText,
  unitLines,
  unitsOf,
} from '@ssm-usor/legislation-check';

import type { LawSource, LeiCurrency } from './backlog';
import { currencyNote } from './lei';

const actKinds: Record<string, string> = {
  lege: 'Legea nr.',
  hg: 'H.G. nr.',
  oug: 'O.U.G. nr.',
  og: 'O.G. nr.',
  ord: 'Ordinul nr.',
  omai: 'O.M.A.I. nr.',
};

export function actName(act: string) {
  const match = /^([a-z]+)-([0-9a-z]+)-(\d{4})$/.exec(act);
  if (!match) throw new Error(`${act} is not an act id like hg-1425-2006.`);
  const [, kind, number, year] = match;
  return `${actKinds[kind!] ?? `${kind!.toUpperCase()} nr.`} ${number}/${year}`;
}

const toSuperscript: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};
const fromSuperscript = Object.fromEntries(
  Object.entries(toSuperscript).map(([digit, raised]) => [raised, digit])
);

export const superscriptDigits = (digits: string) =>
  [...digits].map((digit) => toSuperscript[digit] ?? digit).join('');

// The portal and the legislation package write 80¹ as "80^1"; posts write it raised.
export function plainNumber(label: string) {
  return label
    .trim()
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (run) => `^${[...run].map((c) => fromSuperscript[c]).join('')}`);
}

export const displayNumber = (label: string) =>
  plainNumber(label).replace(/\^(\d+)/g, (_, digits: string) => superscriptDigits(digits));

type NumberKey = { base: number; sub: number };

function keyOf(label: string): NumberKey | null {
  const match = /^(\d+)(?:\^(\d+))?$/.exec(plainNumber(label));
  return match ? { base: Number(match[1]), sub: Number(match[2] ?? 0) } : null;
}

export type ArticleReference =
  | { kind: 'article'; label: string }
  | { kind: 'range'; from: string; to: string }
  | { kind: 'annex'; label: string };

const numberPattern = String.raw`\d+(?:\^\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)?`;

// "art. 41 alin. (1)" still reads the whole article: the reviewer needs its other paragraphs to
// judge a claim that leans on them.
export function parseReference(text: string): ArticleReference {
  const trimmed = text.trim();
  const range = new RegExp(
    `^art\\.\\s*(${numberPattern})\\s*[–-]\\s*(${numberPattern})$`,
    'i'
  ).exec(trimmed);
  if (range) return { kind: 'range', from: plainNumber(range[1]!), to: plainNumber(range[2]!) };
  const article = new RegExp(
    `^art\\.\\s*(${numberPattern})(?:\\s+(?:alin|lit|pct)\\..*)?$`,
    'i'
  ).exec(trimmed);
  if (article) return { kind: 'article', label: plainNumber(article[1]!) };
  const annex = /^anexa(?:\s+nr\.)?\s*([0-9]+[A-Z]?)$/i.exec(trimmed);
  if (annex) return { kind: 'annex', label: annex[1]! };
  throw new Error(`"${text}" is not a reference like "art. 34", "art. 76–100" or "anexa nr. 10".`);
}

export type LawPassage = {
  act: string;
  // "art. 80¹" or "anexa nr. 10", with the annex that holds it when the act has several parts.
  reference: string;
  label: string;
  kind: 'article' | 'annex';
  where: string | null;
  text: string;
};

export type ActReading = {
  act: string;
  // Without it the reviewer cannot tell which law the norms carry out, and flags the post's name
  // for them as unsupported.
  title: string;
  portalId: number;
  url: string;
  consolidatedOn: string | null;
  lei?: LeiCurrency;
  passages: LawPassage[];
};

// A heading-only shell, such as annex 10, which the portal gives as "la normele metodologice" and
// nothing more, is not text the post can rest on.
const minimumCharacters = 40;

function isRepealedText(text: string) {
  return /^abrogat[ăae]?\s*[.;,]?$/i.test(text.trim());
}

function passageOf(act: string, unit: ActUnit, annex: string | null): LawPassage {
  const kind = unit.kind === 'annex' ? 'annex' : 'article';
  const reference =
    kind === 'annex' ? `anexa nr. ${unit.label}` : `art. ${displayNumber(unit.label)}`;
  return {
    act,
    reference,
    label: plainNumber(unit.label),
    kind,
    where: annex,
    text: unitLines(unit, { heading: true }).join('\n'),
  };
}

function articlesIn(text: ActText) {
  const found: { unit: ActUnit; annex: string | null }[] = [];
  const walk = (content: (string | ActUnit)[], annex: string | null) => {
    for (const unit of content) {
      if (typeof unit === 'string') continue;
      if (unit.kind === 'article') found.push({ unit, annex });
      walk(unit.content, unit.kind === 'annex' ? unit.label : annex);
    }
  };
  walk(text.content, null);
  return found;
}

const compare = (a: NumberKey, b: NumberKey) => a.base - b.base || a.sub - b.sub;

export function resolveSource(source: LawSource, fetched: FetchedActText): ActReading {
  const passages: LawPassage[] = [];
  const seen = new Set<string>();
  const add = (passage: LawPassage) => {
    const key = `${passage.kind}:${passage.where ?? ''}:${passage.label}`;
    if (seen.has(key)) return;
    seen.add(key);
    passages.push(passage);
  };
  const shortOf = (text: string) => text.replace(/\s+/g, '').length < minimumCharacters;

  for (const raw of source.articles) {
    const reference = parseReference(raw);
    if (reference.kind === 'range') {
      const from = keyOf(reference.from)!;
      const to = keyOf(reference.to)!;
      const inRange = articlesIn(fetched.text).filter(({ unit }) => {
        const key = keyOf(unit.label);
        // 80¹ sits between 80 and 81, so a range up to 100 includes 100¹ too.
        return key !== null && compare(key, from) >= 0 && key.base <= to.base;
      });
      const live = inRange
        .filter(({ unit }) => !isRepealedText(unitLines(unit).join('\n')))
        .map(({ unit, annex }) => passageOf(source.act, unit, annex));
      const first = live.find((passage) => keyOf(passage.label)!.base === from.base);
      const last = live.find((passage) => keyOf(passage.label)!.base === to.base);
      if (!first || !last) {
        throw new Error(
          `${actName(source.act)}: "${raw}" was not found whole in the text read from ${fetched.url}.`
        );
      }
      live.forEach(add);
      continue;
    }
    const kind = reference.kind === 'annex' ? 'annex' : 'article';
    const matches = unitsOf(fetched.text, kind, reference.label);
    if (matches.length === 0) {
      throw new Error(
        `${actName(source.act)}: ${raw} is not in the text read from ${fetched.url}.`
      );
    }
    for (const match of matches) {
      const passage = passageOf(source.act, match.unit, match.annex);
      const body = unitLines(match.unit).join('\n');
      if (shortOf(body) || isRepealedText(body)) {
        throw new Error(
          `${actName(source.act)}: ${raw} holds no text to rest a post on (the portal gives "${body.trim().slice(0, 80)}").`
        );
      }
      add(passage);
    }
  }
  return {
    act: source.act,
    title: fetched.text.title.replace(/\s+/g, ' ').trim(),
    portalId: source.portalId,
    url: fetched.url,
    consolidatedOn: fetched.consolidatedOn,
    ...(source.lei ? { lei: source.lei } : {}),
    passages,
  };
}

// Two acts can both have an art. 40, so every passage names its act.
export function lawText(readings: ActReading[], readOn: string) {
  const parts: string[] = [];
  for (const reading of readings) {
    const form = reading.consolidatedOn
      ? `forma consolidată la ${reading.consolidatedOn}`
      : 'forma publicată';
    parts.push(
      `## ${actName(reading.act)} (${form}, citită la ${readOn} de pe ${reading.url})`,
      '',
      `Titlul actului: ${reading.title}`,
      ''
    );
    const note = currencyNote(
      reading.act,
      reading.lei,
      reading.passages.map((passage) => passage.text)
    );
    if (note) parts.push(note, '');
    const several = new Set(reading.passages.map((passage) => passage.where)).size > 1;
    for (const passage of reading.passages) {
      const where = several && passage.where ? ` (${annexLabel(passage.where)})` : '';
      parts.push(`### ${actName(reading.act)}, ${passage.reference}${where}`, '', passage.text, '');
    }
  }
  return parts.join('\n').trim();
}

const annexLabel = (where: string) => (/^anexa\b/i.test(where) ? where : `anexa ${where}`);

export function fetchedArticleNumbers(readings: ActReading[]) {
  return new Set(
    readings.flatMap((reading) =>
      reading.passages.filter((passage) => passage.kind === 'article').map((p) => p.label)
    )
  );
}
