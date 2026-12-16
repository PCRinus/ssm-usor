import { describe, expect, it } from 'vitest';

import { importWorkplaceTarget } from './import-workplace';

const site = {
  id: 'depot',
  name: 'Depozit',
  addressLine: 'Strada Făinii 7',
  locality: 'Buzău',
  countyCode: 'BZ',
  isRegisteredOffice: false,
};

describe('choosing a workplace for a client import', () => {
  it('uses a unique name or address and accepts missing location details', () => {
    expect(importWorkplaceTarget({ name: 'DEPOZIT' }, [site])).toBe(site.id);
    expect(importWorkplaceTarget({ name: 'Magazie', addressLine: 'Strada Fainii 7' }, [site])).toBe(
      site.id
    );
    expect(importWorkplaceTarget({ name: 'Livrări' }, [site])).toBeNull();
  });
  it('asks before creating a site when the whole source label names an existing workplace', () => {
    const saved = { ...site, name: 'Punct de lucru Depozit Est', addressLine: null };
    const proposal = { name: 'Atelier ambalaje', addressLine: null };
    const source = [{ quote: 'PUNCT DE LUCRU: DEPOZIT EST' }];
    expect(importWorkplaceTarget(proposal, [saved], undefined, source)).toBeUndefined();
    expect(importWorkplaceTarget(proposal, [saved], saved.id, source)).toBe(saved.id);
    expect(importWorkplaceTarget(proposal, [saved], null, source)).toBeNull();
    expect(
      importWorkplaceTarget(proposal, [saved], undefined, [
        { quote: 'Livrare la Punct de lucru Depozit Est.' },
      ])
    ).toBeNull();
    expect(importWorkplaceTarget(saved, [saved], undefined, source)).toBe(saved.id);
  });

  it.each([
    ['Depozit Est', 'Punct de lucru: Depozit Est'],
    ['Punct de lucru Depozit Est', 'Depozit Est'],
  ])('asks when the complete quote differs from %s only by its workplace prefix', (name, quote) => {
    expect(
      importWorkplaceTarget({ name: 'Atelier ambalaje' }, [{ ...site, name }], undefined, [
        { quote },
      ])
    ).toBeUndefined();
  });

  it('allows the exact pair to disambiguate a namesake and a shared address', () => {
    const other = [
      { ...site, id: 'second', name: 'Magazin' },
      { ...site, id: 'third', addressLine: 'Str. Florilor 44' },
    ];
    expect(importWorkplaceTarget({ ...site }, [...other, site])).toBe(site.id);
    expect(importWorkplaceTarget({ ...site }, [site, { ...site, id: 'again' }])).toBeUndefined();
  });
  it.each([{ locality: 'Brăila' }, { countyCode: 'BR' }, { isRegisteredOffice: true }])(
    'requires a decision for a conflict in %o',
    (change) => {
      expect(importWorkplaceTarget({ ...site, ...change }, [site])).toBeUndefined();
    }
  );
  it('does not propose a second registered office', () => {
    const office = { ...site, isRegisteredOffice: true };
    const proposed = { name: 'Sediu social', isRegisteredOffice: true };
    expect(importWorkplaceTarget(proposed, [office])).toBeUndefined();
    expect(importWorkplaceTarget(proposed, [office], null)).toBeUndefined();
    expect(importWorkplaceTarget(proposed, [office], office.id)).toBe(office.id);
  });
});
