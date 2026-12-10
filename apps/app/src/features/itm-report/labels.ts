import {
  type CountyCode,
  countyNames,
  type ItmReportColumnKey,
  type ItmReportColumnKind,
  type ItmReportFormat,
  itmReportFormatRules,
  type ItmReportSemester,
  printedDate,
} from '@ssm-usor/contracts';

const romanNumeral = { 1: 'I', 2: 'II' } as const;
const months = { 1: 'ian.–iun.', 2: 'iul.–dec.' } as const;

export const semesterName = ({ year, half }: ItmReportSemester) =>
  `semestrul ${romanNumeral[half]} ${year}`;

export const semesterOptionLabel = (semester: ItmReportSemester) =>
  `Semestrul ${romanNumeral[semester.half]} ${semester.year} (${months[semester.half]})`;

export const semesterKey = ({ year, half }: ItmReportSemester) => `${year}-${half}`;

export function semesterFromKey(key: string | undefined): ItmReportSemester | null {
  const match = key?.match(/^(\d{4})-([12])$/);
  return match ? { year: Number(match[1]), half: Number(match[2]) as 1 | 2 } : null;
}

export const sameSemester = (a: ItmReportSemester, b: ItmReportSemester) =>
  a.year === b.year && a.half === b.half;

export const fileKindLabel = (format: ItmReportFormat) =>
  itmReportFormatRules[format].file === 'xlsx' ? 'Excel' : 'Word';

const formatNames: Record<ItmReportFormat, string> = {
  standard: 'Standard, anexa nr. 10',
  timis: 'ITM Timiș',
  bihor: 'ITM Bihor, Iași, Neamț',
  caras_severin: 'ITM Caraș-Severin',
  brasov: 'ITM Brașov, Covasna',
};

export const formatOptionLabel = (format: ItmReportFormat) =>
  `${formatNames[format]} (${fileKindLabel(format)})`;

export const itmOf = (countyCode: CountyCode | null) =>
  countyCode ? `ITM ${countyNames[countyCode]}` : 'ITM';

export function formatOrigin({
  format,
  defaultFormat,
  countyFormat,
  countyCode,
}: {
  format: ItmReportFormat;
  defaultFormat: ItmReportFormat;
  countyFormat: ItmReportFormat;
  countyCode: CountyCode | null;
}) {
  if (!countyCode) {
    return 'Sediul tău nu are județul completat în Date firmă, așa că modelul implicit e cel standard.';
  }
  const county = countyNames[countyCode];
  if (format !== defaultFormat) {
    return `Ales de tine. După sediul tău, din județul ${county}, modelul ar fi ${formatOptionLabel(defaultFormat)}.`;
  }
  if (countyFormat === 'standard') {
    return `Ales după sediul tău, din județul ${county}: ITM ${county} nu are un model propriu.`;
  }
  if (countyFormat !== defaultFormat) {
    return `Ales după sediul tău, din județul ${county}. Modelul propriu al ITM ${county} nu este încă în aplicație.`;
  }
  return `Ales după sediul tău, din județul ${county}. Poți alege și modelul standard (anexa nr. 10).`;
}

export type ScreenColumn = {
  key: Exclude<ItmReportColumnKey, 'beneficiary'>;
  header: string;
  title: string;
  wrap?: string;
};

export const screenColumns: readonly ScreenColumn[] = [
  {
    key: 'activities',
    header: 'Activități (art. 15 alin. 1)',
    title: 'Activități desfășurate',
    wrap: 'min-w-72',
  },
  { key: 'caen', header: 'CAEN', title: 'Profil (cod CAEN)' },
  { key: 'employees', header: 'Total angajați', title: 'Total angajați' },
  { key: 'participants', header: 'Participanți', title: 'Participanți la instruire' },
  { key: 'eventsYes', header: 'Evenimente: Da', title: 'Evenimente: Da' },
  { key: 'eventsNo', header: 'Nu', title: 'Evenimente: Nu' },
  { key: 'minorAccidents', header: 'Accidente ușoare', title: 'Accidente ușoare' },
  { key: 'workAccidents', header: 'Accidente de muncă', title: 'Accidente de muncă' },
  {
    key: 'commuteAccidents',
    header: 'De traseu sau circulație',
    title: 'Accidente de traseu sau de circulație',
  },
  { key: 'dangerousIncidents', header: 'Incidente periculoase', title: 'Incidente periculoase' },
  { key: 'occupationalDiseases', header: 'Boli profesionale', title: 'Boli profesionale' },
  { key: 'cause', header: 'Cauza', title: 'Cauza producerii', wrap: 'min-w-60' },
  { key: 'people', header: 'Cine a lucrat', title: 'Cine a lucrat', wrap: 'min-w-52' },
  { key: 'hours', header: 'Ore alocate', title: 'Ore alocate' },
  { key: 'controls', header: 'Controale ITM', title: 'Controale ITM', wrap: 'min-w-44' },
  { key: 'remarks', header: 'Observații', title: 'Observații', wrap: 'min-w-64' },
];

export const columnTitle = (key: ItmReportColumnKey) =>
  key === 'beneficiary'
    ? 'Beneficiar'
    : (screenColumns.find((column) => column.key === key)?.title ?? key);

const hoursFormat = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 1 });

export function formatValue(kind: ItmReportColumnKind, value: string | number | null) {
  if (value === null || value === '') return null;
  if (typeof value === 'number')
    return kind === 'hours' ? hoursFormat.format(value) : String(value);
  return value;
}

export const hoursUnit = (value: number) => `${hoursFormat.format(value)} h`;

/** What the editor starts from: a decimal comma and no grouping, so it parses back as it is. */
export function editableValue(value: string | number | null) {
  if (value === null) return '';
  return typeof value === 'number' ? String(value).replace('.', ',') : value;
}

// A dot before exactly three digits groups thousands, as the table shows them; a decimal has at
// most one digit, so "1.000" can only be a thousand.
const groupedNumber = /^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/;

/** What an owner typed, as the column takes it; undefined when it does not fit. */
export function parseValue(
  kind: ItmReportColumnKind,
  text: string
): string | number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (kind === 'text') return trimmed.length <= 2000 ? trimmed : undefined;
  const normalized = (groupedNumber.test(trimmed) ? trimmed.replaceAll('.', '') : trimmed).replace(
    ',',
    '.'
  );
  if (kind === 'count') {
    if (!/^\d+$/.test(normalized)) return undefined;
    const count = Number(normalized);
    return count <= 1_000_000 ? count : undefined;
  }
  if (!/^\d+(\.\d)?$/.test(normalized)) return undefined;
  const hours = Number(normalized);
  return hours <= 100_000 ? hours : undefined;
}

export const valueHint: Record<ItmReportColumnKind, string | undefined> = {
  text: undefined,
  count: 'un număr întreg',
  hours: 'cel mult o zecimală, de exemplu 4,5',
};

export const invalidValue: Record<ItmReportColumnKind, string> = {
  text: 'Textul are cel mult 2000 de caractere.',
  count: 'Scrie un număr întreg, fără zecimale.',
  hours: 'Scrie orele cu cel mult o zecimală, de exemplu 4,5.',
};

/** An empty cell, or a 0 the app counted from nothing it holds. */
export const isEmptyValue = (value: string | number | null) =>
  value === null || value === '' || value === 0;

export const controlTypesTimis = [
  'tematic',
  'campanie',
  'verificare măsuri',
  'autorizări (L126, L319)',
  'determinări de noxe',
  'sesizări',
  'dosare de cercetare',
] as const;

// Each ITM reads these columns its own way (ADR 051, the formats' filling rules).
export function columnRule(format: ItmReportFormat, column: ItmReportColumnKey): string | null {
  const itm = formatNames[format];
  switch (column) {
    case 'cause':
      if (itmReportFormatRules[format].cause === 'code') {
        return `${itm} cere aici codul cauzei din FIAM, cu litera listei, de exemplu a.01.`;
      }
      if (itmReportFormatRules[format].cause === 'textForOneEvent') {
        return `Pentru un singur eveniment, cauza scrisă în FIAM. Pentru mai multe, ${itm} cere aici „conform P.V. cercetare avizat și înregistrat”, cu numărul și data fiecărui proces-verbal.`;
      }
      return format === 'standard'
        ? 'Cauza producerii evenimentului, cum e scrisă în FIAM.'
        : `${itm} cere aici cauza scrisă în FIAM.`;
    case 'controls':
      if (format === 'timis') return `${itm} cere aici tipul controlului din semestru:`;
      if (format === 'bihor') {
        return `${itm} cere aici numărul și data ultimului control din ultimii 3 ani, cu numele inspectorului.`;
      }
      if (format === 'caras_severin') {
        return `${itm} cere aici doar controalele din semestru, cu sancțiunile date.`;
      }
      return 'Controalele ITM la client din semestru.';
    case 'eventsYes':
    case 'eventsNo': {
      const { marks } = itmReportFormatRules[format];
      if (marks) {
        return marks.yes === marks.no
          ? `În fișier apare un ${marks.yes} la Da, dacă au fost evenimente, altfel la Nu.`
          : `În fișier apare ${marks.yes} la Da, dacă au fost evenimente, altfel ${marks.no} la Nu.`;
      }
      return column === 'eventsNo' ? `${itm} cere aici mereu 0.` : 'Suma coloanelor 8–12.';
    }
    default:
      return null;
  }
}

const longDayFormat = new Intl.DateTimeFormat('ro-RO', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export const longDay = (isoDate: string) => longDayFormat.format(new Date(`${isoDate}T00:00:00Z`));

export const shortDay = (isoDate: string) => printedDate(isoDate);
