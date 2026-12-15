import {
  CANVAS_GRID,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type EvacuationDirection,
  type EvacuationPlanScene,
  type EvacuationPoint,
  type EvacuationRoom,
  type EvacuationRoomKind,
  type EvacuationSymbolKind,
  type EvacuationWall,
} from './schema';

// The inlet plate occupies 42% of its square SVG viewBox. Match its painted height to a square sign.
export const DRY_RISER_ASPECT = 96 / 42;

export function mapSymbolSize(kind: EvacuationSymbolKind): number {
  return kind === 'dry_riser' ? 26 * DRY_RISER_ASPECT : 26;
}

export function symbolCanvasInset(kind: EvacuationSymbolKind): number {
  return Math.ceil(mapSymbolSize(kind) / 2 / CANVAS_GRID) * CANVAS_GRID;
}

export function snapToGrid(value: number, grid: number = CANVAS_GRID): number {
  return Math.round(value / grid) * grid;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function posterRotationForFacing(facing: EvacuationDirection): number {
  return (360 - (facing % 360)) % 360;
}

export function counterRotationForPoster(rotation: number): number {
  return (360 - (rotation % 360)) % 360;
}

export function facingDirectionLabel(facing: EvacuationDirection): string {
  switch (facing) {
    case 0:
      return 'Privește spre Nord (0° — nerotit)';
    case 90:
      return 'Privește spre Est (rotit 270°)';
    case 180:
      return 'Privește spre Sud (rotit 180°)';
    case 270:
      return 'Privește spre Vest (rotit 90°)';
  }
}

export interface SceneBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  empty: boolean;
}

export function computeSceneBounds(plan: EvacuationPlanScene): SceneBounds {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const include = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  for (const r of plan.rooms) {
    for (const c of getRoomVertices(r)) {
      include(c.x, c.y);
    }
  }
  for (const w of plan.walls) {
    include(w.x1, w.y1);
    include(w.x2, w.y2);
  }
  for (const p of plan.pillars) {
    for (const c of getRotatedRectCorners(p)) {
      include(c.x, c.y);
    }
  }
  for (const rm of plan.ramps) {
    for (const c of getRotatedRectCorners(rm)) {
      include(c.x, c.y);
    }
  }
  for (const l of plan.labels) {
    include(l.x - 24, l.y - 16);
    include(l.x + 24, l.y + 16);
  }
  for (const o of plan.openings) {
    const half = o.width / 2;
    const sw = o.flipSwing ? -1 : 1;
    const revR = Math.min(22, o.width * 0.42);
    const localMinY =
      o.kind === 'single' || o.kind === 'fire_rated'
        ? Math.min(0, sw * o.width)
        : o.kind === 'double'
          ? Math.min(0, sw * half)
          : o.kind === 'revolving'
            ? -revR
            : -8;
    const localMaxY =
      o.kind === 'single' || o.kind === 'fire_rated'
        ? Math.max(0, sw * o.width)
        : o.kind === 'double'
          ? Math.max(0, sw * half)
          : o.kind === 'revolving'
            ? revR
            : 8;
    const rad = (o.angle * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    for (const [lx, ly] of [
      [-half, localMinY],
      [half, localMinY],
      [half, localMaxY],
      [-half, localMaxY],
    ] as const) {
      include(o.x + lx * cos - ly * sin, o.y + lx * sin + ly * cos);
    }
  }
  for (const rt of plan.routes) {
    for (const pt of rt.points) {
      include(pt.x - 10, pt.y - 10);
      include(pt.x + 10, pt.y + 10);
    }
  }
  for (const sym of plan.symbols) {
    const radius = mapSymbolSize(sym.kind) / 2;
    include(sym.x - Math.max(22, radius), sym.y - Math.max(20, radius));
    include(sym.x + Math.max(22, radius), sym.y + 32);
  }
  for (const pin of plan.postingPoints) {
    include(pin.x - 42, pin.y - 22);
    include(pin.x + 42, pin.y + 34);
  }

  if (!Number.isFinite(minX)) {
    return {
      minX: 0,
      minY: 0,
      maxX: CANVAS_WIDTH,
      maxY: CANVAS_HEIGHT,
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      cx: CANVAS_WIDTH / 2,
      cy: CANVAS_HEIGHT / 2,
      empty: true,
    };
  }

  const width = Math.max(40, maxX - minX);
  const height = Math.max(40, maxY - minY);
  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    cx: minX + width / 2,
    cy: minY + height / 2,
    empty: false,
  };
}

export function rotatePointAround(
  pt: EvacuationPoint,
  center: EvacuationPoint,
  deg: number
): EvacuationPoint {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

export const ANGLE_SNAP_STEP = 5;
export const WALL_CORNER_SNAP_THRESHOLD = 12;

export function roundCoord(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function normalizeAngleDeg(deg: number): number {
  const norm = ((deg % 360) + 360) % 360;
  const rounded = Math.round(norm * 10) / 10;
  return rounded >= 360 || rounded === 0 ? 0 : rounded;
}

export function normalizeWallAngleDeg(deg: number): number {
  const norm = normalizeAngleDeg(deg);
  return norm >= 180 ? normalizeAngleDeg(norm - 180) : norm;
}

export function snapAngleDeg(deg: number, step: number = ANGLE_SNAP_STEP): number {
  return normalizeAngleDeg(Math.round(deg / step) * step);
}

export function getWallMetrics(wall: Pick<EvacuationWall, 'x1' | 'y1' | 'x2' | 'y2'>): {
  length: number;
  angleDeg: number;
  cx: number;
  cy: number;
} {
  const dx = wall.x2 - wall.x1;
  const dy = wall.y2 - wall.y1;
  return {
    length: Math.round(Math.hypot(dx, dy)),
    angleDeg: normalizeAngleDeg((Math.atan2(dy, dx) * 180) / Math.PI),
    cx: (wall.x1 + wall.x2) / 2,
    cy: (wall.y1 + wall.y2) / 2,
  };
}

export function setWallAngleAndLength(
  wall: Pick<EvacuationWall, 'x1' | 'y1' | 'x2' | 'y2'>,
  angleDeg: number,
  length: number
): { x1: number; y1: number; x2: number; y2: number } {
  const { cx, cy } = getWallMetrics(wall);
  const safeLen = Math.max(WALL_MIN_LENGTH, length);
  const rad = (normalizeAngleDeg(angleDeg) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const half = safeLen / 2;
  const maxHalf = Math.min(
    half,
    rayDistanceToCanvasBounds({ x: cx, y: cy }, { x: cos, y: sin }),
    rayDistanceToCanvasBounds({ x: cx, y: cy }, { x: -cos, y: -sin })
  );
  const effectiveHalf = Math.max(WALL_MIN_LENGTH / 2, maxHalf);
  return {
    x1: roundCoord(clamp(cx - cos * effectiveHalf, 20, CANVAS_WIDTH - 20)),
    y1: roundCoord(clamp(cy - sin * effectiveHalf, 20, CANVAS_HEIGHT - 20)),
    x2: roundCoord(clamp(cx + cos * effectiveHalf, 20, CANVAS_WIDTH - 20)),
    y2: roundCoord(clamp(cy + sin * effectiveHalf, 20, CANVAS_HEIGHT - 20)),
  };
}

export function getRotatedRectCorners(box: {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
}): [EvacuationPoint, EvacuationPoint, EvacuationPoint, EvacuationPoint] {
  const tl = { x: box.x, y: box.y };
  const tr = { x: box.x + box.w, y: box.y };
  const br = { x: box.x + box.w, y: box.y + box.h };
  const bl = { x: box.x, y: box.y + box.h };
  const rot = box.rotation ?? 0;
  if (!rot) return [tl, tr, br, bl];
  const center = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  const rotateCorner = (pt: EvacuationPoint) => {
    const r = rotatePointAround(pt, center, rot);
    return { x: roundCoord(r.x), y: roundCoord(r.y) };
  };
  return [rotateCorner(tl), rotateCorner(tr), rotateCorner(br), rotateCorner(bl)];
}

export function computeBoxRotationFromPointer(
  center: EvacuationPoint,
  pointer: EvacuationPoint,
  options: { freeAngle?: boolean; angleStep?: number } = {}
): number {
  const rawDeg = (Math.atan2(pointer.y - center.y, pointer.x - center.x) * 180) / Math.PI + 90;
  if (options.freeAngle) {
    return normalizeAngleDeg(Math.round(rawDeg));
  }
  return snapAngleDeg(rawDeg, options.angleStep ?? ANGLE_SNAP_STEP);
}

export function computeRotatedBoxResize(
  orig: { x: number; y: number; w: number; h: number; rotation?: number },
  corner: 'nw' | 'ne' | 'sw' | 'se',
  pointerRaw: EvacuationPoint,
  minSize: number
): { x: number; y: number; w: number; h: number } {
  const rot = orig.rotation ?? 0;
  if (!rot) {
    const pt = {
      x: clamp(snapToGrid(pointerRaw.x), 20, CANVAS_WIDTH - 20),
      y: clamp(snapToGrid(pointerRaw.y), 20, CANVAS_HEIGHT - 20),
    };
    const right = orig.x + orig.w;
    const bottom = orig.y + orig.h;
    if (corner === 'se') {
      return {
        x: orig.x,
        y: orig.y,
        w: Math.max(minSize, clamp(pt.x, orig.x + minSize, CANVAS_WIDTH - 20) - orig.x),
        h: Math.max(minSize, clamp(pt.y, orig.y + minSize, CANVAS_HEIGHT - 20) - orig.y),
      };
    }
    if (corner === 'sw') {
      const nx = clamp(pt.x, 20, right - minSize);
      return {
        x: nx,
        y: orig.y,
        w: right - nx,
        h: Math.max(minSize, clamp(pt.y, orig.y + minSize, CANVAS_HEIGHT - 20) - orig.y),
      };
    }
    if (corner === 'ne') {
      const ny = clamp(pt.y, 20, bottom - minSize);
      return {
        x: orig.x,
        y: ny,
        w: Math.max(minSize, clamp(pt.x, orig.x + minSize, CANVAS_WIDTH - 20) - orig.x),
        h: bottom - ny,
      };
    }
    const nx = clamp(pt.x, 20, right - minSize);
    const ny = clamp(pt.y, 20, bottom - minSize);
    return { x: nx, y: ny, w: right - nx, h: bottom - ny };
  }

  const origCenter = { x: orig.x + orig.w / 2, y: orig.y + orig.h / 2 };
  const localPtr = rotatePointAround(pointerRaw, origCenter, -rot);
  const signX = corner === 'ne' || corner === 'se' ? 1 : -1;
  const signY = corner === 'sw' || corner === 'se' ? 1 : -1;
  const anchorLocal = {
    x: origCenter.x - (signX * orig.w) / 2,
    y: origCenter.y - (signY * orig.h) / 2,
  };
  const anchorWorld = rotatePointAround(anchorLocal, origCenter, rot);

  const rawW = (localPtr.x - anchorLocal.x) * signX;
  const rawH = (localPtr.y - anchorLocal.y) * signY;
  const nw = clamp(Math.round(rawW / 10) * 10, minSize, CANVAS_WIDTH - 40);
  const nh = clamp(Math.round(rawH / 10) * 10, minSize, CANVAS_HEIGHT - 40);

  const rad = (rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const halfX = (signX * nw) / 2;
  const halfY = (signY * nh) / 2;
  const nextCenterX = anchorWorld.x + halfX * cos - halfY * sin;
  const nextCenterY = anchorWorld.y + halfX * sin + halfY * cos;

  return {
    x: roundCoord(nextCenterX - nw / 2),
    y: roundCoord(nextCenterY - nh / 2),
    w: nw,
    h: nh,
  };
}

export type RoomShapePreset = 'rect' | 'trapezoid' | 'l_shape' | 'chamfer';

export function isPolygonCapableRoomKind(kind: EvacuationRoomKind): boolean {
  return (
    kind !== 'stairs' && kind !== 'spiral_stairs' && kind !== 'lift' && kind !== 'exterior_stairs'
  );
}

export function isPolygonRoom(room: Pick<EvacuationRoom, 'points' | 'kind'>): boolean {
  return Boolean(room.points && room.points.length >= 3 && isPolygonCapableRoomKind(room.kind));
}

export function getRoomVertices(
  room: Pick<EvacuationRoom, 'x' | 'y' | 'w' | 'h' | 'rotation' | 'points' | 'kind'>
): EvacuationPoint[] {
  if (isPolygonRoom(room) && room.points) {
    return room.points.map((p) => ({ x: p.x, y: p.y }));
  }
  return getRotatedRectCorners(room);
}

export function computePolygonBounds(points: readonly EvacuationPoint[]): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (!Number.isFinite(minX)) {
    return { x: 20, y: 20, w: 60, h: 60 };
  }
  return {
    x: roundCoord(minX),
    y: roundCoord(minY),
    w: Math.max(20, roundCoord(maxX - minX)),
    h: Math.max(20, roundCoord(maxY - minY)),
  };
}

export function pointInPolygon(pt: EvacuationPoint, polygon: readonly EvacuationPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    const intersects =
      a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function minDistanceToPolygonEdges(
  pt: EvacuationPoint,
  polygon: readonly EvacuationPoint[]
): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    const proj = projectPointToSegment(pt, a, b);
    if (proj && proj.dist < best) {
      best = proj.dist;
    }
  }
  return Number.isFinite(best) ? best : 0;
}

export function computePolygonCentroid(points: readonly EvacuationPoint[]): EvacuationPoint {
  if (points.length === 0) return { x: 20, y: 20 };
  let area2 = 0;
  let cxSum = 0;
  let cySum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const cross = a.x * b.y - b.x * a.y;
    area2 += cross;
    cxSum += (a.x + b.x) * cross;
    cySum += (a.y + b.y) * cross;
  }
  if (Math.abs(area2) > 1e-3) {
    return { x: cxSum / (3 * area2), y: cySum / (3 * area2) };
  }
  return {
    x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
    y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
  };
}

function fitPolygonIntoCanvas(points: readonly EvacuationPoint[]): EvacuationPoint[] {
  const bounds = computePolygonBounds(points);
  let shiftX = 0;
  let shiftY = 0;
  if (bounds.x < 20) shiftX = 20 - bounds.x;
  else if (bounds.x + bounds.w > CANVAS_WIDTH - 20) {
    shiftX = CANVAS_WIDTH - 20 - (bounds.x + bounds.w);
  }
  if (bounds.y < 20) shiftY = 20 - bounds.y;
  else if (bounds.y + bounds.h > CANVAS_HEIGHT - 20) {
    shiftY = CANVAS_HEIGHT - 20 - (bounds.y + bounds.h);
  }
  return points.map((p) => ({
    x: roundCoord(clamp(p.x + shiftX, 20, CANVAS_WIDTH - 20)),
    y: roundCoord(clamp(p.y + shiftY, 20, CANVAS_HEIGHT - 20)),
  }));
}

export function findPolygonLabelPoint(points: readonly EvacuationPoint[]): EvacuationPoint {
  if (points.length === 0) return { x: 20, y: 20 };

  const centroid = computePolygonCentroid(points);

  const bounds = computePolygonBounds(points);
  let bestGridPt: EvacuationPoint | null = null;
  let bestGridDist = -1;
  const steps = 9;
  for (let gx = 1; gx <= steps; gx += 1) {
    for (let gy = 1; gy <= steps; gy += 1) {
      const candidate = {
        x: bounds.x + (bounds.w * gx) / (steps + 1),
        y: bounds.y + (bounds.h * gy) / (steps + 1),
      };
      if (!pointInPolygon(candidate, points)) continue;
      const dist = minDistanceToPolygonEdges(candidate, points);
      if (dist > bestGridDist) {
        bestGridDist = dist;
        bestGridPt = candidate;
      }
    }
  }

  if (pointInPolygon(centroid, points)) {
    const centroidDist = minDistanceToPolygonEdges(centroid, points);
    if (!bestGridPt || centroidDist >= bestGridDist * 0.75) {
      return { x: roundCoord(centroid.x), y: roundCoord(centroid.y) };
    }
  }

  if (bestGridPt) {
    return { x: roundCoord(bestGridPt.x), y: roundCoord(bestGridPt.y) };
  }

  return { x: roundCoord(centroid.x), y: roundCoord(centroid.y) };
}

export function convertRoomToPolygon(
  room: Pick<EvacuationRoom, 'x' | 'y' | 'w' | 'h' | 'rotation' | 'points' | 'kind'>
): { x: number; y: number; w: number; h: number; rotation: undefined; points: EvacuationPoint[] } {
  const pts = fitPolygonIntoCanvas(getRoomVertices(room));
  return {
    ...computePolygonBounds(pts),
    rotation: undefined,
    points: pts,
  };
}

export function createRoomShapePreset(
  room: Pick<EvacuationRoom, 'x' | 'y' | 'w' | 'h' | 'rotation' | 'points'>,
  preset: RoomShapePreset
): {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: undefined;
  points?: EvacuationPoint[];
} {
  const base =
    room.points && room.points.length >= 3
      ? computePolygonBounds(room.points)
      : { x: room.x, y: room.y, w: room.w, h: room.h };

  if (preset === 'rect') {
    const w = clamp(Math.max(60, snapToGrid(base.w)), 60, CANVAS_WIDTH - 40);
    const h = clamp(Math.max(60, snapToGrid(base.h)), 60, CANVAS_HEIGHT - 40);
    const x = clamp(snapToGrid(base.x), 20, CANVAS_WIDTH - 20 - w);
    const y = clamp(snapToGrid(base.y), 20, CANVAS_HEIGHT - 20 - h);
    return { x, y, w, h, rotation: undefined, points: undefined };
  }

  const x0 = clamp(roundCoord(base.x), 20, CANVAS_WIDTH - 80);
  const y0 = clamp(roundCoord(base.y), 20, CANVAS_HEIGHT - 80);
  const w = clamp(Math.max(60, roundCoord(base.w)), 60, CANVAS_WIDTH - 20 - x0);
  const h = clamp(Math.max(60, roundCoord(base.h)), 60, CANVAS_HEIGHT - 20 - y0);
  const x1 = roundCoord(x0 + w);
  const y1 = roundCoord(y0 + h);

  let rawPts: EvacuationPoint[];
  if (preset === 'trapezoid') {
    const inset = Math.max(10, Math.min(Math.round((w * 0.2) / 10) * 10, Math.floor(w / 3)));
    rawPts = [
      { x: roundCoord(x0 + inset), y: y0 },
      { x: roundCoord(x1 - inset), y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
  } else if (preset === 'l_shape') {
    const cutW = Math.max(20, Math.min(Math.round((w * 0.45) / 10) * 10, w - 20));
    const cutH = Math.max(20, Math.min(Math.round((h * 0.45) / 10) * 10, h - 20));
    rawPts = [
      { x: x0, y: y0 },
      { x: roundCoord(x1 - cutW), y: y0 },
      { x: roundCoord(x1 - cutW), y: roundCoord(y0 + cutH) },
      { x: x1, y: roundCoord(y0 + cutH) },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
  } else {
    const cut = Math.max(
      15,
      Math.min(Math.round((Math.min(w, h) * 0.35) / 10) * 10, Math.min(w, h) - 20)
    );
    rawPts = [
      { x: x0, y: y0 },
      { x: roundCoord(x1 - cut), y: y0 },
      { x: x1, y: roundCoord(y0 + cut) },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
  }

  return {
    ...computePolygonBounds(rawPts),
    rotation: undefined,
    points: rawPts,
  };
}

export function translatePolygonPoints(
  points: readonly EvacuationPoint[],
  dx: number,
  dy: number
): { x: number; y: number; w: number; h: number; points: EvacuationPoint[] } {
  const bounds = computePolygonBounds(points);
  const maxX = bounds.x + bounds.w;
  const maxY = bounds.y + bounds.h;
  const clampedDx = clamp(dx, 20 - bounds.x, CANVAS_WIDTH - 20 - maxX);
  const clampedDy = clamp(dy, 20 - bounds.y, CANVAS_HEIGHT - 20 - maxY);
  const nextPts = points.map((p) => ({
    x: roundCoord(clamp(p.x + clampedDx, 20, CANVAS_WIDTH - 20)),
    y: roundCoord(clamp(p.y + clampedDy, 20, CANVAS_HEIGHT - 20)),
  }));
  return {
    ...computePolygonBounds(nextPts),
    points: nextPts,
  };
}

export function rotatePolygonRoom(
  points: readonly EvacuationPoint[],
  deltaDeg: number
): { x: number; y: number; w: number; h: number; points: EvacuationPoint[] } {
  const center = computePolygonCentroid(points);
  const rotated = points.map((p) => rotatePointAround(p, center, deltaDeg));
  const shifted = fitPolygonIntoCanvas(rotated);
  return {
    ...computePolygonBounds(shifted),
    points: shifted,
  };
}

export type PolygonFlipAxis = 'horizontal' | 'vertical';

export function flipPolygonRoom(
  points: readonly EvacuationPoint[],
  axis: PolygonFlipAxis
): { x: number; y: number; w: number; h: number; points: EvacuationPoint[] } {
  if (points.length === 0) {
    return { x: 20, y: 20, w: 20, h: 20, points: [] };
  }
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const flipped = points
    .map((p) =>
      axis === 'horizontal'
        ? { x: roundCoord(minX + maxX - p.x), y: p.y }
        : { x: p.x, y: roundCoord(minY + maxY - p.y) }
    )
    .reverse();
  const fitted = fitPolygonIntoCanvas(flipped);
  return {
    ...computePolygonBounds(fitted),
    points: fitted,
  };
}

export function collectWallSnapVertices(
  rooms: readonly EvacuationRoom[],
  walls: readonly EvacuationWall[],
  excludeWallId?: string,
  excludeRoomVertex?: { roomId: string; idx: number }
): EvacuationPoint[] {
  const points: EvacuationPoint[] = [];
  for (const r of rooms) {
    const verts = getRoomVertices(r);
    const n = verts.length;
    for (let i = 0; i < n; i += 1) {
      if (excludeRoomVertex && r.id === excludeRoomVertex.roomId) {
        const prevIdx = (excludeRoomVertex.idx - 1 + n) % n;
        const nextIdx = (excludeRoomVertex.idx + 1) % n;
        if (i === excludeRoomVertex.idx || i === prevIdx || i === nextIdx) {
          continue;
        }
      }
      points.push(verts[i]!);
    }
  }
  for (const w of walls) {
    if (excludeWallId && w.id === excludeWallId) continue;
    points.push({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
  }
  return points;
}

function rayDistanceToCanvasBounds(origin: EvacuationPoint, dir: EvacuationPoint): number {
  const minX = 20;
  const maxX = CANVAS_WIDTH - 20;
  const minY = 20;
  const maxY = CANVAS_HEIGHT - 20;
  let maxDist = Number.POSITIVE_INFINITY;
  if (Math.abs(dir.x) > 1e-6) {
    const boundX = dir.x > 0 ? maxX : minX;
    maxDist = Math.min(maxDist, (boundX - origin.x) / dir.x);
  }
  if (Math.abs(dir.y) > 1e-6) {
    const boundY = dir.y > 0 ? maxY : minY;
    maxDist = Math.min(maxDist, (boundY - origin.y) / dir.y);
  }
  return Math.max(0, maxDist);
}

export interface SegmentProjection {
  x: number;
  y: number;
  dist: number;
  t: number;
  length: number;
  angleDeg: number;
}

export function projectPointToSegment(
  pt: EvacuationPoint,
  a: EvacuationPoint,
  b: EvacuationPoint
): SegmentProjection | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return null;
  const length = Math.sqrt(lenSq);
  const t = clamp(((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq, 0, 1);
  const x = a.x + t * dx;
  const y = a.y + t * dy;
  const dist = Math.hypot(pt.x - x, pt.y - y);
  const angleDeg = normalizeWallAngleDeg((Math.atan2(dy, dx) * 180) / Math.PI);
  return { x, y, dist, t, length, angleDeg };
}

export interface WallSnapResult {
  x: number;
  y: number;
  angle: number;
  snapped: boolean;
}

export function snapOpeningToNearestWall(
  pt: EvacuationPoint,
  rooms: readonly EvacuationRoom[],
  walls: readonly EvacuationWall[],
  fallbackAngle: number = 0,
  threshold: number = 18
): WallSnapResult {
  let best: WallSnapResult | null = null;
  let bestDist = threshold;

  const normalizedFallback = normalizeAngleDeg(fallbackAngle);
  const angularDistance = (a: number, b: number) => {
    const diff = Math.abs(a - b) % 360;
    return diff > 180 ? 360 - diff : diff;
  };

  const trySegment = (a: EvacuationPoint, b: EvacuationPoint) => {
    const proj = projectPointToSegment(pt, a, b);
    if (!proj || proj.dist >= bestDist) return;
    const endMargin = Math.min(8, proj.length * 0.25);
    const along = proj.t * proj.length;
    if (along < endMargin || along > proj.length - endMargin) return;
    bestDist = proj.dist;
    const altAngle = normalizeAngleDeg(proj.angleDeg + 180);
    const matchedAngle =
      angularDistance(altAngle, normalizedFallback) <
      angularDistance(proj.angleDeg, normalizedFallback)
        ? altAngle
        : proj.angleDeg;
    best = {
      x: roundCoord(proj.x),
      y: roundCoord(proj.y),
      angle: matchedAngle,
      snapped: true,
    };
  };

  for (const r of rooms) {
    const verts = getRoomVertices(r);
    for (let i = 0; i < verts.length; i += 1) {
      trySegment(verts[i]!, verts[(i + 1) % verts.length]!);
    }
  }

  for (const w of walls) {
    trySegment({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
  }

  return best ?? { x: pt.x, y: pt.y, angle: normalizeAngleDeg(fallbackAngle), snapped: false };
}

export function buildOrthogonalRoute(a: EvacuationPoint, b: EvacuationPoint): EvacuationPoint[] {
  if (a.x === b.x && a.y === b.y) return [a];
  if (a.x === b.x || a.y === b.y) return [a, b];
  const bend: EvacuationPoint =
    Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? { x: a.x, y: b.y } : { x: b.x, y: a.y };
  return [a, bend, b];
}

export interface RouteSnapTarget {
  x: number;
  y: number;
  kind: 'exit' | 'assembly' | 'route';
  label: string;
}

export function findRouteSnapTarget(
  pt: EvacuationPoint,
  plan: EvacuationPlanScene,
  threshold: number = 24
): RouteSnapTarget | null {
  let best: RouteSnapTarget | null = null;
  let bestDist = threshold;

  for (const opening of plan.openings) {
    if (!opening.isExit) continue;
    const dist = Math.hypot(pt.x - opening.x, pt.y - opening.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = {
        x: opening.x,
        y: opening.y,
        kind: 'exit',
        label: 'Finalizează la ieșire',
      };
    }
  }

  for (const sym of plan.symbols) {
    if (
      sym.kind !== 'exit_sign_left' &&
      sym.kind !== 'exit_sign_right' &&
      sym.kind !== 'assembly_point'
    ) {
      continue;
    }
    const dist = Math.hypot(pt.x - sym.x, pt.y - sym.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = {
        x: sym.x,
        y: sym.y,
        kind: sym.kind === 'assembly_point' ? 'assembly' : 'exit',
        label:
          sym.kind === 'assembly_point'
            ? 'Finalizează la punctul de adunare'
            : 'Finalizează la ieșire',
      };
    }
  }

  for (const route of plan.routes) {
    for (let i = 0; i < route.points.length - 1; i += 1) {
      const a = route.points[i];
      const b = route.points[i + 1];
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) continue;
      const t = clamp(((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq, 0, 1);
      const rawX = a.x + t * dx;
      const rawY = a.y + t * dy;
      const px = dx === 0 ? a.x : clamp(snapToGrid(rawX), Math.min(a.x, b.x), Math.max(a.x, b.x));
      const py = dy === 0 ? a.y : clamp(snapToGrid(rawY), Math.min(a.y, b.y), Math.max(a.y, b.y));
      const dist = Math.hypot(pt.x - px, pt.y - py);
      if (dist < bestDist) {
        bestDist = dist;
        best = {
          x: px,
          y: py,
          kind: 'route',
          label: 'Conectează la traseul existent',
        };
      }
    }
  }

  return best;
}

export const MIN_CANVAS_ZOOM = 0.4;
export const MAX_CANVAS_ZOOM = 3.0;
export const OPENING_MIN_WIDTH = 20;
export const OPENING_MAX_WIDTH = 400;
export const WALL_MIN_LENGTH = 20;

export interface CanvasViewport {
  zoom: number;
  panX: number;
  panY: number;
}

export const DEFAULT_CANVAS_VIEWPORT: CanvasViewport = {
  zoom: 1,
  panX: 0,
  panY: 0,
};

export function clampCanvasZoom(zoom: number): number {
  return clamp(Math.round(zoom * 100) / 100, MIN_CANVAS_ZOOM, MAX_CANVAS_ZOOM);
}

export function clampCanvasViewport(viewport: CanvasViewport): CanvasViewport {
  const zoom = clampCanvasZoom(viewport.zoom);
  const viewW = CANVAS_WIDTH / zoom;
  const viewH = CANVAS_HEIGHT / zoom;
  const marginX = Math.max(CANVAS_WIDTH * 0.45, viewW * 0.45);
  const marginY = Math.max(CANVAS_HEIGHT * 0.45, viewH * 0.45);
  const minX = -marginX;
  const maxX = CANVAS_WIDTH + marginX - viewW;
  const minY = -marginY;
  const maxY = CANVAS_HEIGHT + marginY - viewH;
  return {
    zoom,
    panX: minX <= maxX ? clamp(viewport.panX, minX, maxX) : (CANVAS_WIDTH - viewW) / 2,
    panY: minY <= maxY ? clamp(viewport.panY, minY, maxY) : (CANVAS_HEIGHT - viewH) / 2,
  };
}

export function getViewportViewBox(viewport: CanvasViewport): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  const zoom = clampCanvasZoom(viewport.zoom);
  return {
    x: viewport.panX,
    y: viewport.panY,
    w: CANVAS_WIDTH / zoom,
    h: CANVAS_HEIGHT / zoom,
  };
}

export function zoomViewportAtPoint(
  viewport: CanvasViewport,
  nextZoomRaw: number,
  anchorSvg: EvacuationPoint
): CanvasViewport {
  const prevBox = getViewportViewBox(viewport);
  const nextZoom = clampCanvasZoom(nextZoomRaw);
  const nextW = CANVAS_WIDTH / nextZoom;
  const nextH = CANVAS_HEIGHT / nextZoom;
  const relX = prevBox.w > 0 ? (anchorSvg.x - prevBox.x) / prevBox.w : 0.5;
  const relY = prevBox.h > 0 ? (anchorSvg.y - prevBox.y) / prevBox.h : 0.5;
  return clampCanvasViewport({
    zoom: nextZoom,
    panX: anchorSvg.x - relX * nextW,
    panY: anchorSvg.y - relY * nextH,
  });
}

export function panViewportBy(
  viewport: CanvasViewport,
  deltaSvgX: number,
  deltaSvgY: number
): CanvasViewport {
  return clampCanvasViewport({
    zoom: viewport.zoom,
    panX: viewport.panX + deltaSvgX,
    panY: viewport.panY + deltaSvgY,
  });
}

export function getOpeningEndpoints(opening: {
  x: number;
  y: number;
  angle: number;
  width: number;
}): { start: EvacuationPoint; end: EvacuationPoint } {
  const half = opening.width / 2;
  const rad = (opening.angle * Math.PI) / 180;
  const dx = Math.cos(rad) * half;
  const dy = Math.sin(rad) * half;
  return {
    start: { x: roundCoord(opening.x - dx), y: roundCoord(opening.y - dy) },
    end: { x: roundCoord(opening.x + dx), y: roundCoord(opening.y + dy) },
  };
}

export function computeOpeningEndpointResize(
  orig: { x: number; y: number; angle: number; width: number },
  handle: 'start' | 'end',
  pointerRaw: EvacuationPoint,
  options: { minWidth?: number; maxWidth?: number; grid?: number } = {}
): { x: number; y: number; width: number } {
  const minWidth = options.minWidth ?? OPENING_MIN_WIDTH;
  const maxWidth = options.maxWidth ?? OPENING_MAX_WIDTH;
  const grid = options.grid ?? CANVAS_GRID;

  const { start, end } = getOpeningEndpoints(orig);
  const rad = (orig.angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const anchor = handle === 'end' ? start : end;
  const dir = handle === 'end' ? { x: cos, y: sin } : { x: -cos, y: -sin };

  const maxRayDist = rayDistanceToCanvasBounds(anchor, dir);
  const allowedMax = Math.max(minWidth, Math.min(maxWidth, maxRayDist));
  const projected = (pointerRaw.x - anchor.x) * dir.x + (pointerRaw.y - anchor.y) * dir.y;
  const snappedWidth = snapToGrid(projected, grid);
  const width = clamp(snappedWidth, minWidth, allowedMax);
  const nextCenterX = roundCoord(anchor.x + (dir.x * width) / 2);
  const nextCenterY = roundCoord(anchor.y + (dir.y * width) / 2);
  return { x: nextCenterX, y: nextCenterY, width };
}

export interface WallEndpointResizeOptions {
  minLength?: number;
  freeAngle?: boolean;
  angleStep?: number;
  snapTargets?: readonly EvacuationPoint[];
  snapThreshold?: number;
}

export function computeWallEndpointResize(
  wall: Pick<EvacuationWall, 'x1' | 'y1' | 'x2' | 'y2'>,
  end: 1 | 2,
  pointerRaw: EvacuationPoint,
  options: WallEndpointResizeOptions = {}
): { x1: number; y1: number; x2: number; y2: number } {
  const minLength = options.minLength ?? WALL_MIN_LENGTH;
  const freeAngle = options.freeAngle ?? false;
  const angleStep = options.angleStep ?? ANGLE_SNAP_STEP;
  const snapThreshold = options.snapThreshold ?? WALL_CORNER_SNAP_THRESHOLD;

  const anchor = end === 1 ? { x: wall.x2, y: wall.y2 } : { x: wall.x1, y: wall.y1 };
  const clampedRawX = clamp(pointerRaw.x, 20, CANVAS_WIDTH - 20);
  const clampedRawY = clamp(pointerRaw.y, 20, CANVAS_HEIGHT - 20);

  let nextPt: EvacuationPoint | null = null;

  if (options.snapTargets && options.snapTargets.length > 0) {
    let bestDist = snapThreshold;
    for (const target of options.snapTargets) {
      if (Math.hypot(target.x - anchor.x, target.y - anchor.y) < minLength) continue;
      const d = Math.hypot(clampedRawX - target.x, clampedRawY - target.y);
      if (d < bestDist) {
        bestDist = d;
        nextPt = {
          x: clamp(roundCoord(target.x), 20, CANVAS_WIDTH - 20),
          y: clamp(roundCoord(target.y), 20, CANVAS_HEIGHT - 20),
        };
      }
    }
  }

  if (!nextPt) {
    const rawDx = clampedRawX - anchor.x;
    const rawDy = clampedRawY - anchor.y;
    const rawDist = Math.hypot(rawDx, rawDy);

    if (freeAngle) {
      if (rawDist >= minLength) {
        nextPt = { x: roundCoord(clampedRawX), y: roundCoord(clampedRawY) };
      } else {
        const origDx = end === 1 ? wall.x1 - wall.x2 : wall.x2 - wall.x1;
        const origDy = end === 1 ? wall.y1 - wall.y2 : wall.y2 - wall.y1;
        const fallbackRad =
          rawDist > 1e-3
            ? Math.atan2(rawDy, rawDx)
            : Math.hypot(origDx, origDy) > 1e-3
              ? Math.atan2(origDy, origDx)
              : 0;
        nextPt = {
          x: clamp(roundCoord(anchor.x + Math.cos(fallbackRad) * minLength), 20, CANVAS_WIDTH - 20),
          y: clamp(
            roundCoord(anchor.y + Math.sin(fallbackRad) * minLength),
            20,
            CANVAS_HEIGHT - 20
          ),
        };
      }
    } else {
      const origDx = end === 1 ? wall.x1 - wall.x2 : wall.x2 - wall.x1;
      const origDy = end === 1 ? wall.y1 - wall.y2 : wall.y2 - wall.y1;
      const baseAngle =
        rawDist > 1e-3
          ? (Math.atan2(rawDy, rawDx) * 180) / Math.PI
          : Math.hypot(origDx, origDy) > 1e-3
            ? (Math.atan2(origDy, origDx) * 180) / Math.PI
            : 0;
      const snappedDeg = snapAngleDeg(baseAngle, angleStep);

      if (snappedDeg === 0 || snappedDeg === 180) {
        const sign = snappedDeg === 0 ? 1 : -1;
        const targetX = clamp(snapToGrid(clampedRawX), 20, CANVAS_WIDTH - 20);
        const dist = Math.abs(targetX - anchor.x);
        const finalX =
          dist >= minLength && Math.sign(targetX - anchor.x) === sign
            ? targetX
            : clamp(anchor.x + sign * minLength, 20, CANVAS_WIDTH - 20);
        nextPt = { x: finalX, y: anchor.y };
      } else if (snappedDeg === 90 || snappedDeg === 270) {
        const sign = snappedDeg === 90 ? 1 : -1;
        const targetY = clamp(snapToGrid(clampedRawY), 20, CANVAS_HEIGHT - 20);
        const dist = Math.abs(targetY - anchor.y);
        const finalY =
          dist >= minLength && Math.sign(targetY - anchor.y) === sign
            ? targetY
            : clamp(anchor.y + sign * minLength, 20, CANVAS_HEIGHT - 20);
        nextPt = { x: anchor.x, y: finalY };
      } else {
        const rad = (snappedDeg * Math.PI) / 180;
        const dir = { x: Math.cos(rad), y: Math.sin(rad) };
        const maxRayDist = rayDistanceToCanvasBounds(anchor, dir);
        const projected = Math.max(0, rawDx * dir.x + rawDy * dir.y);
        const snappedLen = Math.round(projected / 10) * 10;
        const dist = clamp(snappedLen, minLength, Math.max(minLength, maxRayDist));
        nextPt = {
          x: clamp(roundCoord(anchor.x + dir.x * dist), 20, CANVAS_WIDTH - 20),
          y: clamp(roundCoord(anchor.y + dir.y * dist), 20, CANVAS_HEIGHT - 20),
        };
      }
    }
  }

  return end === 1
    ? { x1: nextPt.x, y1: nextPt.y, x2: wall.x2, y2: wall.y2 }
    : { x1: wall.x1, y1: wall.y1, x2: nextPt.x, y2: nextPt.y };
}
