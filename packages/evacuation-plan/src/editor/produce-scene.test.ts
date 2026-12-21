import { describe, expect, it } from 'vitest';

import { createStarterPlan } from '../templates';
import { produceScene } from './produce-scene';

describe('produceScene structural sharing', () => {
  it('preserves object identity of untouched rooms, polygon points, walls, and symbols', () => {
    const base = createStarterPlan('birou_parter');
    base.rooms.push({
      id: 'poly1',
      x: 100,
      y: 100,
      w: 120,
      h: 80,
      points: [
        { x: 100, y: 100 },
        { x: 220, y: 100 },
        { x: 200, y: 180 },
        { x: 100, y: 180 },
      ],
      label: 'Poligon',
      kind: 'office',
    });

    const originalSymbol = base.symbols[0]!;
    const secondSymbol = base.symbols[1];

    const next = produceScene(base, (draft) => {
      const sym = draft.symbols.find((s) => s.id === originalSymbol.id)!;
      sym.x += 20;
    });

    expect(next).not.toBe(base);
    expect(next.rooms).toBe(base.rooms);
    expect(next.rooms.at(-1)!.points).toBe(base.rooms.at(-1)!.points);
    expect(next.walls).toBe(base.walls);
    expect(next.meta).toBe(base.meta);
    expect(next.symbols).not.toBe(base.symbols);
    expect(next.symbols[0]).not.toBe(originalSymbol);
    expect(next.symbols[0]!.x).toBe(originalSymbol.x + 20);
    if (secondSymbol) {
      expect(next.symbols[1]).toBe(secondSymbol);
    }
    expect(originalSymbol.x).toBe(base.symbols[0]!.x);
  });

  it('replaces only the mutated polygon room and its points array while keeping sibling rooms shared', () => {
    const base = createStarterPlan('plan_gol');
    base.rooms.push(
      {
        id: 'polyA',
        x: 100,
        y: 100,
        w: 120,
        h: 80,
        points: [
          { x: 100, y: 100 },
          { x: 220, y: 100 },
          { x: 220, y: 180 },
        ],
        label: 'A',
        kind: 'office',
      },
      {
        id: 'polyB',
        x: 300,
        y: 100,
        w: 120,
        h: 80,
        points: [
          { x: 300, y: 100 },
          { x: 420, y: 100 },
          { x: 420, y: 180 },
        ],
        label: 'B',
        kind: 'office',
      }
    );

    const next = produceScene(base, (draft) => {
      draft.rooms[0]!.points![0] = { x: 120, y: 100 };
    });

    expect(next.rooms[0]).not.toBe(base.rooms[0]);
    expect(next.rooms[0]!.points).not.toBe(base.rooms[0]!.points);
    expect(next.rooms[0]!.points![0]).toEqual({ x: 120, y: 100 });
    expect(base.rooms[0]!.points![0]).toEqual({ x: 100, y: 100 });
    expect(next.rooms[1]).toBe(base.rooms[1]);
    expect(next.rooms[1]!.points).toBe(base.rooms[1]!.points);
  });

  it('supports filter, splice, push, and delete without leaking proxies', () => {
    const base = createStarterPlan('birou_parter');
    const removedId = base.symbols[0]!.id;

    const next = produceScene(base, (draft) => {
      draft.symbols = draft.symbols.filter((s) => s.id !== removedId);
      draft.walls.push({ id: 'w_new', x1: 40, y1: 40, x2: 140, y2: 40, thickness: 4 });
    });

    expect(() => structuredClone(next)).not.toThrow();
    expect(next.symbols.some((s) => s.id === removedId)).toBe(false);
    expect(next.walls.at(-1)?.id).toBe('w_new');
    expect(base.symbols.some((s) => s.id === removedId)).toBe(true);
    expect(base.walls.some((w) => w.id === 'w_new')).toBe(false);
  });

  it('unwraps nested proxies when a filtered array is read again before finalizing', () => {
    const base = createStarterPlan('birou_parter');
    const removedId = base.symbols[0]!.id;
    const keptSymbol = base.symbols[1]!;

    const next = produceScene(base, (draft) => {
      draft.symbols = draft.symbols.filter((s) => s.id !== removedId);
      const found = draft.symbols.find((s) => s.id === keptSymbol.id);
      expect(found?.id).toBe(keptSymbol.id);
    });

    expect(() => structuredClone(next)).not.toThrow();
    expect(next.symbols[0]).toBe(keptSymbol);
  });

  it('unwraps nested proxies inside newly created plain objects spread from a draft', () => {
    const base = createStarterPlan('plan_gol');
    base.rooms.push({
      id: 'poly_src',
      x: 100,
      y: 100,
      w: 120,
      h: 80,
      points: [
        { x: 100, y: 100 },
        { x: 220, y: 100 },
        { x: 220, y: 180 },
      ],
      label: 'Original',
      kind: 'office',
    });

    const next = produceScene(base, (draft) => {
      draft.rooms.push({ ...draft.rooms[0]!, id: 'poly_copy' });
    });

    expect(() => structuredClone(next)).not.toThrow();
    expect(next.rooms).toHaveLength(2);
    expect(next.rooms[1]!.id).toBe('poly_copy');
    expect(next.rooms[1]!.points).toBe(base.rooms[0]!.points);
  });

  it('returns the exact base scene reference on a no-op updater', () => {
    const base = createStarterPlan('birou_parter');
    const next = produceScene(base, (draft) => {
      void draft.rooms.find((r) => r.id === 'nonexistent');
    });
    expect(next).toBe(base);
  });

  it('skips traversing untouched base branches when finalizing a single-symbol move', () => {
    const base = createStarterPlan('birou_parter');
    let untouchedReads = 0;
    const watchedRooms = Array.from({ length: 100 }, (_, i) => {
      const room = {
        id: `r_${i}`,
        x: i * 10,
        y: 0,
        w: 80,
        h: 60,
        label: `R${i}`,
        kind: 'office' as const,
      };
      return new Proxy(room, {
        ownKeys(target) {
          untouchedReads += 1;
          return Reflect.ownKeys(target);
        },
      });
    });
    const sceneWithManyRooms = { ...base, rooms: watchedRooms };

    const next = produceScene(sceneWithManyRooms, (draft) => {
      draft.symbols[0]!.x += 10;
    });

    expect(next.rooms).toBe(watchedRooms);
    expect(untouchedReads).toBe(0);
  });
});
