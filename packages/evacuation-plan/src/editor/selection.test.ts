import { describe, expect, it } from 'vitest';

import { createRoomShapePreset } from '../geometry';
import { cloneEvacuationPlan } from '../schema';
import { createStarterPlan } from '../templates';
import {
  clampGroupDelta,
  computeSelectionBounds,
  findElementsInMarquee,
  listAllSelectableItems,
  mergeSelectionItems,
  toggleSelectionItem,
  translateElementsFromBaseline,
} from './selection';
import type { SelectionRef } from './types';

describe('evacuation plan multi-select helpers', () => {
  it('finds intersecting elements in a marquee without false positives in L-shape cutouts or diagonal wall AABBs', () => {
    const plan = createStarterPlan('plan_gol');
    const lShape = createRoomShapePreset({ x: 100, y: 100, w: 200, h: 160 }, 'l_shape');
    plan.rooms.push({
      id: 'r_l',
      x: lShape.x,
      y: lShape.y,
      w: lShape.w,
      h: lShape.h,
      points: lShape.points,
      label: 'Hol L',
      kind: 'hallway',
    });
    plan.walls.push({ id: 'w_diag', x1: 400, y1: 100, x2: 560, y2: 260, thickness: 4 });
    plan.openings.push({
      id: 'd1',
      x: 200,
      y: 260,
      angle: 0,
      width: 48,
      kind: 'single',
      isExit: false,
    });
    plan.symbols.push({ id: 's1', x: 150, y: 200, kind: 'extinguisher', label: 'P6' });
    plan.routes.push({
      id: 'rt1',
      kind: 'primary',
      points: [
        { x: 140, y: 220 },
        { x: 200, y: 220 },
      ],
    });

    const cutoutHits = findElementsInMarquee(plan, { x: 240, y: 105, w: 50, h: 50 });
    expect(cutoutHits).toEqual([]);

    const diagCornerMiss = findElementsInMarquee(plan, { x: 520, y: 105, w: 30, h: 30 });
    expect(diagCornerMiss).toEqual([]);

    const diagHit = findElementsInMarquee(plan, { x: 460, y: 160, w: 40, h: 40 });
    expect(diagHit).toEqual([{ type: 'wall', id: 'w_diag' }]);

    const groupHits = findElementsInMarquee(plan, { x: 120, y: 180, w: 120, h: 90 });
    expect(groupHits).toEqual([
      { type: 'room', id: 'r_l' },
      { type: 'opening', id: 'd1' },
      { type: 'route', id: 'rt1' },
      { type: 'symbol', id: 's1' },
    ]);
  });

  it('selects either end of the dry riser plate and frames its full width', () => {
    const plan = createStarterPlan('plan_gol');
    plan.symbols.push({ id: 'inlet', kind: 'dry_riser', x: 440, y: 200 });
    const inlet: SelectionRef = { type: 'symbol', id: 'inlet' };
    for (const x of [412, 458]) {
      expect(findElementsInMarquee(plan, { x, y: 196, w: 10, h: 8 })).toEqual([inlet]);
    }
    expect(findElementsInMarquee(plan, { x: 480, y: 196, w: 10, h: 8 })).toEqual([]);
    const frame = computeSelectionBounds(plan, [inlet])!;
    expect(frame.x).toBeLessThanOrEqual(411.5);
    expect(frame.x + frame.w).toBeGreaterThanOrEqual(468.5);
    expect(frame.h).toBe(32);
  });

  it('keeps the plate inside the canvas without shifting the other symbols in a group', () => {
    const plan = createStarterPlan('plan_gol');
    plan.symbols.push(
      { id: 'inlet', kind: 'dry_riser', x: 440, y: 200 },
      { id: 'ext', kind: 'extinguisher', x: 540, y: 200 }
    );
    const items = listAllSelectableItems(plan);
    const draft = cloneEvacuationPlan(plan);
    translateElementsFromBaseline(draft, plan, items, -500, 0);
    expect(draft.symbols.map((s) => s.x)).toEqual([40, 140]);
  });

  it('toggles, merges, lists all items, and computes combined selection bounds', () => {
    const plan = createStarterPlan('plan_gol');
    plan.rooms.push({ id: 'r1', x: 100, y: 100, w: 120, h: 80, label: 'Birou', kind: 'office' });
    plan.symbols.push({ id: 's1', x: 300, y: 240, kind: 'extinguisher', label: 'P6' });

    const all = listAllSelectableItems(plan);
    expect(all).toEqual([
      { type: 'room', id: 'r1' },
      { type: 'symbol', id: 's1' },
    ]);

    const toggled = toggleSelectionItem(all, { type: 'room', id: 'r1' });
    expect(toggled).toEqual([{ type: 'symbol', id: 's1' }]);

    const merged = mergeSelectionItems(toggled, all);
    expect(merged).toHaveLength(2);

    const bounds = computeSelectionBounds(plan, all);
    expect(bounds).toEqual({ x: 100, y: 100, w: 216, h: 156 });
  });

  it('clamps and translates mixed element groups preserving exact relative positions', () => {
    const plan = createStarterPlan('plan_gol');
    plan.rooms.push({ id: 'r1', x: 100, y: 100, w: 120, h: 80, label: 'Birou', kind: 'office' });
    plan.openings.push({
      id: 'd1',
      x: 220,
      y: 140,
      angle: 90,
      width: 48,
      kind: 'single',
      isExit: false,
    });
    plan.walls.push({ id: 'w1', x1: 220, y1: 100, x2: 220, y2: 180, thickness: 4 });
    plan.routes.push({
      id: 'rt1',
      kind: 'primary',
      points: [
        { x: 140, y: 140 },
        { x: 240, y: 140 },
      ],
    });

    const items: SelectionRef[] = [
      { type: 'room', id: 'r1' },
      { type: 'opening', id: 'd1' },
      { type: 'wall', id: 'w1' },
      { type: 'route', id: 'rt1' },
    ];

    const baseline = cloneEvacuationPlan(plan);
    const clamped = clampGroupDelta(baseline, items, -500, 40);
    expect(clamped).toEqual({ dx: -80, dy: 40 });

    const draft = cloneEvacuationPlan(baseline);
    translateElementsFromBaseline(draft, baseline, items, -500, 40);

    expect(draft.rooms[0]!.x).toBe(20);
    expect(draft.rooms[0]!.y).toBe(140);
    expect(draft.openings[0]!.x).toBe(140);
    expect(draft.openings[0]!.y).toBe(180);
    expect(draft.openings[0]!.angle).toBe(90);
    expect(draft.walls[0]!.x1).toBe(140);
    expect(draft.walls[0]!.y1).toBe(140);
    expect(draft.routes[0]!.points[0]).toEqual({ x: 60, y: 180 });
    expect(draft.routes[0]!.points[1]).toEqual({ x: 160, y: 180 });
  });
});
