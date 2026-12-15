import {
  clamp,
  getOpeningEndpoints,
  getRoomVertices,
  getRotatedRectCorners,
  isPolygonRoom,
  mapSymbolSize,
  pointInPolygon,
  roundCoord,
  symbolCanvasInset,
  translatePolygonPoints,
} from '../geometry';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type EvacuationPlanScene,
  type EvacuationPoint,
} from '../schema';
import type { SelectionRef } from './types';

export interface SelectionBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface MarqueeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function selectionKey(sel: SelectionRef): string {
  return `${sel.type}:${sel.id}`;
}

export function isSelectedItem(
  list: readonly SelectionRef[],
  type: SelectionRef['type'],
  id: string
): boolean {
  return list.some((item) => item.type === type && item.id === id);
}

export function toggleSelectionItem(
  list: readonly SelectionRef[],
  item: SelectionRef
): SelectionRef[] {
  const exists = isSelectedItem(list, item.type, item.id);
  if (exists) {
    return list.filter((s) => !(s.type === item.type && s.id === item.id));
  }
  return [...list, item];
}

export function mergeSelectionItems(
  base: readonly SelectionRef[],
  added: readonly SelectionRef[]
): SelectionRef[] {
  const seen = new Set(base.map(selectionKey));
  const merged = [...base];
  for (const item of added) {
    const key = selectionKey(item);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

export function normalizeMarqueeRect(a: EvacuationPoint, b: EvacuationPoint): MarqueeRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

export function listAllSelectableItems(plan: EvacuationPlanScene): SelectionRef[] {
  const items: SelectionRef[] = [];
  for (const r of plan.rooms) items.push({ type: 'room', id: r.id });
  for (const w of plan.walls) items.push({ type: 'wall', id: w.id });
  for (const p of plan.pillars) items.push({ type: 'pillar', id: p.id });
  for (const rm of plan.ramps) items.push({ type: 'ramp', id: rm.id });
  for (const o of plan.openings) items.push({ type: 'opening', id: o.id });
  for (const rt of plan.routes) items.push({ type: 'route', id: rt.id });
  for (const l of plan.labels) items.push({ type: 'label', id: l.id });
  for (const s of plan.symbols) items.push({ type: 'symbol', id: s.id });
  for (const pin of plan.postingPoints) items.push({ type: 'pin', id: pin.id });
  return items;
}

function pointsBounds(points: readonly EvacuationPoint[], pad = 0): SelectionBox | null {
  if (points.length === 0) return null;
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
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}

export function getElementBounds(
  plan: EvacuationPlanScene,
  sel: SelectionRef
): SelectionBox | null {
  switch (sel.type) {
    case 'room': {
      const r = plan.rooms.find((x) => x.id === sel.id);
      return r ? pointsBounds(getRoomVertices(r)) : null;
    }
    case 'wall': {
      const w = plan.walls.find((x) => x.id === sel.id);
      if (!w) return null;
      const pad = Math.max(2, (w.thickness ?? 4) / 2);
      return pointsBounds(
        [
          { x: w.x1, y: w.y1 },
          { x: w.x2, y: w.y2 },
        ],
        pad
      );
    }
    case 'pillar': {
      const p = plan.pillars.find((x) => x.id === sel.id);
      return p ? pointsBounds(getRotatedRectCorners(p)) : null;
    }
    case 'ramp': {
      const rm = plan.ramps.find((x) => x.id === sel.id);
      return rm ? pointsBounds(getRotatedRectCorners(rm)) : null;
    }
    case 'opening': {
      const o = plan.openings.find((x) => x.id === sel.id);
      if (!o) return null;
      const { start, end } = getOpeningEndpoints(o);
      return pointsBounds([start, end], 6);
    }
    case 'route': {
      const rt = plan.routes.find((x) => x.id === sel.id);
      return rt ? pointsBounds(rt.points, 4) : null;
    }
    case 'symbol': {
      const s = plan.symbols.find((x) => x.id === sel.id);
      if (!s) return null;
      const halfWidth = mapSymbolSize(s.kind) / 2 + 3;
      return { minX: s.x - halfWidth, minY: s.y - 16, maxX: s.x + halfWidth, maxY: s.y + 16 };
    }
    case 'label': {
      const l = plan.labels.find((x) => x.id === sel.id);
      if (!l) return null;
      if (l.kind === 'north_arrow') {
        return { minX: l.x - 18, minY: l.y - 18, maxX: l.x + 18, maxY: l.y + 18 };
      }
      const halfW = Math.max(32, l.text.length * 4);
      return { minX: l.x - halfW, minY: l.y - 12, maxX: l.x + halfW, maxY: l.y + 12 };
    }
    case 'pin': {
      const pin = plan.postingPoints.find((x) => x.id === sel.id);
      return pin
        ? { minX: pin.x - 16, minY: pin.y - 16, maxX: pin.x + 16, maxY: pin.y + 16 }
        : null;
    }
  }
}

export function computeSelectionBounds(
  plan: EvacuationPlanScene,
  items: readonly SelectionRef[]
): MarqueeRect | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let count = 0;
  for (const item of items) {
    const b = getElementBounds(plan, item);
    if (!b) continue;
    count += 1;
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  if (count === 0) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function boxesIntersect(a: SelectionBox, b: SelectionBox): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

function pointInBox(pt: EvacuationPoint, box: SelectionBox): boolean {
  return pt.x >= box.minX && pt.x <= box.maxX && pt.y >= box.minY && pt.y <= box.maxY;
}

function orientation(a: EvacuationPoint, b: EvacuationPoint, c: EvacuationPoint): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a: EvacuationPoint, b: EvacuationPoint, p: EvacuationPoint): boolean {
  return (
    p.x >= Math.min(a.x, b.x) - 1e-6 &&
    p.x <= Math.max(a.x, b.x) + 1e-6 &&
    p.y >= Math.min(a.y, b.y) - 1e-6 &&
    p.y <= Math.max(a.y, b.y) + 1e-6
  );
}

function segmentsIntersect(
  p1: EvacuationPoint,
  p2: EvacuationPoint,
  p3: EvacuationPoint,
  p4: EvacuationPoint
): boolean {
  const o1 = orientation(p1, p2, p3);
  const o2 = orientation(p1, p2, p4);
  const o3 = orientation(p3, p4, p1);
  const o4 = orientation(p3, p4, p2);
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  if (Math.abs(o1) <= 1e-6 && onSegment(p1, p2, p3)) return true;
  if (Math.abs(o2) <= 1e-6 && onSegment(p1, p2, p4)) return true;
  if (Math.abs(o3) <= 1e-6 && onSegment(p3, p4, p1)) return true;
  if (Math.abs(o4) <= 1e-6 && onSegment(p3, p4, p2)) return true;
  return false;
}

function segmentIntersectsBox(a: EvacuationPoint, b: EvacuationPoint, box: SelectionBox): boolean {
  if (pointInBox(a, box) || pointInBox(b, box)) return true;
  const tl = { x: box.minX, y: box.minY };
  const tr = { x: box.maxX, y: box.minY };
  const br = { x: box.maxX, y: box.maxY };
  const bl = { x: box.minX, y: box.maxY };
  return (
    segmentsIntersect(a, b, tl, tr) ||
    segmentsIntersect(a, b, tr, br) ||
    segmentsIntersect(a, b, br, bl) ||
    segmentsIntersect(a, b, bl, tl)
  );
}

function polygonIntersectsBox(polygon: readonly EvacuationPoint[], box: SelectionBox): boolean {
  const polyBounds = pointsBounds(polygon);
  if (!polyBounds || !boxesIntersect(polyBounds, box)) return false;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    if (segmentIntersectsBox(a, b, box)) return true;
  }
  const corners: EvacuationPoint[] = [
    { x: box.minX, y: box.minY },
    { x: box.maxX, y: box.minY },
    { x: box.maxX, y: box.maxY },
    { x: box.minX, y: box.maxY },
  ];
  return corners.some((c) => pointInPolygon(c, polygon));
}

export function findElementsInMarquee(
  plan: EvacuationPlanScene,
  rect: MarqueeRect
): SelectionRef[] {
  const box: SelectionBox = {
    minX: rect.x,
    minY: rect.y,
    maxX: rect.x + rect.w,
    maxY: rect.y + rect.h,
  };
  const hits: SelectionRef[] = [];

  for (const r of plan.rooms) {
    if (polygonIntersectsBox(getRoomVertices(r), box)) {
      hits.push({ type: 'room', id: r.id });
    }
  }
  for (const w of plan.walls) {
    if (segmentIntersectsBox({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }, box)) {
      hits.push({ type: 'wall', id: w.id });
    }
  }
  for (const p of plan.pillars) {
    if (polygonIntersectsBox(getRotatedRectCorners(p), box)) {
      hits.push({ type: 'pillar', id: p.id });
    }
  }
  for (const rm of plan.ramps) {
    if (polygonIntersectsBox(getRotatedRectCorners(rm), box)) {
      hits.push({ type: 'ramp', id: rm.id });
    }
  }
  for (const o of plan.openings) {
    const { start, end } = getOpeningEndpoints(o);
    if (segmentIntersectsBox(start, end, box)) {
      hits.push({ type: 'opening', id: o.id });
    }
  }
  for (const rt of plan.routes) {
    for (let i = 0; i < rt.points.length - 1; i += 1) {
      if (segmentIntersectsBox(rt.points[i]!, rt.points[i + 1]!, box)) {
        hits.push({ type: 'route', id: rt.id });
        break;
      }
    }
  }
  for (const l of plan.labels) {
    const b = getElementBounds(plan, { type: 'label', id: l.id });
    if (b && boxesIntersect(b, box)) {
      hits.push({ type: 'label', id: l.id });
    }
  }
  for (const s of plan.symbols) {
    const b = getElementBounds(plan, { type: 'symbol', id: s.id });
    if (b && boxesIntersect(b, box)) {
      hits.push({ type: 'symbol', id: s.id });
    }
  }
  for (const pin of plan.postingPoints) {
    const b = getElementBounds(plan, { type: 'pin', id: pin.id });
    if (b && boxesIntersect(b, box)) {
      hits.push({ type: 'pin', id: pin.id });
    }
  }
  return hits;
}

function getItemDeltaLimits(
  plan: EvacuationPlanScene,
  sel: SelectionRef
): { minDx: number; maxDx: number; minDy: number; maxDy: number } | null {
  switch (sel.type) {
    case 'room': {
      const r = plan.rooms.find((x) => x.id === sel.id);
      if (!r) return null;
      if (isPolygonRoom(r) && r.points) {
        const b = pointsBounds(r.points);
        if (!b) return null;
        return {
          minDx: 20 - b.minX,
          maxDx: CANVAS_WIDTH - 20 - b.maxX,
          minDy: 20 - b.minY,
          maxDy: CANVAS_HEIGHT - 20 - b.maxY,
        };
      }
      return {
        minDx: 20 - r.x,
        maxDx: CANVAS_WIDTH - 20 - r.w - r.x,
        minDy: 20 - r.y,
        maxDy: CANVAS_HEIGHT - 20 - r.h - r.y,
      };
    }
    case 'wall': {
      const w = plan.walls.find((x) => x.id === sel.id);
      if (!w) return null;
      return {
        minDx: 20 - Math.min(w.x1, w.x2),
        maxDx: CANVAS_WIDTH - 20 - Math.max(w.x1, w.x2),
        minDy: 20 - Math.min(w.y1, w.y2),
        maxDy: CANVAS_HEIGHT - 20 - Math.max(w.y1, w.y2),
      };
    }
    case 'pillar': {
      const p = plan.pillars.find((x) => x.id === sel.id);
      if (!p) return null;
      return {
        minDx: 20 - p.x,
        maxDx: CANVAS_WIDTH - 20 - p.w - p.x,
        minDy: 20 - p.y,
        maxDy: CANVAS_HEIGHT - 20 - p.h - p.y,
      };
    }
    case 'ramp': {
      const rm = plan.ramps.find((x) => x.id === sel.id);
      if (!rm) return null;
      return {
        minDx: 20 - rm.x,
        maxDx: CANVAS_WIDTH - 20 - rm.w - rm.x,
        minDy: 20 - rm.y,
        maxDy: CANVAS_HEIGHT - 20 - rm.h - rm.y,
      };
    }
    case 'route': {
      const rt = plan.routes.find((x) => x.id === sel.id);
      const b = rt ? pointsBounds(rt.points) : null;
      if (!b) return null;
      return {
        minDx: 20 - b.minX,
        maxDx: CANVAS_WIDTH - 20 - b.maxX,
        minDy: 20 - b.minY,
        maxDy: CANVAS_HEIGHT - 20 - b.maxY,
      };
    }
    case 'symbol': {
      const symbol = plan.symbols.find((s) => s.id === sel.id);
      if (!symbol) return null;
      return {
        minDx: symbolCanvasInset(symbol.kind) - symbol.x,
        maxDx: CANVAS_WIDTH - 40 - symbol.x,
        minDy: 20 - symbol.y,
        maxDy: CANVAS_HEIGHT - 40 - symbol.y,
      };
    }
    case 'opening':
    case 'label':
    case 'pin': {
      const item =
        sel.type === 'opening'
          ? plan.openings.find((x) => x.id === sel.id)
          : sel.type === 'label'
            ? plan.labels.find((x) => x.id === sel.id)
            : plan.postingPoints.find((x) => x.id === sel.id);
      if (!item) return null;
      const padMax = sel.type === 'opening' ? 20 : 40;
      return {
        minDx: 20 - item.x,
        maxDx: CANVAS_WIDTH - padMax - item.x,
        minDy: 20 - item.y,
        maxDy: CANVAS_HEIGHT - padMax - item.y,
      };
    }
  }
}

export function clampGroupDelta(
  plan: EvacuationPlanScene,
  items: readonly SelectionRef[],
  dx: number,
  dy: number
): { dx: number; dy: number } {
  let minDx = Number.NEGATIVE_INFINITY;
  let maxDx = Number.POSITIVE_INFINITY;
  let minDy = Number.NEGATIVE_INFINITY;
  let maxDy = Number.POSITIVE_INFINITY;

  for (const item of items) {
    const lim = getItemDeltaLimits(plan, item);
    if (!lim) continue;
    const itemMinDx = Math.min(0, lim.minDx);
    const itemMaxDx = Math.max(0, lim.maxDx);
    const itemMinDy = Math.min(0, lim.minDy);
    const itemMaxDy = Math.max(0, lim.maxDy);
    if (itemMinDx > minDx) minDx = itemMinDx;
    if (itemMaxDx < maxDx) maxDx = itemMaxDx;
    if (itemMinDy > minDy) minDy = itemMinDy;
    if (itemMaxDy < maxDy) maxDy = itemMaxDy;
  }

  if (!Number.isFinite(minDx) || !Number.isFinite(maxDx)) {
    return { dx: 0, dy: 0 };
  }

  return {
    dx: clamp(dx, minDx, maxDx),
    dy: clamp(dy, minDy, maxDy),
  };
}

export function translateElementsFromBaseline(
  draft: EvacuationPlanScene,
  baseline: EvacuationPlanScene,
  items: readonly SelectionRef[],
  rawDx: number,
  rawDy: number
): { dx: number; dy: number } {
  const { dx, dy } = clampGroupDelta(baseline, items, rawDx, rawDy);

  for (const sel of items) {
    switch (sel.type) {
      case 'room': {
        const src = baseline.rooms.find((x) => x.id === sel.id);
        const dst = draft.rooms.find((x) => x.id === sel.id);
        if (!src || !dst) break;
        if (isPolygonRoom(src) && src.points) {
          const moved = translatePolygonPoints(src.points, dx, dy);
          dst.points = moved.points;
          dst.x = moved.x;
          dst.y = moved.y;
          dst.w = moved.w;
          dst.h = moved.h;
        } else {
          dst.x = roundCoord(clamp(src.x + dx, 20, CANVAS_WIDTH - src.w - 20));
          dst.y = roundCoord(clamp(src.y + dy, 20, CANVAS_HEIGHT - src.h - 20));
        }
        break;
      }
      case 'wall': {
        const src = baseline.walls.find((x) => x.id === sel.id);
        const dst = draft.walls.find((x) => x.id === sel.id);
        if (!src || !dst) break;
        dst.x1 = roundCoord(clamp(src.x1 + dx, 20, CANVAS_WIDTH - 20));
        dst.y1 = roundCoord(clamp(src.y1 + dy, 20, CANVAS_HEIGHT - 20));
        dst.x2 = roundCoord(clamp(src.x2 + dx, 20, CANVAS_WIDTH - 20));
        dst.y2 = roundCoord(clamp(src.y2 + dy, 20, CANVAS_HEIGHT - 20));
        break;
      }
      case 'pillar': {
        const src = baseline.pillars.find((x) => x.id === sel.id);
        const dst = draft.pillars.find((x) => x.id === sel.id);
        if (!src || !dst) break;
        dst.x = roundCoord(clamp(src.x + dx, 20, CANVAS_WIDTH - src.w - 20));
        dst.y = roundCoord(clamp(src.y + dy, 20, CANVAS_HEIGHT - src.h - 20));
        break;
      }
      case 'ramp': {
        const src = baseline.ramps.find((x) => x.id === sel.id);
        const dst = draft.ramps.find((x) => x.id === sel.id);
        if (!src || !dst) break;
        dst.x = roundCoord(clamp(src.x + dx, 20, CANVAS_WIDTH - src.w - 20));
        dst.y = roundCoord(clamp(src.y + dy, 20, CANVAS_HEIGHT - src.h - 20));
        break;
      }
      case 'opening': {
        const src = baseline.openings.find((x) => x.id === sel.id);
        const dst = draft.openings.find((x) => x.id === sel.id);
        if (!src || !dst) break;
        dst.x = roundCoord(clamp(src.x + dx, 20, CANVAS_WIDTH - 20));
        dst.y = roundCoord(clamp(src.y + dy, 20, CANVAS_HEIGHT - 20));
        break;
      }
      case 'route': {
        const src = baseline.routes.find((x) => x.id === sel.id);
        const dst = draft.routes.find((x) => x.id === sel.id);
        if (!src || !dst) break;
        dst.points = src.points.map((p) => ({
          x: roundCoord(clamp(p.x + dx, 20, CANVAS_WIDTH - 20)),
          y: roundCoord(clamp(p.y + dy, 20, CANVAS_HEIGHT - 20)),
        }));
        break;
      }
      case 'symbol': {
        const src = baseline.symbols.find((x) => x.id === sel.id);
        const dst = draft.symbols.find((x) => x.id === sel.id);
        if (!src || !dst) break;
        dst.x = roundCoord(clamp(src.x + dx, symbolCanvasInset(src.kind), CANVAS_WIDTH - 40));
        dst.y = roundCoord(clamp(src.y + dy, 20, CANVAS_HEIGHT - 40));
        break;
      }
      case 'label': {
        const src = baseline.labels.find((x) => x.id === sel.id);
        const dst = draft.labels.find((x) => x.id === sel.id);
        if (!src || !dst) break;
        dst.x = roundCoord(clamp(src.x + dx, 20, CANVAS_WIDTH - 40));
        dst.y = roundCoord(clamp(src.y + dy, 20, CANVAS_HEIGHT - 40));
        break;
      }
      case 'pin': {
        const src = baseline.postingPoints.find((x) => x.id === sel.id);
        const dst = draft.postingPoints.find((x) => x.id === sel.id);
        if (!src || !dst) break;
        dst.x = roundCoord(clamp(src.x + dx, 20, CANVAS_WIDTH - 40));
        dst.y = roundCoord(clamp(src.y + dy, 20, CANVAS_HEIGHT - 40));
        break;
      }
    }
  }

  return { dx, dy };
}
