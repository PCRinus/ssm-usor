import { describe, expect, it } from 'vitest';

import {
  dedupe,
  inWindow,
  type NewsItem,
  normalizedTitle,
  numericDate,
  romanianDate,
  touchesWatchedLaw,
  windowStart,
} from './items';

const item = (overrides: Partial<NewsItem>): NewsItem => ({
  source: 'google-news',
  title: 'Titlu',
  url: 'https://example.ro/a',
  date: '2026-12-01',
  ...overrides,
});

describe('the date window', () => {
  it('covers the eight days up to today, today included', () => {
    expect(windowStart('2026-12-02')).toBe('2026-11-25');
    expect(inWindow('2026-11-25', '2026-12-02')).toBe(true);
    expect(inWindow('2026-11-24', '2026-12-02')).toBe(false);
    expect(inWindow('2026-12-02', '2026-12-02')).toBe(true);
  });

  it('leaves out a date after today', () => {
    expect(inWindow('2026-12-03', '2026-12-02')).toBe(false);
  });

  it('crosses a month and a year', () => {
    expect(windowStart('2027-01-03')).toBe('2026-12-27');
  });
});

describe('reading dates', () => {
  it('reads the numeric forms the sites use', () => {
    expect(numericDate('COMUNICAT DE PRESĂ - 23.11.2026')).toBe('2026-11-23');
    expect(numericDate('16-12-2025')).toBe('2025-12-16');
    expect(numericDate('31.02.2026')).toBeNull();
  });

  it('reads Romanian month names, whole or cut short', () => {
    expect(romanianDate('27 noiembrie 2026')).toBe('2026-11-27');
    expect(romanianDate('26  nov. 2026')).toBe('2026-11-26');
    expect(romanianDate('3 Martie 2026')).toBe('2026-03-03');
    expect(romanianDate('ieri')).toBeNull();
  });
});

describe('dedupe', () => {
  it('keeps the first of two items with the same link', () => {
    const kept = dedupe([item({ source: 'inspectia-muncii', title: 'A' }), item({ title: 'B' })]);
    expect(kept.map((each) => each.title)).toEqual(['A']);
  });

  it('treats titles that differ only in diacritics, case and punctuation as one', () => {
    const kept = dedupe([
      item({ source: 'igsu', title: 'Măsuri dispuse în minivacanța de 1 Decembrie', url: 'a' }),
      item({ title: 'Masuri dispuse in minivacanta de 1 decembrie!', url: 'b' }),
      item({ title: 'Măsuri dispuse în minivacanţa de 1 Decembrie', url: 'c' }),
      item({ title: 'Altă știre', url: 'd' }),
    ]);
    expect(kept.map((each) => each.url)).toEqual(['a', 'd']);
  });

  it('normalizes both spellings of ș and ț', () => {
    expect(normalizedTitle('Securităţii şi sănătăţii')).toBe(
      normalizedTitle('Securității și sănătății')
    );
  });
});

describe('touchesWatchedLaw', () => {
  it('finds the watched laws by number or by name, in either spelling', () => {
    expect(touchesWatchedLaw('pentru completarea Legii nr.319/2006')).toBe(true);
    expect(touchesWatchedLaw('Legii securităţii şi sănătăţii în muncă')).toBe(true);
    expect(touchesWatchedLaw('privind apărarea împotriva incendiilor')).toBe(true);
    expect(touchesWatchedLaw('pentru modificarea Legii nr.53/2003 - Codul muncii')).toBe(false);
    expect(touchesWatchedLaw('Legea nr. 1319/2006')).toBe(false);
  });
});
