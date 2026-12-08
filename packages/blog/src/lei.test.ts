import { describe, expect, it } from 'vitest';

import {
  actCurrency,
  currencyNote,
  extractLeiAmounts,
  formatLei,
  formatRomanianNumber,
  oldLeiMention,
  parseActDate,
  parseRomanianNumber,
} from './lei';

describe('parseActDate', () => {
  it('reads Romanian written dates and numeric dates', () => {
    expect(parseActDate('ORDIN nr. 712 din 23 iunie 2005 pentru aprobarea')).toBe('2005-06-23');
    expect(parseActDate('HOTĂRÂRE nr. 1.425 din 11 octombrie 2006')).toBe('2006-10-11');
    expect(parseActDate('ORDIN nr. 50 din 05.03.2005')).toBe('2005-03-05');
  });

  it('ignores dates from other years when expectedYear is given', () => {
    expect(
      parseActDate(
        'HOTĂRÂRE nr. 500/2005 pentru modificarea H.G. nr. 10 din 15 februarie 2004',
        2005
      )
    ).toBeNull();
    expect(
      parseActDate(
        'ORDIN nr. 786 din 2 septembrie 2005 pentru modificarea Ordinului nr. 712 din 23 iunie 2005',
        2005
      )
    ).toBe('2005-09-02');
  });

  it('rejects impossible calendar dates', () => {
    expect(parseActDate('ORDIN nr. 1 din 31 februarie 2005')).toBeNull();
  });
});

describe('actCurrency', () => {
  it('treats pre-2005 acts as old lei and post-2005 acts as new lei', () => {
    expect(actCurrency('oug-99-2000', 'ORDONANȚĂ DE URGENȚĂ nr. 99 din 29 iunie 2000')).toBe('old');
    expect(actCurrency('lege-90-1996', 'LEGE nr. 90/1996')).toBe('old');
    expect(actCurrency('hg-1425-2006', 'HOTĂRÂRE nr. 1425 din 11 octombrie 2006')).toBe('new');
  });

  it('decides 2005 acts by their date relative to 1 July 2005', () => {
    expect(actCurrency('omai-712-2005', 'ORDIN nr. 712 din 23 iunie 2005')).toBe('old');
    expect(actCurrency('lege-100-2005', 'LEGE nr. 100 din 30 iunie 2005')).toBe('old');
    expect(actCurrency('lege-101-2005', 'LEGE nr. 101 din 1 iulie 2005')).toBe('new');
    expect(actCurrency('omai-786-2005', 'ORDIN nr. 786 din 2 septembrie 2005')).toBe('new');
  });

  it('marks a 2005 act as uncertain when its date is absent from the title', () => {
    expect(actCurrency('omai-712-2005', 'ORDIN nr. 712/2005')).toBe('uncertain');
    expect(
      actCurrency(
        'hg-500-2005',
        'HOTĂRÂRE nr. 500/2005 pentru modificarea H.G. nr. 10 din 15 februarie 2004'
      )
    ).toBe('uncertain');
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
    ['1 leu', [1]],
    ['O.U.G. nr. 99/2000, art. 10, 1.500 lei', [1_500]],
    ['art. 10 și 1.500 lei', [1_500]],
    ['2–4 litri de apă și 1.500–2.500 lei', [1_500, 2_500]],
    ['colegiu, ulei și alegere', []],
  ])('reads %s', (text, expected) => {
    expect(extractLeiAmounts(text).map((item) => item.value)).toEqual(expected);
  });
});

describe('oldLeiMention', () => {
  it('catches mentions of old currency or redenomination', () => {
    expect(oldLeiMention('15.000.000 lei vechi')).toBe('lei vechi');
    expect(oldLeiMention('după denominarea din 2005')).toBe('denominarea');
    expect(oldLeiMention('în ROL')).toBe('ROL');
    expect(oldLeiMention('amendă de 1.500–2.500 lei')).toBeNull();
  });
});

describe('currencyNote', () => {
  it('lists deterministic conversions for an old-lei act with amounts', () => {
    const note = currencyNote('oug-99-2000', 'ORDONANȚĂ DE URGENȚĂ nr. 99 din 29 iunie 2000', [
      'se sancționează cu amendă de la 15.000.000 lei la 25.000.000 lei.',
    ]);
    expect(note).toContain('Notă monedă (lei vechi');
    expect(note).toContain('- 15.000.000 lei vechi → 1.500 lei');
    expect(note).toContain('- 25.000.000 lei vechi → 2.500 lei');
  });

  it('omits the note when an old-lei act has no amounts or when the act is post-2005', () => {
    expect(
      currencyNote('omai-712-2005', 'ORDIN nr. 712 din 23 iunie 2005', [
        'Instruirea durează 8 ore.',
      ])
    ).toBeNull();
    expect(
      currencyNote('lege-319-2006', 'LEGE nr. 319 din 14 iulie 2006', ['amendă de 5.000 lei.'])
    ).toBeNull();
  });

  it('flags an undated 2005 act for the reviewer', () => {
    const note = currencyNote('hg-500-2005', 'HOTĂRÂRE nr. 500/2005', ['amendă de 5.000 lei.']);
    expect(note).toContain('act din 2005 fără dată clară în titlu');
    expect(note).toContain('`dated`');
  });
});
