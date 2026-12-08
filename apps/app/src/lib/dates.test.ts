import { describe, expect, it } from 'vitest';

import {
  dateToIso,
  formatDate,
  formatRoDate,
  formatRomanianDay,
  isOptionalIsoDate,
  isoToDate,
  parseRoDate,
} from './dates';

describe('calendar dates', () => {
  it('round-trips ISO dates through local Date objects', () => {
    const date = isoToDate('2020-03-01')!;
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2020, 2, 1]);
    expect(dateToIso(date)).toBe('2020-03-01');
    expect(isoToDate('2021-02-29')).toBeUndefined();
    expect(isoToDate('1.3.2020')).toBeUndefined();
  });

  it('formats ISO dates in Romanian', () => {
    expect(formatDate('2020-03-01')).toBe('1 mar. 2020');
  });

  it('formats for display and parses what people type', () => {
    expect(formatRoDate('2020-03-01')).toBe('01.03.2020');
    expect(formatRoDate('')).toBe('');
    expect(parseRoDate('01.03.2020')).toBe('2020-03-01');
    expect(parseRoDate('1.3.2020')).toBe('2020-03-01');
    expect(parseRoDate(' 01/03/2020 ')).toBe('2020-03-01');
    expect(parseRoDate('01-03-2020')).toBe('2020-03-01');
  });

  it.each(['', '01.03', '31.02.2020', '2020-03-01', '01.03.20', 'azi'])('rejects %s', (text) => {
    expect(parseRoDate(text)).toBeNull();
  });

  it('takes an optional date as empty or a real day, and nothing typed halfway', () => {
    expect(isOptionalIsoDate('')).toBe(true);
    expect(isOptionalIsoDate('2020-03-01')).toBe(true);
    expect(isOptionalIsoDate('2021-02-29')).toBe(false);
    expect(isOptionalIsoDate('01.03.20')).toBe(false);
  });

  it('formats UTC timestamps using the Romanian calendar day', () => {
    expect(formatRomanianDay('2026-12-08T22:30:00Z')).toBe('09.12.2026');
    expect(formatRomanianDay('2026-12-08T21:59:59Z')).toBe('08.12.2026');
    expect(formatRomanianDay('2026-07-08T21:30:00Z')).toBe('09.07.2026');
  });
});
