import {
  companyWords,
  type CountyCode,
  countyCodeSchema,
  foldText,
  romanianCounties,
} from '@ssm-usor/contracts';

// Registers spell ș and ț with the cedilla of older encodings; the product uses the comma below.
export function normalizeDiacritics(value: string) {
  return value.replace(/ş/g, 'ș').replace(/Ş/g, 'Ș').replace(/ţ/g, 'ț').replace(/Ţ/g, 'Ț');
}

export const cleanText = (value: string | null | undefined) => {
  const text = normalizeDiacritics(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text : null;
};

// The key of an organisation's or a place's name: legal form, punctuation, case and diacritics
// removed, so "S.C. Alfa Impex S.R.L." and "Alfa Impex" share one.
export const nameKey = (name: string) => companyWords(name).join(' ');

// radar_localities.name_key; the API looks localities up with the same function.
export const localityKey = (name: string) => foldText(name);

const particles = new Set(['de', 'din', 'la', 'lui', 'cel', 'cea', 'pe', 'sub', 'cu', 'și', 'în']);

export function titleCase(value: string) {
  return value
    .toLocaleLowerCase('ro')
    .split(' ')
    .map((word, index) =>
      index > 0 && particles.has(word)
        ? word
        : word
            .split('-')
            .map((part) => part.charAt(0).toLocaleUpperCase('ro') + part.slice(1))
            .join('-')
    )
    .join(' ');
}

const isCapitals = (value: string) => value === value.toLocaleUpperCase('ro');

const bucharest = 'București';
const unitWords =
  /^(?:mun\.?|municipiul|municipiu|or[sș]\.?|ora[sș]ul|ora[sș]|com\.?|comuna|sat(?:ul)?|loc\.?|localitatea)\s+/iu;

// The locality itself, without the kind of unit before it: ANAF writes "Orș. Măgurele" and
// "Sat Zetea Com. Zetea", ONRC "Sat Zimandcuz, Comuna Zimandu Nou", ANOFM "JUDEȚ > UAT > SAT".
// Bucharest's sectors are one locality.
export function localityName(raw: string | null | undefined, countyCode?: CountyCode | null) {
  let value = cleanText(raw);
  if (!value || /\*|neg[aă]sit/iu.test(value)) return null;
  if (countyCode === 'B' || /^(?:mun\.?|municipiul)\s+bucure[sș]ti\b/iu.test(value))
    return bucharest;
  if (/\bsector(?:ul)?\s*\d/iu.test(value) && /bucure[sș]ti/iu.test(value)) return bucharest;
  const segments = value.split(/\s*[,>]\s*/u).filter(Boolean);
  value = (value.includes('>') ? segments.at(-1) : segments[0]) ?? value;
  const village =
    /^sat(?:ul)?\s+(.+?)\s+(?:com\.?|comuna|or[sș]\.?|ora[sș]|mun\.?|municipiul)\s+.+$/iu.exec(
      value
    ) ?? /^(.+?)\s+(?:com\.|or[sș]\.|mun\.)\s+.+$/iu.exec(value);
  if (village) value = village[1]!;
  for (let previous = ''; previous !== value;) {
    previous = value;
    value = value.replace(unitWords, '');
  }
  value = value.trim();
  if (!value) return null;
  return isCapitals(value) ? titleCase(value) : value;
}

const countyByKey = new Map<string, CountyCode>(
  romanianCounties.map((county) => [foldText(county.name), county.code])
);

export function countyCodeFromName(raw: string | null | undefined) {
  const text = cleanText(raw);
  if (!text) return null;
  const code = countyCodeSchema.safeParse(text.toUpperCase());
  if (code.success) return code.data;
  const key = foldText(text)
    .replace(/^(?:judetul|jud|municipiul|mun)\s+/u, '')
    .trim();
  return countyByKey.get(key) ?? null;
}

export const isValidEmail = (value: string) =>
  /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[a-z]{2,}$/iu.test(value) && value.length <= 254;

export function cleanEmail(raw: string | null | undefined) {
  const value = (raw ?? '')
    .trim()
    .replace(/^mailto:/iu, '')
    .toLowerCase();
  return value && isValidEmail(value) ? value : null;
}

export function cleanWebsite(raw: string | null | undefined) {
  const value = (raw ?? '').trim();
  if (!value || /\s/u.test(value) || value.includes('@')) return null;
  const url = /^https?:\/\//iu.test(value) ? value : `http://${value}`;
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.includes('.')) return null;
    return url.length <= 300 ? url : null;
  } catch {
    return null;
  }
}
