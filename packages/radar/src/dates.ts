export const signalLifeMonths = 12;

export function bucharestDate(at: Date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

function parts(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new Error(`Not a date: ${date}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])] as const;
}

const iso = (year: number, month: number, day: number) =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

// 31 March plus one month is 30 April, not 1 May.
export function addMonths(date: string, months: number) {
  const [year, month, day] = parts(date);
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = (index % 12) + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  return iso(targetYear, targetMonth, Math.min(day, lastDay));
}

export function addDays(date: string, days: number) {
  const [year, month, day] = parts(date);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export const isDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = parts(value);
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) === value;
};

export const signalExpiry = (happenedOn: string) => addMonths(happenedOn, signalLifeMonths);

// The sweep keeps a signal through the day after it expires, so a run late at night never drops
// one the page still showed that day.
export const sweepBefore = (today: string) => addDays(today, -1);

// A spreadsheet date counts days from 30 December 1899 in local wall-clock time, the time of day
// as the fraction.
export function excelSerialDate(serial: number) {
  if (!Number.isFinite(serial) || serial < 1) return null;
  return new Date(Date.UTC(1899, 11, 30 + Math.floor(serial))).toISOString().slice(0, 10);
}

// "13/02/1991" or "14/08/2026 09:23:04" as ONRC writes them.
export function dayMonthYear(value: string) {
  const match = /^(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(value.trim());
  if (!match) return null;
  const date = iso(Number(match[3]), Number(match[2]), Number(match[1]));
  return isDate(date) ? date : null;
}
