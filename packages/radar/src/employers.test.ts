import { describe, expect, it } from 'vitest';

import type { AnafLookup, AnafRecord } from './anaf';
import {
  addEmployerFacts,
  balanceSheetEmployees,
  balanceSheetYear,
  strongReasons,
} from './employers';
import { createMemoryStore } from './store';
import { signalRow } from './supabase-store';
import type { HiringFacts, Organization, Signal } from './types';

const today = '2026-12-06';

const offer = (cui: string, offerId: number, workCountyCode: 'SV' | 'B' = 'SV'): Signal => ({
  cui,
  kind: 'angajeaza',
  strength: 1,
  happenedOn: '2026-12-01',
  expiresOn: '2027-01-31',
  facts: {
    occupation: 'dulgher',
    openPositions: 2,
    workLocality: null,
    workCountyCode,
    offerId,
  },
  source: 'anofm',
  sourceRef: String(offerId),
  sourceUrl: null,
});

const organization = (cui: string): Organization => ({
  cui,
  name: `EXEMPLU ${cui} SRL`,
  legalForm: 'SRL',
  caenCode: '4120',
  countyCode: 'SV',
  locality: 'Suceava',
  addressLine: null,
  phone: null,
  email: null,
  website: null,
  position: null,
});

const anafWith =
  (registeredOn: Record<string, string>): AnafLookup =>
  async (cuis) =>
    new Map(
      cuis.map((cui): [string, AnafRecord] => [
        cui,
        { cui, details: null, exclusion: null, landline: null, registeredOn: registeredOn[cui]! },
      ])
    );

const facts = (signal: Signal) => signal.facts as HiringFacts;

describe('the employer behind a job offer', () => {
  it('asks for the last balance sheet ANAF serves', () => {
    expect(balanceSheetYear('2026-12-06')).toBe(2025);
    expect(balanceSheetYear('2026-07-01')).toBe(2025);
    expect(balanceSheetYear('2026-06-30')).toBe(2024);
  });

  it("reads the average headcount from ANAF's balance sheet, and nothing from a firm without one", () => {
    expect(
      balanceSheetEmployees({
        an: 2025,
        cui: 90000014,
        i: [
          { indicator: 'I19', val_indicator: 0, val_den_indicator: 'Pierdere neta' },
          { indicator: 'I20', val_indicator: 44, val_den_indicator: 'Numar mediu de salariati' },
        ],
      })
    ).toBe(44);
    expect(balanceSheetEmployees({ an: 2025, cui: 90000014, deni: '', i: [] })).toBeNull();
    expect(balanceSheetEmployees({ an: 2025, cui: 90000014 })).toBeNull();
  });

  it('rates an offer strong for few employees, a young small firm or work in another county', () => {
    const base = offer('90000014', 1).facts as HiringFacts;
    const established = {
      ...base,
      employees: 40,
      registeredOn: '2010-01-01',
      registeredCountyCode: 'SV' as const,
    };
    expect(strongReasons(established, today)).toEqual([]);
    expect(strongReasons({ ...established, employees: 2 }, today)).toEqual(['few_employees']);
    expect(strongReasons({ ...established, registeredOn: '2024-12-06' }, today)).toEqual([]);
    expect(
      strongReasons({ ...established, registeredOn: '2024-12-06', employees: 5 }, today)
    ).toEqual(['young']);
    expect(strongReasons({ ...established, workCountyCode: 'B' }, today)).toEqual(['new_site']);
    expect(
      strongReasons({ ...established, registeredCountyCode: 'B', workCountyCode: 'IF' }, today)
    ).toEqual([]);
    expect(
      strongReasons({ ...established, registeredCountyCode: 'IF', workCountyCode: 'B' }, today)
    ).toEqual([]);
    expect(
      strongReasons({ ...established, registeredCountyCode: 'IF', workCountyCode: 'CJ' }, today)
    ).toEqual(['new_site']);
    expect(strongReasons({ ...base, employees: null }, today)).toEqual([]);
  });

  it('rates a young firm strong only while it is small or its headcount is unknown', () => {
    const young = {
      ...(offer('90000014', 1).facts as HiringFacts),
      registeredOn: '2025-02-10',
      registeredCountyCode: 'SV' as const,
    };
    expect(strongReasons({ ...young, employees: 159, employeesYear: 2025 }, today)).toEqual([]);
    expect(strongReasons({ ...young, employees: 10 }, today)).toEqual([]);
    expect(strongReasons({ ...young, employees: 9 }, today)).toEqual(['young']);
    expect(strongReasons({ ...young, employees: null, employeesYear: 2025 }, today)).toEqual([
      'young',
    ]);
    expect(strongReasons(young, today)).toEqual(['young']);
    expect(strongReasons({ ...young, employees: 2 }, today)).toEqual(['few_employees', 'young']);
    expect(strongReasons({ ...young, employees: 159, workCountyCode: 'CJ' }, today)).toEqual([
      'new_site',
    ]);
  });

  it('rates a stored offer again on every run, so a rule change reaches the offers already saved', async () => {
    const store = createMemoryStore();
    await store.saveOrganizations([organization('90000014')]);
    await store.saveSignals([{ ...offer('90000014', 1), strength: 2 }]);
    const { signals } = await addEmployerFacts(
      { store, anaf: anafWith({ '90000014': '2025-02-10' }), today, log: () => {} },
      [offer('90000014', 1)],
      new Map([['90000014', organization('90000014')]]),
      async () => 159
    );
    await store.saveSignals(signals);
    expect(store.signals().map((signal) => signal.strength)).toEqual([1]);
    expect(signalRow(signals[0]!, '2026-12-06T10:00:00Z')).toMatchObject({
      strength: 1,
      source: 'anofm',
      source_ref: '1',
    });
  });

  it('carries a headcount from stored offers, asks for the rest up to the cap, and leaves the others unrated', async () => {
    const store = createMemoryStore();
    await store.saveOrganizations(['90000014', '90000022', '90000030'].map(organization));
    await store.saveSignals([
      {
        ...offer('90000014', 1),
        facts: { ...offer('90000014', 1).facts, employees: 1, employeesYear: 2025 },
      },
    ]);
    const asked: string[] = [];
    const { signals, report } = await addEmployerFacts(
      {
        store,
        anaf: anafWith({
          '90000014': '2010-01-01',
          '90000022': '2026-02-01',
          '90000030': '2010-01-01',
        }),
        today,
        log: () => {},
      },
      [offer('90000014', 1), offer('90000022', 2), offer('90000030', 3, 'B')],
      new Map(['90000014', '90000022', '90000030'].map((cui) => [cui, organization(cui)])),
      async (cui) => {
        asked.push(cui);
        return null;
      },
      1
    );
    expect(asked).toEqual(['90000022']);
    expect(signals.map((signal) => [signal.cui, signal.strength])).toEqual([
      ['90000014', 2],
      ['90000022', 2],
      ['90000030', 2],
    ]);
    expect(facts(signals[0]!)).toMatchObject({
      employees: 1,
      employeesYear: 2025,
      registeredCountyCode: 'SV',
    });
    expect(facts(signals[1]!)).toMatchObject({
      employees: null,
      employeesYear: 2025,
      registeredOn: '2026-02-01',
    });
    expect(facts(signals[2]!)).not.toHaveProperty('employees');
    expect(report).toMatchObject({
      balanceSheetsCarried: 1,
      balanceSheetsAsked: 1,
      balanceSheetsLeft: 1,
      withoutBalanceSheet: 1,
      strongBy: { few_employees: 1, young: 1, new_site: 1 },
    });
  });

  it('keeps going when a balance sheet cannot be read', async () => {
    const store = createMemoryStore();
    await store.saveOrganizations([organization('90000014')]);
    const { signals, report } = await addEmployerFacts(
      { store, anaf: anafWith({ '90000014': '2010-01-01' }), today, log: () => {} },
      [offer('90000014', 1)],
      new Map([['90000014', organization('90000014')]]),
      async () => {
        throw new Error('ANAF did not answer');
      }
    );
    expect(report.balanceSheetsFailed).toBe(1);
    expect(signals[0]!.strength).toBe(1);
    expect(signalRow(signals[0]!, '2026-12-06T10:00:00Z')).toMatchObject({ strength: 1 });
  });
});
