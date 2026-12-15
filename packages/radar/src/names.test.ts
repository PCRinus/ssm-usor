import { describe, expect, it } from 'vitest';

import { addDays, addMonths, dayMonthYear, excelSerialDate, sweepBefore } from './dates';
import {
  cleanEmail,
  cleanWebsite,
  countyCodeFromName,
  localityKey,
  localityName,
  nameKey,
} from './names';
import { anafPhone, publishedPhone } from './phones';

describe('localityName', () => {
  it.each([
    ['Orş. Măgurele', 'IF', 'Măgurele'],
    ['Mun. Satu Mare', 'SM', 'Satu Mare'],
    ['Com. Cornăţelu', 'DB', 'Cornățelu'],
    ['Sat Zetea Com. Zetea', 'HR', 'Zetea'],
    ['Sector 2 Mun. Bucureşti', 'B', 'București'],
    ['Sat Ilişeşti, Comuna Ilişeşti', 'SV', 'Ilișești'],
    ['Mamaia Mun. Constanţa', 'CT', 'Mamaia'],
    ['Eforie Nord Orş. Eforie', 'CT', 'Eforie Nord'],
    ['Municipiul Târgu Mureş', 'MS', 'Târgu Mureș'],
    ['Bucureşti Sectorul 6', null, 'București'],
    ['Suceava > SUCEAVA > SUCEAVA', 'SV', 'Suceava'],
    ['Prahova > ORAȘ BUȘTENI > BUȘTENI', 'PH', 'Bușteni'],
    ['Municipiul București > MUNICIPIUL BUCURESTI > BUCURESTI SECTORUL 5', 'B', 'București'],
  ] as const)('reads %s', (raw, county, expected) => {
    expect(localityName(raw, county)).toBe(expected);
  });

  it('gives nothing for an empty field or a placeholder', () => {
    expect(localityName('  ', 'SV')).toBeNull();
    expect(localityName('***localitatea negasita***', 'PH')).toBeNull();
  });
});

describe('keys', () => {
  it('drops legal forms, punctuation and diacritics from a name', () => {
    expect(nameKey('S.C. Brutăria Ţăranului S.R.L.')).toBe('brutaria taranului');
    expect(nameKey('Brutăria Țăranului')).toBe('brutaria taranului');
  });

  it('folds a locality as radar_localities.name_key holds it', () => {
    expect(localityKey('Târgu-Mureș')).toBe('targu mures');
  });

  it('reads a county from its name or code', () => {
    expect(countyCodeFromName('Bucureşti')).toBe('B');
    expect(countyCodeFromName('JUDETUL CARAS-SEVERIN')).toBe('CS');
    expect(countyCodeFromName('sv')).toBe('SV');
    expect(countyCodeFromName('Atlantida')).toBeNull();
  });
});

describe('contacts', () => {
  it('keeps a well-formed e-mail and website only', () => {
    expect(cleanEmail(' Office@Exemplu.ro ')).toBe('office@exemplu.ro');
    expect(cleanEmail('office@exemplu')).toBeNull();
    expect(cleanWebsite('www.exemplu.ro')).toBe('http://www.exemplu.ro');
    expect(cleanWebsite('https://exemplu.ro/contact')).toBe('https://exemplu.ro/contact');
    expect(cleanWebsite('nu are')).toBeNull();
  });

  it('keeps a phone as published, tidied', () => {
    expect(publishedPhone('0230-123.456')).toBe('0230 123 456');
    expect(publishedPhone('0230 123 456 / 0740 000 000')).toBeNull();
    expect(publishedPhone('sunați')).toBeNull();
  });

  it('accepts one Romanian mobile only for a company, and landlines for all eligible organisations', () => {
    for (const raw of [
      '0740123456',
      '0740/123456',
      '0740 / 123 456',
      '+40 740 123 456',
      '0040 740 123 456',
      '40740123456',
      '740123456',
    ]) {
      expect(anafPhone(raw, true)).toBe('+40740123456');
      expect(anafPhone(raw, false)).toBeNull();
    }
    expect(anafPhone('0230/123456', false)).toBe('+40230123456');
    expect(anafPhone('0230123456', false)).toBe('+40230123456');
    expect(anafPhone('+40 330 123 456', true)).toBe('+40330123456');
  });

  it.each([
    '',
    '0740 000',
    '0740/000/000',
    '/0740123456',
    '0740123456/',
    '0230123456/0240123456',
    '+39 333 123 4567',
    '0740 123 456 / 0740 999 999',
    '0740 000 000 int. 5',
    'telefon 0740 000 000',
    '0800 123 456',
  ])('rejects unusable ANAF contact %s', (value) => {
    expect(anafPhone(value, true)).toBeNull();
  });
});

describe('dates', () => {
  it('adds months without running past the month end', () => {
    expect(addMonths('2026-03-31', 1)).toBe('2026-04-30');
    expect(addMonths('2026-12-06', 12)).toBe('2027-12-06');
    expect(addMonths('2024-02-29', 12)).toBe('2025-02-28');
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30');
    expect(sweepBefore('2026-12-06')).toBe('2026-12-05');
  });

  it("reads a spreadsheet's serial date as the day it names", () => {
    expect(excelSerialDate(46204.33866898148)).toBe('2026-07-01');
    expect(excelSerialDate(46204.99)).toBe('2026-07-01');
    expect(excelSerialDate(0)).toBeNull();
  });

  it("reads ONRC's day/month/year", () => {
    expect(dayMonthYear('14/08/2026 09:23:04')).toBe('2026-08-14');
    expect(dayMonthYear('31/02/2026')).toBeNull();
  });
});
