import { describe, expect, it } from 'vitest';

import { changedOverrides } from './store';

const [a, b, c] = [
  '00000000-0000-4000-8000-00000000000a',
  '00000000-0000-4000-8000-00000000000b',
  '00000000-0000-4000-8000-00000000000c',
];
const report = {
  rows: [
    { clientId: a, includedComputed: true },
    { clientId: b, includedComputed: false },
    { clientId: c, includedComputed: true },
  ],
};

describe('changing the overrides', () => {
  it('applies the rows, then fills the column in the rows then included, then the cells', () => {
    const changed = changedOverrides(
      { rows: {}, cells: { [c]: { hours: 2 } } },
      {
        rows: [
          { clientId: b, inclusion: 'include' },
          { clientId: c, inclusion: 'exclude' },
        ],
        fillColumn: { column: 'hours', value: 4 },
        cells: [{ action: 'set', clientId: a, column: 'hours', value: 6 }],
      },
      report as never
    );
    expect(changed).toEqual({
      rows: { [b]: true, [c]: false },
      cells: { [a]: { hours: 6 }, [b]: { hours: 4 }, [c]: { hours: 2 } },
    });
  });

  it('returns a row to the app’s choice and a cell to its computed value', () => {
    const changed = changedOverrides(
      { rows: { [a]: false }, cells: { [a]: { hours: 2 }, [b]: { remarks: 'x', hours: 1 } } },
      {
        rows: [{ clientId: a, inclusion: 'computed' }],
        cells: [
          { action: 'reset', clientId: a, column: 'hours' },
          { action: 'reset', clientId: b, column: 'hours' },
        ],
      },
      report as never
    );
    expect(changed).toEqual({ rows: {}, cells: { [b]: { remarks: 'x' } } });
  });

  it('keeps an emptied cell as an override', () => {
    const changed = changedOverrides(
      { rows: {}, cells: {} },
      { cells: [{ action: 'set', clientId: a, column: 'caen', value: null }] },
      report as never
    );
    expect(changed.cells).toEqual({ [a]: { caen: null } });
  });
});
