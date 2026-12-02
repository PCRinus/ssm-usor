export const sourceIds = [
  'monitor',
  'mmuncii',
  'senate',
  'chamber',
  'inspectia-muncii',
  'itm',
  'igsu',
  'google-news',
] as const;

export type SourceId = (typeof sourceIds)[number];

export const sourceNames: Record<SourceId, string> = {
  monitor: 'Monitorul legislativ',
  mmuncii: 'Ministerul Muncii (transparență decizională)',
  senate: 'Senat',
  chamber: 'Camera Deputaților',
  'inspectia-muncii': 'Inspecția Muncii',
  itm: 'ITM',
  igsu: 'IGSU',
  'google-news': 'Google News',
};

export type NewsItem = {
  source: SourceId;
  // Which site or publisher within the source: "ITM Iași", "Agerpres".
  from?: string;
  title: string;
  url: string;
  // ISO date, in Bucharest.
  date: string;
  excerpt?: string;
  // The official documents the item's page links, read by the scan; the classifier may name one.
  documents?: string[];
  // Set for an item that is itself an official document's page.
  official?: string;
};

export const windowDays = 8;

const day = 86_400_000;

export function windowStart(today: string, days = windowDays) {
  return new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1) * day).toISOString().slice(0, 10);
}

export const inWindow = (date: string, today: string, days = windowDays) =>
  date >= windowStart(today, days) && date <= today;

const isoDate = (year: number, month: number, dayOfMonth: number) => {
  const date = new Date(Date.UTC(year, month - 1, dayOfMonth));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === dayOfMonth
    ? date.toISOString().slice(0, 10)
    : null;
};

export function numericDate(text: string) {
  const match = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/.exec(text);
  return match ? isoDate(Number(match[3]), Number(match[2]), Number(match[1])) : null;
}

const months = [
  'ianuarie',
  'februarie',
  'martie',
  'aprilie',
  'mai',
  'iunie',
  'iulie',
  'august',
  'septembrie',
  'octombrie',
  'noiembrie',
  'decembrie',
];

// The abbreviations are not the names' first letters: noiembrie is "nov.".
const shortMonths = [
  'ian',
  'feb',
  'mar',
  'apr',
  'mai',
  'iun',
  'iul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

export function romanianDate(text: string) {
  const match = /\b(\d{1,2})\s+([a-zăâîșşțţ]+)\.?\s+(\d{4})\b/i.exec(text);
  if (!match) return null;
  const name = ascii(match[2]!.toLowerCase());
  const full = months.indexOf(name);
  const month = full >= 0 ? full : shortMonths.indexOf(name.slice(0, 3));
  return month < 0 ? null : isoDate(Number(match[3]), month + 1, Number(match[1]));
}

export const ascii = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[șş]/gi, 's').replace(/[țţ]/gi, 't');

export const normalizedTitle = (title: string) =>
  ascii(title.toLowerCase())
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// Items come in the sources' order of trust, so the first of two copies is the one kept.
export function dedupe(items: NewsItem[]) {
  const urls = new Set<string>();
  const titles = new Set<string>();
  const kept: NewsItem[] = [];
  for (const item of items) {
    const title = normalizedTitle(item.title);
    if (urls.has(item.url) || (title && titles.has(title))) continue;
    urls.add(item.url);
    if (title) titles.add(title);
    kept.push(item);
  }
  return kept;
}

const watched = [
  /\b319\/2006\b/,
  /\b307\/2006\b/,
  /\b1425\/2006\b/,
  /securitatii si sanatatii in munca/,
  /securitatea si sanatatea in munca/,
  /apararea impotriva incendiilor/,
];

export const touchesWatchedLaw = (title: string) => {
  const plain = ascii(title.toLowerCase()).replace(/\s+/g, ' ');
  return watched.some((pattern) => pattern.test(plain));
};
