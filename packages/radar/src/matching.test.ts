import { describe, expect, it } from 'vitest';

import { applyPlaces, applyUnitEmails } from './contacts';
import { listedUnitKey, organizationUnitKey, readUnitRow, unitContactIndex } from './institutii';
import { indexLocalities, mergeContact, organizationProblem } from './organizations';
import {
  latestRelease,
  localitiesFromDivisions,
  matchPlaces,
  type Place,
  readPlace,
} from './overture';
import type { Organization } from './types';

const organization = (overrides: Partial<Organization> = {}): Organization => ({
  cui: '90000014',
  name: 'BRUTĂRIA EXEMPLU SRL',
  legalForm: 'SRL',
  caenCode: '1071',
  countyCode: 'SV',
  locality: 'Rădăuți',
  addressLine: null,
  phone: null,
  email: null,
  website: null,
  position: null,
  ...overrides,
});

const place = (overrides: Partial<Place> = {}): Place => ({
  id: 'p1',
  name: 'Brutăria Exemplu',
  nameKey: 'brutaria exemplu',
  countyCode: 'SV',
  localityKeys: ['radauti'],
  phone: '0230 000 000',
  email: 'contact@exemplu.ro',
  website: 'https://exemplu.ro',
  lat: 47.84,
  lon: 25.91,
  ...overrides,
});

describe('Overture', () => {
  it('takes the newest release from the bucket listing', () => {
    const listing =
      '<Prefix>release/</Prefix><Prefix>release/2026-10-21.0/</Prefix><Prefix>release/2026-11-18.0/</Prefix>';
    expect(latestRelease(listing)).toBe('2026-11-18.0');
  });

  it("files a place under its county's area, its locality and its commune", () => {
    expect(
      readPlace({
        id: 'x',
        name: 'Exemplu Impex',
        locality: 'Gura Humorului',
        uat: 'Gura Humorului',
        region: 'RO-SV',
        phones: ['+40 230 000 000', 'bad'],
        emails: ['nu e mail', 'office@exemplu.ro'],
        websites: null,
        lon: 25.88,
        lat: 47.55,
      })
    ).toMatchObject({
      countyCode: 'SV',
      localityKeys: ['gura humorului'],
      nameKey: 'exemplu impex',
      phone: '+40 230 000 000',
      email: 'office@exemplu.ro',
      website: null,
    });
    expect(readPlace({ id: 'y', name: 'Fără județ', region: null, lon: 1, lat: 1 })).toBeNull();
  });

  it('matches only a name unique on both sides of a locality', () => {
    const one = organization();
    const result = matchPlaces([one], [place()]);
    expect(result.matches.get('90000014')?.id).toBe('p1');

    const twoPlaces = matchPlaces([one], [place(), place({ id: 'p2' })]);
    expect(twoPlaces.matches.size).toBe(0);
    expect(twoPlaces.ambiguous).toBe(1);

    const twoFirms = matchPlaces(
      [one, organization({ cui: '90000022', name: 'Brutăria Exemplu SA' })],
      [place()]
    );
    expect(twoFirms.matches.size).toBe(0);

    expect(matchPlaces([organization({ locality: 'Suceava' })], [place()]).matches.size).toBe(0);
    expect(
      matchPlaces([organization({ name: 'AB SRL' })], [place({ name: 'AB', nameKey: 'ab' })])
        .matches.size
    ).toBe(0);
  });

  it('keeps one centre per name in a county: the larger place, then the more populous', () => {
    const { localities, collisions } = localitiesFromDivisions([
      {
        id: 'a',
        name: 'Poiana',
        region: 'RO-SV',
        class: 'hamlet',
        population: 900,
        lon: 1,
        lat: 1,
      },
      {
        id: 'b',
        name: 'Poiana',
        region: 'RO-SV',
        class: 'village',
        population: 100,
        lon: 2,
        lat: 2,
      },
      {
        id: 'c',
        name: 'Poiana',
        region: 'RO-SV',
        class: 'village',
        population: 300,
        lon: 3,
        lat: 3,
      },
      { id: 'd', name: 'Poiana', region: 'RO-NT', class: 'village', population: 1, lon: 4, lat: 4 },
    ]);
    expect(collisions).toBe(2);
    expect(localities).toEqual([
      { countyCode: 'SV', name: 'Poiana', nameKey: 'poiana', lat: 3, lon: 3 },
      { countyCode: 'NT', name: 'Poiana', nameKey: 'poiana', lat: 4, lon: 4 },
    ]);
  });

  it("gives a matched organisation the place's contacts and position, and takes them back", () => {
    const localities = indexLocalities([
      { countyCode: 'SV', name: 'Rădăuți', nameKey: 'radauti', lat: 47.8, lon: 25.9 },
    ]);
    const withAnafPhone = organization({ phone: { value: '0230 111 111', source: 'anaf' } });
    const matched = applyPlaces([withAnafPhone], new Map([['90000014', place()]]), localities);
    const after = matched.changed[0]!;
    expect(after.phone).toEqual({ value: '0230 000 000', source: 'overture' });
    expect(after.position).toEqual({ lat: 47.84, lon: 25.91, precision: 'exact' });

    const unmatched = applyPlaces([after], new Map(), localities);
    expect(unmatched.changed[0]).toMatchObject({
      phone: null,
      email: null,
      website: null,
      position: { lat: 47.8, lon: 25.9, precision: 'locality' },
    });
  });
});

describe('contacts', () => {
  it("lets a public body's own list outrank a map, and the register's website outrank both", () => {
    const overture = { value: 'a@exemplu.ro', source: 'overture' } as const;
    const institution = { value: 'b@exemplu.ro', source: 'institutii_publice' } as const;
    expect(mergeContact('email', overture, institution)).toBe(institution);
    expect(mergeContact('email', institution, overture)).toBe(institution);
    const onrc = { value: 'http://exemplu.ro', source: 'onrc' } as const;
    expect(mergeContact('website', onrc, { value: 'http://alt.ro', source: 'overture' })).toBe(
      onrc
    );
    expect(
      mergeContact('phone', { value: '1', source: 'anaf' }, { value: '2', source: 'anaf' })?.value
    ).toBe('2');
  });

  it("refuses rows the database's checks would refuse", () => {
    expect(organizationProblem(organization())).toBeNull();
    expect(organizationProblem(organization({ cui: '90000015' }))).toBe('invalid CUI');
    expect(organizationProblem(organization({ caenCode: '107' }))).toBe('CAEN code');
    expect(organizationProblem(organization({ locality: ' ' }))).toBe('locality length');
  });
});

describe('public institutions', () => {
  it('keys a listed unit and a buyer the same way, keeping county and town apart', () => {
    expect(listedUnitKey('AMARU')).toBe('uat:amaru');
    expect(listedUnitKey('ORAS NEHOIU')).toBe('uat:nehoiu');
    expect(listedUnitKey('JUDETUL BUZAU')).toBe('judet:buzau');
    expect(listedUnitKey('MUNICIPIUL BUZAU')).toBe('uat:buzau');
    expect(organizationUnitKey('COMUNA AMARU')).toBe('uat:amaru');
    expect(organizationUnitKey('PRIMARIA COMUNEI AMARU')).toBe('uat:amaru');
    expect(organizationUnitKey('UAT JUDETUL BUZAU')).toBe('judet:buzau');
    expect(organizationUnitKey('SCOALA GIMNAZIALA AMARU')).toBeNull();
  });

  it("gives a council the list's e-mail, unless the list disagrees with itself", () => {
    const row = (unit: string, email: string) => ({
      Județ: '10',
      'Denumire județ': 'JUDETUL BUZAU',
      'Nume UAT': unit,
      'E-mail': email,
    });
    const contacts = [
      readUnitRow(row('AMARU', 'primaria.amaru@exemplu.ro')),
      readUnitRow(row('BECENI', 'a@exemplu.ro')),
      readUnitRow(row('BECENI', 'b@exemplu.ro')),
      readUnitRow(row('BERCA', 'nu are')),
    ].filter((contact) => contact !== null);
    const index = unitContactIndex(contacts);
    const council = organization({
      cui: '90000030',
      name: 'COMUNA AMARU',
      legalForm: 'institutie_publica',
      countyCode: 'BZ',
      locality: 'Amaru',
    });
    const twice = organization({
      cui: '90000049',
      name: 'COMUNA BECENI',
      legalForm: 'institutie_publica',
      countyCode: 'BZ',
      locality: 'Beceni',
    });
    const firm = organization({ name: 'AMARU SRL', countyCode: 'BZ' });
    const applied = applyUnitEmails([council, twice, firm], index);
    expect(applied.matched).toBe(1);
    expect(applied.changed.map((changed) => [changed.cui, changed.email])).toEqual([
      ['90000030', { value: 'primaria.amaru@exemplu.ro', source: 'institutii_publice' }],
    ]);
  });
});
