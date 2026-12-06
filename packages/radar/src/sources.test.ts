import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { anofmCountyMap, fetchAnofmOffers, offerSignal, readOffers } from './anofm';
import { balanceSheetEditions, type CkanPackage, fileName, newestFirmSnapshot } from './ckan';
import { jsonLines } from './duckdb';
import { employeesColumn, grew, growthSignals, readHeadcounts } from './mf';
import { odsRows } from './ods';
import {
  isNewFirm,
  isSoleTrader,
  newFirmSignal,
  onrcDetails,
  type OnrcFirm,
  scanOnrc,
} from './onrc';
import { purchaseColumns, purchaseDomain, purchaseSignal } from './seap';

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

describe('ANOFM', () => {
  const counties = anofmCountyMap(
    [
      'AB',
      'B',
      'AR',
      'AG',
      'BC',
      'BH',
      'BN',
      'BT',
      'BV',
      'BR',
      'BZ',
      'CS',
      'CJ',
      'CT',
      'CV',
      'DB',
      'DJ',
      'GL',
      'GJ',
      'HR',
      'HD',
      'IL',
      'IS',
      'MM',
      'MH',
      'MS',
      'NT',
      'OT',
      'PH',
      'SM',
      'SJ',
      'SB',
      'SV',
      'TR',
      'TM',
      'TL',
      'VS',
      'VL',
      'VN',
      'CL',
      'GR',
      'IF',
    ].map((code, index) => ({ id: index + 1, code, name: code }))
  );
  const offer = {
    id: 3000001,
    created_at: '2026-12-01 08:00:00',
    employer_name: 'EXEMPLU CONSTRUCT SRL',
    employer_tax_code: '90000014',
    occupation: 'DULGHER',
    open_positions: 3,
    county_id: 33,
    address_locality_name: 'Suceava > MUNICIPIUL RĂDĂUȚI > RĂDĂUȚI',
    job_expiry_date: '2027-01-31',
    contact_phone: '0700000000',
    contact_email: 'persoana@exemplu.ro',
  };

  it("maps ANOFM's own county numbers through its list, and refuses a short list", () => {
    expect(counties.get(33)).toBe('SV');
    expect(() => anofmCountyMap([{ id: 1, code: 'AB' }])).toThrow(/1 counties/);
  });

  it('never keeps the contact published for applicants', () => {
    const { offers } = readOffers([offer]);
    expect(offers[0]).not.toHaveProperty('contact_phone');
    expect(offers[0]).not.toHaveProperty('contact_email');
  });

  it('builds the hiring signal, open until the offer closes', () => {
    const { offers } = readOffers([offer]);
    expect(offerSignal(offers[0]!, counties, '2026-12-06')).toEqual({
      employerName: 'EXEMPLU CONSTRUCT SRL',
      signal: {
        cui: '90000014',
        kind: 'angajeaza',
        strength: 1,
        happenedOn: '2026-12-01',
        expiresOn: '2027-01-31',
        facts: {
          occupation: 'dulgher',
          openPositions: 3,
          workLocality: 'Rădăuți',
          workCountyCode: 'SV',
          offerId: 3000001,
        },
        source: 'anofm',
        sourceRef: '3000001',
        sourceUrl: 'https://mediere.anofm.ro/app/module/mediere/job/3000001',
      },
    });
  });

  it('skips a sole trader, a closed offer and one without a CUI', () => {
    const read = (changes: Record<string, unknown>) =>
      offerSignal(readOffers([{ ...offer, ...changes }]).offers[0]!, counties, '2026-12-06');
    expect(read({ employer_name: 'EXEMPLU ION PFA' })).toEqual({ skipped: 'sole_trader' });
    expect(read({ job_expiry_date: '2026-12-01' })).toEqual({ skipped: 'expired' });
    expect(read({ employer_tax_code: '' })).toEqual({ skipped: 'no_cui' });
    expect(read({ employer_tax_code: '90000015' })).toEqual({ skipped: 'no_cui' });
  });
});

describe('ONRC', () => {
  it('reads the caret file, its cedillas and its dates, and leaves out flats', async () => {
    const firms: OnrcFirm[] = [];
    const scanned = await scanOnrc(fixture('od_firme.csv'), (firm) => firms.push(firm));
    expect(scanned).toEqual({ rows: 4, unreadable: 1 });
    expect(firms[0]).toEqual({
      cui: '90000014',
      name: 'BRUTĂRIA DE PROBĂ S.R.L.',
      legalForm: 'SRL',
      registrationCode: 'J2026000001001',
      registeredOn: '2026-11-20',
      countyCode: 'SV',
      locality: 'Ilișești',
      addressLine: 'Principală, nr. 12',
      website: 'http://www.brutaria-de-proba.ro',
    });
    expect(firms[2]?.locality).toBe('București');
  });

  it('takes legal persons registered in the last 90 days', async () => {
    const firms: OnrcFirm[] = [];
    await scanOnrc(fixture('od_firme.csv'), (firm) => firms.push(firm));
    expect(firms.filter((firm) => isNewFirm(firm, '2026-12-06')).map((firm) => firm.cui)).toEqual([
      '90000014',
    ]);
    const signal = newFirmSignal(firms[0]!, 'https://data.gov.ro/dataset/firme-04-11-2026');
    expect(signal).toMatchObject({
      kind: 'firma_noua',
      happenedOn: '2026-11-20',
      expiresOn: '2027-11-20',
      facts: { registeredOn: '2026-11-20', caenCode: null },
      sourceRef: 'J2026000001001',
    });
    expect(onrcDetails(firms[0]!, '1071')).toMatchObject({ countyCode: 'SV', caenCode: '1071' });
  });

  it('finds the newest snapshot among the datasets', () => {
    const dataset = (name: string, created: string, file = 'od_firme.csv'): CkanPackage => ({
      name,
      title: null,
      metadata_created: created,
      license_id: 'CC-BY-4.0',
      organization: { name: 'onrc' },
      resources: [
        { id: 'r', name: null, url: `https://data.gov.ro/x/download/${file}`, created: null },
      ],
    });
    expect(
      newestFirmSnapshot([
        dataset('firme-19-10-2026', '2026-10-20T09:54:15'),
        dataset('firme-04-11-2026', '2026-11-06T05:13:41'),
        dataset('firme-alte', '2026-12-01T00:00:00'),
      ])?.name
    ).toBe('firme-04-11-2026');
  });
});

describe('balance sheets', () => {
  it('reads the average headcount column from the dictionary', () => {
    expect(
      employeesColumn('CUI;CUI\nCAEN;CAEN\nPierdere neta;i19\nNumar mediu de salariati;i20\n')
    ).toBe('I20');
    expect(() => employeesColumn('CUI;CUI\n')).toThrow();
  });

  it('counts two more employees, or the first, as growth', () => {
    expect(grew(4, 6)).toBe(true);
    expect(grew(4, 5)).toBe(false);
    expect(grew(0, 1)).toBe(true);
    expect(grew(10, 9)).toBe(false);
  });

  it('rates growth from a written 0 strong', () => {
    const signals = growthSignals(
      new Map([
        ['90000014', 0],
        ['90000030', 3],
      ]),
      new Map([
        ['90000014', 4],
        ['90000030', 7],
      ]),
      { from: 2024, to: 2025 },
      { on: '2026-06-11', url: 'https://data.gov.ro/dataset/situatii_financiare_2025' }
    );
    expect(signals.map((signal) => [signal.cui, signal.strength])).toEqual([
      ['90000014', 2],
      ['90000030', 1],
    ]);
  });

  it('compares two years of written headcounts, a blank one being unknown', async () => {
    const before = await readHeadcounts(fixture('web_uu_an2024.txt'), 'I20');
    const after = await readHeadcounts(fixture('web_uu_an2025.txt'), 'I20');
    expect([before.blanks, after.blanks]).toEqual([1, 1]);
    expect(before.employees.has('90000022')).toBe(false);
    const signals = growthSignals(
      before.employees,
      after.employees,
      { from: 2024, to: 2025 },
      { on: '2026-06-11', url: 'https://data.gov.ro/dataset/situatii_financiare_2025' }
    );
    expect(signals.map((signal) => [signal.cui, signal.strength, signal.facts])).toEqual([
      ['90000030', 1, { yearFrom: 2024, employeesFrom: 10, yearTo: 2025, employeesTo: 12 }],
      ['90000057', 2, { yearFrom: 2024, employeesFrom: 0, yearTo: 2025, employeesTo: 1 }],
    ]);
    expect(signals[0]).toMatchObject({
      happenedOn: '2026-06-11',
      expiresOn: '2027-06-11',
      sourceRef: '2025:90000030',
    });
  });

  it('keeps a headcount written in one file when another leaves it blank', async () => {
    const counts = await readHeadcounts(fixture('web_uu_an2025.txt'), 'I20');
    await readHeadcounts(fixture('web_uu_an2024.txt'), 'I20', counts);
    expect(counts.employees.get('90000065')).toBe(5);
    expect(counts.employees.get('90000022')).toBe(1);
  });

  it('keeps the newest edition of each year', () => {
    const dataset = (name: string, created: string, year: number): CkanPackage => ({
      name,
      title: null,
      metadata_created: created,
      license_id: null,
      organization: null,
      resources: [
        {
          id: name,
          name: null,
          url: `https://data.gov.ro/x/download/web_bl_bs_sl_an${year}.txt`,
          created: null,
        },
      ],
    });
    const editions = balanceSheetEditions([
      dataset('situatii_financiare_2024', '2025-06-01', 2024),
      dataset('situatii_financiare_2024_actualizat', '2026-06-24', 2024),
      dataset('situatii_financiare_2025', '2026-06-11', 2025),
    ]);
    expect(editions.get(2024)?.name).toBe('situatii_financiare_2024_actualizat');
    expect(editions.get(2025)?.name).toBe('situatii_financiare_2025');
  });
});

describe('SEAP', () => {
  it('counts a narrow code as the service, a broad one only when the title names it', () => {
    expect(purchaseDomain('71317210-8', 'Servicii de consultanță')).toBe('ssm');
    expect(purchaseDomain('75251110-4', 'Servicii')).toBe('su');
    expect(purchaseDomain('71317000-3', 'Documente specifice de S.S.M și P.S.I.')).toBe('ssm');
    expect(purchaseDomain('79417000-0', 'Servicii PSI și situații de urgență')).toBe('su');
    expect(purchaseDomain('71317000-3', 'Documente de autoritate si evidenta')).toBeNull();
    expect(purchaseDomain('79417000-0', 'Consultanță securitate IT')).toBeNull();
    expect(purchaseDomain('45210000-2', 'Servicii SSM')).toBeNull();
  });

  const header = [
    'Autoritate contractanta',
    'CUI autoritate contractanta',
    'Numar achizitie directa',
    'Data publicare',
    'Denumire achizitie',
    'Cod CPV',
    'Denumire CPV',
    'Tip contract',
    'Valoare achizitie (RON)',
  ];
  const row = {
    'Autoritate contractanta': 'SCOALA GIMNAZIALA NR. 1 EXEMPLU',
    'CUI autoritate contractanta': '90000049',
    'Numar achizitie directa': 'DA90000001',
    'Data publicare': '46204.33866898148',
    'Denumire achizitie': 'Servicii SSM si PSI 12 luni',
    'Cod CPV': '71317210-8',
    'Denumire CPV': 'Servicii de consultanta in domeniul sanatatii si al securitatii (Rev.2)',
    'Tip contract': 'Servicii',
    'Valoare achizitie (RON)': '4800',
  };

  it('tells the purchase files by their header', () => {
    expect(purchaseColumns(header)).not.toBeNull();
    expect(
      purchaseColumns(
        header.map((name) =>
          name === 'Denumire achizitie'
            ? 'Obiectul achizitiei'
            : name.replace('achizitie directa', 'notificare')
        )
      )
    ).not.toBeNull();
    expect(purchaseColumns(['Autoritate contractanta', 'Numar contract'])).toBeNull();
  });

  it('builds the purchase signal from a row', () => {
    const outcome = purchaseSignal(
      row,
      purchaseColumns(header)!,
      '2026-12-06',
      'https://data.gov.ro/dataset/achizitii-publice-2026'
    );
    expect(outcome).toEqual({
      buyerName: 'SCOALA GIMNAZIALA NR. 1 EXEMPLU',
      signal: {
        cui: '90000049',
        kind: 'achizitie',
        strength: 1,
        happenedOn: '2026-07-01',
        expiresOn: '2027-07-01',
        facts: {
          domain: 'ssm',
          cpvCode: '71317210-8',
          title: 'Servicii SSM si PSI 12 luni',
          valueRon: 4800,
        },
        source: 'seap',
        sourceRef: 'DA90000001',
        sourceUrl: 'https://data.gov.ro/dataset/achizitii-publice-2026',
      },
    });
    expect(
      purchaseSignal(
        { ...row, 'Tip contract': 'Furnizare' },
        purchaseColumns(header)!,
        '2026-12-06',
        ''
      )
    ).toEqual({ skipped: 'not_services' });
    expect(purchaseSignal(row, purchaseColumns(header)!, '2027-08-01', '')).toEqual({
      skipped: 'expired',
    });
  });

  it('reads an OpenDocument sheet, repeated cells and dates included', async () => {
    const content = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:spreadsheet>
<table:table table:name="Sheet1">
<table:table-row><table:table-cell office:value-type="string"><text:p>Autoritate contractanta</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>Data publicare</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>Valoare achizitie (RON)</text:p></table:table-cell><table:table-cell table:number-columns-repeated="16000"/></table:table-row>
<table:table-row><table:table-cell office:value-type="string"><text:p>COMUNA<text:s/>EXEMPLU</text:p></table:table-cell><table:table-cell office:value-type="date" office:date-value="2026-04-01T05:50:49"><text:p>01.04.2026</text:p></table:table-cell><table:table-cell office:value-type="float" office:value="1245.8"><text:p>1.245,80</text:p></table:table-cell></table:table-row>
<table:table-row table:number-rows-repeated="1000000"><table:table-cell table:number-columns-repeated="16384"/></table:table-row>
</table:table>
<table:table table:name="Sheet2"><table:table-row><table:table-cell office:value-type="string"><text:p>other</text:p></table:table-cell></table:table-row></table:table>
</office:spreadsheet></office:body></office:document-content>`;
    const dir = mkdtempSync(join(tmpdir(), 'radar-ods-'));
    const path = join(dir, 'sheet.ods');
    writeFileSync(
      path,
      zipSync({
        mimetype: strToU8('application/vnd.oasis.opendocument.spreadsheet'),
        'content.xml': strToU8(content),
      })
    );
    const rows = [];
    for await (const sheetRow of odsRows(path)) rows.push(sheetRow);
    expect(rows).toEqual([
      {
        'Autoritate contractanta': 'COMUNA EXEMPLU',
        'Data publicare': '2026-04-01T05:50:49',
        'Valoare achizitie (RON)': '1245.8',
      },
    ]);
  });
});

describe('DuckDB JSON lines', () => {
  it('keeps a line separator inside a value as text', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'radar-jsonl-'));
    const path = join(dir, 'rows.jsonl');
    writeFileSync(path, '{"Denumire":"Servicii\u2028SSM"}\r\n\n{"Denumire":"PSI"}');
    const rows = [];
    for await (const row of jsonLines(path)) rows.push(row);
    expect(rows).toEqual([{ Denumire: 'Servicii\u2028SSM' }, { Denumire: 'PSI' }]);
  });
});

describe('safety', () => {
  const answering = (page: unknown) => ({
    json: () => Promise.resolve(page),
    download: () => Promise.reject(new Error('not used')),
  });

  it('never calls an empty or unreadable ANOFM answer complete', async () => {
    const empty = await fetchAnofmOffers(answering({ rows: [], total: 0 }), { pauseMs: 0 });
    expect(empty.complete).toBe(false);
    const changed = await fetchAnofmOffers(
      answering({ rows: Array.from({ length: 20 }, () => ({ id: 'x' })), total: 20 }),
      { pageSize: 100, pauseMs: 0 }
    );
    expect(changed.complete).toBe(false);
  });

  it('takes a registration number starting with F for a sole trader', () => {
    expect(
      isSoleTrader({ legalForm: null, name: 'Atelier Proba', registrationCode: 'F33/1/2026' })
    ).toBe(true);
    expect(
      isSoleTrader({ legalForm: null, name: 'Atelier Proba', registrationCode: 'J33/1/2026' })
    ).toBe(false);
  });

  it('keeps a downloaded file inside the cache', () => {
    const resource = { id: 'r1', url: 'https://data.gov.ro/x/..%2F..%2Fescape.csv' } as Parameters<
      typeof fileName
    >[0];
    expect(fileName(resource)).toBe('escape.csv');
  });
});
