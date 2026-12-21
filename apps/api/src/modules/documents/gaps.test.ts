import { describe, expect, it } from 'vitest';

import { gapRules, pathCovers, pathOverlaps, snapshotPaths } from './gaps';

describe('pathCovers', () => {
  it('matches equal paths and ancestor-to-descendant prefixes on segment boundaries', () => {
    expect(pathCovers('fire', 'fire')).toBe(true);
    expect(pathCovers('fire', 'fire.waste')).toBe(true);
    expect(pathCovers('fire.waste', 'fire.waste.kinds')).toBe(true);
    expect(pathCovers('fire.workplaces', 'fire.workplaces[].activity')).toBe(true);
    expect(pathCovers('fire.workplaces[].activity', 'fire.workplaces.activity')).toBe(true);
  });

  it('rejects descendant-to-ancestor, sibling, and partial-segment matches', () => {
    expect(pathCovers('fire.waste', 'fire')).toBe(false);
    expect(pathCovers('fire.waste', 'fire.smoking')).toBe(false);
    expect(pathCovers('fire.schedule', 'fire.schedules')).toBe(false);
    expect(pathCovers('', 'fire')).toBe(false);
  });
});

describe('pathOverlaps', () => {
  it('matches in either direction on segment boundaries, ignoring array markers', () => {
    expect(pathOverlaps('fire.waste', 'fire.waste.kinds')).toBe(true);
    expect(pathOverlaps('fire.waste.kinds', 'fire.waste')).toBe(true);
    expect(pathOverlaps('fire.workplaces[].smokingPlace', 'fire.workplaces')).toBe(true);
    expect(pathOverlaps('fire.workplaces', 'fire.workplaces[].smokingPlace')).toBe(true);
    expect(pathOverlaps('fire.waste', 'fire.smoking')).toBe(false);
    expect(pathOverlaps('fire.schedule', 'fire.schedules')).toBe(false);
  });
});

describe('snapshotPaths', () => {
  it('collects wildcarded leaf paths, empty containers, and mixed array row shapes', () => {
    const paths = snapshotPaths({
      issueDate: '19.01.2026',
      client: { legalName: 'S.C. DEMO S.R.L.' },
      fire: {
        waste: { kinds: ['Carton'], contractor: null },
        workplaces: [
          { name: 'Sediu', manager: { name: 'Ion' } },
          { name: 'Atelier', manager: null },
        ],
        emptyObject: {},
        emptyList: [],
        blankRows: [{}, {}],
        nestedMatrix: [['a', 'b']],
      },
    }).sort();

    expect(paths).toEqual(
      [
        'issueDate',
        'client.legalName',
        'fire.waste.kinds[]',
        'fire.waste.contractor',
        'fire.workplaces[].name',
        'fire.workplaces[].manager.name',
        'fire.workplaces[].manager',
        'fire.emptyObject',
        'fire.emptyList',
        'fire.blankRows',
        'fire.nestedMatrix[][]',
      ].sort()
    );
  });
});

describe('gapRules', () => {
  type Facts = { a: string | null; b: string | null };
  type Code = 'missing.a' | 'missing.b';
  type Context = { group: { a: string; b: string }; heavy: string };

  it('omits only the covered sub-path and skips unrequested builders when only is given', () => {
    let heavyBuilt = 0;
    const rules = gapRules<Facts, Code, Context>({
      missing: (facts) => [
        ...(facts.a === null ? (['missing.a'] as const) : []),
        ...(facts.b === null ? (['missing.b'] as const) : []),
      ],
      printedAs: {
        'missing.a': ['group.a'],
        'missing.b': ['group.b'],
      },
      parts: (facts, scope) => ({
        group: () => {
          const group: Partial<Context['group']> = {};
          if (scope.include('group.a')) group.a = facts.a!;
          if (scope.include('group.b')) group.b = facts.b!;
          return Object.keys(group).length > 0 ? (group as Context['group']) : undefined;
        },
        heavy: () => {
          heavyBuilt += 1;
          return 'expensive';
        },
      }),
    });

    const partial = rules.buildPartial({ a: null, b: 'ok' });
    expect(partial).toEqual({ group: { b: 'ok' }, heavy: 'expensive' });
    expect(heavyBuilt).toBe(1);

    const narrowed = rules.buildPartial({ a: 'ok', b: 'ok' }, undefined, ['group.b']);
    expect(narrowed).toEqual({ group: { b: 'ok' } });
    expect(heavyBuilt).toBe(1);

    expect(rules.concerns('missing.a', ['group.b'])).toBe(false);
    expect(rules.concerns('missing.a', ['group.a'])).toBe(true);
    expect(rules.concerns('missing.a', ['group'])).toBe(true);

    expect(rules.refuses('missing.a', ['group'])).toBe(false);
    expect(rules.refuses('missing.a', ['group.a'])).toBe(true);
    expect(rules.refuses('missing.a', ['group.a.nested'])).toBe(true);
  });
});
