import { describe, expect, it } from 'vitest';

import { printedDataChanged } from './branding';

describe('printedDataChanged', () => {
  it('ignores extra keys on current objects at every depth and ignores branding', () => {
    const printed = {
      branding: true,
      client: { legalName: 'S.C. CLIENT S.R.L.' },
      fire: {
        smoking: { allowed: false },
        workplaces: [
          { name: 'Atelier', manager: { name: 'Ion Pop' } },
          { name: 'Depozit', manager: null },
        ],
      },
    };
    const current = {
      branding: false,
      client: { legalName: 'S.C. CLIENT S.R.L.', representativeName: 'Changed' },
      provider: { legalName: 'Extra' },
      fire: {
        smoking: { allowed: false, place: 'Curte' },
        waste: { kinds: ['Hârtie', 'Lemn'] },
        workplaces: [
          {
            name: 'Atelier',
            combustibleMaterials: 'Changed',
            manager: { name: 'Ion Pop', jobTitle: 'Changed' },
          },
          { name: 'Depozit', combustibleMaterials: 'Changed', manager: null },
        ],
      },
    };

    expect(printedDataChanged(printed, current)).toBe(false);
  });

  it('detects scalar changes, null/object transitions, and never treats absent as null', () => {
    expect(printedDataChanged({ a: null }, {})).toBe(true);
    expect(printedDataChanged({ a: { b: null } }, { a: {} })).toBe(true);
    expect(printedDataChanged({ a: { b: null } }, { a: { b: null, c: 1 } })).toBe(false);
    expect(printedDataChanged({ a: { b: null } }, { a: { b: { name: 'Ion' } } })).toBe(true);
    expect(printedDataChanged({ a: { b: { name: 'Ion' } } }, { a: { b: null } })).toBe(true);
    expect(printedDataChanged({ a: {} }, { a: { x: 1 } })).toBe(false);
    expect(printedDataChanged({ a: {} }, { a: null })).toBe(true);
    expect(printedDataChanged({ a: {} }, { a: [] })).toBe(true);
  });

  it('detects array length, order, and per-row changes', () => {
    const printed = {
      workplaces: [
        { name: 'Atelier', manager: { name: 'Ion Pop' } },
        { name: 'Depozit', manager: null },
      ],
    };
    expect(
      printedDataChanged(printed, {
        workplaces: [
          { name: 'Atelier', manager: { name: 'Ion Pop' } },
          { name: 'Depozit', manager: { name: 'Ana' } },
        ],
      })
    ).toBe(true);
    expect(
      printedDataChanged(printed, {
        workplaces: [
          { name: 'Depozit', manager: null },
          { name: 'Atelier', manager: { name: 'Ion Pop' } },
        ],
      })
    ).toBe(true);
    expect(
      printedDataChanged(printed, {
        workplaces: [{ name: 'Atelier', manager: { name: 'Ion Pop' } }],
      })
    ).toBe(true);
    expect(printedDataChanged({ rows: [] }, { rows: [] })).toBe(false);
    expect(printedDataChanged({ rows: [] }, { rows: [{}] })).toBe(true);
    expect(printedDataChanged({ blanks: [{}, {}] }, { blanks: [{}, {}] })).toBe(false);
    expect(printedDataChanged({ blanks: [{}, {}] }, { blanks: [{}] })).toBe(true);
  });

  it('remains compatible with legacy unprojected whole snapshots and JSON round-trips', () => {
    const full = {
      branding: true,
      client: { legalName: 'S.C. CLIENT S.R.L.', representativeName: 'Ion' },
      fire: { waste: { kinds: [{ name: 'Hârtie' }] } },
    };
    const roundTripped = JSON.parse(JSON.stringify(full)) as Record<string, unknown>;
    expect(printedDataChanged(roundTripped, full)).toBe(false);
    expect(
      printedDataChanged(roundTripped, {
        ...full,
        fire: { waste: { kinds: [{ name: 'Lemn' }] } },
      })
    ).toBe(true);
  });
});
