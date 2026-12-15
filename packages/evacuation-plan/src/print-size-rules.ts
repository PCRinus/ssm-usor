import { DRY_RISER_ASPECT } from './geometry';
import { safetySigns } from './safety-signs';
import type { VectorPrimitive } from './symbols';

// ISO 23601:2020 §6 a): the minimum lettering height is 2 mm.
export const MIN_LETTERING_MM = 2;
// Both weights of Liberation Sans embedded in the PDF use a cap height of 1409 on a 2048-unit em.
export const CAP_HEIGHT = 1409 / 2048;
export const MIN_FONT_MM = Math.ceil((100 * MIN_LETTERING_MM) / CAP_HEIGHT) / 100;

// ISO 23601:2020 §6 c): safety signs shown on the plan have a minimum height of 7 mm.
export const PLAN_SIGN_MIN_HEIGHT_MM = 7;

export const SIGN_VIEWBOX_UNITS = 100;
export const SIGN_FIELD_UNITS = 96;

// Imported paths are centered on their longest side. Heights below are the painted bounds
// after normalization, including the warning triangles' black outline.
const pathHeights = new Map<readonly VectorPrimitive[], number>([
  [safetySigns.W003, 83.84],
  [safetySigns.W012, 83.84],
  [safetySigns.W016, 83.82],
  [safetySigns.W021, 83.82],
  [safetySigns.W023, 83.82],
  [safetySigns.W029, 83.82],
  [safetySigns.F009, 95.86],
]);
export function signFieldUnits(primitives: readonly VectorPrimitive[]): number {
  const background = primitives[0];
  if (!background) return SIGN_FIELD_UNITS;
  switch (background.type) {
    case 'path':
      return pathHeights.get(primitives) ?? SIGN_FIELD_UNITS;
    case 'rect':
      return background.height + (background.stroke ? (background.strokeWidth ?? 0) : 0);
    case 'circle':
      return background.r * 2 + (background.stroke ? (background.strokeWidth ?? 0) : 0);
    case 'polygon': {
      const ys = background.points.map(([, y]) => y);
      const border = background.stroke ? (background.strokeWidth ?? 0) : 0;
      return Math.max(...ys) - Math.min(...ys) + border;
    }
    default:
      return SIGN_FIELD_UNITS;
  }
}

export function minSignBoxMm(fieldUnits: number): number {
  return (PLAN_SIGN_MIN_HEIGHT_MM * SIGN_VIEWBOX_UNITS) / fieldUnits;
}

function legendAspect(entry: { id: string }): number {
  return entry.id === 'symbol:dry_riser' ? DRY_RISER_ASPECT : 1;
}

export function legendIconSize(entry: { id: string }, size: number, cellWidth: number): number {
  return Math.min(size * legendAspect(entry), Math.max(size, cellWidth * 0.45));
}

export function minLegendSignBoxMm(
  entries: readonly { id: string; primitives: readonly VectorPrimitive[] }[]
): number {
  return Math.max(
    0,
    ...entries
      .filter(isLegendSign)
      .map((e) => minSignBoxMm(signFieldUnits(e.primitives)) / legendAspect(e))
  );
}

export function isLegendSign(entry: { id: string }): boolean {
  return entry.id.startsWith('symbol:');
}
