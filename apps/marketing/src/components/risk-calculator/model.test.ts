import { describe, expect, it } from 'vitest';

import {
  computeSummary,
  createDemoState,
  factorCountLabel,
  formatRomanianDecimal,
  gridCellFactorCodes,
  isStarterExampleState,
  moveFactor,
  normalizeStoredState,
  shortGravityLabel,
  shortProbabilityLabel,
} from './model';

describe('createDemoState & computeSummary', () => {
  it('populates 8 factors across all 4 work-system components with accurate totals', () => {
    const demo = createDemoState();
    const summary = computeSummary(demo.factors);

    expect(demo.factors).toHaveLength(8);
    expect(summary.globalLevel).toBe(3.33);
    expect(summary.isOverLimit).toBe(false);
    expect(summary.unacceptable.map((item) => item.code)).toEqual(['F1', 'F2', 'F8']);
    expect(
      summary.componentBreakdown.map((item) => [item.component, item.count, item.share])
    ).toEqual([
      ['means_of_production', 3, 37.5],
      ['work_environment', 2, 25],
      ['executant', 2, 25],
      ['work_task', 1, 12.5],
    ]);
  });

  it('sorts unacceptable factors highest risk level first while preserving ties', () => {
    const summary = computeSummary([
      {
        id: 'a',
        component: 'executant',
        description: 'Nivel 4',
        gravityClass: 5,
        probabilityClass: 3,
      },
      {
        id: 'b',
        component: 'means_of_production',
        description: 'Nivel 7',
        gravityClass: 7,
        probabilityClass: 5,
      },
      {
        id: 'c',
        component: 'work_task',
        description: 'Nivel 5',
        gravityClass: 6,
        probabilityClass: 3,
      },
    ]);

    expect(summary.unacceptable.map((item) => [item.code, item.level])).toEqual([
      ['F2', 7],
      ['F3', 5],
      ['F1', 4],
    ]);
    expect(summary.isOverLimit).toBe(true);
    expect(formatRomanianDecimal(summary.globalLevel!)).toBe('5,63');
  });
});

describe('normalizeStoredState', () => {
  it('clamps out-of-range values and falls back for invalid components', () => {
    const normalized = normalizeStoredState({
      jobPosition: 'Operator CNC',
      factors: [
        {
          id: 'row-1',
          component: 'invalid_component',
          description: 'Zgomot',
          gravityClass: 99,
          probabilityClass: -2,
        },
      ],
    });

    expect(normalized).toEqual({
      jobPosition: 'Operator CNC',
      factors: [
        {
          id: 'row-1',
          component: 'means_of_production',
          description: 'Zgomot',
          gravityClass: 7,
          probabilityClass: 1,
        },
      ],
    });
  });

  it('returns null for malformed storage payloads', () => {
    expect(normalizeStoredState(null)).toBeNull();
    expect(normalizeStoredState({ factors: 'nope' })).toBeNull();
  });

  it('uses defaults for null classes and deduplicates repeated row ids', () => {
    const normalized = normalizeStoredState({
      jobPosition: 'Sudor',
      factors: [
        {
          id: 'dup',
          component: 'executant',
          description: 'A',
          gravityClass: null,
          probabilityClass: '',
        },
        {
          id: 'dup',
          component: 'work_task',
          description: 'B',
          gravityClass: 4,
          probabilityClass: 2,
        },
      ],
    });

    expect(normalized?.factors[0]?.gravityClass).toBe(2);
    expect(normalized?.factors[0]?.probabilityClass).toBe(3);
    expect(normalized?.factors[0]?.id).toBe('dup');
    expect(normalized?.factors[1]?.id).not.toBe('dup');
  });
});

describe('factorCountLabel', () => {
  it('applies Romanian "de" rule for counts of 20 and above', () => {
    expect(factorCountLabel(0)).toBe('0 factori');
    expect(factorCountLabel(1)).toBe('1 factor');
    expect(factorCountLabel(2)).toBe('2 factori');
    expect(factorCountLabel(19)).toBe('19 factori');
    expect(factorCountLabel(20)).toBe('20 de factori');
    expect(factorCountLabel(21)).toBe('21 de factori');
    expect(factorCountLabel(100)).toBe('100 de factori');
    expect(factorCountLabel(101)).toBe('101 factori');
    expect(factorCountLabel(119)).toBe('119 factori');
    expect(factorCountLabel(120)).toBe('120 de factori');
  });
});

describe('gridCellFactorCodes & compact labels', () => {
  it('groups duplicate gravity/probability pairs with their factor codes', () => {
    const demo = createDemoState();
    const map = gridCellFactorCodes(demo.factors);

    expect(map.get('7-2')).toEqual(['F1', 'F8']);
    expect(map.get('5-2')).toEqual(['F2']);
    expect(map.get('1-1')).toBeUndefined();
  });

  it('uses compact dash-free select labels for gravity and probability', () => {
    for (const g of [1, 2, 3, 4, 5, 6, 7] as const) {
      expect(shortGravityLabel(g)).not.toMatch(/[—–]/);
    }
    for (const p of [1, 2, 3, 4, 5, 6] as const) {
      expect(shortProbabilityLabel(p)).not.toMatch(/[—–]/);
    }
  });

  it('recognizes the starter example by content regardless of row ids', () => {
    const demo = createDemoState();
    expect(isStarterExampleState(demo)).toBe(true);
    expect(
      isStarterExampleState({
        jobPosition: `  ${demo.jobPosition}  `,
        factors: demo.factors.map((factor, index) => ({ ...factor, id: `saved-${index}` })),
      })
    ).toBe(true);
    expect(
      isStarterExampleState({
        ...demo,
        jobPosition: 'Sudor',
      })
    ).toBe(false);
    expect(
      isStarterExampleState({
        ...demo,
        factors: demo.factors.slice(0, -1),
      })
    ).toBe(false);
  });
});

describe('moveFactor', () => {
  const sample = () => createDemoState().factors.slice(0, 4);

  it('moves a factor earlier or later without mutating the input array', () => {
    const initial = sample();
    const movedUp = moveFactor(initial, 3, 0);
    expect(movedUp.map((factor) => factor.id)).toEqual(['demo-4', 'demo-1', 'demo-2', 'demo-3']);
    expect(initial.map((factor) => factor.id)).toEqual(['demo-1', 'demo-2', 'demo-3', 'demo-4']);

    const movedDown = moveFactor(initial, 0, 2);
    expect(movedDown.map((factor) => factor.id)).toEqual(['demo-2', 'demo-3', 'demo-1', 'demo-4']);

    const adjacentSwap = moveFactor(initial, 1, 2);
    expect(adjacentSwap.map((factor) => factor.id)).toEqual([
      'demo-1',
      'demo-3',
      'demo-2',
      'demo-4',
    ]);
  });

  it('returns a shallow copy unchanged for same or out-of-range indices', () => {
    const initial = sample();
    const expectedIds = ['demo-1', 'demo-2', 'demo-3', 'demo-4'];

    expect(moveFactor(initial, 1, 1).map((factor) => factor.id)).toEqual(expectedIds);
    expect(moveFactor(initial, -1, 2).map((factor) => factor.id)).toEqual(expectedIds);
    expect(moveFactor(initial, 1, 4).map((factor) => factor.id)).toEqual(expectedIds);
    expect(moveFactor(initial, 1.5, 2).map((factor) => factor.id)).toEqual(expectedIds);
    expect(moveFactor(initial, 1, 1)).not.toBe(initial);
  });
});
