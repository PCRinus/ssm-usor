import { describe, expect, it } from 'vitest';

import {
  computeAutoLegend,
  evaluateComplianceChecks,
  isLiftProhibitionActive,
  type SyncedFireSafetyItem,
} from './checks';
import {
  buildOrthogonalRoute,
  clampCanvasZoom,
  collectWallSnapVertices,
  computeBoxRotationFromPointer,
  computeOpeningEndpointResize,
  computeRotatedBoxResize,
  computeSceneBounds,
  computeWallEndpointResize,
  convertRoomToPolygon,
  counterRotationForPoster,
  createRoomShapePreset,
  DEFAULT_CANVAS_VIEWPORT,
  findPolygonLabelPoint,
  findRouteSnapTarget,
  flipPolygonRoom,
  getOpeningEndpoints,
  getRoomVertices,
  getRotatedRectCorners,
  getViewportViewBox,
  getWallMetrics,
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
  OPENING_MAX_WIDTH,
  OPENING_MIN_WIDTH,
  panViewportBy,
  pointInPolygon,
  posterRotationForFacing,
  rotatePolygonRoom,
  setWallAngleAndLength,
  snapOpeningToNearestWall,
  translatePolygonPoints,
  WALL_MIN_LENGTH,
  zoomViewportAtPoint,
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

  it('snaps openings to nearest room wall, vertical wall, or angled free wall', () => {
    const plan = createStarterPlan('birou_parter');
    const nearRoomWall = snapOpeningToNearestWall({ x: 200, y: 226 }, plan.rooms, plan.walls);
    expect(nearRoomWall).toEqual({ x: 200, y: 220, angle: 0, snapped: true });

    const freeWalls = [
      { id: 'w1', x1: 400, y1: 100, x2: 400, y2: 300 },
      { id: 'w2', x1: 100, y1: 100, x2: 200, y2: 200 },
    ];
    const nearFreeWall = snapOpeningToNearestWall({ x: 407, y: 180 }, [], freeWalls);
    expect(nearFreeWall).toEqual({ x: 400, y: 180, angle: 90, snapped: true });

    const nearAngledWall = snapOpeningToNearestWall({ x: 154, y: 146 }, [], freeWalls);
    expect(nearAngledWall.snapped).toBe(true);
    expect(nearAngledWall.angle).toBe(45);
    expect(nearAngledWall.x).toBeCloseTo(150, 1);
    expect(nearAngledWall.y).toBeCloseTo(150, 1);

    const flippedDoor = snapOpeningToNearestWall({ x: 200, y: 226 }, plan.rooms, plan.walls, 180);
    expect(flippedDoor).toEqual({ x: 200, y: 220, angle: 180, snapped: true });
    const flippedVertDoor = snapOpeningToNearestWall({ x: 407, y: 180 }, [], freeWalls, 270);
    expect(flippedVertDoor).toEqual({ x: 400, y: 180, angle: 270, snapped: true });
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
    const exitSnap = findRouteSnapTarget({ x: 164, y: 478 }, plan);
    expect(exitSnap?.kind).toBe('exit');
    expect(exitSnap?.x).toBe(160);
    expect(exitSnap?.y).toBe(480);

    const tJunctionSnap = findRouteSnapTarget({ x: 300, y: 278 }, plan);
    expect(tJunctionSnap?.kind).toBe('route');
    expect(tJunctionSnap?.y).toBe(274);
  });

  it('zooms toward a cursor anchor point and clamps zoom and pan bounds', () => {
    expect(clampCanvasZoom(0.1)).toBe(MIN_CANVAS_ZOOM);
    expect(clampCanvasZoom(9)).toBe(MAX_CANVAS_ZOOM);

    const anchor = { x: 300, y: 200 };
    const beforeBox = getViewportViewBox(DEFAULT_CANVAS_VIEWPORT);
    const zoomed = zoomViewportAtPoint(DEFAULT_CANVAS_VIEWPORT, 2, anchor);
    const afterBox = getViewportViewBox(zoomed);

    expect(zoomed.zoom).toBe(2);
    expect(afterBox.w).toBeCloseTo(beforeBox.w / 2, 4);
    expect(afterBox.h).toBeCloseTo(beforeBox.h / 2, 4);
    const relXBefore = (anchor.x - beforeBox.x) / beforeBox.w;
    const relYBefore = (anchor.y - beforeBox.y) / beforeBox.h;
    const relXAfter = (anchor.x - afterBox.x) / afterBox.w;
    const relYAfter = (anchor.y - afterBox.y) / afterBox.h;
    expect(relXAfter).toBeCloseTo(relXBefore, 4);
    expect(relYAfter).toBeCloseTo(relYBefore, 4);

    const panned = panViewportBy(zoomed, 40, -30);
    expect(panned.panX).toBeCloseTo(zoomed.panX + 40, 4);
    expect(panned.panY).toBeCloseTo(zoomed.panY - 30, 4);
  });

  it('resizes openings from either endpoint at horizontal, vertical, and arbitrary angles', () => {
    const hOrig = { x: 200, y: 220, angle: 0, width: 60 };
    const hEndpoints = getOpeningEndpoints(hOrig);
    expect(hEndpoints.start).toEqual({ x: 170, y: 220 });
    expect(hEndpoints.end).toEqual({ x: 230, y: 220 });

    const resizedEnd = computeOpeningEndpointResize(hOrig, 'end', { x: 290, y: 220 });
    expect(resizedEnd.width).toBe(120);
    expect(resizedEnd.x - resizedEnd.width / 2).toBe(hEndpoints.start.x);
    expect(resizedEnd.y).toBe(220);

    const resizedStart = computeOpeningEndpointResize(hOrig, 'start', { x: 130, y: 220 });
    expect(resizedStart.width).toBe(100);
    expect(resizedStart.x + resizedStart.width / 2).toBe(hEndpoints.end.x);

    const vOrig = { x: 400, y: 260, angle: 90, width: 80 };
    const vEndpoints = getOpeningEndpoints(vOrig);
    const vResized = computeOpeningEndpointResize(vOrig, 'end', { x: 400, y: 380 });
    expect(vResized.width).toBe(160);
    expect(vResized.y - vResized.width / 2).toBe(vEndpoints.start.y);
    expect(vResized.x).toBe(400);

    const diagOrig = { x: 300, y: 240, angle: 45, width: 60 };
    const diagEndpoints = getOpeningEndpoints(diagOrig);
    const diagResized = computeOpeningEndpointResize(diagOrig, 'end', {
      x: diagEndpoints.start.x + Math.SQRT1_2 * 100,
      y: diagEndpoints.start.y + Math.SQRT1_2 * 100,
    });
    expect(diagResized.width).toBe(100);
    const afterDiagEndpoints = getOpeningEndpoints({ ...diagResized, angle: 45 });
    expect(afterDiagEndpoints.start.x).toBeCloseTo(diagEndpoints.start.x, 0);
    expect(afterDiagEndpoints.start.y).toBeCloseTo(diagEndpoints.start.y, 0);

    const clampedMin = computeOpeningEndpointResize(hOrig, 'end', { x: 172, y: 220 });
    expect(clampedMin.width).toBe(OPENING_MIN_WIDTH);
    const clampedMax = computeOpeningEndpointResize(
      { x: 240, y: 220, angle: 0, width: 60 },
      'end',
      { x: 800, y: 220 }
    );
    expect(clampedMax.width).toBe(OPENING_MAX_WIDTH);
  });

  it('resizes free walls at 5-degree snaps, free angles, and corner snap targets', () => {
    const wall = { x1: 100, y1: 100, x2: 220, y2: 100 };
    const extended = computeWallEndpointResize(wall, 2, { x: 300, y: 105 });
    expect(extended).toEqual({ x1: 100, y1: 100, x2: 300, y2: 100 });

    const diag45 = computeWallEndpointResize(wall, 2, { x: 202, y: 198 });
    expect(getWallMetrics(diag45).angleDeg).toBeCloseTo(45, 0);

    const fine10 = computeWallEndpointResize(wall, 2, { x: 297, y: 136 });
    expect(getWallMetrics(fine10).angleDeg).toBeCloseTo(10, 0);

    const freeAngled = computeWallEndpointResize(wall, 2, { x: 215, y: 143 }, { freeAngle: true });
    expect(freeAngled.x2).toBe(215);
    expect(freeAngled.y2).toBe(143);

    const snapTargets = collectWallSnapVertices(
      [{ id: 'r1', x: 260, y: 160, w: 120, h: 100, label: 'Birou', kind: 'office' }],
      []
    );
    const cornerSnapped = computeWallEndpointResize(wall, 2, { x: 264, y: 157 }, { snapTargets });
    expect(cornerSnapped).toEqual({ x1: 100, y1: 100, x2: 260, y2: 160 });

    const rotated = setWallAngleAndLength(wall, 30, 120);
    const rotatedMetrics = getWallMetrics(rotated);
    expect(rotatedMetrics.angleDeg).toBeCloseTo(30, 0);
    expect(rotatedMetrics.length).toBe(120);

    const collapsed = computeWallEndpointResize(wall, 2, { x: 100, y: 100 });
    expect(
      Math.hypot(collapsed.x2 - collapsed.x1, collapsed.y2 - collapsed.y1)
    ).toBeGreaterThanOrEqual(WALL_MIN_LENGTH);
  });

  it('computes rotated room corners, bounds, door snapping, handle rotation, and rotated resize', () => {
    const room = {
      id: 'r_rot',
      x: 200,
      y: 160,
      w: 160,
      h: 100,
      rotation: 45,
      label: 'Birou',
      kind: 'office' as const,
    };
    const corners = getRotatedRectCorners(room);
    const plan = createStarterPlan('plan_gol');
    plan.rooms.push(room);
    const bounds = computeSceneBounds(plan);
    for (const c of corners) {
      expect(bounds.minX).toBeLessThanOrEqual(c.x);
      expect(bounds.maxX).toBeGreaterThanOrEqual(c.x);
      expect(bounds.minY).toBeLessThanOrEqual(c.y);
      expect(bounds.maxY).toBeGreaterThanOrEqual(c.y);
    }

    const topMid = { x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 };
    const snapped = snapOpeningToNearestWall({ x: topMid.x + 2, y: topMid.y - 2 }, [room], []);
    expect(snapped.snapped).toBe(true);
    expect(snapped.angle).toBeCloseTo(45, 0);

    expect(computeBoxRotationFromPointer({ x: 200, y: 200 }, { x: 250, y: 150 })).toBe(45);
    expect(computeBoxRotationFromPointer({ x: 200, y: 200 }, { x: 218, y: 100 })).toBe(10);
    expect(
      computeBoxRotationFromPointer({ x: 200, y: 200 }, { x: 220, y: 140 }, { freeAngle: true })
    ).toBe(18);

    const resized = computeRotatedBoxResize(room, 'se', { x: 350, y: 310 }, 60);
    expect(resized.w).toBeGreaterThanOrEqual(60);
    expect(resized.h).toBeGreaterThanOrEqual(60);
    const afterCorners = getRotatedRectCorners({ ...resized, rotation: 45 });
    expect(afterCorners[0].x).toBeCloseTo(corners[0].x, 0);
    expect(afterCorners[0].y).toBeCloseTo(corners[0].y, 0);
  });

  it('creates polygon room presets, keeps L-shape labels inside, and snaps doors to angled polygon edges', () => {
    const baseRoom = {
      id: 'r1',
      x: 100,
      y: 100,
      w: 200,
      h: 160,
      label: 'Birou',
      kind: 'office' as const,
    };

    const trap = createRoomShapePreset(baseRoom, 'trapezoid');
    expect(trap.points).toHaveLength(4);
    expect(trap.points![0]!.x).toBeGreaterThan(baseRoom.x);
    expect(trap.points![1]!.x).toBeLessThan(baseRoom.x + baseRoom.w);

    const trapRoom = { ...baseRoom, ...trap };
    const leftEdgeMid = {
      x: (trap.points![3]!.x + trap.points![0]!.x) / 2,
      y: (trap.points![3]!.y + trap.points![0]!.y) / 2,
    };
    const snapped = snapOpeningToNearestWall(
      { x: leftEdgeMid.x + 4, y: leftEdgeMid.y },
      [trapRoom],
      []
    );
    expect(snapped.snapped).toBe(true);
    expect(snapped.angle).not.toBe(0);
    expect(snapped.angle).not.toBe(90);

    const lShape = createRoomShapePreset(baseRoom, 'l_shape');
    expect(lShape.points).toHaveLength(6);
    const labelPt = findPolygonLabelPoint(lShape.points!);
    expect(pointInPolygon(labelPt, lShape.points!)).toBe(true);

    const rotatedBox = { ...baseRoom, rotation: 30 };
    const poly = convertRoomToPolygon(rotatedBox);
    expect(poly.rotation).toBeUndefined();
    expect(poly.points).toHaveLength(4);
    expect(getRoomVertices({ ...baseRoom, ...poly })).toHaveLength(4);

    const shifted = translatePolygonPoints(poly.points, -500, -500);
    for (const p of shifted.points) {
      expect(p.x).toBeGreaterThanOrEqual(20);
      expect(p.y).toBeGreaterThanOrEqual(20);
    }

    const rotatedPoly = rotatePolygonRoom(trap.points!, 90);
    expect(rotatedPoly.points).toHaveLength(4);
    expect(rotatedPoly.w).toBeCloseTo(baseRoom.h, 0);
    expect(rotatedPoly.h).toBeCloseTo(baseRoom.w, 0);

    const reverted = createRoomShapePreset({ ...baseRoom, ...lShape }, 'rect');
    expect(reverted.points).toBeUndefined();
    expect(reverted.w).toBe(200);
    expect(reverted.h).toBe(160);
  });

  it('flips polygon rooms horizontally and vertically while preserving bounds', () => {
    const baseRoom = {
      x: 100,
      y: 120,
      w: 200,
      h: 140,
    };
    const lShape = createRoomShapePreset(baseRoom, 'l_shape');
    const pts = lShape.points!;

    const flippedH = flipPolygonRoom(pts, 'horizontal');
    expect(flippedH.x).toBe(lShape.x);
    expect(flippedH.y).toBe(lShape.y);
    expect(flippedH.w).toBe(lShape.w);
    expect(flippedH.h).toBe(lShape.h);
    expect(flippedH.points.some((p) => p.x === 300 && p.y === 120)).toBe(true);
    expect(flippedH.points.some((p) => p.x === 100 && p.y === 120)).toBe(false);

    const flippedTwiceH = flipPolygonRoom(flippedH.points, 'horizontal');
    expect(flippedTwiceH.points).toEqual(pts);

    const flippedV = flipPolygonRoom(pts, 'vertical');
    expect(flippedV.x).toBe(lShape.x);
    expect(flippedV.y).toBe(lShape.y);
    expect(flippedV.points.some((p) => p.x === 100 && p.y === 260)).toBe(true);
    expect(flippedV.points.some((p) => p.x === 300 && p.y === 260)).toBe(false);
  });

  it('includes full outward swing arc in computeSceneBounds for single and fire-rated doors', () => {
    const plan = createStarterPlan('plan_gol');
    plan.openings.push({
      id: 'op_exit',
      x: 200,
      y: 300,
      angle: 0,
      width: 64,
      kind: 'single',
      isExit: true,
    });
    const bounds = computeSceneBounds(plan);
    expect(bounds.minX).toBeCloseTo(168, 5);
    expect(bounds.maxX).toBeCloseTo(232, 5);
    expect(bounds.minY).toBeCloseTo(300, 5);
    expect(bounds.maxY).toBeCloseTo(364, 5);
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
    expect(legendIds).toContain('symbol:hose_reel');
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

  it('asks for an assembly marker even when its location has a written description', () => {
    const plan = createStarterPlan('pensiune_camera');
    const check = () => evaluateComplianceChecks(plan).find((item) => item.id === 'assembly_point');
    expect(check()?.level).toBe('ok');
    plan.symbols = plan.symbols.filter((s) => s.kind !== 'assembly_point');
    expect(check()?.level).toBe('warn');
  });

  it('flags a designated smoking area only when it conflicts with the smoking rule', () => {
    const plan = createStarterPlan('plan_gol');
    const warning = () => evaluateComplianceChecks(plan).find((item) => item.id === 'smoking_area');
    plan.symbols.push({ id: 'smoke', kind: 'smoking_area', x: 200, y: 200 });
    expect(warning()).toBeUndefined();
    plan.meta.smokingRule = 'forbidden_everywhere';
    expect(warning()?.level).toBe('warn');
    plan.symbols = [];
    expect(warning()).toBeUndefined();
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
    expect(invCheck?.message).toContain('1 mijloc de apărare nu apare pe niciun plan');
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

  it('does not ask for a different floor’s equipment on this drawing', () => {
    const inventory: SyncedFireSafetyItem[] = [
      { id: 'ext', source: 'equipment', kind: 'extinguisher', label: 'P6', otherPlans: ['Parter'] },
    ];
    const checks = evaluateComplianceChecks(createStarterPlan('plan_gol'), inventory);
    expect(checks.find((c) => c.id === 'synced_inventory')?.level).toBe('ok');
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
