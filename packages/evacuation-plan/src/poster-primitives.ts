import type { EvacuationPaperFormat } from './schema';
import { ISO_COLORS, type VectorPrimitive } from './symbols';

export interface PosterTransform {
  translateX?: number;
  translateY?: number;
  rotateDeg?: number;
  scale?: number;
}

export interface PosterClipRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PosterSignTag {
  role: 'map' | 'legend';
  id: string;
  fieldUnits?: number;
  grow?: number;
  container?: PosterClipRect;
}

export type PosterElement =
  | {
      type: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      rx?: number;
      fill?: string;
      fillOpacity?: number;
      stroke?: string;
      strokeWidth?: number;
      strokeDash?: readonly number[];
    }
  | {
      type: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stroke: string;
      strokeWidth: number;
      strokeLinecap?: 'round' | 'butt' | 'square';
      strokeDash?: readonly number[];
      opacity?: number;
    }
  | {
      type: 'polyline';
      points: readonly (readonly [number, number])[];
      stroke: string;
      strokeWidth: number;
      strokeLinecap?: 'round' | 'butt' | 'square';
      strokeLinejoin?: 'round' | 'miter' | 'bevel';
      strokeDash?: readonly number[];
    }
  | {
      type: 'polygon';
      points: readonly (readonly [number, number])[];
      fill?: string;
      fillOpacity?: number;
      stroke?: string;
      strokeWidth?: number;
      strokeLinejoin?: 'round' | 'miter' | 'bevel';
      strokeDash?: readonly number[];
    }
  | {
      type: 'circle';
      cx: number;
      cy: number;
      r: number;
      fill?: string;
      fillOpacity?: number;
      stroke?: string;
      strokeWidth?: number;
      strokeDash?: readonly number[];
    }
  | {
      type: 'path';
      d: string;
      fill?: string;
      fillOpacity?: number;
      stroke?: string;
      strokeWidth?: number;
      strokeLinecap?: 'round' | 'butt' | 'square';
      strokeLinejoin?: 'round' | 'miter' | 'bevel';
      strokeDash?: readonly number[];
    }
  | {
      type: 'text';
      x: number;
      y: number;
      text: string;
      fontSizeMm: number;
      fontWeight?: 'normal' | 'bold';
      fill: string;
      anchor?: 'start' | 'middle' | 'end';
    }
  | {
      type: 'group';
      transform?: PosterTransform;
      clipRect?: PosterClipRect;
      sign?: PosterSignTag;
      children: PosterElement[];
    };

export interface PosterPageDoc {
  widthMm: number;
  heightMm: number;
  paperFormat: EvacuationPaperFormat;
  postingPointId: string | null;
  postingPointLabel: string | null;
  rotationDeg: number;
  elements: PosterElement[];
}

export interface BuildPosterOptions {
  maxPostingPoints?: number;
  colophonText?: string | null;
  postingPointId?: string;
}

export const PAPER_DIMENSIONS_MM: Record<
  EvacuationPaperFormat,
  { widthMm: number; heightMm: number }
> = {
  A3: { widthMm: 420, heightMm: 297 },
  A4: { widthMm: 210, heightMm: 297 },
  A4_landscape: { widthMm: 297, heightMm: 210 },
};

export function rectEl(
  x: number,
  y: number,
  w: number,
  h: number,
  style: Omit<Extract<PosterElement, { type: 'rect' }>, 'type' | 'x' | 'y' | 'w' | 'h'> = {}
): PosterElement {
  return { type: 'rect', x, y, w, h, ...style };
}

export function lineEl(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stroke: string,
  strokeWidth: number,
  extra: Omit<
    Extract<PosterElement, { type: 'line' }>,
    'type' | 'x1' | 'y1' | 'x2' | 'y2' | 'stroke' | 'strokeWidth'
  > = {}
): PosterElement {
  return { type: 'line', x1, y1, x2, y2, stroke, strokeWidth, ...extra };
}

export function textEl(
  x: number,
  y: number,
  text: string,
  fontSizeMm: number,
  fill: string,
  extra: Omit<
    Extract<PosterElement, { type: 'text' }>,
    'type' | 'x' | 'y' | 'text' | 'fontSizeMm' | 'fill'
  > = {}
): PosterElement {
  return { type: 'text', x, y, text, fontSizeMm, fill, ...extra };
}

export function groupEl(
  children: PosterElement[],
  options: { transform?: PosterTransform; clipRect?: PosterClipRect } = {}
): PosterElement {
  return { type: 'group', ...options, children };
}

export function vectorPrimitivesToPosterElements(
  primitives: readonly VectorPrimitive[]
): PosterElement[] {
  return primitives.map((prim): PosterElement => {
    switch (prim.type) {
      case 'rect':
        return {
          type: 'rect',
          x: prim.x,
          y: prim.y,
          w: prim.width,
          h: prim.height,
          rx: prim.rx,
          fill: prim.fill,
          fillOpacity: prim.fillOpacity,
          stroke: prim.stroke,
          strokeWidth: prim.strokeWidth,
          strokeDash: prim.strokeDasharray,
        };
      case 'circle':
        return {
          type: 'circle',
          cx: prim.cx,
          cy: prim.cy,
          r: prim.r,
          fill: prim.fill,
          fillOpacity: prim.fillOpacity,
          stroke: prim.stroke,
          strokeWidth: prim.strokeWidth,
        };
      case 'line':
        return {
          type: 'line',
          x1: prim.x1,
          y1: prim.y1,
          x2: prim.x2,
          y2: prim.y2,
          stroke: prim.stroke,
          strokeWidth: prim.strokeWidth,
          strokeLinecap: prim.strokeLinecap,
          strokeDash: prim.strokeDasharray,
        };
      case 'polygon':
        return {
          type: 'polygon',
          points: prim.points,
          fill: prim.fill,
          stroke: prim.stroke,
          strokeWidth: prim.strokeWidth,
          strokeLinejoin: prim.strokeLinejoin,
        };
      case 'polyline':
        return {
          type: 'polyline',
          points: prim.points,
          stroke: prim.stroke ?? ISO_COLORS.ink,
          strokeWidth: prim.strokeWidth ?? 4,
          strokeLinecap: prim.strokeLinecap,
          strokeLinejoin: prim.strokeLinejoin,
          strokeDash: prim.strokeDasharray,
        };
      case 'path':
        return {
          type: 'path',
          d: prim.d,
          fill: prim.fill,
          stroke: prim.stroke,
          strokeWidth: prim.strokeWidth,
          strokeLinecap: prim.strokeLinecap,
          strokeLinejoin: prim.strokeLinejoin,
        };
      case 'text':
        return {
          type: 'text',
          x: prim.x,
          y: prim.y,
          text: prim.text,
          fontSizeMm: prim.fontSize,
          fontWeight: prim.fontWeight,
          fill: prim.fill,
          anchor: prim.anchor,
        };
    }
  });
}

export function placedIconGroup(
  primitives: readonly VectorPrimitive[],
  x: number,
  y: number,
  sizeMm: number,
  sign?: PosterSignTag
): PosterElement {
  return {
    type: 'group',
    transform: {
      translateX: x,
      translateY: y,
      scale: sizeMm / 100,
    },
    ...(sign ? { sign } : {}),
    children: vectorPrimitivesToPosterElements(primitives),
  };
}

export function estimateTextWidthMm(text: string, fontSizeMm: number, bold: boolean): number {
  const factor = bold ? 0.59 : 0.54;
  return text.length * fontSizeMm * factor;
}

export function wrapTextLines(
  text: string,
  maxWidthMm: number,
  fontSizeMm: number,
  bold: boolean = false,
  maxLines?: number
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (!current || estimateTextWidthMm(candidate, fontSizeMm, bold) <= maxWidthMm) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (maxLines && lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    const lastIdx = kept.length - 1;
    const last = kept[lastIdx] ?? '';
    kept[lastIdx] = last.length > 3 ? `${last.slice(0, -1).trimEnd()}…` : last;
    return kept;
  }
  return lines;
}

export function truncateText(
  text: string,
  maxWidthMm: number,
  fontSizeMm: number,
  bold: boolean
): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (estimateTextWidthMm(trimmed, fontSizeMm, bold) <= maxWidthMm) return trimmed;
  const maxChars = Math.max(4, Math.floor(maxWidthMm / (fontSizeMm * (bold ? 0.59 : 0.54))) - 1);
  return `${trimmed.slice(0, maxChars).trimEnd()}…`;
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function formatTransformAttr(t?: PosterTransform): string {
  if (!t) return '';
  const ops: string[] = [];
  if (t.translateX || t.translateY) {
    ops.push(`translate(${t.translateX ?? 0} ${t.translateY ?? 0})`);
  }
  if (t.rotateDeg) {
    ops.push(`rotate(${t.rotateDeg})`);
  }
  if (t.scale != null && t.scale !== 1) {
    ops.push(`scale(${t.scale})`);
  }
  return ops.length > 0 ? ` transform="${ops.join(' ')}"` : '';
}

function renderElementsToSvg(
  elements: readonly PosterElement[],
  clipCounter: { next: number },
  defs: string[]
): string {
  const parts: string[] = [];
  for (const el of elements) {
    switch (el.type) {
      case 'rect': {
        const fill = el.fill ?? 'none';
        const rx = el.rx ? ` rx="${el.rx}"` : '';
        const fillOp = el.fillOpacity != null ? ` fill-opacity="${el.fillOpacity}"` : '';
        const stroke = el.stroke ? ` stroke="${el.stroke}"` : '';
        const sw = el.strokeWidth != null ? ` stroke-width="${el.strokeWidth}"` : '';
        const dash = el.strokeDash ? ` stroke-dasharray="${el.strokeDash.join(' ')}"` : '';
        parts.push(
          `<rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}"${rx} fill="${fill}"${fillOp}${stroke}${sw}${dash}/>`
        );
        break;
      }
      case 'line': {
        const cap = el.strokeLinecap ? ` stroke-linecap="${el.strokeLinecap}"` : '';
        const dash = el.strokeDash ? ` stroke-dasharray="${el.strokeDash.join(' ')}"` : '';
        const opacity = el.opacity != null ? ` opacity="${el.opacity}"` : '';
        parts.push(
          `<line x1="${el.x1}" y1="${el.y1}" x2="${el.x2}" y2="${el.y2}" stroke="${el.stroke}" stroke-width="${el.strokeWidth}"${cap}${dash}${opacity}/>`
        );
        break;
      }
      case 'polyline': {
        const pts = el.points.map(([x, y]) => `${x},${y}`).join(' ');
        const cap = el.strokeLinecap ? ` stroke-linecap="${el.strokeLinecap}"` : '';
        const join = el.strokeLinejoin ? ` stroke-linejoin="${el.strokeLinejoin}"` : '';
        const dash = el.strokeDash ? ` stroke-dasharray="${el.strokeDash.join(' ')}"` : '';
        parts.push(
          `<polyline points="${pts}" fill="none" stroke="${el.stroke}" stroke-width="${el.strokeWidth}"${cap}${join}${dash}/>`
        );
        break;
      }
      case 'polygon': {
        const pts = el.points.map(([x, y]) => `${x},${y}`).join(' ');
        const fill = el.fill ?? 'none';
        const fillOp = el.fillOpacity != null ? ` fill-opacity="${el.fillOpacity}"` : '';
        const stroke = el.stroke ? ` stroke="${el.stroke}"` : '';
        const sw = el.strokeWidth != null ? ` stroke-width="${el.strokeWidth}"` : '';
        const join = el.strokeLinejoin ? ` stroke-linejoin="${el.strokeLinejoin}"` : '';
        const dash = el.strokeDash ? ` stroke-dasharray="${el.strokeDash.join(' ')}"` : '';
        parts.push(
          `<polygon points="${pts}" fill="${fill}"${fillOp}${stroke}${sw}${join}${dash}/>`
        );
        break;
      }
      case 'circle': {
        const fill = el.fill ?? 'none';
        const fillOp = el.fillOpacity != null ? ` fill-opacity="${el.fillOpacity}"` : '';
        const stroke = el.stroke ? ` stroke="${el.stroke}"` : '';
        const sw = el.strokeWidth != null ? ` stroke-width="${el.strokeWidth}"` : '';
        const dash = el.strokeDash ? ` stroke-dasharray="${el.strokeDash.join(' ')}"` : '';
        parts.push(
          `<circle cx="${el.cx}" cy="${el.cy}" r="${el.r}" fill="${fill}"${fillOp}${stroke}${sw}${dash}/>`
        );
        break;
      }
      case 'path': {
        const fill = el.fill ?? 'none';
        const fillOp = el.fillOpacity != null ? ` fill-opacity="${el.fillOpacity}"` : '';
        const stroke = el.stroke ? ` stroke="${el.stroke}"` : '';
        const sw = el.strokeWidth != null ? ` stroke-width="${el.strokeWidth}"` : '';
        const cap = el.strokeLinecap ? ` stroke-linecap="${el.strokeLinecap}"` : '';
        const join = el.strokeLinejoin ? ` stroke-linejoin="${el.strokeLinejoin}"` : '';
        const dash = el.strokeDash ? ` stroke-dasharray="${el.strokeDash.join(' ')}"` : '';
        parts.push(`<path d="${el.d}" fill="${fill}"${fillOp}${stroke}${sw}${cap}${join}${dash}/>`);
        break;
      }
      case 'text': {
        const anchor = el.anchor ? ` text-anchor="${el.anchor}"` : '';
        const weight = el.fontWeight === 'bold' ? ' font-weight="700"' : ' font-weight="400"';
        parts.push(
          `<text x="${el.x}" y="${el.y}" font-family="Liberation Sans, Arial, Inter, sans-serif" font-size="${el.fontSizeMm}"${weight} fill="${el.fill}"${anchor}>${escapeXml(el.text)}</text>`
        );
        break;
      }
      case 'group': {
        let clipAttr = '';
        if (el.clipRect) {
          clipCounter.next += 1;
          const id = `evp-clip-${clipCounter.next}`;
          defs.push(
            `<clipPath id="${id}"><rect x="${el.clipRect.x}" y="${el.clipRect.y}" width="${el.clipRect.w}" height="${el.clipRect.h}"/></clipPath>`
          );
          clipAttr = ` clip-path="url(#${id})"`;
        }
        const tAttr = formatTransformAttr(el.transform);
        const inner = renderElementsToSvg(el.children, clipCounter, defs);
        parts.push(`<g${tAttr}${clipAttr}>${inner}</g>`);
        break;
      }
    }
  }
  return parts.join('');
}

export function renderPosterPageToSvgString(page: PosterPageDoc): string {
  const defs: string[] = [];
  const body = renderElementsToSvg(page.elements, { next: 0 }, defs);
  const defsMarkup = defs.length > 0 ? `<defs>${defs.join('')}</defs>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${page.widthMm} ${page.heightMm}" width="${page.widthMm}mm" height="${page.heightMm}mm">${defsMarkup}${body}</svg>`;
}
