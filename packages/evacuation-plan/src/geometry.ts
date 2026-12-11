import {
  CANVAS_GRID,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type EvacuationDirection,
  type EvacuationPlanScene,
  type EvacuationPoint,
  type EvacuationRoom,
  type EvacuationWall,
} from './schema';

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
    include(r.x, r.y);
    include(r.x + r.w, r.y + r.h);
  }
  for (const w of plan.walls) {
    include(w.x1, w.y1);
    include(w.x2, w.y2);
  }
  for (const p of plan.pillars) {
    include(p.x, p.y);
    include(p.x + p.w, p.y + p.h);
  }
  for (const rm of plan.ramps) {
    include(rm.x, rm.y);
    include(rm.x + rm.w, rm.y + rm.h);
  }
  for (const l of plan.labels) {
    include(l.x - 24, l.y - 16);
    include(l.x + 24, l.y + 16);
  }
  for (const o of plan.openings) {
    const half = o.width / 2;
    if (o.orientation === 'h') {
      include(o.x - half, o.y - half);
      include(o.x + half, o.y + half);
    } else {
      include(o.x - half, o.y - half);
      include(o.x + half, o.y + half);
    }
  }
  for (const rt of plan.routes) {
    for (const pt of rt.points) {
      include(pt.x - 10, pt.y - 10);
      include(pt.x + 10, pt.y + 10);
    }
  }
  for (const sym of plan.symbols) {
    include(sym.x - 22, sym.y - 20);
    include(sym.x + 22, sym.y + 32);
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

export interface WallSnapResult {
  x: number;
  y: number;
  orientation: 'h' | 'v';
  snapped: boolean;
}

export function snapOpeningToNearestWall(
  pt: EvacuationPoint,
  rooms: readonly EvacuationRoom[],
  walls: readonly EvacuationWall[],
  fallbackOrientation: 'h' | 'v' = 'h',
  threshold: number = 18
): WallSnapResult {
  let best: WallSnapResult | null = null;
  let bestDist = threshold;

  for (const r of rooms) {
    if (pt.x >= r.x + 10 && pt.x <= r.x + r.w - 10) {
      const distTop = Math.abs(pt.y - r.y);
      if (distTop < bestDist) {
        bestDist = distTop;
        best = { x: pt.x, y: r.y, orientation: 'h', snapped: true };
      }
      const distBottom = Math.abs(pt.y - (r.y + r.h));
      if (distBottom < bestDist) {
        bestDist = distBottom;
        best = { x: pt.x, y: r.y + r.h, orientation: 'h', snapped: true };
      }
    }
    if (pt.y >= r.y + 10 && pt.y <= r.y + r.h - 10) {
      const distLeft = Math.abs(pt.x - r.x);
      if (distLeft < bestDist) {
        bestDist = distLeft;
        best = { x: r.x, y: pt.y, orientation: 'v', snapped: true };
      }
      const distRight = Math.abs(pt.x - (r.x + r.w));
      if (distRight < bestDist) {
        bestDist = distRight;
        best = { x: r.x + r.w, y: pt.y, orientation: 'v', snapped: true };
      }
    }
  }

  for (const w of walls) {
    const dx = Math.abs(w.x2 - w.x1);
    const dy = Math.abs(w.y2 - w.y1);
    if (dx >= dy) {
      const minX = Math.min(w.x1, w.x2);
      const maxX = Math.max(w.x1, w.x2);
      if (pt.x >= minX + 8 && pt.x <= maxX - 8) {
        const wy = (w.y1 + w.y2) / 2;
        const dist = Math.abs(pt.y - wy);
        if (dist < bestDist) {
          bestDist = dist;
          best = { x: pt.x, y: wy, orientation: 'h', snapped: true };
        }
      }
    } else {
      const minY = Math.min(w.y1, w.y2);
      const maxY = Math.max(w.y1, w.y2);
      if (pt.y >= minY + 8 && pt.y <= maxY - 8) {
        const wx = (w.x1 + w.x2) / 2;
        const dist = Math.abs(pt.x - wx);
        if (dist < bestDist) {
          bestDist = dist;
          best = { x: wx, y: pt.y, orientation: 'v', snapped: true };
        }
      }
    }
  }

  return best ?? { x: pt.x, y: pt.y, orientation: fallbackOrientation, snapped: false };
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
