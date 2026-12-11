import { describe, expect, it } from 'vitest';

import {
  computeSummary,
  createDemoState,
  formatRomanianDecimal,
  normalizeStoredState,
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
      ['work_task', 1, 12.5],
      ['executant', 2, 25],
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
      isDemo: false,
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
      isDemo: false,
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
});
