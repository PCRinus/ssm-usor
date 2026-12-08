import type { LeiCurrency } from './backlog';

export const redenominationYear = 2005;
export const redenominationFactor = 10_000;

export function actYear(act: string): number {
  const match = /^([a-z]+)-([0-9a-z]+)-(\d{4})$/.exec(act);
  if (!match) throw new Error(`${act} is not an act id like hg-1425-2006.`);
  return Number(match[3]);
}

export function formatRomanianNumber(value: number): string {
  const rounded = Number(value.toFixed(4));
  const [integer = '0', fraction] = String(rounded).split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return fraction ? `${grouped},${fraction}` : grouped;
}

export function formatLei(value: number): string {
  return value === 1 ? '1 leu' : `${formatRomanianNumber(value)} lei`;
}

export type LeiAmount = { raw: string; value: number };

const scalePattern = /\s+(?:de\s+)?(milioane|milion|mii|mie)$/i;
const romanianNumber = String.raw`(?:\d{1,3}(?:\.\d{3})+|\d{1,3}(?:[\u00a0 ]\d{3})+|\d+)(?:,\d{1,2})?(?:\s+(?:de\s+)?(?:milioane|milion|mii|mie)(?![\p{L}]))?`;
const leiUnit = String.raw`\s+(?:de\s+)?(?:lei|leu|RON)(?![\p{L}])`;
const rangeTail = String.raw`(?:(?:\s*[–-]\s*|\s+(?:la|și|si|sau)\s+)${romanianNumber})`;
const listPrefix = String.raw`(?:${romanianNumber},\s+)*`;
const leiPhrase = new RegExp(
  String.raw`(?<![/\p{L}\d])(${listPrefix}${romanianNumber}${rangeTail}|${romanianNumber})${leiUnit}`,
  'giu'
);
const numberToken = new RegExp(romanianNumber, 'giu');
const nonMoneyPrefix = /(?:art\.|articolul|alin\.|nr\.|pct\.|anexa|în|din)\s*$/iu;

function scaleOf(raw: string): { factor: number; word: string; index: number } | null {
  const match = scalePattern.exec(raw.trim());
  if (!match) return null;
  const word = match[1]!;
  return {
    factor: word.toLowerCase().startsWith('mili') ? 1_000_000 : 1_000,
    word,
    index: match.index,
  };
}

export function parseRomanianNumber(raw: string): number {
  const trimmed = raw.trim();
  const scale = scaleOf(trimmed);
  const digits = (scale ? trimmed.slice(0, scale.index) : trimmed)
    .replace(/[.\u00a0 ]/g, '')
    .replace(',', '.');
  return Number(digits) * (scale?.factor ?? 1);
}

// Markdown emphasis around amounts (e.g. **1.500**–**2.500 lei**) is removed before scanning.
const plainText = (text: string) => text.replace(/\*\*|__|[*_`]/g, '');

export function extractLeiAmounts(text: string): LeiAmount[] {
  const clean = plainText(text);
  const amounts: LeiAmount[] = [];
  for (const match of clean.matchAll(leiPhrase)) {
    const tokens = [...match[1]!.matchAll(numberToken)].map((token) => token[0]);
    const before = clean.slice(Math.max(0, match.index - 20), match.index);
    const relevant = tokens.length > 1 && nonMoneyPrefix.test(before) ? tokens.slice(1) : tokens;
    const trailingScale = relevant.length > 1 ? scaleOf(relevant.at(-1)!) : null;
    const last = relevant.length > 1 ? parseRomanianNumber(relevant.at(-1)!) : 0;
    for (const raw of relevant) {
      const ownScale = scaleOf(raw);
      let value = parseRomanianNumber(raw);
      let display = raw;
      if (trailingScale && !ownScale && value < 1_000 && value * trailingScale.factor <= last) {
        value *= trailingScale.factor;
        display = `${raw} ${trailingScale.word}`;
      }
      if (Number.isFinite(value)) amounts.push({ raw: display, value });
    }
  }
  return amounts;
}

export function uniqueLeiValues(texts: string[]): number[] {
  const values: number[] = [];
  for (const text of texts) {
    for (const { value } of extractLeiAmounts(text)) {
      if (!values.some((existing) => Math.abs(existing - value) < 1e-6)) values.push(value);
    }
  }
  return values;
}

export function oldLeiMention(text: string): string | null {
  const clean = plainText(text);
  return (
    /\blei\s+vechi\b|\bdenominar\p{L}*/iu.exec(clean)?.[0] ?? /\bROL\b/.exec(clean)?.[0] ?? null
  );
}

export function currencyNote(
  act: string,
  lei: LeiCurrency | undefined,
  passageTexts: string[]
): string | null {
  const year = actYear(act);
  if (lei === 'new') return null;
  const values = uniqueLeiValues(passageTexts);
  if (values.length === 0) return null;
  if (lei === undefined) {
    if (year > redenominationYear) return null;
    throw new Error(
      `${act} is dated ${year} and its fetched passages contain lei amounts (${values.map(formatLei).join(', ')}). Set \`lei: old\` or \`lei: new\` on this source in packages/blog/backlog.yaml after checking whether the text states pre-2005 or today's lei.`
    );
  }
  for (const value of values) {
    const converted = value / redenominationFactor;
    if (converted < 1) {
      throw new Error(
        `${act} is marked \`lei: old\`, but dividing ${formatLei(value)} by ${formatRomanianNumber(redenominationFactor)} gives ${formatLei(converted)} (less than 1 leu); check whether the source already uses today's lei (\`lei: new\`).`
      );
    }
  }
  return [
    'Notă monedă (lei vechi, act anterior denominării din 1 iulie 2005, Legea nr. 348/2004, 10.000 lei vechi = 1 leu): sumele din acest act sunt în lei vechi. Scrie în articol DOAR suma convertită în lei actuali din lista de mai jos; nu scrie niciodată suma veche și nu menționa „lei vechi” sau „denominare”.',
    ...values.map(
      (value) =>
        `- ${formatRomanianNumber(value)} lei vechi → ${formatLei(value / redenominationFactor)}`
    ),
  ].join('\n');
}
