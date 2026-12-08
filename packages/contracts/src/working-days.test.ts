import { expect, it } from 'vitest';

import {
  addRomanianWorkingDays,
  isRomanianWorkingDay,
  romanianPublicHolidays,
} from './working-days';

it('has a published holiday table for the coming calendar year', () => {
  const nextYear = new Date().getFullYear() + 1;
  expect(
    romanianPublicHolidays[nextYear]?.length,
    `Add the Romanian public holidays for ${nextYear}.`
  ).toBeGreaterThan(0);
});

it('skips Orthodox Easter and Pentecost in each published year', () => {
  expect(romanianPublicHolidays[2026]).toContain('2026-04-12');
  expect(romanianPublicHolidays[2027]).toContain('2027-05-02');
  expect(romanianPublicHolidays[2028]).toContain('2028-04-16');
  expect(addRomanianWorkingDays('2026-04-09', 1)).toBe('2026-04-14');
  expect(addRomanianWorkingDays('2027-04-29', 1)).toBe('2027-05-04');
  expect(addRomanianWorkingDays('2028-04-13', 1)).toBe('2028-04-18');
  expect(addRomanianWorkingDays('2026-05-29', 1)).toBe('2026-06-02');
  expect(addRomanianWorkingDays('2027-06-18', 1)).toBe('2027-06-22');
  expect(addRomanianWorkingDays('2028-06-02', 1)).toBe('2028-06-06');
  expect(romanianPublicHolidays[2028]).toContain('2028-06-04');
});

it.each([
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
])('records the fixed holiday on %s in every published year', (day) => {
  for (const [year, holidays] of Object.entries(romanianPublicHolidays)) {
    expect(holidays).toContain(`${year}-${day}`);
    expect(isRomanianWorkingDay(`${year}-${day}`)).toBe(false);
  }
});

it('skips weekends and fixed holidays across calendar years', () => {
  expect(addRomanianWorkingDays('2026-12-31', 4)).toBe('2027-01-11');
  expect(isRomanianWorkingDay('2027-01-09')).toBe(false);
  expect(isRomanianWorkingDay('2027-01-11')).toBe(true);
  expect(isRomanianWorkingDay('2028-04-14')).toBe(false);
});
