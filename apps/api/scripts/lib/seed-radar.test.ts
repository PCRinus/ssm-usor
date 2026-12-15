import { isValidCui } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { inventedRadar } from './seed-radar';

describe('inventedRadar', () => {
  const today = new Date('2026-12-06T09:00:00Z');
  const rows = inventedRadar(today);

  it('invents organisations with valid CUIs, so one can become an offer', () => {
    expect(rows.organizations.length).toBeGreaterThan(0);
    for (const organization of rows.organizations) expect(isValidCui(organization.cui)).toBe(true);
  });

  it('places every organisation, or the work site of its job offer, in a seeded locality of Suceava', () => {
    const names = new Set(rows.localities.map((row) => row.name));
    for (const organization of rows.organizations) {
      if (organization.county_code === 'SV') {
        expect(names.has(organization.locality)).toBe(true);
        continue;
      }
      const offers = rows.signals.filter((signal) => signal.cui === organization.cui);
      for (const offer of offers) {
        const facts = offer.facts as { workCountyCode: string; workLocality: string };
        expect(offer.strength).toBe(2);
        expect(facts.workCountyCode).toBe('SV');
        expect(names.has(facts.workLocality)).toBe(true);
      }
    }
  });

  it('includes registrations with and without a public contact, each for 90 days', () => {
    const registrations = rows.signals.filter((signal) => signal.kind === 'firma_noua');
    const contacts = registrations.map((signal) => {
      expect(Date.parse(signal.expires_on) - Date.parse(signal.happened_on)).toBe(90 * 86_400_000);
      const firm = rows.organizations.find((row) => row.cui === signal.cui)!;
      return Boolean(firm.phone || firm.email);
    });
    expect(new Set(contacts)).toEqual(new Set([true, false]));
  });

  it('gives each organisation a live signal and each source reference once', () => {
    const cuis = new Set(rows.organizations.map((row) => row.cui));
    for (const signal of rows.signals) {
      expect(cuis.has(signal.cui)).toBe(true);
      expect(signal.expires_on >= '2026-12-06').toBe(true);
      expect(signal.happened_on <= '2026-12-06').toBe(true);
    }
    for (const cui of cuis) expect(rows.signals.some((signal) => signal.cui === cui)).toBe(true);
    const references = rows.signals.map((signal) => `${signal.source}/${signal.source_ref}`);
    expect(new Set(references).size).toBe(references.length);
  });

  it('makes some signals strong and keeps the rest ordinary, so the ranking shows', () => {
    const strengths = new Set(rows.signals.map((signal) => signal.strength ?? 1));
    expect([...strengths].sort()).toEqual([1, 2]);
  });

  it('shows growth from a written zero for one year', () => {
    const growth = rows.signals.find((signal) => signal.kind === 'crestere')!;
    expect(growth.facts).toMatchObject({ employeesFrom: 0 });
    expect(growth.strength).toBe(2);
    expect(growth.expires_on.slice(4)).toBe(growth.happened_on.slice(4));
    expect(Number(growth.expires_on.slice(0, 4))).toBe(Number(growth.happened_on.slice(0, 4)) + 1);
  });
});
