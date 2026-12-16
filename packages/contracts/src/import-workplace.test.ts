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
