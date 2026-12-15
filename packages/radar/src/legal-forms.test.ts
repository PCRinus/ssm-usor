import { describe, expect, it } from 'vitest';

import { readAnafResponse } from './anaf';
import {
  anafExclusion,
  anafLegalForm,
  type AnafStanding,
  isSoleTraderForm,
  isSoleTraderName,
  looksLikePublicBody,
} from './legal-forms';

const standing = (overrides: Partial<AnafStanding> = {}): AnafStanding => ({
  formaJuridica: 'SOCIETATE COMERCIALĂ CU RĂSPUNDERE LIMITATĂ',
  formaOrganizare: 'PERSOANA JURIDICA',
  nrRegCom: 'J2020000001001',
  stareInregistrare: 'INREGISTRAT din data 01.02.2020',
  inactive: false,
  struckOffOn: '',
  ...overrides,
});

describe('sole traders', () => {
  it.each([
    'Ionescu Exemplu PFA',
    'IONESCU EXEMPLU P.F.A.',
    'Popa Exemplu Persoană Fizică Autorizată',
    'Popa Exemplu Întreprindere Individuală',
    'POPA EXEMPLU I.I.',
    'Popa Exemplu IF',
    'Cabinet Medical Individual Dr. Exemplu',
    'Cabinet de avocat Exemplu Ion',
  ])('leaves out %s', (name) => {
    expect(isSoleTraderName(name)).toBe(true);
  });

  it.each(['Exemplu Impex SRL', 'Casa IF Design SRL', 'Tribunalul Exemplu'])('keeps %s', (name) => {
    expect(isSoleTraderName(name)).toBe(false);
  });

  it("reads ONRC's forms of natural persons", () => {
    expect(['PF', 'PFA', 'II', 'IF', 'AF'].every(isSoleTraderForm)).toBe(true);
    expect(isSoleTraderForm('SRL')).toBe(false);
  });
});

describe("ANAF's standing", () => {
  it('leaves out a PFA by its F register number, though ANAF leaves its form empty', () => {
    expect(
      anafExclusion('Exemplu Ion', standing({ formaJuridica: '', nrRegCom: 'F2020000002002' }))
    ).toBe('sole_trader');
  });

  it('leaves out a struck-off and an inactive firm', () => {
    expect(
      anafExclusion('Exemplu SRL', standing({ stareInregistrare: 'RADIERE din data 29.03.2002' }))
    ).toBe('struck_off');
    expect(anafExclusion('Exemplu SRL', standing({ inactive: true }))).toBe('inactive');
    expect(anafExclusion('Exemplu SRL', standing())).toBeNull();
  });

  it('names the legal form briefly, and a public body as such', () => {
    expect(anafLegalForm('Exemplu SRL', standing())).toBe('SRL');
    expect(
      anafLegalForm('Exemplu SA', standing({ formaJuridica: 'SOCIETATE COMERCIALĂ PE ACŢIUNI' }))
    ).toBe('SA');
    const body = standing({ formaJuridica: '', formaOrganizare: '', nrRegCom: '' });
    expect(anafLegalForm('COMUNA EXEMPLU', body)).toBe('institutie_publica');
    expect(anafLegalForm('ASOCIATIA EXEMPLU', body)).toBeNull();
    expect(looksLikePublicBody('Școala Gimnazială nr. 1 Exemplu')).toBe(true);
  });
});

describe("ANAF's response", () => {
  const entry = (cui: number, overrides: Record<string, unknown> = {}) => ({
    date_generale: {
      cui,
      denumire: 'EXEMPLU PRODUCȚIE SRL',
      nrRegCom: 'J2015000001001',
      cod_CAEN: '1071',
      stare_inregistrare: 'INREGISTRAT din data 01.02.2015',
      telefon: '0230000000',
      forma_juridica: 'SOCIETATE COMERCIALĂ CU RĂSPUNDERE LIMITATĂ',
      forma_organizare: 'PERSOANA JURIDICA',
      iban: '',
      data_inregistrare: '2015-02-01',
      ...overrides,
    },
    stare_inactiv: { statusInactivi: false, dataRadiere: '' },
    adresa_sediu_social: {
      sdenumire_Localitate: 'Sat Exemplu Com. Exemplu',
      sdenumire_Strada: 'Str. Principală',
      snumar_Strada: '5',
      sdetalii_Adresa: 'Bl. 3, Sc. A, Ap. 12',
      scod_JudetAuto: 'SV',
    },
  });

  it('reads the seat, the CAEN code and a landline', () => {
    const [record] = readAnafResponse({ found: [entry(90000014)], notFound: [] });
    expect(record).toEqual({
      cui: '90000014',
      details: {
        cui: '90000014',
        name: 'EXEMPLU PRODUCȚIE SRL',
        legalForm: 'SRL',
        caenCode: '1071',
        countyCode: 'SV',
        locality: 'Exemplu',
        addressLine: 'Str. Principală, nr. 5',
      },
      exclusion: null,
      phone: '+40230000000',
      registeredOn: '2015-02-01',
    });
  });

  it('keeps the registered company mobile without ingesting a contact person', () => {
    const [company] = readAnafResponse({
      found: [entry(90000014, { telefon: '0721 000 000', persoana_contact: 'Contact exemplu' })],
    });
    expect(company?.phone).toBe('+40721000000');
    expect(JSON.stringify(company)).not.toContain('Contact exemplu');
  });

  it('accepts a cooperative registered as a legal person', () => {
    const [record] = readAnafResponse({
      found: [
        entry(90000014, {
          telefon: '0040721000000',
          nrRegCom: 'C02/123/2015',
          forma_juridica: 'COOPERATIVĂ AGRICOLĂ',
          forma_organizare: 'Persoană juridică',
        }),
      ],
    });
    expect(record?.phone).toBe('+40721000000');
  });

  it('drops the number when ANAF reports inactivity', () => {
    const firm = entry(90000014, { telefon: '0721000000' });
    firm.stare_inactiv.statusInactivi = true;
    const [record] = readAnafResponse({ found: [firm] });
    expect(record?.exclusion).toBe('inactive');
    expect(record?.phone).toBeNull();
  });

  it.each([
    { nrRegCom: 'F2026000000001' },
    { nrRegCom: '' },
    { forma_organizare: 'PERSOANA FIZICA' },
    { forma_organizare: '' },
    { forma_juridica: 'PFA' },
    { denumire: 'EXEMPLU II' },
    { denumire: 'EXEMPLU IF' },
    { denumire: 'CABINET MEDICAL INDIVIDUAL EXEMPLU' },
    { stare_inregistrare: 'RADIERE din data 01.06.2026' },
  ])('does not take a mobile from an excluded or unconfirmed company %j', (overrides) => {
    const [record] = readAnafResponse({
      found: [entry(90000014, { telefon: '0721000000', ...overrides })],
    });
    expect(record?.phone).toBeNull();
  });

  it('keeps a public body without a CAEN code, and drops a mobile', () => {
    const [record] = readAnafResponse({
      found: [
        entry(90000022, {
          denumire: 'COMUNA EXEMPLU',
          nrRegCom: '',
          cod_CAEN: null,
          forma_juridica: '',
          forma_organizare: '',
          telefon: '0740000000',
        }),
      ],
    });
    expect(record?.details?.legalForm).toBe('institutie_publica');
    expect(record?.details?.caenCode).toBeNull();
    expect(record?.phone).toBeNull();
  });
});
