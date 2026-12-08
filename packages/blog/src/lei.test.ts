import { describe, expect, it } from 'vitest';

import {
  actYear,
  currencyNote,
  extractLeiAmounts,
  formatLei,
  formatRomanianNumber,
  oldLeiMention,
  parseRomanianNumber,
} from './lei';

describe('actYear', () => {
  it('reads the four-digit year from an act id', () => {
    expect(actYear('oug-99-2000')).toBe(2000);
    expect(actYear('omai-712-2005')).toBe(2005);
    expect(actYear('hg-1425-2006')).toBe(2006);
  });

  it('rejects malformed act ids', () => {
    expect(() => actYear('oug-99')).toThrow(/not an act id/);
  });
});

describe('Romanian number formatting and parsing', () => {
  it('formats numbers and lei amounts in Romanian style', () => {
    expect(formatRomanianNumber(150)).toBe('150');
    expect(formatRomanianNumber(1_500)).toBe('1.500');
    expect(formatRomanianNumber(15_000_000)).toBe('15.000.000');
    expect(formatRomanianNumber(1.55)).toBe('1,55');
    expect(formatLei(1)).toBe('1 leu');
    expect(formatLei(1_500)).toBe('1.500 lei');
    expect(formatLei(2_500)).toBe('2.500 lei');
  });

  it('parses dotted, spaced, decimal and word-scaled numbers', () => {
    expect(parseRomanianNumber('15.000.000')).toBe(15_000_000);
    expect(parseRomanianNumber('25 000 000')).toBe(25_000_000);
    expect(parseRomanianNumber('1.500,50')).toBe(1_500.5);
    expect(parseRomanianNumber('15 milioane')).toBe(15_000_000);
    expect(parseRomanianNumber('25 de milioane')).toBe(25_000_000);
    expect(parseRomanianNumber('25 de mii')).toBe(25_000);
    expect(parseRomanianNumber('1,5 milioane')).toBe(1_500_000);
  });
});

describe('extractLeiAmounts', () => {
  it.each([
    ['de la 15.000.000 lei la 25.000.000 lei', [15_000_000, 25_000_000]],
    ['de la 15.000.000 la 25.000.000 lei', [15_000_000, 25_000_000]],
    ['amenda este de **1.500–2.500 lei**', [1_500, 2_500]],
    ['între **1.500** și **2.500 de lei**', [1_500, 2_500]],
    ['500, 1.000 și 1.500 lei', [500, 1_000, 1_500]],
    ['15 milioane de lei', [15_000_000]],
    ['25 de milioane lei', [25_000_000]],
    ['25 de milioane de lei', [25_000_000]],
    ['20 de mii de lei', [20_000]],
    ['de la 5 la 10 milioane lei', [5_000_000, 10_000_000]],
    ['de la 5 la 25 de milioane de lei', [5_000_000, 25_000_000]],
    ['între 15 și 25 de milioane lei', [15_000_000, 25_000_000]],
    ['5–10 milioane lei', [5_000_000, 10_000_000]],
    ['de la 500 la 1 milion de lei', [500, 1_000_000]],
    ['de la 500 la 1,5 milioane lei', [500, 1_500_000]],
    ['de la 100 la 500 de mii de lei', [100_000, 500_000]],
    ['de la 500 de mii la 1 milion de lei', [500_000, 1_000_000]],
    ['de la 500.000 la 1 milion lei', [500_000, 1_000_000]],
    ['5, 10 sau 15 milioane de lei', [5_000_000, 10_000_000, 15_000_000]],
    ['1 leu', [1]],
    ['O.U.G. nr. 99/2000, art. 10, 1.500 lei', [1_500]],
    ['art. 10 și 1.500 lei', [1_500]],
    ['2–4 litri de apă și 1.500–2.500 lei', [1_500, 2_500]],
    ['colegiu, ulei și alegere', []],
  ])('reads %s', (text, expected) => {
    expect(extractLeiAmounts(text).map((item) => item.value)).toEqual(expected);
  });

  it('carries the inherited scale word onto the first amount in a range', () => {
    expect(extractLeiAmounts('de la 5 la 10 milioane lei')).toEqual([
      { raw: '5 milioane', value: 5_000_000 },
      { raw: '10 milioane', value: 10_000_000 },
    ]);
  });
});

describe('oldLeiMention', () => {
  it('catches mentions of old currency or redenomination, matching ROL case-sensitively only', () => {
    expect(oldLeiMention('15.000.000 lei vechi')).toBe('lei vechi');
    expect(oldLeiMention('15.000.000 LEI VECHI')).toBe('LEI VECHI');
    expect(oldLeiMention('după denominarea din 2005')).toBe('denominarea');
    expect(oldLeiMention('Denominare monetară')).toBe('Denominare');
    expect(oldLeiMention('în ROL')).toBe('ROL');
    expect(oldLeiMention('are un rol important')).toBeNull();
    expect(oldLeiMention('Rol esențial în prevenire')).toBeNull();
    expect(oldLeiMention('amendă de 1.500–2.500 lei')).toBeNull();
  });
});

describe('currencyNote', () => {
  it('lists deterministic conversions for an act marked lei: old', () => {
    const note = currencyNote('oug-99-2000', 'old', [
      'se sancționează cu amendă de la 15.000.000 lei la 25.000.000 lei.',
    ]);
    expect(note).toContain('Notă monedă (lei vechi');
    expect(note).toContain('- 15.000.000 lei vechi → 1.500 lei');
    expect(note).toContain('- 25.000.000 lei vechi → 2.500 lei');
  });

  it('returns null when lei: new is set, when there are no lei amounts, or when the act is post-2005', () => {
    expect(
      currencyNote('lege-53-2003', 'new', ['amendă de la 5.000 lei la 10.000 lei.'])
    ).toBeNull();
    expect(currencyNote('omai-712-2005', undefined, ['Instruirea durează 8 ore.'])).toBeNull();
    expect(currencyNote('oug-99-2000', 'old', ['Fără sume în bani.'])).toBeNull();
    expect(currencyNote('lege-319-2006', undefined, ['amendă de 5.000 lei.'])).toBeNull();
  });

  it('throws when an act dated up to 2005 holds lei amounts and omits lei', () => {
    expect(() =>
      currencyNote('lege-53-2003', undefined, ['amendă de la 5.000 lei la 10.000 lei.'])
    ).toThrow(/lege-53-2003.*lei: old.*lei: new/);
    expect(() => currencyNote('omai-712-2005', undefined, ['amendă de 5.000 lei.'])).toThrow(
      /omai-712-2005.*2005/
    );
  });

  it('throws when lei: old produces a converted amount under 1 leu', () => {
    expect(() =>
      currencyNote('lege-53-2003', 'old', ['amendă de la 5.000 lei la 10.000 lei.'])
    ).toThrow(/lege-53-2003.*less than 1 leu/);
  });

  it('allows a conversion that yields exactly 1 leu', () => {
    expect(currencyNote('oug-99-2000', 'old', ['taxă de 10.000 lei.'])).toContain(
      '- 10.000 lei vechi → 1 leu'
    );
  });
});
