const fixedHolidays = [
  '01-01',
  '01-02',
  '01-06',
  '01-07',
  '01-24',
  '05-01',
  '06-01',
  '08-15',
  '11-30',
  '12-01',
  '12-25',
  '12-26',
];

const orthodoxEasterByYear: Readonly<Record<number, string>> = {
  2026: '2026-04-12',
  2027: '2027-05-02',
  2028: '2028-04-16',
};

export function addCalendarDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const romanianPublicHolidays: Readonly<Record<number, readonly string[]>> =
  Object.fromEntries(
    Object.entries(orthodoxEasterByYear).map(([year, easter]) => [
      year,
      [
        ...new Set([
          ...fixedHolidays.map((day) => `${year}-${day}`),
          ...[-2, 0, 1, 49, 50].map((offset) => addCalendarDays(easter, offset)),
        ]),
      ].sort(),
    ])
  );

// Julian computus covers dates outside the published holiday table under the same holiday rules.
function orthodoxEaster(year: number) {
  const epact = (19 * (year % 19) + 15) % 30;
  const correction = (2 * (year % 4) + 4 * (year % 7) - epact + 34) % 7;
  const daysFromMarch = epact + correction + 114;
  const month = Math.floor(daysFromMarch / 31);
  const day = (daysFromMarch % 31) + 1;
  const julianDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const calendarOffset = Math.floor(year / 100) - Math.floor(year / 400) - 2;
  return addCalendarDays(julianDate, calendarOffset);
}

export function isRomanianWorkingDay(day: string) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  const year = Number(day.slice(0, 4));
  const holidays = romanianPublicHolidays[year];
  if (holidays) return !holidays.includes(day);
  return (
    !fixedHolidays.includes(day.slice(5)) &&
    ![-2, 0, 1, 49, 50].some((offset) => addCalendarDays(orthodoxEaster(year), offset) === day)
  );
}

export function addRomanianWorkingDays(day: string, count: number) {
  let current = day;
  let remaining = count;
  while (remaining > 0) {
    current = addCalendarDays(current, 1);
    if (isRomanianWorkingDay(current)) remaining -= 1;
  }
  return current;
}

const romanianDayFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Bucharest',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function romanianCalendarDay(moment: Date | string) {
  return romanianDayFormat.format(new Date(moment));
}
