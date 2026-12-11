import { computeAutoLegend, isLiftProhibitionActive, type LegendEntry } from './checks';
import {
  clamp,
  computeSceneBounds,
  counterRotationForPoster,
  posterRotationForFacing,
  rotatePointAround,
} from './geometry';
import type {
  EvacuationInstructionStyle,
  EvacuationOpening,
  EvacuationPaperFormat,
  EvacuationPlanScene,
  EvacuationPostingPoint,
} from './schema';
import { ISO_COLORS, ROOM_STYLES, SYMBOL_BY_KIND, type VectorPrimitive } from './symbols';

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

function placedIconGroup(
  primitives: readonly VectorPrimitive[],
  x: number,
  y: number,
  sizeMm: number
): PosterElement {
  return {
    type: 'group',
    transform: {
      translateX: x,
      translateY: y,
      scale: sizeMm / 100,
    },
    children: vectorPrimitivesToPosterElements(primitives),
  };
}

function estimateTextWidthMm(text: string, fontSizeMm: number, bold: boolean): number {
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

function truncateText(text: string, maxWidthMm: number, fontSizeMm: number, bold: boolean): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (estimateTextWidthMm(trimmed, fontSizeMm, bold) <= maxWidthMm) return trimmed;
  const maxChars = Math.max(4, Math.floor(maxWidthMm / (fontSizeMm * (bold ? 0.59 : 0.54))) - 1);
  return `${trimmed.slice(0, maxChars).trimEnd()}…`;
}

function buildOpeningPosterElements(o: EvacuationOpening): PosterElement[] {
  const len = o.width;
  const sw = o.flipSwing ? -1 : 1;
  const stroke = o.isExit
    ? ISO_COLORS.green
    : o.kind === 'fire_rated'
      ? ISO_COLORS.red
      : o.kind === 'window'
        ? '#0284c7'
        : '#1f2937';
  const elements: PosterElement[] = [
    { type: 'line', x1: -len / 2, y1: 0, x2: len / 2, y2: 0, stroke: '#ffffff', strokeWidth: 7 },
  ];

  if (o.kind === 'window') {
    elements.push(
      {
        type: 'rect',
        x: -len / 2,
        y: -3.5,
        w: len,
        h: 7,
        fill: '#e0f2fe',
        stroke: '#0284c7',
        strokeWidth: 1.6,
      },
      { type: 'line', x1: -len / 2, y1: 0, x2: len / 2, y2: 0, stroke: '#0284c7', strokeWidth: 1 }
    );
  } else if (o.kind === 'garage') {
    elements.push({
      type: 'rect',
      x: -len / 2,
      y: -5.5,
      w: len,
      h: 11,
      fill: o.isExit ? '#dcfce7' : '#e2e8f0',
      stroke,
      strokeWidth: 2.2,
    });
    const slats = Math.max(3, Math.floor(len / 20));
    for (let i = 1; i < slats; i += 1) {
      const sx = -len / 2 + (len / slats) * i;
      elements.push({ type: 'line', x1: sx, y1: -5.5, x2: sx, y2: 5.5, stroke, strokeWidth: 1.1 });
    }
  } else if (o.kind === 'sliding') {
    const leaf = len * 0.54;
    elements.push(
      { type: 'line', x1: -len / 2, y1: -4, x2: len / 2, y2: -4, stroke, strokeWidth: 1 },
      { type: 'line', x1: -len / 2, y1: 4, x2: len / 2, y2: 4, stroke, strokeWidth: 1 },
      {
        type: 'rect',
        x: -len / 2,
        y: -3.5,
        w: leaf,
        h: 3.5,
        fill: stroke,
        stroke,
        strokeWidth: 1,
      },
      {
        type: 'rect',
        x: len / 2 - leaf,
        y: 0.5,
        w: leaf,
        h: 3.5,
        fill: '#ffffff',
        stroke,
        strokeWidth: 1.4,
      }
    );
  } else if (o.kind === 'revolving') {
    const r = Math.min(24, len * 0.42);
    elements.push(
      {
        type: 'circle',
        cx: 0,
        cy: 0,
        r,
        fill: '#ffffff',
        fillOpacity: 0.88,
        stroke,
        strokeWidth: 2,
      },
      { type: 'line', x1: -r * 0.85, y1: 0, x2: r * 0.85, y2: 0, stroke, strokeWidth: 1.8 },
      { type: 'line', x1: 0, y1: -r * 0.85, x2: 0, y2: r * 0.85, stroke, strokeWidth: 1.8 }
    );
  } else if (o.kind === 'double') {
    const half = len / 2;
    const rad = half * 0.9;
    const fill = o.isExit ? '#dcfce7' : '#ffffff';
    elements.push(
      {
        type: 'path',
        d: `M ${-half} 0 L ${-half} ${sw * rad} A ${rad} ${rad} 0 0 ${sw > 0 ? 0 : 1} 0 0`,
        fill,
        fillOpacity: o.isExit ? 0.5 : 0.75,
        stroke,
        strokeWidth: 2.2,
      },
      {
        type: 'path',
        d: `M ${half} 0 L ${half} ${sw * rad} A ${rad} ${rad} 0 0 ${sw > 0 ? 1 : 0} 0 0`,
        fill,
        fillOpacity: o.isExit ? 0.5 : 0.75,
        stroke,
        strokeWidth: 2.2,
      }
    );
    if (o.isExit) {
      elements.push({
        type: 'line',
        x1: -half,
        y1: 0,
        x2: half,
        y2: 0,
        stroke: ISO_COLORS.green,
        strokeWidth: 3.2,
        strokeDash: [4, 3],
      });
    }
  } else {
    const rad = len * 0.85;
    const fill = o.isExit ? '#dcfce7' : o.kind === 'fire_rated' ? '#fee2e2' : '#ffffff';
    elements.push({
      type: 'path',
      d: `M ${-len / 2} 0 L ${-len / 2} ${sw * rad} A ${rad} ${rad} 0 0 ${sw > 0 ? 0 : 1} ${len / 2} 0`,
      fill,
      fillOpacity: o.isExit ? 0.5 : 0.75,
      stroke,
      strokeWidth: 2.2,
    });
    if (o.kind === 'fire_rated') {
      elements.push({
        type: 'line',
        x1: -len / 2,
        y1: 0,
        x2: len / 2,
        y2: 0,
        stroke: ISO_COLORS.red,
        strokeWidth: 2.4,
      });
    }
    if (o.isExit) {
      elements.push({
        type: 'line',
        x1: -len / 2,
        y1: 0,
        x2: len / 2,
        y2: 0,
        stroke: ISO_COLORS.green,
        strokeWidth: 3.2,
        strokeDash: [4, 3],
      });
    }
  }

  return elements;
}

function arrowheadPolygon(
  tipX: number,
  tipY: number,
  angleRad: number,
  length: number,
  halfWidth: number
): PosterElement {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const baseX = tipX - cos * length;
  const baseY = tipY - sin * length;
  const leftX = baseX - sin * halfWidth;
  const leftY = baseY + cos * halfWidth;
  const rightX = baseX + sin * halfWidth;
  const rightY = baseY - cos * halfWidth;
  return {
    type: 'polygon',
    points: [
      [tipX, tipY],
      [leftX, leftY],
      [rightX, rightY],
    ],
    fill: ISO_COLORS.green,
  };
}

function buildFloorSchematicElements(
  plan: EvacuationPlanScene,
  box: PosterClipRect,
  activePin: EvacuationPostingPoint | null,
  rotationDeg: number
): PosterElement {
  const bounds = computeSceneBounds(plan);
  const center = { x: bounds.cx, y: bounds.cy };

  const corners = [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY },
  ].map((pt) => rotatePointAround(pt, center, rotationDeg));

  const rotMinX = Math.min(...corners.map((c) => c.x));
  const rotMaxX = Math.max(...corners.map((c) => c.x));
  const rotMinY = Math.min(...corners.map((c) => c.y));
  const rotMaxY = Math.max(...corners.map((c) => c.y));
  const rotW = Math.max(40, rotMaxX - rotMinX);
  const rotH = Math.max(40, rotMaxY - rotMinY);

  const padMm = 4;
  const availW = Math.max(10, box.w - padMm * 2);
  const availH = Math.max(10, box.h - padMm * 2);
  const scale = Math.min(availW / rotW, availH / rotH);
  const invRot = counterRotationForPoster(rotationDeg);

  const sceneChildren: PosterElement[] = [];
  const roomLabels: PosterElement[] = [];

  for (const r of plan.rooms) {
    const style = ROOM_STYLES[r.kind];
    sceneChildren.push({
      type: 'rect',
      x: r.x,
      y: r.y,
      w: r.w,
      h: r.h,
      fill: style.fill,
      stroke: style.stroke,
      strokeWidth: 3,
      strokeDash: r.kind === 'exterior' || r.kind === 'terrace_refuge' ? [8, 5] : undefined,
    });

    if (r.kind === 'stairs' || r.kind === 'exterior_stairs') {
      const steps = Math.max(4, Math.floor((r.h - 24) / 16));
      for (let i = 1; i <= steps; i += 1) {
        const sy = r.y + 12 + i * ((r.h - 24) / (steps + 1));
        sceneChildren.push({
          type: 'line',
          x1: r.x + 12,
          y1: sy,
          x2: r.x + r.w - 12,
          y2: sy,
          stroke: r.kind === 'exterior_stairs' ? '#16a34a' : '#94a3b8',
          strokeWidth: 1.5,
        });
      }
    } else if (r.kind === 'spiral_stairs') {
      const scx = r.x + r.w / 2;
      const scy = r.y + r.h / 2;
      const rad = Math.min(r.w, r.h) * 0.4;
      sceneChildren.push({
        type: 'circle',
        cx: scx,
        cy: scy,
        r: rad,
        fill: '#f8fafc',
        stroke: '#64748b',
        strokeWidth: 1.6,
      });
      for (let a = 0; a < 360; a += 30) {
        const radA = (a * Math.PI) / 180;
        sceneChildren.push({
          type: 'line',
          x1: scx + Math.cos(radA) * 7,
          y1: scy + Math.sin(radA) * 7,
          x2: scx + Math.cos(radA) * rad,
          y2: scy + Math.sin(radA) * rad,
          stroke: '#94a3b8',
          strokeWidth: 1.3,
        });
      }
      sceneChildren.push({
        type: 'circle',
        cx: scx,
        cy: scy,
        r: 7,
        fill: '#cbd5e1',
        stroke: '#475569',
        strokeWidth: 1.5,
      });
    } else if (r.kind === 'lift') {
      sceneChildren.push(
        {
          type: 'line',
          x1: r.x + 6,
          y1: r.y + 6,
          x2: r.x + r.w - 6,
          y2: r.y + r.h - 6,
          stroke: '#fca5a5',
          strokeWidth: 1.5,
        },
        {
          type: 'line',
          x1: r.x + r.w - 6,
          y1: r.y + 6,
          x2: r.x + 6,
          y2: r.y + r.h - 6,
          stroke: '#fca5a5',
          strokeWidth: 1.5,
        }
      );
    }

    if (r.label.trim()) {
      const lx = r.x + r.w / 2;
      const ly =
        r.kind === 'hallway'
          ? r.y + 22
          : r.kind === 'spiral_stairs'
            ? r.y + r.h - 14
            : r.y + r.h / 2;
      const labelText = r.label.trim();
      const pillW = Math.max(28, estimateTextWidthMm(labelText, 12.5, true) + 12);
      const pillH = 18;
      roomLabels.push({
        type: 'group',
        transform: { translateX: lx, translateY: ly, rotateDeg: invRot },
        children: [
          {
            type: 'rect',
            x: -pillW / 2,
            y: -pillH / 2,
            w: pillW,
            h: pillH,
            rx: 4,
            fill: '#ffffff',
            fillOpacity: 0.86,
          },
          {
            type: 'text',
            x: 0,
            y: 4,
            text: labelText,
            fontSizeMm: 12.5,
            fontWeight: 'bold',
            fill: r.kind === 'lift' ? '#991b1b' : '#334155',
            anchor: 'middle',
          },
        ],
      });
    }
  }

  for (const w of plan.walls) {
    sceneChildren.push({
      type: 'line',
      x1: w.x1,
      y1: w.y1,
      x2: w.x2,
      y2: w.y2,
      stroke: '#1f2937',
      strokeWidth: w.thickness ?? 4,
      strokeLinecap: 'square',
    });
  }

  for (const pillar of plan.pillars) {
    sceneChildren.push({
      type: 'rect',
      x: pillar.x,
      y: pillar.y,
      w: pillar.w,
      h: pillar.h,
      fill: '#334155',
      stroke: '#0f172a',
      strokeWidth: 1.5,
    });
  }

  for (const ramp of plan.ramps) {
    const rcx = ramp.x + ramp.w / 2;
    const rcy = ramp.y + ramp.h / 2;
    sceneChildren.push(
      {
        type: 'rect',
        x: ramp.x,
        y: ramp.y,
        w: ramp.w,
        h: ramp.h,
        fill: '#f1f5f9',
        stroke: '#475569',
        strokeWidth: 2,
      },
      {
        type: 'group',
        transform: { translateX: rcx, translateY: rcy, rotateDeg: ramp.direction },
        children: [
          { type: 'line', x1: 0, y1: 14, x2: 0, y2: -10, stroke: '#475569', strokeWidth: 2.2 },
          {
            type: 'polygon',
            points: [
              [0, -16],
              [-6, -6],
              [6, -6],
            ],
            fill: '#475569',
          },
        ],
      }
    );
    if (ramp.label?.trim()) {
      sceneChildren.push({
        type: 'group',
        transform: { translateX: rcx, translateY: ramp.y + ramp.h - 10, rotateDeg: invRot },
        children: [
          {
            type: 'text',
            x: 0,
            y: 3,
            text: ramp.label,
            fontSizeMm: 10,
            fontWeight: 'bold',
            fill: '#334155',
            anchor: 'middle',
          },
        ],
      });
    }
  }

  for (const o of plan.openings) {
    sceneChildren.push({
      type: 'group',
      transform: {
        translateX: o.x,
        translateY: o.y,
        rotateDeg: o.orientation === 'v' ? 90 : 0,
      },
      children: buildOpeningPosterElements(o),
    });
  }

  for (const rt of plan.routes) {
    if (rt.points.length < 2) continue;
    const pts: [number, number][] = rt.points.map((p) => [p.x, p.y]);
    sceneChildren.push({
      type: 'polyline',
      points: pts,
      stroke: ISO_COLORS.green,
      strokeWidth: rt.kind === 'primary' ? 4.5 : 3.2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      strokeDash: rt.kind === 'secondary' ? [9, 6] : undefined,
    });

    for (let i = 0; i < rt.points.length - 1; i += 1) {
      const a = rt.points[i];
      const b = rt.points[i + 1];
      if (!a || !b) continue;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      if (dist >= 90) {
        sceneChildren.push(arrowheadPolygon((a.x + b.x) / 2, (a.y + b.y) / 2, ang, 11, 5));
      }
      if (i === rt.points.length - 2 && dist > 4) {
        sceneChildren.push(arrowheadPolygon(b.x, b.y, ang, 13, 6));
      }
    }
  }

  sceneChildren.push(...roomLabels);

  for (const lbl of plan.labels) {
    if (lbl.kind === 'north_arrow') {
      sceneChildren.push({
        type: 'group',
        transform: { translateX: lbl.x, translateY: lbl.y, rotateDeg: lbl.rotation ?? 0 },
        children: [
          {
            type: 'circle',
            cx: 0,
            cy: 0,
            r: 14,
            fill: '#ffffff',
            stroke: '#334155',
            strokeWidth: 1.6,
          },
          {
            type: 'polygon',
            points: [
              [0, -11],
              [-5, 6],
              [0, 2],
              [5, 6],
            ],
            fill: '#111827',
          },
          {
            type: 'text',
            x: 0,
            y: -17,
            text: 'N',
            fontSizeMm: 10,
            fontWeight: 'bold',
            fill: '#111827',
            anchor: 'middle',
          },
        ],
      });
    } else if (lbl.text.trim()) {
      const size = lbl.size === 'lg' ? 15 : lbl.size === 'sm' ? 10.5 : 12.5;
      sceneChildren.push({
        type: 'group',
        transform: { translateX: lbl.x, translateY: lbl.y, rotateDeg: invRot },
        children: [
          {
            type: 'text',
            x: 0,
            y: size * 0.35,
            text: lbl.text,
            fontSizeMm: size,
            fontWeight: 'bold',
            fill: '#475569',
            anchor: 'middle',
          },
        ],
      });
    }
  }

  for (const sym of plan.symbols) {
    const def = SYMBOL_BY_KIND[sym.kind];
    const children: PosterElement[] = [placedIconGroup(def.svgPrimitives, -13, -13, 26)];
    if (sym.label?.trim()) {
      const badgeW = Math.max(36, sym.label.trim().length * 6.2 + 10);
      children.push(
        {
          type: 'rect',
          x: -badgeW / 2,
          y: 14.5,
          w: badgeW,
          h: 13.5,
          rx: 3,
          fill: '#ffffff',
          fillOpacity: 0.94,
          stroke: '#cbd5e1',
          strokeWidth: 0.9,
        },
        {
          type: 'text',
          x: 0,
          y: 24,
          text: sym.label.trim(),
          fontSizeMm: 9.2,
          fontWeight: 'bold',
          fill: '#1f2937',
          anchor: 'middle',
        }
      );
    }
    sceneChildren.push({
      type: 'group',
      transform: { translateX: sym.x, translateY: sym.y, rotateDeg: invRot },
      children,
    });
  }

  const pinsToDraw = activePin ? [activePin] : plan.postingPoints;
  for (const pin of pinsToDraw) {
    const badgeText = 'VĂ AFLAȚI AICI';
    const bw = 82;
    sceneChildren.push({
      type: 'group',
      transform: { translateX: pin.x, translateY: pin.y, rotateDeg: invRot },
      children: [
        {
          type: 'circle',
          cx: 0,
          cy: 0,
          r: 12,
          fill: ISO_COLORS.blue,
          fillOpacity: 0.22,
          stroke: ISO_COLORS.blue,
          strokeWidth: 2.5,
        },
        { type: 'circle', cx: 0, cy: 0, r: 5, fill: ISO_COLORS.blue },
        {
          type: 'rect',
          x: -bw / 2,
          y: 14,
          w: bw,
          h: 15.5,
          rx: 3,
          fill: ISO_COLORS.blue,
        },
        {
          type: 'text',
          x: 0,
          y: 24.5,
          text: badgeText,
          fontSizeMm: 8.6,
          fontWeight: 'bold',
          fill: '#ffffff',
          anchor: 'middle',
        },
      ],
    });
  }

  return {
    type: 'group',
    clipRect: box,
    children: [
      {
        type: 'group',
        transform: {
          translateX: box.x + box.w / 2,
          translateY: box.y + box.h / 2,
          rotateDeg: rotationDeg,
          scale,
        },
        children: [
          {
            type: 'group',
            transform: {
              translateX: -bounds.cx,
              translateY: -bounds.cy,
            },
            children: sceneChildren,
          },
        ],
      },
    ],
  };
}

interface RulePillSpec {
  icon: readonly VectorPrimitive[];
  ro: string;
  en: string;
  shortRo: string;
  shortEn: string;
}

function makeProhibitionIcon(inner: readonly VectorPrimitive[]): VectorPrimitive[] {
  return [
    {
      type: 'circle',
      cx: 50,
      cy: 50,
      r: 42,
      fill: ISO_COLORS.white,
      stroke: ISO_COLORS.red,
      strokeWidth: 9,
    },
    ...inner,
    { type: 'line', x1: 21, y1: 21, x2: 79, y2: 79, stroke: ISO_COLORS.red, strokeWidth: 9 },
  ];
}

function makeSolidSquareIcon(bg: string, inner: readonly VectorPrimitive[]): VectorPrimitive[] {
  return [{ type: 'rect', x: 6, y: 6, width: 88, height: 88, rx: 10, fill: bg }, ...inner];
}

const RULE_ICONS = {
  noSmoke: makeProhibitionIcon([
    { type: 'rect', x: 24, y: 46, width: 40, height: 11, fill: ISO_COLORS.ink },
    { type: 'rect', x: 67, y: 46, width: 9, height: 11, fill: ISO_COLORS.red },
  ]),
  noFire: makeProhibitionIcon([
    {
      type: 'path',
      d: 'M50 24 C56 36 66 42 66 56 C66 66 59 73 50 73 C41 73 34 66 34 56 C34 48 39 42 43 37 C43 43 46 46 49 46 C47 40 48 32 50 24 Z',
      fill: ISO_COLORS.ink,
    },
  ]),
  noFaultElec: makeProhibitionIcon([
    {
      type: 'polygon',
      points: [
        [54, 22],
        [37, 52],
        [49, 52],
        [43, 76],
        [63, 46],
        [51, 46],
      ],
      fill: ISO_COLORS.ink,
    },
  ]),
  smokeAllowed: SYMBOL_BY_KIND.smoking_area.svgPrimitives,
  noBlockFire: SYMBOL_BY_KIND.extinguisher.svgPrimitives,
  alertRed: makeSolidSquareIcon(ISO_COLORS.red, [
    { type: 'circle', cx: 34, cy: 36, r: 9, fill: ISO_COLORS.white },
    {
      type: 'path',
      d: 'M20 78 L20 56 C20 49 26 45 34 45 C42 45 48 49 48 56 L48 78 Z',
      fill: ISO_COLORS.white,
    },
    {
      type: 'polygon',
      points: [
        [52, 42],
        [80, 28],
        [80, 58],
        [52, 46],
      ],
      fill: ISO_COLORS.white,
    },
  ]),
  phoneRed: makeSolidSquareIcon(ISO_COLORS.red, [
    {
      type: 'path',
      d: 'M34 26 C40 22 46 28 48 34 C50 38 46 42 44 44 C48 50 52 54 58 58 C60 56 64 52 68 54 C74 56 80 62 76 68 C72 74 62 76 52 70 C38 62 28 52 22 38 C18 28 24 22 34 26 Z',
      fill: ISO_COLORS.white,
    },
  ]),
  phoneBlue: makeSolidSquareIcon('#1d6fb8', [
    {
      type: 'path',
      d: 'M34 26 C40 22 46 28 48 34 C50 38 46 42 44 44 C48 50 52 54 58 58 C60 56 64 52 68 54 C74 56 80 62 76 68 C72 74 62 76 52 70 C38 62 28 52 22 38 C18 28 24 22 34 26 Z',
      fill: ISO_COLORS.white,
    },
  ]),
  useExt: SYMBOL_BY_KIND.extinguisher.svgPrimitives,
  crawlSmoke: makeSolidSquareIcon(ISO_COLORS.red, [
    {
      type: 'path',
      d: 'M16 32 C28 26 40 38 52 32 C64 26 76 38 84 32',
      stroke: '#fecaca',
      strokeWidth: 6,
      strokeLinecap: 'round',
    },
    { type: 'circle', cx: 66, cy: 58, r: 7, fill: ISO_COLORS.white },
    {
      type: 'polyline',
      points: [
        [22, 74],
        [56, 74],
        [68, 66],
      ],
      stroke: ISO_COLORS.white,
      strokeWidth: 7,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  ]),
  shutOff: makeSolidSquareIcon(ISO_COLORS.red, [
    {
      type: 'rect',
      x: 24,
      y: 24,
      width: 52,
      height: 52,
      rx: 6,
      stroke: ISO_COLORS.white,
      strokeWidth: 6,
    },
    {
      type: 'line',
      x1: 50,
      y1: 35,
      x2: 50,
      y2: 65,
      stroke: ISO_COLORS.white,
      strokeWidth: 7,
      strokeLinecap: 'round',
    },
    {
      type: 'line',
      x1: 37,
      y1: 50,
      x2: 63,
      y2: 50,
      stroke: ISO_COLORS.white,
      strokeWidth: 7,
      strokeLinecap: 'round',
    },
  ]),
  alertGreen: makeSolidSquareIcon(ISO_COLORS.green, [
    { type: 'circle', cx: 34, cy: 36, r: 9, fill: ISO_COLORS.white },
    {
      type: 'path',
      d: 'M20 78 L20 56 C20 49 26 45 34 45 C42 45 48 49 48 56 L48 78 Z',
      fill: ISO_COLORS.white,
    },
    {
      type: 'polygon',
      points: [
        [52, 42],
        [80, 28],
        [80, 58],
        [52, 46],
      ],
      fill: ISO_COLORS.white,
    },
  ]),
  followGreen: makeSolidSquareIcon(ISO_COLORS.green, [
    { type: 'circle', cx: 34, cy: 32, r: 8, fill: ISO_COLORS.white },
    {
      type: 'line',
      x1: 34,
      y1: 42,
      x2: 34,
      y2: 76,
      stroke: ISO_COLORS.white,
      strokeWidth: 7,
      strokeLinecap: 'round',
    },
    {
      type: 'line',
      x1: 22,
      y1: 54,
      x2: 46,
      y2: 54,
      stroke: ISO_COLORS.white,
      strokeWidth: 7,
      strokeLinecap: 'round',
    },
    {
      type: 'line',
      x1: 54,
      y1: 50,
      x2: 78,
      y2: 50,
      stroke: ISO_COLORS.white,
      strokeWidth: 7,
      strokeLinecap: 'round',
    },
    {
      type: 'polygon',
      points: [
        [84, 50],
        [68, 36],
        [68, 64],
      ],
      fill: ISO_COLORS.white,
    },
  ]),
  exitGreen: SYMBOL_BY_KIND.exit_sign_right.svgPrimitives,
  assemblyGreen: SYMBOL_BY_KIND.assembly_point.svgPrimitives,
  noLift: SYMBOL_BY_KIND.no_lift.svgPrimitives,
  noStairsEq: makeProhibitionIcon([
    {
      type: 'polyline',
      points: [
        [24, 72],
        [40, 72],
        [40, 56],
        [56, 56],
        [56, 40],
        [72, 40],
      ],
      stroke: ISO_COLORS.ink,
      strokeWidth: 7,
    },
  ]),
  protectHead: makeSolidSquareIcon('#1e293b', [
    { type: 'circle', cx: 50, cy: 48, r: 10, fill: ISO_COLORS.white },
    {
      type: 'path',
      d: 'M30 44 C34 26 66 26 70 44',
      stroke: ISO_COLORS.white,
      strokeWidth: 7,
      strokeLinecap: 'round',
    },
    { type: 'rect', x: 38, y: 60, width: 24, height: 20, rx: 4, fill: ISO_COLORS.white },
  ]),
  doorFrame: makeSolidSquareIcon('#1e293b', [
    {
      type: 'polyline',
      points: [
        [22, 82],
        [22, 20],
        [78, 20],
        [78, 82],
      ],
      stroke: ISO_COLORS.white,
      strokeWidth: 7,
      strokeLinejoin: 'round',
    },
    { type: 'circle', cx: 50, cy: 44, r: 8, fill: ISO_COLORS.white },
    { type: 'rect', x: 42, y: 54, width: 16, height: 26, rx: 4, fill: ISO_COLORS.white },
  ]),
  exitAfterEq: SYMBOL_BY_KIND.exit_sign_right.svgPrimitives,
  noNearBldg: makeProhibitionIcon([
    { type: 'rect', x: 32, y: 26, width: 36, height: 48, fill: ISO_COLORS.ink },
    { type: 'rect', x: 40, y: 34, width: 8, height: 8, fill: ISO_COLORS.white },
    { type: 'rect', x: 52, y: 34, width: 8, height: 8, fill: ISO_COLORS.white },
    { type: 'rect', x: 40, y: 48, width: 8, height: 8, fill: ISO_COLORS.white },
    { type: 'rect', x: 52, y: 48, width: 8, height: 8, fill: ISO_COLORS.white },
  ]),
};

function drawSectionHeader(
  x: number,
  y: number,
  w: number,
  h: number,
  bg: string,
  titleRo: string,
  titleEn: string | null,
  scale: number = 1
): PosterElement[] {
  const out: PosterElement[] = [{ type: 'rect', x, y, w, h, rx: 1.5 * scale, fill: bg }];
  if (titleEn) {
    const roSize = Math.min(4.0 * scale, h * 0.37);
    const enSize = Math.max(2.5, Math.min(3.5 * scale, h * 0.3));
    out.push(
      {
        type: 'text',
        x: x + w / 2,
        y: y + h * 0.43,
        text: truncateText(titleRo, w - 3 * scale, roSize, true),
        fontSizeMm: roSize,
        fontWeight: 'bold',
        fill: '#ffffff',
        anchor: 'middle',
      },
      {
        type: 'text',
        x: x + w / 2,
        y: y + h * 0.84,
        text: truncateText(titleEn, w - 3 * scale, enSize, false),
        fontSizeMm: enSize,
        fontWeight: 'normal',
        fill: '#f1f5f9',
        anchor: 'middle',
      }
    );
  } else {
    const roSize = Math.min(4.2 * scale, h * 0.48);
    out.push({
      type: 'text',
      x: x + w / 2,
      y: y + h * 0.5 + roSize * 0.35,
      text: truncateText(titleRo, w - 3 * scale, roSize, true),
      fontSizeMm: roSize,
      fontWeight: 'bold',
      fill: '#ffffff',
      anchor: 'middle',
    });
  }
  return out;
}

function drawRulePill(
  x: number,
  y: number,
  w: number,
  h: number,
  pill: RulePillSpec,
  bilingual: boolean,
  instructionStyle: EvacuationInstructionStyle,
  options: { scale?: number; compact?: boolean } = {}
): PosterElement[] {
  const scale = options.scale ?? 1;
  const compact = options.compact ?? false;
  const isConcise = instructionStyle === 'concise';
  const roText = isConcise ? pill.shortRo : pill.ro;
  const enText = isConcise ? pill.shortEn : pill.en;

  const iconPad = (compact ? 1.5 : 1.8) * scale;
  const targetIconMm = compact
    ? isConcise
      ? bilingual
        ? 11.4
        : 12.6
      : 11.0
    : isConcise
      ? bilingual
        ? 18 * scale
        : 20 * scale
      : 17 * scale;
  const iconSize = clamp(targetIconMm, 8.5 * scale, h - (compact ? 2.2 : 2.2 * scale));
  const iconX = x + iconPad;
  const iconY = y + (h - iconSize) / 2;
  const textX = iconX + iconSize + (compact ? 1.8 : 2.2 * scale);
  const maxTextW = Math.max(10, w - (textX - x) - iconPad);

  const out: PosterElement[] = [
    {
      type: 'rect',
      x,
      y,
      w,
      h,
      rx: (compact ? 1.4 : 1.8) * scale,
      fill: '#ffffff',
      stroke: '#9ca3af',
      strokeWidth: 0.35 * scale,
    },
    placedIconGroup(pill.icon, iconX, iconY, iconSize),
  ];

  const roSize = compact
    ? isConcise
      ? bilingual
        ? 3.7
        : 4.5
      : bilingual
        ? 3.1
        : 3.45
    : isConcise
      ? bilingual
        ? 5.4 * scale
        : 6.8 * scale
      : 4.6 * scale;
  const enSize = compact
    ? isConcise
      ? 2.6
      : 2.55
    : Math.max(2.5, (isConcise ? 3.6 : 3.55) * scale);

  const roWeight: 'normal' | 'bold' = isConcise ? 'bold' : bilingual ? 'bold' : 'normal';
  const roLines = wrapTextLines(roText, maxTextW, roSize, roWeight === 'bold', 2);
  const enLines = bilingual ? wrapTextLines(enText, maxTextW, enSize, false, compact ? 1 : 2) : [];

  const roLineH = roSize * (isConcise ? 1.12 : 1.15);
  const enLineH = enSize * 1.14;
  const gapBetween = enLines.length > 0 ? (compact ? 0.55 : 0.85 * scale) : 0;
  const totalH =
    roLines.length * roLineH + gapBetween + (enLines.length > 0 ? enLines.length * enLineH : 0);
  let curY = y + (h - totalH) / 2 + roSize * 0.82;

  for (const line of roLines) {
    out.push({
      type: 'text',
      x: textX,
      y: curY,
      text: line,
      fontSizeMm: roSize,
      fontWeight: roWeight,
      fill: '#111827',
      anchor: 'start',
    });
    curY += roLineH;
  }
  if (enLines.length > 0) {
    curY += gapBetween;
    for (const line of enLines) {
      out.push({
        type: 'text',
        x: textX,
        y: curY,
        text: line,
        fontSizeMm: enSize,
        fontWeight: 'normal',
        fill: '#374151',
        anchor: 'start',
      });
      curY += enLineH;
    }
  }
  return out;
}

interface LegendGridLayout {
  cols: number;
  rows: number;
  rowH: number;
  contentH: number;
  iconSize: number;
  stackedBilingual: boolean;
  fontSizeRo: number;
  fontSizeEn: number;
}

function computeLegendGridLayout(
  count: number,
  innerW: number,
  maxInnerH: number,
  options: {
    minCols: number;
    maxCols: number;
    bilingual: boolean;
    scale?: number;
    minRoSizeMm?: number;
    baseRoSizeMm?: number;
    minEnSizeMm?: number;
    expandAfterCount?: number;
  }
): LegendGridLayout {
  const scale = options.scale ?? 1;
  const baseRo = (options.baseRoSizeMm ?? 3.7) * scale;
  const minRo = (options.minRoSizeMm ?? 3.2) * scale;
  const minEn = options.minEnSizeMm ?? Math.max(2.5, 2.6 * scale);

  if (count === 0) {
    return {
      cols: options.minCols,
      rows: 0,
      rowH: 0,
      contentH: 0,
      iconSize: 0,
      stackedBilingual: false,
      fontSizeRo: baseRo,
      fontSizeEn: minEn,
    };
  }

  const expandAfter = options.expandAfterCount ?? 12;
  const minCellW = Math.max(options.bilingual ? 44 : 34, (options.bilingual ? 46 : 36) * scale);
  const maxFittingCols = Math.max(
    options.minCols,
    Math.min(options.maxCols, Math.floor(innerW / minCellW))
  );

  let cols = options.minCols;
  if (count > expandAfter && cols < maxFittingCols) {
    cols = Math.min(maxFittingCols, cols + 1);
  }

  const densityRatio = count <= expandAfter ? 0 : clamp((count - expandAfter) / 12, 0, 1);
  const targetRo = baseRo - (baseRo - minRo) * densityRatio;
  const maxEnCap =
    count > expandAfter ? Math.max(minEn, 2.75 * scale) : Math.max(minEn, 3.5 * scale);
  const targetEn = Math.min(maxEnCap, Math.max(minEn, targetRo * 0.84));
  const needsTwoRoLines = cols >= 4 || innerW / cols < 54;
  const idealRowH = options.bilingual
    ? needsTwoRoLines
      ? targetRo * 2.25 + targetEn * 2.1 + 1.8 * scale
      : targetRo * 1.45 + targetEn * 1.85 + 1.6 * scale
    : targetRo * 2.15;
  const minComfortableRowH = options.bilingual
    ? (minRo * (needsTwoRoLines ? 2.0 : 1.25) + minEn * 1.6) * 1.15
    : minRo * 1.85;

  while (cols < maxFittingCols && Math.ceil(count / cols) * minComfortableRowH > maxInnerH) {
    cols += 1;
  }

  const finalRows = Math.ceil(count / cols);
  const rowH = Math.min(idealRowH, maxInnerH / finalRows);
  const contentH = finalRows * rowH;
  const stackedBilingual = options.bilingual && rowH >= (minRo + minEn) * 1.1;
  const fontSizeRo = Math.max(minRo, Math.min(targetRo, rowH * (stackedBilingual ? 0.36 : 0.56)));
  const fontSizeEn = stackedBilingual
    ? Math.max(minEn, Math.min(targetEn, (rowH - fontSizeRo * 1.15) * 0.72))
    : minEn;
  const iconSize = clamp(rowH * 0.56, 3.0 * scale, (count > expandAfter ? 5.2 : 6.0) * scale);

  return {
    cols,
    rows: finalRows,
    rowH,
    contentH,
    iconSize,
    stackedBilingual,
    fontSizeRo,
    fontSizeEn,
  };
}

function drawLegendGrid(
  entries: readonly LegendEntry[],
  x: number,
  y: number,
  w: number,
  layout: LegendGridLayout,
  bilingual: boolean,
  boldRo: boolean
): PosterElement[] {
  if (entries.length === 0) return [];
  const out: PosterElement[] = [];
  const cellW = w / layout.cols;
  const iconGap = Math.max(1.0, layout.iconSize * 0.24);

  entries.forEach((entry, idx) => {
    const col = idx % layout.cols;
    const row = Math.floor(idx / layout.cols);
    const cx = x + col * cellW;
    const cy = y + row * layout.rowH;
    const iconY = cy + (layout.rowH - layout.iconSize) / 2;
    const textX = cx + layout.iconSize + iconGap;
    const maxTextW = Math.max(8, cellW - layout.iconSize - iconGap - 1.4);

    out.push(placedIconGroup(entry.primitives, cx, iconY, layout.iconSize));

    if (layout.stackedBilingual) {
      let roSize = layout.fontSizeRo;
      let enSize = layout.fontSizeEn;
      let roLines = wrapTextLines(entry.labelRo, maxTextW, roSize, boldRo);
      let enLines = wrapTextLines(entry.labelEn, maxTextW, enSize, false);
      const maxBlockH = Math.max(3.6, layout.rowH - 0.8);

      const measureBlock = () => {
        const roLineH = roSize * 1.12;
        const enLineH = enSize * 1.12;
        const gap = Math.max(0.35, enSize * 0.24);
        return {
          roLineH,
          enLineH,
          gap,
          total: roLines.length * roLineH + gap + enLines.length * enLineH,
        };
      };

      // Shrink English first, then both slightly if needed so long bilingual labels wrap cleanly without truncation or overlap.
      let metrics = measureBlock();
      for (let step = 0; step < 8 && (metrics.total > maxBlockH || enLines.length > 2); step += 1) {
        if (enSize > 1.85) {
          enSize = Math.max(1.85, enSize * 0.9);
          enLines = wrapTextLines(entry.labelEn, maxTextW, enSize, false);
        } else if (roSize > 2.2) {
          roSize = Math.max(2.2, roSize * 0.92);
          roLines = wrapTextLines(entry.labelRo, maxTextW, roSize, boldRo);
        } else {
          break;
        }
        metrics = measureBlock();
      }

      let curY = cy + Math.max(0.35, (layout.rowH - metrics.total) / 2) + roSize * 0.84;
      for (const line of roLines) {
        out.push({
          type: 'text',
          x: textX,
          y: curY,
          text: line,
          fontSizeMm: roSize,
          fontWeight: boldRo ? 'bold' : 'normal',
          fill: '#111827',
        });
        curY += metrics.roLineH;
      }
      curY += metrics.gap;
      for (const line of enLines) {
        out.push({
          type: 'text',
          x: textX,
          y: curY,
          text: line,
          fontSizeMm: enSize,
          fontWeight: 'normal',
          fill: '#374151',
        });
        curY += metrics.enLineH;
      }
    } else {
      const label = bilingual ? `${entry.labelRo} / ${entry.labelEn}` : entry.labelRo;
      let roSize = layout.fontSizeRo;
      let lines = wrapTextLines(label, maxTextW, roSize, boldRo);
      const maxBlockH = Math.max(3.2, layout.rowH - 0.6);
      for (
        let step = 0;
        step < 6 && lines.length * roSize * 1.12 > maxBlockH && roSize > 2.1;
        step += 1
      ) {
        roSize = Math.max(2.1, roSize * 0.9);
        lines = wrapTextLines(label, maxTextW, roSize, boldRo);
      }
      const lineH = roSize * 1.12;
      const totalH = lines.length * lineH;
      let curY = cy + Math.max(0.3, (layout.rowH - totalH) / 2) + roSize * 0.82;
      for (const line of lines) {
        out.push({
          type: 'text',
          x: textX,
          y: curY,
          text: line,
          fontSizeMm: roSize,
          fontWeight: boldRo ? 'bold' : 'normal',
          fill: '#111827',
        });
        curY += lineH;
      }
    }
  });

  return out;
}

function drawFramedSchematic(
  plan: EvacuationPlanScene,
  outerBox: PosterClipRect,
  activePin: EvacuationPostingPoint | null,
  rotationDeg: number,
  captionText: string | null,
  options: {
    stroke: string;
    strokeWidth: number;
    rx: number;
    captionStripH?: number;
    captionFontSize?: number;
  }
): PosterElement[] {
  const stripH = captionText ? (options.captionStripH ?? 8.5) : 0;
  const schematicBox: PosterClipRect = {
    x: outerBox.x,
    y: outerBox.y,
    w: outerBox.w,
    h: Math.max(20, outerBox.h - stripH),
  };

  const out: PosterElement[] = [
    {
      type: 'rect',
      x: outerBox.x,
      y: outerBox.y,
      w: outerBox.w,
      h: outerBox.h,
      rx: options.rx,
      fill: '#ffffff',
      stroke: options.stroke,
      strokeWidth: options.strokeWidth,
    },
    buildFloorSchematicElements(plan, schematicBox, activePin, rotationDeg),
  ];

  if (captionText && stripH > 0) {
    const stripY = outerBox.y + outerBox.h - stripH;
    const fontSize = options.captionFontSize ?? 2.55;
    const capText = truncateText(captionText, outerBox.w - 7, fontSize, true);
    out.push(
      {
        type: 'rect',
        x: outerBox.x + 0.4,
        y: stripY,
        w: outerBox.w - 0.8,
        h: stripH - 0.4,
        fill: '#f8fafc',
      },
      {
        type: 'line',
        x1: outerBox.x,
        y1: stripY,
        x2: outerBox.x + outerBox.w,
        y2: stripY,
        stroke: '#cbd5e1',
        strokeWidth: 0.35,
      },
      {
        type: 'text',
        x: outerBox.x + 3.5,
        y: stripY + stripH * 0.5 + fontSize * 0.34,
        text: capText,
        fontSizeMm: fontSize,
        fontWeight: 'bold',
        fill: ISO_COLORS.blue,
      }
    );
  }

  return out;
}

function buildApprovalLine(plan: EvacuationPlanScene): string {
  const parts: string[] = [];
  if (plan.meta.draftedBy.trim()) parts.push(`Întocmit: ${plan.meta.draftedBy.trim()}`);
  if (plan.meta.approvedBy.trim()) parts.push(`Aprobat: ${plan.meta.approvedBy.trim()}`);
  if (plan.meta.date.trim()) parts.push(`Data: ${plan.meta.date.trim()}`);
  return parts.join('   •   ');
}

function buildWorkplaceLine(plan: EvacuationPlanScene): string {
  return [plan.meta.workplaceName.trim(), plan.meta.workplaceAddress.trim()]
    .filter(Boolean)
    .join(' — ');
}

function buildRomanian3ColElements(
  plan: EvacuationPlanScene,
  widthMm: number,
  heightMm: number,
  activePin: EvacuationPostingPoint | null,
  rotationDeg: number,
  colophonText: string | null
): PosterElement[] {
  const elements: PosterElement[] = [
    { type: 'rect', x: 0, y: 0, w: widthMm, h: heightMm, fill: '#ffffff' },
  ];
  const bilingual = plan.meta.bilingual;
  const instructionStyle: EvacuationInstructionStyle = plan.meta.instructionStyle ?? 'detailed';
  const showNoLift = isLiftProhibitionActive(plan);
  const legend = computeAutoLegend(plan);
  const approvalLine = buildApprovalLine(plan);
  const workplaceLine = buildWorkplaceLine(plan);

  const smokingPolicyPill: RulePillSpec =
    plan.meta.smokingRule === 'forbidden_everywhere'
      ? {
          icon: RULE_ICONS.noSmoke,
          ro: 'Fumatul este interzis în toate spațiile unității',
          en: 'Smoking is forbidden everywhere on premises',
          shortRo: 'Fumatul interzis peste tot',
          shortEn: 'No smoking anywhere',
        }
      : {
          icon: RULE_ICONS.smokeAllowed,
          ro: 'Fumați numai în locurile special amenajate',
          en: 'Smoke only in designated areas',
          shortRo: 'Fumați doar în locul amenajat',
          shortEn: 'Smoke in designated area',
        };

  const preventionPills: RulePillSpec[] = [
    {
      icon: RULE_ICONS.noSmoke,
      ro: 'Nu fumați în spațiile unde este interzis',
      en: 'No smoking in prohibited areas',
      shortRo: 'Nu fumați unde e interzis',
      shortEn: 'No smoking',
    },
    {
      icon: RULE_ICONS.noFire,
      ro: 'Nu utilizați focul deschis în zone cu pericol',
      en: 'No open flame in hazardous areas',
      shortRo: 'Fără foc deschis',
      shortEn: 'No open flame',
    },
    {
      icon: RULE_ICONS.noFaultElec,
      ro: 'Nu folosiți aparate electrice cu defecțiuni',
      en: 'Do not use defective electrical devices',
      shortRo: 'Fără aparate electrice defecte',
      shortEn: 'No faulty electrical devices',
    },
    smokingPolicyPill,
    {
      icon: RULE_ICONS.noBlockFire,
      ro: 'Nu blocați accesul la mijloacele de apărare',
      en: 'Do not block fire-fighting equipment',
      shortRo: 'Nu blocați stingătoarele',
      shortEn: 'Keep extinguishers clear',
    },
  ];

  const fireActionPills: RulePillSpec[] = [
    {
      icon: RULE_ICONS.alertRed,
      ro: 'Păstrați-vă calmul și alertați personalul',
      en: 'Stay calm and alert personnel',
      shortRo: 'Alertați personalul',
      shortEn: 'Alert staff',
    },
    {
      icon: RULE_ICONS.phoneRed,
      ro: 'Anunțați incendiul la numărul unic 112',
      en: 'Call emergency number 112',
      shortRo: 'Sunați la 112',
      shortEn: 'Call 112',
    },
    {
      icon: RULE_ICONS.useExt,
      ro: 'Folosiți mijloacele de stingere din dotare',
      en: 'Use available fire extinguishers',
      shortRo: 'Folosiți stingătorul',
      shortEn: 'Use fire extinguisher',
    },
    {
      icon: RULE_ICONS.crawlSmoke,
      ro: 'În fum și căldură respirați aproape de sol',
      en: 'Stay low in smoke and heat',
      shortRo: 'În fum, stați aplecat',
      shortEn: 'Stay low in smoke',
    },
    {
      icon: RULE_ICONS.shutOff,
      ro: 'Întrerupeți energia electrică și gazele',
      en: 'Switch off power and gas',
      shortRo: 'Opriți curentul și gazul',
      shortEn: 'Shut off power & gas',
    },
  ];

  const noLiftPill: RulePillSpec = {
    icon: RULE_ICONS.noLift,
    ro: 'În caz de urgență nu utilizați liftul',
    en: 'Do not use the elevator',
    shortRo: 'Nu folosiți liftul',
    shortEn: 'Do not use lift',
  };

  const evacuationPills: RulePillSpec[] = [
    {
      icon: RULE_ICONS.alertGreen,
      ro: 'În caz de urgență alertați personalul',
      en: 'Alert responsible personnel',
      shortRo: 'Alertați personalul',
      shortEn: 'Alert staff',
    },
    {
      icon: RULE_ICONS.followGreen,
      ro: 'Urmăriți indicatoarele și responsabilul',
      en: 'Follow signs and evacuation warden',
      shortRo: 'Urmați indicatoarele',
      shortEn: 'Follow exit signs',
    },
    {
      icon: RULE_ICONS.exitGreen,
      ro: 'Folosiți traseele verzi de evacuare',
      en: 'Follow green evacuation routes',
      shortRo: 'Urmați traseele verzi',
      shortEn: 'Follow green routes',
    },
    {
      icon: RULE_ICONS.assemblyGreen,
      ro: 'Îndreptați-vă spre locul de adunare',
      en: 'Go to the assembly point',
      shortRo: 'La punctul de adunare',
      shortEn: 'Go to assembly point',
    },
    ...(showNoLift ? [noLiftPill] : []),
  ];

  const earthquakePills: RulePillSpec[] = [
    {
      icon: RULE_ICONS.noStairsEq,
      ro: 'În timpul cutremurului nu fugiți pe scări',
      en: 'Do not run on stairs during shaking',
      shortRo: 'Nu fugiți pe scări',
      shortEn: 'Do not use stairs',
    },
    {
      icon: RULE_ICONS.protectHead,
      ro: 'Păstrați-vă calmul și protejați-vă capul',
      en: 'Stay calm and protect your head',
      shortRo: 'Protejați-vă capul',
      shortEn: 'Protect your head',
    },
    {
      icon: RULE_ICONS.doorFrame,
      ro: 'Adăpostiți-vă sub grinzi sau cadrul ușilor',
      en: 'Take cover under beams or doorways',
      shortRo: 'Stați sub grinzi',
      shortEn: 'Shelter under beams',
    },
    {
      icon: RULE_ICONS.exitAfterEq,
      ro: 'Părăsiți clădirea după încetarea seismului',
      en: 'Exit only after shaking stops',
      shortRo: 'Ieșiți după seism',
      shortEn: 'Exit after shaking',
    },
    {
      icon: RULE_ICONS.noNearBldg,
      ro: 'Nu circulați pe lângă clădiri avariate',
      en: 'Stay away from damaged buildings',
      shortRo: 'Feriți clădirile avariate',
      shortEn: 'Avoid damaged buildings',
    },
  ];

  const titleText = bilingual
    ? 'PLAN DE EVACUARE ÎN CAZ DE URGENȚĂ  •  EMERGENCY EVACUATION PLAN'
    : 'PLAN DE EVACUARE ÎN CAZ DE URGENȚĂ';

  if (plan.meta.paperFormat === 'A3' || plan.meta.paperFormat === 'A4_landscape') {
    const s = widthMm / 420;
    const pad = 5 * s;
    const titleSize = 8.6 * s;
    elements.push(
      {
        type: 'text',
        x: widthMm / 2,
        y: pad + 7.6 * s,
        text: titleText,
        fontSizeMm: titleSize,
        fontWeight: 'bold',
        fill: '#111827',
        anchor: 'middle',
      },
      {
        type: 'line',
        x1: pad,
        y1: pad + 10.2 * s,
        x2: widthMm - pad,
        y2: pad + 10.2 * s,
        stroke: ISO_COLORS.red,
        strokeWidth: 0.9 * s,
      }
    );

    const bodyTop = pad + 12.2 * s;
    const bodyBottom = heightMm - pad;
    const bodyH = bodyBottom - bodyTop;
    const colW = 96 * s;
    const gap = 4 * s;
    const leftX = pad;
    const centerX = leftX + colW + gap;
    const centerW = widthMm - pad * 2 - colW * 2 - gap * 2;
    const rightX = centerX + centerW + gap;

    const hdrH = (bilingual ? 10.8 : 8.2) * s;
    const sectionGap = 3.0 * s;
    const pillGap = 1.6 * s;
    const leftPillCount = preventionPills.length + fireActionPills.length;
    const leftPillH =
      (bodyH - hdrH * 2 - sectionGap - pillGap * (leftPillCount - 1)) / leftPillCount;
    const rightPillCount = evacuationPills.length + earthquakePills.length;
    const rightPillH =
      (bodyH - hdrH * 2 - sectionGap - pillGap * (rightPillCount - 1)) / rightPillCount;

    let yL = bodyTop;
    elements.push(
      ...drawSectionHeader(
        leftX,
        yL,
        colW,
        hdrH,
        ISO_COLORS.red,
        'PREVENIREA INCENDIILOR',
        bilingual ? 'FIRE PREVENTION' : null,
        s
      )
    );
    yL += hdrH + pillGap;
    for (const pill of preventionPills) {
      elements.push(
        ...drawRulePill(leftX, yL, colW, leftPillH, pill, bilingual, instructionStyle, { scale: s })
      );
      yL += leftPillH + pillGap;
    }
    yL += sectionGap - pillGap;
    elements.push(
      ...drawSectionHeader(
        leftX,
        yL,
        colW,
        hdrH,
        ISO_COLORS.red,
        'ÎN CAZ DE INCENDIU',
        bilingual ? 'IN CASE OF FIRE' : null,
        s
      )
    );
    yL += hdrH + pillGap;
    for (const pill of fireActionPills) {
      elements.push(
        ...drawRulePill(leftX, yL, colW, leftPillH, pill, bilingual, instructionStyle, { scale: s })
      );
      yL += leftPillH + pillGap;
    }

    let yR = bodyTop;
    elements.push(
      ...drawSectionHeader(
        rightX,
        yR,
        colW,
        hdrH,
        ISO_COLORS.green,
        'EVACUARE DE URGENȚĂ',
        bilingual ? 'EMERGENCY EVACUATION' : null,
        s
      )
    );
    yR += hdrH + pillGap;
    for (const pill of evacuationPills) {
      elements.push(
        ...drawRulePill(rightX, yR, colW, rightPillH, pill, bilingual, instructionStyle, {
          scale: s,
        })
      );
      yR += rightPillH + pillGap;
    }
    yR += sectionGap - pillGap;
    elements.push(
      ...drawSectionHeader(
        rightX,
        yR,
        colW,
        hdrH,
        '#1e293b',
        'ÎN CAZ DE CUTREMUR',
        bilingual ? 'IN CASE OF EARTHQUAKE' : null,
        s
      )
    );
    yR += hdrH + pillGap;
    for (const pill of earthquakePills) {
      elements.push(
        ...drawRulePill(rightX, yR, colW, rightPillH, pill, bilingual, instructionStyle, {
          scale: s,
        })
      );
      yR += rightPillH + pillGap;
    }

    const blueHdrH = 7.2 * s;
    elements.push(
      ...drawSectionHeader(
        centerX,
        bodyTop,
        centerW,
        blueHdrH,
        '#1d6fb8',
        bilingual ? 'NUMĂR UNIC DE URGENȚĂ  /  EMERGENCY NUMBER' : 'NUMĂR UNIC DE URGENȚĂ',
        null,
        s
      )
    );

    const barY = bodyTop + blueHdrH + 1.6 * s;
    const barH = 21.5 * s;
    elements.push(
      {
        type: 'rect',
        x: centerX,
        y: barY,
        w: centerW,
        h: barH,
        rx: 1.8 * s,
        fill: '#f8fbfe',
        stroke: '#1d6fb8',
        strokeWidth: 0.45 * s,
      },
      placedIconGroup(RULE_ICONS.phoneBlue, centerX + 2.6 * s, barY + 3.6 * s, 14.2 * s),
      {
        type: 'text',
        x: centerX + 19.5 * s,
        y: barY + 16.6 * s,
        text: '112',
        fontSizeMm: 17 * s,
        fontWeight: 'bold',
        fill: ISO_COLORS.red,
      },
      {
        type: 'text',
        x: centerX + 54 * s,
        y: barY + 6.4 * s,
        text: 'Poliție',
        fontSizeMm: 3.3 * s,
        fontWeight: 'bold',
        fill: '#1e293b',
      },
      {
        type: 'text',
        x: centerX + 54 * s,
        y: barY + 11.6 * s,
        text: 'Ambulanță',
        fontSizeMm: 3.3 * s,
        fontWeight: 'bold',
        fill: '#1e293b',
      },
      {
        type: 'text',
        x: centerX + 54 * s,
        y: barY + 16.8 * s,
        text: 'Pompieri',
        fontSizeMm: 3.3 * s,
        fontWeight: 'bold',
        fill: '#1e293b',
      },
      {
        type: 'line',
        x1: centerX + 79 * s,
        y1: barY + 2.5 * s,
        x2: centerX + 79 * s,
        y2: barY + barH - 2.5 * s,
        stroke: '#cbd5e1',
        strokeWidth: 0.35 * s,
      }
    );

    const badgeMaxW = centerW - 83 * s;
    const companyText = truncateText(
      plan.meta.companyName || 'Denumire organizație / obiectiv',
      badgeMaxW,
      4.1 * s,
      true
    );
    const levelLabel = [plan.meta.levelTitle.trim(), activePin?.label.trim()]
      .filter(Boolean)
      .join(' · ');
    elements.push(
      {
        type: 'text',
        x: centerX + centerW - 3 * s,
        y: barY + 6.8 * s,
        text: companyText,
        fontSizeMm: 4.1 * s,
        fontWeight: 'bold',
        fill: '#111827',
        anchor: 'end',
      },
      {
        type: 'text',
        x: centerX + centerW - 3 * s,
        y: barY + 12.4 * s,
        text: truncateText(levelLabel || 'Plan de nivel', badgeMaxW, 3.4 * s, true),
        fontSizeMm: 3.4 * s,
        fontWeight: 'bold',
        fill: ISO_COLORS.green,
        anchor: 'end',
      },
      {
        type: 'text',
        x: centerX + centerW - 3 * s,
        y: barY + 17.5 * s,
        text: truncateText(workplaceLine, badgeMaxW, Math.max(2.5, 2.9 * s), false),
        fontSizeMm: Math.max(2.5, 2.9 * s),
        fill: '#374151',
        anchor: 'end',
      }
    );

    const hasMetaStrip = Boolean(approvalLine || colophonText);
    const legendLayout = computeLegendGridLayout(legend.length, centerW - 6 * s, 82 * s, {
      minCols: 3,
      maxCols: 4,
      bilingual,
      scale: s,
      baseRoSizeMm: 3.7,
      minRoSizeMm: 3.2,
      minEnSizeMm: Math.max(2.5, (legend.length <= 12 ? 3.5 : 2.6) * s),
      expandAfterCount: 12,
    });
    const legendHeaderH = 7.4 * s;
    const metaStripH = hasMetaStrip ? 6.4 * s : 2.0 * s;
    const legendH = legendHeaderH + Math.max(6 * s, legendLayout.contentH) + metaStripH;
    const mapY = barY + barH + 2.4 * s;
    const mapH = bodyBottom - mapY - legendH - 2.4 * s;
    const mapBox: PosterClipRect = { x: centerX, y: mapY, w: centerW, h: mapH };

    const mapCaption = [
      activePin ? `Orientare: ${rotationDeg}°` : null,
      plan.meta.assemblyPoint.trim()
        ? `${bilingual ? 'Punct de adunare / Assembly' : 'Punct de adunare'}: ${plan.meta.assemblyPoint.trim()}`
        : null,
    ]
      .filter(Boolean)
      .join('  •  ');

    elements.push(
      ...drawFramedSchematic(plan, mapBox, activePin, rotationDeg, mapCaption || null, {
        stroke: '#374151',
        strokeWidth: 0.6 * s,
        rx: 1.8 * s,
        captionStripH: 8.6 * s,
        captionFontSize: Math.max(2.5, 2.8 * s),
      })
    );

    const legY = mapY + mapH + 2.4 * s;
    elements.push(
      {
        type: 'rect',
        x: centerX,
        y: legY,
        w: centerW,
        h: legendH,
        rx: 1.8 * s,
        fill: '#ffffff',
        stroke: '#4b5563',
        strokeWidth: 0.45 * s,
      },
      {
        type: 'text',
        x: centerX + 3 * s,
        y: legY + 5.1 * s,
        text: bilingual ? 'LEGENDĂ  /  LEGEND' : 'LEGENDĂ — SEMNE CONVENȚIONALE',
        fontSizeMm: 3.2 * s,
        fontWeight: 'bold',
        fill: '#111827',
      },
      ...drawLegendGrid(
        legend,
        centerX + 3 * s,
        legY + legendHeaderH,
        centerW - 6 * s,
        legendLayout,
        bilingual,
        false
      )
    );

    if (hasMetaStrip) {
      const stripY = legY + legendH - 5.4 * s;
      elements.push({
        type: 'line',
        x1: centerX + 3 * s,
        y1: stripY,
        x2: centerX + centerW - 3 * s,
        y2: stripY,
        stroke: '#d1d5db',
        strokeWidth: 0.3 * s,
      });
      if (approvalLine) {
        elements.push({
          type: 'text',
          x: centerX + 3 * s,
          y: stripY + 3.8 * s,
          text: truncateText(
            approvalLine,
            colophonText ? centerW - 46 * s : centerW - 6 * s,
            Math.max(2.2, 2.55 * s),
            false
          ),
          fontSizeMm: Math.max(2.2, 2.55 * s),
          fill: '#374151',
        });
      }
      if (colophonText) {
        elements.push({
          type: 'text',
          x: centerX + centerW - 3 * s,
          y: stripY + 3.8 * s,
          text: colophonText,
          fontSizeMm: Math.max(2.2, 2.5 * s),
          fill: '#6b7280',
          anchor: 'end',
        });
      }
    }

    return elements;
  }

  const pad = 5;
  elements.push(
    {
      type: 'text',
      x: widthMm / 2,
      y: pad + 5.2,
      text: bilingual ? 'PLAN DE EVACUARE • EVACUATION PLAN' : 'PLAN DE EVACUARE ÎN CAZ DE URGENȚĂ',
      fontSizeMm: 5.8,
      fontWeight: 'bold',
      fill: '#111827',
      anchor: 'middle',
    },
    {
      type: 'line',
      x1: pad,
      y1: pad + 7.2,
      x2: widthMm - pad,
      y2: pad + 7.2,
      stroke: ISO_COLORS.red,
      strokeWidth: 0.8,
    }
  );

  const innerW = widthMm - pad * 2;
  const barY = pad + 8.8;
  const barH = 15.2;
  elements.push(
    {
      type: 'rect',
      x: pad,
      y: barY,
      w: innerW,
      h: barH,
      rx: 1.5,
      fill: '#f8fbfe',
      stroke: '#1d6fb8',
      strokeWidth: 0.45,
    },
    placedIconGroup(RULE_ICONS.phoneBlue, pad + 2, barY + 2.4, 10.4),
    {
      type: 'text',
      x: pad + 14.5,
      y: barY + 11.4,
      text: '112',
      fontSizeMm: 10.4,
      fontWeight: 'bold',
      fill: ISO_COLORS.red,
    },
    {
      type: 'text',
      x: pad + 34.5,
      y: barY + 5.8,
      text: 'Poliție · Ambulanță',
      fontSizeMm: 2.6,
      fontWeight: 'bold',
      fill: '#1e293b',
    },
    {
      type: 'text',
      x: pad + 34.5,
      y: barY + 10.2,
      text: 'Pompieri',
      fontSizeMm: 2.6,
      fontWeight: 'bold',
      fill: '#1e293b',
    },
    {
      type: 'text',
      x: pad + innerW - 2.5,
      y: barY + 4.9,
      text: truncateText(plan.meta.companyName || 'Denumire organizație', innerW - 76, 3.2, true),
      fontSizeMm: 3.2,
      fontWeight: 'bold',
      fill: '#111827',
      anchor: 'end',
    },
    {
      type: 'text',
      x: pad + innerW - 2.5,
      y: barY + 9.2,
      text: truncateText(
        [plan.meta.levelTitle.trim(), activePin?.label.trim()].filter(Boolean).join(' · '),
        innerW - 76,
        2.75,
        true
      ),
      fontSizeMm: 2.75,
      fontWeight: 'bold',
      fill: ISO_COLORS.green,
      anchor: 'end',
    },
    {
      type: 'text',
      x: pad + innerW - 2.5,
      y: barY + 13.1,
      text: truncateText(workplaceLine, innerW - 76, 2.5, false),
      fontSizeMm: 2.5,
      fill: '#374151',
      anchor: 'end',
    }
  );

  const footerH = approvalLine || colophonText ? 7.0 : 0;
  const compactFirePills: RulePillSpec[] = [
    smokingPolicyPill,
    preventionPills[1]!,
    fireActionPills[0]!,
    fireActionPills[1]!,
    fireActionPills[2]!,
  ];
  const compactEvacEqPills: RulePillSpec[] = showNoLift
    ? [
        evacuationPills[2]!,
        evacuationPills[3]!,
        noLiftPill,
        earthquakePills[0]!,
        earthquakePills[1]!,
      ]
    : [
        evacuationPills[1]!,
        evacuationPills[2]!,
        evacuationPills[3]!,
        earthquakePills[0]!,
        earthquakePills[1]!,
      ];

  const rulesHdrH = bilingual ? 8.8 : 6.4;
  const pGap = 1.2;
  const pillCountA4 = Math.max(compactFirePills.length, compactEvacEqPills.length);
  const rulesH = bilingual ? 96 : 78;
  const pH = (rulesH - rulesHdrH - pGap * pillCountA4) / pillCountA4;

  const legendLayout = computeLegendGridLayout(legend.length, innerW - 5, 52, {
    minCols: 3,
    maxCols: 4,
    bilingual,
    scale: 0.78,
    baseRoSizeMm: 3.4,
    minRoSizeMm: 2.7,
    minEnSizeMm: 2.5,
    expandAfterCount: 12,
  });
  const legH = 6.8 + Math.max(5.2, legendLayout.contentH) + 1.4;

  const mapY = barY + barH + 2.2;
  const mapH = Math.max(76, heightMm - pad - footerH - rulesH - legH - 4.4 - mapY);
  const mapBox: PosterClipRect = { x: pad, y: mapY, w: innerW, h: mapH };

  const a4Caption = activePin ? `Orientare: ${rotationDeg}°` : null;
  elements.push(
    ...drawFramedSchematic(plan, mapBox, activePin, rotationDeg, a4Caption, {
      stroke: '#374151',
      strokeWidth: 0.55,
      rx: 1.5,
      captionStripH: 7.5,
      captionFontSize: 2.5,
    })
  );

  const legY = mapY + mapH + 2.2;
  elements.push(
    {
      type: 'rect',
      x: pad,
      y: legY,
      w: innerW,
      h: legH,
      rx: 1.5,
      fill: '#ffffff',
      stroke: '#4b5563',
      strokeWidth: 0.4,
    },
    {
      type: 'text',
      x: pad + 2.5,
      y: legY + 4.4,
      text: bilingual ? 'LEGENDĂ / LEGEND' : 'LEGENDĂ',
      fontSizeMm: 2.8,
      fontWeight: 'bold',
      fill: '#111827',
    }
  );
  if (plan.meta.assemblyPoint.trim()) {
    elements.push({
      type: 'text',
      x: pad + innerW - 2.5,
      y: legY + 4.4,
      text: truncateText(
        `${bilingual ? 'Punct adunare / Assembly' : 'Punct de adunare'}: ${plan.meta.assemblyPoint.trim()}`,
        innerW - 44,
        2.5,
        true
      ),
      fontSizeMm: 2.5,
      fontWeight: 'bold',
      fill: ISO_COLORS.green,
      anchor: 'end',
    });
  }
  elements.push(
    ...drawLegendGrid(legend, pad + 2.5, legY + 6.4, innerW - 5, legendLayout, bilingual, false)
  );

  const rulesY = legY + legH + 2.2;
  const colGap = 3.2;
  const halfW = (innerW - colGap) / 2;

  elements.push(
    ...drawSectionHeader(
      pad,
      rulesY,
      halfW,
      rulesHdrH,
      ISO_COLORS.red,
      'PREVENIRE ȘI ÎN CAZ DE INCENDIU',
      bilingual ? 'FIRE PREVENTION & ACTION' : null,
      0.8
    ),
    ...drawSectionHeader(
      pad + halfW + colGap,
      rulesY,
      halfW,
      rulesHdrH,
      ISO_COLORS.green,
      'EVACUARE ȘI CUTREMUR',
      bilingual ? 'EVACUATION & EARTHQUAKE' : null,
      0.8
    )
  );

  compactFirePills.forEach((pill, i) => {
    elements.push(
      ...drawRulePill(
        pad,
        rulesY + rulesHdrH + pGap + i * (pH + pGap),
        halfW,
        pH,
        pill,
        bilingual,
        instructionStyle,
        { compact: true }
      )
    );
  });
  compactEvacEqPills.forEach((pill, i) => {
    elements.push(
      ...drawRulePill(
        pad + halfW + colGap,
        rulesY + rulesHdrH + pGap + i * (pH + pGap),
        halfW,
        pH,
        pill,
        bilingual,
        instructionStyle,
        { compact: true }
      )
    );
  });

  if (footerH > 0) {
    const fY = heightMm - pad - footerH + 1.4;
    elements.push({
      type: 'line',
      x1: pad,
      y1: fY,
      x2: widthMm - pad,
      y2: fY,
      stroke: '#d1d5db',
      strokeWidth: 0.3,
    });
    if (approvalLine) {
      elements.push({
        type: 'text',
        x: pad,
        y: fY + 4.1,
        text: truncateText(approvalLine, colophonText ? innerW - 42 : innerW, 2.4, false),
        fontSizeMm: 2.4,
        fill: '#374151',
      });
    }
    if (colophonText) {
      elements.push({
        type: 'text',
        x: widthMm - pad,
        y: fY + 4.1,
        text: colophonText,
        fontSizeMm: 2.35,
        fill: '#6b7280',
        anchor: 'end',
      });
    }
  }

  return elements;
}

function drawIsoInstructions(
  instructions: readonly { ro: string; en: string }[],
  x: number,
  y: number,
  w: number,
  h: number,
  bilingual: boolean,
  baseFontRo: number,
  minFontEn: number = 2.5,
  boldAlways: boolean = false
): PosterElement[] {
  const out: PosterElement[] = [];
  const candidates = [
    baseFontRo,
    baseFontRo * 0.9,
    baseFontRo * 0.82,
    Math.max(2.5, baseFontRo * 0.72),
  ];

  let chosenRo = candidates[candidates.length - 1]!;
  let chosenEn = Math.max(minFontEn, chosenRo * 0.85);
  let chosenLines: { ro: string[]; en: string[] }[] = [];

  for (const roSize of candidates) {
    const enSize = Math.max(minFontEn, roSize * 0.85);
    const roLineH = roSize * 1.2;
    const enLineH = enSize * 1.16;
    const itemGap = bilingual ? roSize * 0.36 : roSize * 0.48;
    let totalH = 0;
    const built = instructions.map((item, idx) => {
      const num = `${idx + 1}. `;
      const roWrapped = wrapTextLines(`${num}${item.ro}`, w, roSize, boldAlways || bilingual, 3);
      const enWrapped = bilingual ? wrapTextLines(item.en, w - 2.5, enSize, false, 2) : [];
      totalH += roWrapped.length * roLineH + enWrapped.length * enLineH + itemGap;
      return { ro: roWrapped, en: enWrapped };
    });
    chosenRo = roSize;
    chosenEn = enSize;
    chosenLines = built;
    if (totalH <= h) break;
  }

  const roLineH = chosenRo * 1.2;
  const enLineH = chosenEn * 1.16;
  const itemGap = bilingual ? chosenRo * 0.36 : chosenRo * 0.48;
  let ty = y + chosenRo * 0.88;
  const maxY = y + h;

  for (const item of chosenLines) {
    for (const wl of item.ro) {
      if (ty > maxY) break;
      out.push({
        type: 'text',
        x,
        y: ty,
        text: wl,
        fontSizeMm: chosenRo,
        fontWeight: boldAlways || bilingual ? 'bold' : 'normal',
        fill: '#111827',
      });
      ty += roLineH;
    }
    for (const wl of item.en) {
      if (ty > maxY) break;
      out.push({
        type: 'text',
        x: x + 2.5,
        y: ty,
        text: wl,
        fontSizeMm: chosenEn,
        fontWeight: 'normal',
        fill: '#374151',
      });
      ty += enLineH;
    }
    ty += itemGap;
  }

  return out;
}

function buildIso23601Elements(
  plan: EvacuationPlanScene,
  widthMm: number,
  heightMm: number,
  activePin: EvacuationPostingPoint | null,
  rotationDeg: number,
  colophonText: string | null
): PosterElement[] {
  const elements: PosterElement[] = [
    { type: 'rect', x: 0, y: 0, w: widthMm, h: heightMm, fill: '#ffffff' },
  ];
  const isLandscape = plan.meta.paperFormat === 'A3' || plan.meta.paperFormat === 'A4_landscape';
  const s = isLandscape ? widthMm / 420 : 1;
  const pad = isLandscape ? 8 * s : 7;
  const innerW = widthMm - pad * 2;
  const bilingual = plan.meta.bilingual;
  const isConcise = (plan.meta.instructionStyle ?? 'detailed') === 'concise';
  const legend = computeAutoLegend(plan);
  const showNoLift = isLiftProhibitionActive(plan);
  const approvalLine = buildApprovalLine(plan);
  const workplaceLine = buildWorkplaceLine(plan);

  const hdrH = isLandscape ? 20 * s : 18;
  elements.push(
    {
      type: 'rect',
      x: pad,
      y: pad,
      w: innerW,
      h: hdrH,
      rx: 2 * s,
      fill: ISO_COLORS.green,
    },
    {
      type: 'text',
      x: pad + 6 * s,
      y: pad + (bilingual ? 8.8 : 12.6) * s,
      text: 'PLAN DE EVACUARE ÎN CAZ DE INCENDIU',
      fontSizeMm: isLandscape ? 7.4 * s : 5.0,
      fontWeight: 'bold',
      fill: '#ffffff',
    }
  );
  if (bilingual) {
    elements.push({
      type: 'text',
      x: pad + 6 * s,
      y: pad + 15.2 * s,
      text: 'FIRE EVACUATION PLAN',
      fontSizeMm: isLandscape ? Math.max(2.6, 4.2 * s) : 3.3,
      fill: '#dcfce7',
    });
  }

  const subMaxW = isLandscape ? 140 * s : 72;
  elements.push(
    {
      type: 'text',
      x: pad + innerW - 6 * s,
      y: pad + 7.8 * s,
      text: truncateText(plan.meta.companyName || '', subMaxW, isLandscape ? 4.0 * s : 3.1, true),
      fontSizeMm: isLandscape ? 4.0 * s : 3.1,
      fontWeight: 'bold',
      fill: '#ffffff',
      anchor: 'end',
    },
    {
      type: 'text',
      x: pad + innerW - 6 * s,
      y: pad + 14.0 * s,
      text: truncateText(
        [plan.meta.levelTitle.trim(), workplaceLine].filter(Boolean).join(' · '),
        subMaxW,
        isLandscape ? Math.max(2.5, 3.1 * s) : 2.5,
        false
      ),
      fontSizeMm: isLandscape ? Math.max(2.5, 3.1 * s) : 2.5,
      fill: '#ecfdf5',
      anchor: 'end',
    }
  );

  const footerH = 12 * s;
  const bodyTop = pad + hdrH + 4 * s;
  const bodyBottom = heightMm - pad - footerH - 3 * s;
  const bodyH = bodyBottom - bodyTop;

  const assemblyRo = plan.meta.assemblyPoint.trim() || 'zona exterioară desemnată';
  const assemblyEn = plan.meta.assemblyPoint.trim() || 'designated outdoor assembly point';
  const instructions: { ro: string; en: string }[] = isConcise
    ? [
        { ro: 'Alertați personalul', en: 'Alert staff' },
        { ro: 'Sunați la 112', en: 'Call 112' },
        { ro: 'Urmați traseele verzi', en: 'Follow green routes' },
        ...(showNoLift
          ? [{ ro: 'Nu folosiți liftul', en: 'Do not use lift' }]
          : [{ ro: 'Nu vă întoarceți după bunuri', en: 'Do not go back' }]),
        { ro: 'În fum, stați aplecat', en: 'Stay low in smoke' },
        { ro: `La punctul de adunare: ${assemblyRo}`, en: `Assembly point: ${assemblyEn}` },
      ]
    : [
        {
          ro: 'Păstrați-vă calmul și alertați imediat persoanele din jur.',
          en: 'Stay calm and alert people nearby immediately.',
        },
        {
          ro: 'Acționați butonul manual de alarmare și sunați la 112.',
          en: 'Activate the manual call point and call 112.',
        },
        {
          ro: 'Părăsiți clădirea pe traseele marcate cu verde spre cea mai apropiată ieșire.',
          en: 'Leave the building via the green routes to the nearest exit.',
        },
        ...(showNoLift
          ? [
              {
                ro: 'Nu folosiți liftul și nu vă întoarceți după bunuri personale.',
                en: 'Do not use the lift and do not return for personal belongings.',
              },
            ]
          : [
              {
                ro: 'Nu vă întoarceți în clădire după bunuri personale.',
                en: 'Do not return to the building for personal belongings.',
              },
            ]),
        {
          ro: 'În caz de fum dens, deplasați-vă aplecat, aproape de pardoseală.',
          en: 'In dense smoke, stay low near the floor.',
        },
        {
          ro: `Mergeți la punctul de adunare: ${assemblyRo}.`,
          en: `Proceed to the assembly point: ${assemblyEn}.`,
        },
      ];

  if (isLandscape) {
    const sideW = 112 * s;
    const gap = 5 * s;
    const mapBox: PosterClipRect = {
      x: pad,
      y: bodyTop,
      w: innerW - sideW - gap,
      h: bodyH,
    };
    const sideX = mapBox.x + mapBox.w + gap;

    const mapCaption = activePin ? `Afișaj: ${activePin.label} · Orientare ${rotationDeg}°` : null;
    elements.push(
      ...drawFramedSchematic(plan, mapBox, activePin, rotationDeg, mapCaption, {
        stroke: '#1f2937',
        strokeWidth: 0.7 * s,
        rx: 1.5 * s,
        captionStripH: 9 * s,
        captionFontSize: Math.max(2.5, 2.85 * s),
      })
    );

    const noLiftH = showNoLift ? 18 * s : 0;
    const legendLayout = computeLegendGridLayout(legend.length, sideW - 5 * s, 114 * s, {
      minCols: legend.length <= 16 ? 1 : 2,
      maxCols: 2,
      bilingual,
      scale: s,
      baseRoSizeMm: 3.5,
      minRoSizeMm: 2.8,
      minEnSizeMm: Math.max(2.1, 2.5 * s),
      expandAfterCount: 16,
    });
    const legendBlockH = Math.min(
      bodyH * 0.48,
      Math.max(36 * s, 10 * s + legendLayout.contentH + 2 * s)
    );
    const instrY = bodyTop + legendBlockH + 4 * s;
    const instrH = bodyBottom - instrY - (showNoLift ? noLiftH + 4 * s : 0);

    elements.push(
      {
        type: 'rect',
        x: sideX,
        y: bodyTop,
        w: sideW,
        h: legendBlockH,
        rx: 1.5 * s,
        fill: '#ffffff',
        stroke: '#cbd5e1',
        strokeWidth: 0.45 * s,
      },
      ...drawSectionHeader(
        sideX,
        bodyTop,
        sideW,
        8 * s,
        ISO_COLORS.green,
        bilingual ? 'LEGENDĂ / LEGEND' : 'LEGENDĂ',
        null,
        s
      ),
      ...drawLegendGrid(
        legend,
        sideX + 2.5 * s,
        bodyTop + 9.5 * s,
        sideW - 5 * s,
        legendLayout,
        bilingual,
        false
      )
    );

    elements.push(
      {
        type: 'rect',
        x: sideX,
        y: instrY,
        w: sideW,
        h: instrH,
        rx: 1.5 * s,
        fill: '#ffffff',
        stroke: '#cbd5e1',
        strokeWidth: 0.45 * s,
      },
      ...drawSectionHeader(
        sideX,
        instrY,
        sideW,
        8 * s,
        '#1f2937',
        bilingual ? 'ÎN CAZ DE INCENDIU / IN CASE OF FIRE' : 'ÎN CAZ DE INCENDIU',
        null,
        s
      ),
      ...drawIsoInstructions(
        instructions,
        sideX + 3.5 * s,
        instrY + 10.2 * s,
        sideW - 7 * s,
        instrH - 12.2 * s,
        bilingual,
        (isConcise ? (bilingual ? 4.4 : 5.4) : 3.9) * s,
        Math.max(2.5, 3.5 * s),
        isConcise
      )
    );

    if (showNoLift) {
      const nlY = bodyBottom - noLiftH;
      elements.push(
        {
          type: 'rect',
          x: sideX,
          y: nlY,
          w: sideW,
          h: noLiftH,
          rx: 1.5 * s,
          fill: '#fef2f2',
          stroke: ISO_COLORS.red,
          strokeWidth: 0.7 * s,
        },
        placedIconGroup(SYMBOL_BY_KIND.no_lift.svgPrimitives, sideX + 3 * s, nlY + 3 * s, 12 * s),
        {
          type: 'text',
          x: sideX + 17.5 * s,
          y: nlY + 8 * s,
          text: 'Nu folosiți liftul în caz de incendiu!',
          fontSizeMm: 3.2 * s,
          fontWeight: 'bold',
          fill: '#991b1b',
        },
        {
          type: 'text',
          x: sideX + 17.5 * s,
          y: nlY + 13.2 * s,
          text: bilingual
            ? 'Utilizați scările. / Do not use lift — use stairs.'
            : 'Utilizați scările de evacuare.',
          fontSizeMm: Math.max(2.5, 2.75 * s),
          fill: '#991b1b',
        }
      );
    }
  } else {
    const halfW = (innerW - 4) / 2;
    const legendLayout = computeLegendGridLayout(legend.length, halfW - 4, 92, {
      minCols: legend.length <= 14 ? 1 : 2,
      maxCols: 2,
      bilingual,
      scale: 0.78,
      baseRoSizeMm: 3.1,
      minRoSizeMm: 2.4,
      minEnSizeMm: 2.0,
      expandAfterCount: 14,
    });
    const panelsH = Math.min(110, Math.max(bilingual ? 90 : 76, 9.5 + legendLayout.contentH + 2));
    const noLiftH = showNoLift ? 14 : 0;
    const bottomH = panelsH + (showNoLift ? noLiftH + 3 : 0);
    const mapBox: PosterClipRect = {
      x: pad,
      y: bodyTop,
      w: innerW,
      h: bodyH - bottomH - 4,
    };

    const a4Caption = activePin ? `Afișaj: ${activePin.label} · Orientare ${rotationDeg}°` : null;
    elements.push(
      ...drawFramedSchematic(plan, mapBox, activePin, rotationDeg, a4Caption, {
        stroke: '#1f2937',
        strokeWidth: 0.7,
        rx: 1.5,
        captionStripH: 8,
        captionFontSize: 2.5,
      })
    );

    const panelsY = mapBox.y + mapBox.h + 4;
    elements.push(
      {
        type: 'rect',
        x: pad,
        y: panelsY,
        w: halfW,
        h: panelsH,
        rx: 1.5,
        fill: '#ffffff',
        stroke: '#cbd5e1',
        strokeWidth: 0.45,
      },
      ...drawSectionHeader(
        pad,
        panelsY,
        halfW,
        7,
        ISO_COLORS.green,
        bilingual ? 'LEGENDĂ / LEGEND' : 'LEGENDĂ',
        null,
        0.8
      ),
      ...drawLegendGrid(legend, pad + 2, panelsY + 8.5, halfW - 4, legendLayout, bilingual, false),
      {
        type: 'rect',
        x: pad + halfW + 4,
        y: panelsY,
        w: halfW,
        h: panelsH,
        rx: 1.5,
        fill: '#ffffff',
        stroke: '#cbd5e1',
        strokeWidth: 0.45,
      },
      ...drawSectionHeader(
        pad + halfW + 4,
        panelsY,
        halfW,
        7,
        '#1f2937',
        bilingual ? 'ÎN CAZ DE INCENDIU / IN CASE OF FIRE' : 'ÎN CAZ DE INCENDIU',
        null,
        0.8
      ),
      ...drawIsoInstructions(
        instructions,
        pad + halfW + 7,
        panelsY + 9.2,
        halfW - 6,
        panelsH - 11.2,
        bilingual,
        isConcise ? (bilingual ? 3.5 : 4.2) : 2.95,
        2.5,
        isConcise
      )
    );

    if (showNoLift) {
      const nlY = bodyBottom - noLiftH;
      elements.push(
        {
          type: 'rect',
          x: pad,
          y: nlY,
          w: innerW,
          h: noLiftH,
          rx: 1.5,
          fill: '#fef2f2',
          stroke: ISO_COLORS.red,
          strokeWidth: 0.65,
        },
        placedIconGroup(SYMBOL_BY_KIND.no_lift.svgPrimitives, pad + 3, nlY + 2, 10),
        {
          type: 'text',
          x: pad + 15.5,
          y: nlY + 8.3,
          text: bilingual
            ? 'Nu folosiți liftul în caz de incendiu! / Do not use lift in case of fire!'
            : 'Nu folosiți liftul în caz de incendiu! Utilizați scările.',
          fontSizeMm: 2.9,
          fontWeight: 'bold',
          fill: '#991b1b',
        }
      );
    }
  }

  const fY = heightMm - pad - footerH;
  elements.push(
    {
      type: 'line',
      x1: pad,
      y1: fY,
      x2: pad + innerW,
      y2: fY,
      stroke: '#cbd5e1',
      strokeWidth: 0.45 * s,
    },
    {
      type: 'rect',
      x: pad,
      y: fY + 2.5 * s,
      w: 36 * s,
      h: 7.5 * s,
      rx: 1.2 * s,
      fill: ISO_COLORS.red,
    },
    {
      type: 'text',
      x: pad + 18 * s,
      y: fY + 7.5 * s,
      text: 'URGENȚE: 112',
      fontSizeMm: 3.3 * s,
      fontWeight: 'bold',
      fill: '#ffffff',
      anchor: 'middle',
    }
  );
  if (approvalLine) {
    elements.push({
      type: 'text',
      x: pad + 41 * s,
      y: fY + 7.4 * s,
      text: truncateText(
        approvalLine,
        innerW - (colophonText ? 90 : 44) * s,
        Math.max(2.3, 2.8 * s),
        false
      ),
      fontSizeMm: Math.max(2.3, 2.8 * s),
      fill: '#374151',
    });
  }
  if (colophonText) {
    elements.push({
      type: 'text',
      x: pad + innerW,
      y: fY + 7.4 * s,
      text: colophonText,
      fontSizeMm: Math.max(2.3, 2.6 * s),
      fill: '#6b7280',
      anchor: 'end',
    });
  }

  return elements;
}

function buildPvcInsertElements(
  plan: EvacuationPlanScene,
  widthMm: number,
  heightMm: number,
  activePin: EvacuationPostingPoint | null,
  rotationDeg: number,
  colophonText: string | null
): PosterElement[] {
  const elements: PosterElement[] = [
    { type: 'rect', x: 0, y: 0, w: widthMm, h: heightMm, fill: '#ffffff' },
  ];
  const pad = 7;
  const innerW = widthMm - pad * 2;
  const bilingual = plan.meta.bilingual;
  const approvalLine = buildApprovalLine(plan);
  const workplaceLine = buildWorkplaceLine(plan);

  const headerH = 16;
  elements.push(
    {
      type: 'rect',
      x: pad,
      y: pad,
      w: innerW,
      h: headerH,
      rx: 1.5,
      fill: '#f8fafc',
      stroke: '#cbd5e1',
      strokeWidth: 0.45,
    },
    {
      type: 'text',
      x: pad + 4,
      y: pad + 6.8,
      text: truncateText(
        [plan.meta.levelTitle.trim() || 'SCHIȚĂ DE EVACUARE', activePin?.label.trim()]
          .filter(Boolean)
          .join(' — '),
        innerW * 0.62,
        4.4,
        true
      ),
      fontSizeMm: 4.4,
      fontWeight: 'bold',
      fill: '#111827',
    },
    {
      type: 'text',
      x: pad + 4,
      y: pad + 12.6,
      text: truncateText(
        [plan.meta.companyName.trim(), workplaceLine].filter(Boolean).join(' · '),
        innerW * 0.62,
        2.9,
        false
      ),
      fontSizeMm: 2.9,
      fill: '#475569',
    },
    {
      type: 'text',
      x: pad + innerW - 4,
      y: pad + 6.8,
      text: bilingual ? 'PUNCT DE ADUNARE / ASSEMBLY POINT:' : 'PUNCT DE ADUNARE:',
      fontSizeMm: 2.4,
      fontWeight: 'bold',
      fill: ISO_COLORS.green,
      anchor: 'end',
    },
    {
      type: 'text',
      x: pad + innerW - 4,
      y: pad + 12.2,
      text: truncateText(plan.meta.assemblyPoint.trim() || '—', innerW * 0.34, 3.0, true),
      fontSizeMm: 3.0,
      fontWeight: 'bold',
      fill: '#111827',
      anchor: 'end',
    }
  );

  const hasFooter = Boolean(approvalLine || colophonText);
  const footerH = hasFooter ? 7 : 0;

  const mapY = pad + headerH + 3;
  const mapH = heightMm - pad - footerH - (hasFooter ? 2 : 0) - mapY;
  const mapBox: PosterClipRect = { x: pad, y: mapY, w: innerW, h: mapH };

  const captionText = activePin ? `Afișaj: ${activePin.label} · Orientare ${rotationDeg}°` : null;
  elements.push(
    ...drawFramedSchematic(plan, mapBox, activePin, rotationDeg, captionText, {
      stroke: '#1f2937',
      strokeWidth: 0.65,
      rx: 1.5,
      captionStripH: 8,
      captionFontSize: 2.5,
    })
  );

  if (hasFooter) {
    const fY = heightMm - pad - footerH + 1.5;
    elements.push({
      type: 'line',
      x1: pad,
      y1: fY,
      x2: pad + innerW,
      y2: fY,
      stroke: '#e2e8f0',
      strokeWidth: 0.3,
    });
    if (approvalLine) {
      elements.push({
        type: 'text',
        x: pad,
        y: fY + 4.0,
        text: truncateText(approvalLine, colophonText ? innerW - 46 : innerW, 2.45, false),
        fontSizeMm: 2.45,
        fill: '#475569',
      });
    }
    if (colophonText) {
      elements.push({
        type: 'text',
        x: pad + innerW,
        y: fY + 4.0,
        text: colophonText,
        fontSizeMm: 2.4,
        fill: '#6b7280',
        anchor: 'end',
      });
    }
  }

  return elements;
}

export function buildPosterPages(
  plan: EvacuationPlanScene,
  options: BuildPosterOptions = {}
): PosterPageDoc[] {
  const { widthMm, heightMm } = PAPER_DIMENSIONS_MM[plan.meta.paperFormat];
  const colophonText = options.colophonText ?? null;

  let targetPins: (EvacuationPostingPoint | null)[];
  if (options.postingPointId) {
    const found = plan.postingPoints.find((p) => p.id === options.postingPointId) ?? null;
    targetPins = [found];
  } else if (plan.postingPoints.length > 0) {
    const cap =
      options.maxPostingPoints != null && options.maxPostingPoints > 0
        ? options.maxPostingPoints
        : plan.postingPoints.length;
    targetPins = plan.postingPoints.slice(0, cap);
  } else {
    targetPins = [null];
  }

  return targetPins.map((pin) => {
    const rotationDeg = pin ? posterRotationForFacing(pin.facing) : 0;
    let elements: PosterElement[];
    switch (plan.meta.layout) {
      case 'iso_23601':
        elements = buildIso23601Elements(plan, widthMm, heightMm, pin, rotationDeg, colophonText);
        break;
      case 'pvc_insert':
        elements = buildPvcInsertElements(plan, widthMm, heightMm, pin, rotationDeg, colophonText);
        break;
      case 'romanian_3col':
      default:
        elements = buildRomanian3ColElements(
          plan,
          widthMm,
          heightMm,
          pin,
          rotationDeg,
          colophonText
        );
        break;
    }

    return {
      widthMm,
      heightMm,
      paperFormat: plan.meta.paperFormat,
      postingPointId: pin?.id ?? null,
      postingPointLabel: pin?.label ?? null,
      rotationDeg,
      elements,
    };
  });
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
        parts.push(
          `<line x1="${el.x1}" y1="${el.y1}" x2="${el.x2}" y2="${el.y2}" stroke="${el.stroke}" stroke-width="${el.strokeWidth}"${cap}${dash}/>`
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
        parts.push(`<polygon points="${pts}" fill="${fill}"${fillOp}${stroke}${sw}${join}/>`);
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
