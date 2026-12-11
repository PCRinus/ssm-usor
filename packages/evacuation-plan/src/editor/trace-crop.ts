import type { TraceCropRect, TraceRotation } from './types';

export type CropHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const MIN_CROP_SIZE = 0.08;

export const FULL_TRACE_CROP: TraceCropRect = { x: 0, y: 0, w: 1, h: 1 };

export const DEFAULT_TRACE_CROP: TraceCropRect = { x: 0.05, y: 0.05, w: 0.9, h: 0.9 };

export interface RotatedCropDrawPlan {
  rotW: number;
  rotH: number;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  outW: number;
  outH: number;
  scale: number;
  rotation: TraceRotation;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function isFullTraceCrop(crop: TraceCropRect): boolean {
  return (
    Math.abs(crop.x) < 0.002 &&
    Math.abs(crop.y) < 0.002 &&
    Math.abs(crop.w - 1) < 0.002 &&
    Math.abs(crop.h - 1) < 0.002
  );
}

export function clampTraceCrop(crop: TraceCropRect): TraceCropRect {
  const w = Math.max(MIN_CROP_SIZE, Math.min(1, crop.w));
  const h = Math.max(MIN_CROP_SIZE, Math.min(1, crop.h));
  const x = Math.max(0, Math.min(1 - w, crop.x));
  const y = Math.max(0, Math.min(1 - h, crop.y));
  return { x, y, w, h };
}

export function moveTraceCrop(crop: TraceCropRect, dx: number, dy: number): TraceCropRect {
  return clampTraceCrop({
    x: crop.x + dx,
    y: crop.y + dy,
    w: crop.w,
    h: crop.h,
  });
}

export function resizeTraceCrop(
  start: TraceCropRect,
  handle: Exclude<CropHandle, 'move'>,
  dx: number,
  dy: number
): TraceCropRect {
  let left = start.x;
  let right = start.x + start.w;
  let top = start.y;
  let bottom = start.y + start.h;

  if (handle.includes('w')) {
    left = Math.min(right - MIN_CROP_SIZE, clamp01(start.x + dx));
  }
  if (handle.includes('e')) {
    right = Math.max(left + MIN_CROP_SIZE, clamp01(start.x + start.w + dx));
  }
  if (handle.includes('n')) {
    top = Math.min(bottom - MIN_CROP_SIZE, clamp01(start.y + dy));
  }
  if (handle.includes('s')) {
    bottom = Math.max(top + MIN_CROP_SIZE, clamp01(start.y + start.h + dy));
  }

  return clampTraceCrop({
    x: left,
    y: top,
    w: right - left,
    h: bottom - top,
  });
}

export function stepTraceRotation(current: TraceRotation, direction: 'cw' | 'ccw'): TraceRotation {
  const delta = direction === 'cw' ? 90 : 270;
  return ((current + delta) % 360) as TraceRotation;
}

export function rotateTraceCrop(crop: TraceCropRect, direction: 'cw' | 'ccw'): TraceCropRect {
  if (direction === 'cw') {
    return clampTraceCrop({
      x: 1 - crop.y - crop.h,
      y: crop.x,
      w: crop.h,
      h: crop.w,
    });
  }
  return clampTraceCrop({
    x: crop.y,
    y: 1 - crop.x - crop.w,
    w: crop.h,
    h: crop.w,
  });
}

export function computeRotatedCropDrawPlan(
  natW: number,
  natH: number,
  rotation: TraceRotation,
  crop: TraceCropRect,
  maxDimension: number
): RotatedCropDrawPlan {
  const swap = rotation === 90 || rotation === 270;
  const rotW = swap ? natH : natW;
  const rotH = swap ? natW : natH;
  const safeCrop = clampTraceCrop(crop);
  const sx = Math.round(safeCrop.x * rotW);
  const sy = Math.round(safeCrop.y * rotH);
  const sw = Math.max(1, Math.round(safeCrop.w * rotW));
  const sh = Math.max(1, Math.round(safeCrop.h * rotH));
  const scale = Math.min(1, maxDimension / Math.max(sw, sh));
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));

  return { rotW, rotH, sx, sy, sw, sh, outW, outH, scale, rotation };
}

function loadHtmlImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Imaginea nu a putut fi încărcată pentru decupare.'));
    img.src = dataUrl;
  });
}

function drawCroppedToSingleCanvas(
  img: HTMLImageElement,
  rotation: TraceRotation,
  crop: TraceCropRect,
  maxDimension: number
): string {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (natW <= 0 || natH <= 0) {
    throw new Error('Imaginea are dimensiuni invalide și nu poate fi decupată.');
  }

  // Draw straight into one bounded canvas so 48MP mobile photos never hit iOS Safari's ~16.7M px canvas cap.
  const plan = computeRotatedCropDrawPlan(natW, natH, rotation, crop, maxDimension);
  const outCanvas = document.createElement('canvas');
  outCanvas.width = plan.outW;
  outCanvas.height = plan.outH;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browserul nu a putut inițializa zona de decupare.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, plan.outW, plan.outH);
  ctx.save();
  ctx.translate(-plan.sx * plan.scale, -plan.sy * plan.scale);
  ctx.scale(plan.scale, plan.scale);
  if (rotation === 90) {
    ctx.translate(plan.rotW, 0);
    ctx.rotate(Math.PI / 2);
  } else if (rotation === 180) {
    ctx.translate(plan.rotW, plan.rotH);
    ctx.rotate(Math.PI);
  } else if (rotation === 270) {
    ctx.translate(0, plan.rotH);
    ctx.rotate((3 * Math.PI) / 2);
  }
  ctx.drawImage(img, 0, 0, natW, natH);
  ctx.restore();

  return outCanvas.toDataURL('image/jpeg', 0.92);
}

export async function renderRotatedPreviewDataUrl(
  sourceDataUrl: string,
  rotation: TraceRotation
): Promise<string> {
  if (rotation === 0 || typeof document === 'undefined') return sourceDataUrl;
  const img = await loadHtmlImage(sourceDataUrl);
  return drawCroppedToSingleCanvas(img, rotation, FULL_TRACE_CROP, 1600);
}

export async function cropTraceImageDataUrl(
  sourceDataUrl: string,
  crop: TraceCropRect,
  rotation: TraceRotation
): Promise<string> {
  if (typeof document === 'undefined') return sourceDataUrl;
  if (rotation === 0 && isFullTraceCrop(crop)) return sourceDataUrl;
  const img = await loadHtmlImage(sourceDataUrl);
  return drawCroppedToSingleCanvas(img, rotation, crop, 2400);
}
