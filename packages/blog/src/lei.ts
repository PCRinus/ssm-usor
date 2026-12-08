export type ActCurrency = 'old' | 'new' | 'uncertain';

export const redenominationDate = '2005-07-01';
export const redenominationFactor = 10_000;

const romanianMonths: Record<string, string> = {
  ianuarie: '01',
  februarie: '02',
  martie: '03',
  aprilie: '04',
  mai: '05',
  iunie: '06',
  iulie: '07',
  august: '08',
  septembrie: '09',
  octombrie: '10',
  noiembrie: '11',
  decembrie: '12',
};

function isoDate(day: string, month: string, year: string): string | null {
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso ? null : iso;
}

export function parseActDate(title: string, expectedYear?: number): string | null {
  for (const match of title.matchAll(/\bdin\s+(\d{1,2})\s+(\p{L}+)\s+(\d{4})\b/giu)) {
    const [, day, monthWord, year] = match;
    if (expectedYear !== undefined && Number(year) !== expectedYear) continue;
    const month = romanianMonths[monthWord!.toLowerCase()];
    if (!month) continue;
    const date = isoDate(day!, month, year!);
    if (date) return date;
  }
  for (const match of title.matchAll(/\bdin\s+(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/gi)) {
    const [, day, month, year] = match;
    if (expectedYear !== undefined && Number(year) !== expectedYear) continue;
    const date = isoDate(day!, month!, year!);
    if (date) return date;
  }
  return null;
}

export function actCurrency(act: string, title: string): ActCurrency {
  const match = /^([a-z]+)-([0-9a-z]+)-(\d{4})$/.exec(act);
  if (!match) throw new Error(`${act} is not an act id like hg-1425-2006.`);
  const year = Number(match[3]);
  if (year < 2005) return 'old';
  if (year > 2005) return 'new';
  const date = parseActDate(title, 2005);
  if (!date) return 'uncertain';
  return date < redenominationDate ? 'old' : 'new';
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

const romanianNumber = String.raw`(?:\d{1,3}(?:\.\d{3})+|\d{1,3}(?:[\u00a0 ]\d{3})+|\d+)(?:,\d{1,2})?(?:\s+(?:milioane|milion|mii|mie))?`;
const leiUnit = String.raw`\s+(?:de\s+)?(?:lei|leu|RON)(?![\p{L}])`;
const rangeTail = String.raw`(?:(?:\s*[–-]\s*|\s+(?:la|și|si|sau)\s+)${romanianNumber})`;
const listPrefix = String.raw`(?:${romanianNumber},\s+)*`;
const leiPhrase = new RegExp(
  String.raw`(?<![/\p{L}\d])(${listPrefix}${romanianNumber}${rangeTail}|${romanianNumber})${leiUnit}`,
  'giu'
);
const numberToken = new RegExp(romanianNumber, 'giu');
const nonMoneyPrefix = /(?:art\.|articolul|alin\.|nr\.|pct\.|anexa|în|din)\s*$/iu;

export function parseRomanianNumber(raw: string): number {
  const trimmed = raw.trim();
  const scaleMatch = /\s+(milioane|milion|mii|mie)$/i.exec(trimmed);
  const scale = scaleMatch
    ? scaleMatch[1]!.toLowerCase().startsWith('mili')
      ? 1_000_000
      : 1_000
    : 1;
  const digits = (scaleMatch ? trimmed.slice(0, scaleMatch.index) : trimmed)
    .replace(/[.\u00a0 ]/g, '')
    .replace(',', '.');
  return Number(digits) * scale;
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
    for (const raw of relevant) {
      const value = parseRomanianNumber(raw);
      if (Number.isFinite(value)) amounts.push({ raw, value });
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
  return /\blei\s+vechi\b|\bdenominar\p{L}*|\bROL\b/iu.exec(plainText(text))?.[0] ?? null;
}

export function currencyNote(act: string, title: string, passageTexts: string[]): string | null {
  const currency = actCurrency(act, title);
  if (currency === 'new') return null;
  if (currency === 'uncertain') {
    return 'Notă monedă (act din 2005 fără dată clară în titlu): nu s-a putut determina dacă actul este anterior sau posterior denominării din 1 iulie 2005 (Legea nr. 348/2004). Nu ghici din mărimea sumelor; marchează orice sumă în lei din acest act ca `dated` și cere verificarea ei de către editor.';
  }
  const values = uniqueLeiValues(passageTexts);
  if (values.length === 0) return null;
  return [
    'Notă monedă (lei vechi, act anterior denominării din 1 iulie 2005, Legea nr. 348/2004, 10.000 lei vechi = 1 leu): sumele din acest act sunt în lei vechi. Scrie în articol DOAR suma convertită în lei actuali din lista de mai jos; nu scrie niciodată suma veche și nu menționa „lei vechi” sau „denominare”.',
    ...values.map(
      (value) =>
        `- ${formatRomanianNumber(value)} lei vechi → ${formatLei(value / redenominationFactor)}`
    ),
  ].join('\n');
}
