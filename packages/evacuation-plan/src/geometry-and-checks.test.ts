import { describe, expect, it } from 'vitest';

import {
  computeAutoLegend,
  evaluateComplianceChecks,
  isLiftProhibitionActive,
  type SyncedFireSafetyItem,
} from './checks';
import {
  buildOrthogonalRoute,
  counterRotationForPoster,
  findRouteSnapTarget,
  posterRotationForFacing,
  snapOpeningToNearestWall,
} from './geometry';
import { createStarterPlan } from './templates';

describe('geometry helpers', () => {
  it('computes wall rotation and upright counter-rotation for all four directions', () => {
    expect(posterRotationForFacing(0)).toBe(0);
    expect(posterRotationForFacing(90)).toBe(270);
    expect(posterRotationForFacing(180)).toBe(180);
    expect(posterRotationForFacing(270)).toBe(90);

    for (const facing of [0, 90, 180, 270] as const) {
      const rot = posterRotationForFacing(facing);
      const inv = counterRotationForPoster(rot);
      expect((rot + inv) % 360).toBe(0);
    }
  });

  it('snaps openings to nearest room wall or free interior wall', () => {
    const plan = createStarterPlan('birou_parter');
    const nearRoomWall = snapOpeningToNearestWall({ x: 200, y: 226 }, plan.rooms, plan.walls);
    expect(nearRoomWall).toEqual({ x: 200, y: 220, orientation: 'h', snapped: true });

    const freeWalls = [{ id: 'w1', x1: 400, y1: 100, x2: 400, y2: 300 }];
    const nearFreeWall = snapOpeningToNearestWall({ x: 407, y: 180 }, [], freeWalls);
    expect(nearFreeWall).toEqual({ x: 400, y: 180, orientation: 'v', snapped: true });
  });

  it('builds orthogonal L-routes and snaps route endpoints to exits and existing routes', () => {
    expect(buildOrthogonalRoute({ x: 100, y: 100 }, { x: 240, y: 100 })).toEqual([
      { x: 100, y: 100 },
      { x: 240, y: 100 },
    ]);
    const lRoute = buildOrthogonalRoute({ x: 100, y: 100 }, { x: 240, y: 180 });
    expect(lRoute).toEqual([
      { x: 100, y: 100 },
      { x: 100, y: 180 },
      { x: 240, y: 180 },
    ]);

    const plan = createStarterPlan('birou_parter');
    const exitSnap = findRouteSnapTarget({ x: 204, y: 478 }, plan);
    expect(exitSnap?.kind).toBe('exit');
    expect(exitSnap?.x).toBe(200);
    expect(exitSnap?.y).toBe(480);

    const tJunctionSnap = findRouteSnapTarget({ x: 300, y: 274 }, plan);
    expect(tJunctionSnap?.kind).toBe('route');
    expect(tJunctionSnap?.y).toBe(270);
  });
});

describe('auto-legend and compliance checks', () => {
  it('computes auto-legend containing only symbols actually present on the plan', () => {
    const emptyPlan = createStarterPlan('plan_gol');
    expect(computeAutoLegend(emptyPlan)).toEqual([]);

    const officePlan = createStarterPlan('birou_parter');
    const legendIds = computeAutoLegend(officePlan).map((e) => e.id);
    expect(legendIds).toContain('posting_point');
    expect(legendIds).toContain('route_primary');
    expect(legendIds).toContain('route_secondary');
    expect(legendIds).toContain('door_exit');
    expect(legendIds).toContain('symbol:extinguisher');
    expect(legendIds).toContain('symbol:hydrant_interior');
    expect(legendIds).toContain('symbol:no_lift');
    expect(legendIds).not.toContain('symbol:radioactive');
    expect(legendIds).not.toContain('symbol:eyewash');
  });

  it('flags missing essentials and lift prohibition error when lift exists and is disabled', () => {
    const emptyChecks = evaluateComplianceChecks(createStarterPlan('plan_gol'));
    expect(emptyChecks.find((c) => c.id === 'exits')?.level).toBe('error');
    expect(emptyChecks.find((c) => c.id === 'routes')?.level).toBe('error');
    expect(emptyChecks.find((c) => c.id === 'posting_points')?.level).toBe('error');

    const office = createStarterPlan('birou_parter');
    expect(isLiftProhibitionActive(office)).toBe(true);
    office.meta.liftProhibition = 'never';
    expect(isLiftProhibitionActive(office)).toBe(false);
    const officeChecks = evaluateComplianceChecks(office);
    expect(officeChecks.find((c) => c.id === 'lift_prohibition')?.level).toBe('error');
  });

  it('checks synced point-based fire-safety items while exempting building-wide installations', () => {
    const plan = createStarterPlan('birou_parter');
    const firstSym = plan.symbols[0];
    if (firstSym) {
      firstSym.linkedInventoryId = 'eq-1';
      firstSym.linkedInventoryKind = 'equipment';
    }

    const inventory: SyncedFireSafetyItem[] = [
      { id: 'eq-1', source: 'equipment', kind: 'extinguisher', label: 'P6 #1' },
      { id: 'eq-2', source: 'equipment', kind: 'fire_blanket', label: 'Pătură' },
      { id: 'inst-1', source: 'installation', kind: 'lightning_protection', label: 'Paratrăsnet' },
      { id: 'inst-2', source: 'installation', kind: 'emergency_lighting', label: 'Iluminat' },
    ];

    const checksMissingOne = evaluateComplianceChecks(plan, inventory);
    const invCheck = checksMissingOne.find((c) => c.id === 'synced_inventory');
    expect(invCheck?.level).toBe('warn');
    expect(invCheck?.message).toContain('1 mijloc de apărare neplasat');
    expect(invCheck?.message).not.toMatch(/\bdosar\b/i);

    plan.symbols.push({
      id: 's_blanket',
      x: 300,
      y: 200,
      kind: 'fire_blanket',
      label: 'Pătură',
      linkedInventoryId: 'eq-2',
      linkedInventoryKind: 'equipment',
    });

    const checksAllPlaced = evaluateComplianceChecks(plan, inventory);
    expect(checksAllPlaced.find((c) => c.id === 'synced_inventory')?.level).toBe('ok');
  });

  it('satisfies a detection_alarm inventory item with either alarm_panel or alarm_button', () => {
    const inventory: SyncedFireSafetyItem[] = [
      {
        id: 'inst-alarm',
        source: 'installation',
        kind: 'detection_alarm',
        label: 'Sistem detecție incendiu',
      },
    ];

    const empty = createStarterPlan('plan_gol');
    expect(
      evaluateComplianceChecks(empty, inventory).find((c) => c.id === 'synced_inventory')?.level
    ).toBe('warn');

    const withPanel = createStarterPlan('plan_gol');
    withPanel.symbols.push({ id: 's1', x: 100, y: 100, kind: 'alarm_panel', label: 'CIA' });
    expect(
      evaluateComplianceChecks(withPanel, inventory).find((c) => c.id === 'synced_inventory')?.level
    ).toBe('ok');

    const withButton = createStarterPlan('plan_gol');
    withButton.symbols.push({ id: 's2', x: 100, y: 100, kind: 'alarm_button', label: 'B1' });
    expect(
      evaluateComplianceChecks(withButton, inventory).find((c) => c.id === 'synced_inventory')
        ?.level
    ).toBe('ok');
  });
});
