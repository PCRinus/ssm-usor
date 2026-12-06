import type { RadarItem, RadarSignal } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import {
  mailHref,
  radarSentence,
  rowSignals,
  safeWebUrl,
  telHref,
  websiteLabel,
} from './radar-signal';

const base = { happenedOn: '2026-11-12', sourceUrl: null, strength: 1 } as const;

const hiring = (
  facts: Partial<Extract<RadarSignal, { kind: 'angajeaza' }>['facts']> = {}
): RadarSignal => ({
  ...base,
  kind: 'angajeaza',
  source: 'anofm',
  facts: {
    occupation: 'dulgher',
    openPositions: 3,
    workLocality: 'Rădăuți',
    workCountyCode: 'SV',
    offerId: 1,
    ...facts,
  },
});

describe('radarSentence', () => {
  it('counts the open positions and names where the work is', () => {
    expect(radarSentence(hiring(), 'SV')).toBe(
      'Are 3 locuri de muncă libere pentru dulgher, în Rădăuți.'
    );
    expect(radarSentence(hiring({ openPositions: 1 }), 'SV')).toBe(
      'Are 1 loc de muncă liber pentru dulgher, în Rădăuți.'
    );
    expect(radarSentence(hiring({ openPositions: 20 }), 'SV')).toBe(
      'Are 20 de locuri de muncă libere pentru dulgher, în Rădăuți.'
    );
  });

  it('names the county when the work is outside the zone’s own, and reads an advert without a count', () => {
    expect(radarSentence(hiring({ workLocality: 'Iași', workCountyCode: 'IS' }), 'SV')).toBe(
      'Are 3 locuri de muncă libere pentru dulgher, în Iași (județul Iași).'
    );
    expect(
      radarSentence(hiring({ openPositions: 0, workLocality: null, workCountyCode: null }), 'SV')
    ).toBe('Are un anunț de angajare pentru dulgher.');
  });

  it('adds what the import knows of the employer after the offer', () => {
    expect(
      radarSentence(hiring({ employees: 1, employeesYear: 2025, registeredOn: '2025-03-14' }), 'SV')
    ).toBe(
      'Are 3 locuri de muncă libere pentru dulgher, în Rădăuți. Avea 1 angajat în bilanțul pe 2025. Firmă înregistrată în martie 2025.'
    );
    expect(radarSentence(hiring({ employees: 2, employeesYear: 2025 }), 'SV')).toBe(
      'Are 3 locuri de muncă libere pentru dulgher, în Rădăuți. Avea 2 angajați în bilanțul pe 2025.'
    );
    expect(radarSentence(hiring({ employees: 0, employeesYear: 2025 }), 'SV')).toBe(
      'Are 3 locuri de muncă libere pentru dulgher, în Rădăuți. Nu avea niciun angajat în bilanțul pe 2025.'
    );
    expect(radarSentence(hiring({ employees: 4, employeesYear: null }), 'SV')).toBe(
      'Are 3 locuri de muncă libere pentru dulgher, în Rădăuți. Avea 4 angajați în ultimul bilanț.'
    );
  });

  it('names the county of the registered office only when the work is in another one', () => {
    expect(radarSentence(hiring({ registeredCountyCode: 'IS' }), 'SV')).toBe(
      'Are 3 locuri de muncă libere pentru dulgher, în Rădăuți. Sediul e în județul Iași.'
    );
    expect(radarSentence(hiring({ registeredCountyCode: 'B' }), 'SV')).toBe(
      'Are 3 locuri de muncă libere pentru dulgher, în Rădăuți. Sediul e în București.'
    );
    expect(
      radarSentence(
        hiring({ workLocality: 'Voluntari', workCountyCode: 'IF', registeredCountyCode: 'B' }),
        'IF'
      )
    ).toBe('Are 3 locuri de muncă libere pentru dulgher, în Voluntari.');
    expect(radarSentence(hiring({ registeredCountyCode: 'SV' }), 'SV')).toBe(
      'Are 3 locuri de muncă libere pentru dulgher, în Rădăuți.'
    );
    expect(radarSentence(hiring({ registeredCountyCode: 'IS', workCountyCode: null }), 'SV')).toBe(
      'Are 3 locuri de muncă libere pentru dulgher, în Rădăuți.'
    );
  });

  it('gives a new firm’s registration day and its activity', () => {
    expect(
      radarSentence(
        {
          ...base,
          kind: 'firma_noua',
          source: 'onrc',
          facts: { registeredOn: '2026-10-03', caenCode: '1071' },
        },
        'SV'
      )
    ).toMatch(/^Înregistrată la 3 octombrie 2026, activitate: fabricarea pâinii/);
    expect(
      radarSentence(
        {
          ...base,
          kind: 'firma_noua',
          source: 'onrc',
          facts: { registeredOn: '2026-10-03', caenCode: null },
        },
        'SV'
      )
    ).toBe('Înregistrată la 3 octombrie 2026.');
  });

  it('compares the staff of two balance sheets, starting from none', () => {
    const growth = (employeesFrom: number, employeesTo: number): RadarSignal => ({
      ...base,
      kind: 'crestere',
      source: 'mf',
      facts: { yearFrom: 2024, employeesFrom, yearTo: 2025, employeesTo },
    });
    expect(radarSentence(growth(4, 9), 'SV')).toBe(
      'Are 9 angajați în bilanțul pe 2025, față de 4 pe 2024.'
    );
    expect(radarSentence(growth(0, 1), 'SV')).toBe(
      'Are 1 angajat în bilanțul pe 2025, față de niciunul pe 2024.'
    );
  });

  it('names the purchase’s month, title and value', () => {
    const purchase = (valueRon: number | null): RadarSignal => ({
      ...base,
      kind: 'achizitie',
      source: 'seap',
      facts: {
        domain: 'su',
        cpvCode: '71317100-4',
        title: ' Servicii de consultanță PSI ',
        valueRon,
      },
    });
    expect(radarSentence(purchase(24_500), 'SV')).toBe(
      'A cumpărat servicii SU în noiembrie 2026: Servicii de consultanță PSI, în valoare de 24.500 de lei.'
    );
    expect(radarSentence(purchase(null), 'SV')).toBe(
      'A cumpărat servicii SU în noiembrie 2026: Servicii de consultanță PSI.'
    );
  });
});

describe('rowSignals', () => {
  it('leads with the strongest signal, newest first among equals', () => {
    const newest = hiring({ offerId: 3 });
    const strong = { ...hiring({ offerId: 2 }), strength: 2, happenedOn: '2026-06-01' } as const;
    const older = { ...hiring({ offerId: 1 }), happenedOn: '2026-05-01' };
    const item = { signals: [newest, strong, older] } as unknown as RadarItem;
    expect(rowSignals(item)).toEqual([strong, newest, older]);
  });
});

describe('contact links', () => {
  it('opens only a web address', () => {
    expect(safeWebUrl('https://brutaria-sv.ro')).toBe('https://brutaria-sv.ro/');
    expect(safeWebUrl('brutaria-sv.ro')).toBeNull();
    expect(safeWebUrl('http://www.brutaria-sv.ro/')).toBe('http://www.brutaria-sv.ro/');
    expect(safeWebUrl('javascript:alert(1)')).toBeNull();
    expect(safeWebUrl('mailto:office@brutaria-sv.ro')).toBeNull();
    expect(safeWebUrl(null)).toBeNull();
  });

  it('shows a site without its scheme and dials only the digits', () => {
    expect(websiteLabel('https://www.brutaria-sv.ro/')).toBe('brutaria-sv.ro');
    expect(telHref('0230 512 345')).toBe('tel:0230512345');
    expect(telHref('+40 (230) 512-345')).toBe('tel:+40230512345');
    expect(telHref('0230 512 345 / 0722 111 222')).toBe('tel:0230512345');
    expect(telHref('—')).toBeNull();
    expect(mailHref(' office@brutaria-sv.ro ')).toBe('mailto:office@brutaria-sv.ro');
    expect(mailHref('office@brutaria-sv.ro?bcc=x@y.ro')).toBeNull();
  });
});
