import { computeAutoLegend, isLiftProhibitionActive, type LegendEntry } from './checks';
import {
  clamp,
  computeSceneBounds,
  counterRotationForPoster,
  posterRotationForFacing,
  rotatePointAround,
} from './geometry';
import type {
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
  titleEn: string | null
): PosterElement[] {
  const out: PosterElement[] = [{ type: 'rect', x, y, w, h, rx: 1.5, fill: bg }];
  if (titleEn) {
    const roSize = Math.min(3.1, h * 0.36);
    const enSize = Math.min(2.45, h * 0.28);
    out.push(
      {
        type: 'text',
        x: x + w / 2,
        y: y + h * 0.44,
        text: truncateText(titleRo, w - 3, roSize, true),
        fontSizeMm: roSize,
        fontWeight: 'bold',
        fill: '#ffffff',
        anchor: 'middle',
      },
      {
        type: 'text',
        x: x + w / 2,
        y: y + h * 0.84,
        text: truncateText(titleEn, w - 3, enSize, false),
        fontSizeMm: enSize,
        fontWeight: 'normal',
        fill: '#f1f5f9',
        anchor: 'middle',
      }
    );
  } else {
    const roSize = Math.min(3.25, h * 0.46);
    out.push({
      type: 'text',
      x: x + w / 2,
      y: y + h * 0.5 + roSize * 0.35,
      text: truncateText(titleRo, w - 3, roSize, true),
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
  bilingual: boolean
): PosterElement[] {
  const compact = h < 15;
  const iconPad = compact ? 1.4 : 1.8;
  const iconSize = clamp(h - (compact ? 2.0 : 2.6), 5.5, compact ? 8.2 : 10.2);
  const iconX = x + iconPad;
  const iconY = y + (h - iconSize) / 2;
  const textX = iconX + iconSize + (compact ? 1.8 : 2.2);
  const maxTextW = Math.max(10, w - (textX - x) - iconPad);

  const out: PosterElement[] = [
    {
      type: 'rect',
      x,
      y,
      w,
      h,
      rx: compact ? 1.4 : 1.8,
      fill: '#ffffff',
      stroke: '#9ca3af',
      strokeWidth: 0.35,
    },
    placedIconGroup(pill.icon, iconX, iconY, iconSize),
  ];

  const roSize = compact ? (bilingual ? 2.05 : 2.35) : bilingual ? 2.45 : 2.85;
  const enSize = compact ? 1.75 : 2.15;
  const roLines = wrapTextLines(pill.ro, maxTextW, roSize, true, 2);
  const enLines = bilingual ? wrapTextLines(pill.en, maxTextW, enSize, false, compact ? 1 : 2) : [];

  const roLineH = roSize * 1.18;
  const enLineH = enSize * 1.16;
  const gapBetween = enLines.length > 0 ? (compact ? 0.35 : 0.6) : 0;
  const totalH =
    roLines.length * roLineH + gapBetween + (enLines.length > 0 ? enLines.length * enLineH : 0);
  let curY = y + (h - totalH) / 2 + roSize * 0.85;

  for (const line of roLines) {
    out.push({
      type: 'text',
      x: textX,
      y: curY,
      text: line,
      fontSizeMm: roSize,
      fontWeight: 'bold',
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
        fill: '#4b5563',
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
    idealRowH?: number;
    minComfortableRowH?: number;
  }
): LegendGridLayout {
  if (count === 0) {
    return {
      cols: options.minCols,
      rows: 0,
      rowH: 0,
      contentH: 0,
      iconSize: 0,
      stackedBilingual: false,
      fontSizeRo: 2.4,
      fontSizeEn: 1.9,
    };
  }

  const idealRowH = options.idealRowH ?? (options.bilingual ? 6.6 : 5.8);
  const minComfortableRowH = options.minComfortableRowH ?? (options.bilingual ? 5.0 : 4.4);
  const maxFittingCols = Math.max(
    options.minCols,
    Math.min(options.maxCols, Math.floor(innerW / 26))
  );

  let cols = options.minCols;
  while (cols < maxFittingCols && Math.ceil(count / cols) * minComfortableRowH > maxInnerH) {
    cols += 1;
  }

  const rows = Math.ceil(count / cols);
  const rowH = Math.min(idealRowH, maxInnerH / rows);
  const contentH = rows * rowH;
  const stackedBilingual = options.bilingual && rowH >= 4.4;
  const iconSize = clamp(rowH * 0.78, 2.5, 5.2);
  const fontSizeRo = stackedBilingual
    ? clamp(rowH * 0.34, 1.5, 2.35)
    : clamp(rowH * 0.44, 1.5, 2.65);
  const fontSizeEn = clamp(rowH * 0.28, 1.3, 1.95);

  return {
    cols,
    rows,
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
  const iconGap = Math.max(1.0, layout.iconSize * 0.25);

  entries.forEach((entry, idx) => {
    const col = idx % layout.cols;
    const row = Math.floor(idx / layout.cols);
    const cx = x + col * cellW;
    const cy = y + row * layout.rowH;
    const iconY = cy + (layout.rowH - layout.iconSize) / 2;
    const textX = cx + layout.iconSize + iconGap;
    const maxTextW = Math.max(8, cellW - layout.iconSize - iconGap - 1.2);

    out.push(placedIconGroup(entry.primitives, cx, iconY, layout.iconSize));

    if (layout.stackedBilingual) {
      out.push(
        {
          type: 'text',
          x: textX,
          y: cy + layout.rowH * 0.44,
          text: truncateText(entry.labelRo, maxTextW, layout.fontSizeRo, boldRo),
          fontSizeMm: layout.fontSizeRo,
          fontWeight: boldRo ? 'bold' : 'normal',
          fill: '#1f2937',
        },
        {
          type: 'text',
          x: textX,
          y: cy + layout.rowH * 0.82,
          text: truncateText(entry.labelEn, maxTextW, layout.fontSizeEn, false),
          fontSizeMm: layout.fontSizeEn,
          fontWeight: 'normal',
          fill: '#4b5563',
        }
      );
    } else {
      const label = bilingual ? `${entry.labelRo} / ${entry.labelEn}` : entry.labelRo;
      out.push({
        type: 'text',
        x: textX,
        y: cy + layout.rowH * 0.5 + layout.fontSizeRo * 0.34,
        text: truncateText(label, maxTextW, layout.fontSizeRo, boldRo),
        fontSizeMm: layout.fontSizeRo,
        fontWeight: boldRo ? 'bold' : 'normal',
        fill: '#1f2937',
      });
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
  const showNoLift = isLiftProhibitionActive(plan);
  const legend = computeAutoLegend(plan);
  const approvalLine = buildApprovalLine(plan);
  const workplaceLine = buildWorkplaceLine(plan);

  const smokingPolicyPill: RulePillSpec =
    plan.meta.smokingRule === 'forbidden_everywhere'
      ? {
          icon: RULE_ICONS.noSmoke,
          ro: 'FUMATUL ESTE INTERZIS ÎN TOATE SPAȚIILE UNITĂȚII',
          en: 'SMOKING IS FORBIDDEN EVERYWHERE ON PREMISES',
        }
      : {
          icon: RULE_ICONS.smokeAllowed,
          ro: 'FUMAȚI NUMAI ÎN LOCURILE SPECIAL AMENAJATE',
          en: 'SMOKE ONLY IN DESIGNATED AREAS',
        };

  const preventionPills: RulePillSpec[] = [
    {
      icon: RULE_ICONS.noSmoke,
      ro: 'NU FUMAȚI ÎN SPAȚIILE UNDE ESTE INTERZIS',
      en: 'NO SMOKING IN FORBIDDEN AREAS',
    },
    {
      icon: RULE_ICONS.noFire,
      ro: 'NU UTILIZAȚI FOCUL DESCHIS ÎN LOCURI CU PERICOL',
      en: 'NO OPEN FLAME IN FLAMMABLE AREAS',
    },
    {
      icon: RULE_ICONS.noFaultElec,
      ro: 'NU FOLOSIȚI APARATE ELECTRICE CU DEFECȚIUNI',
      en: 'DO NOT USE DEFECTIVE ELECTRICAL EQUIPMENT',
    },
    smokingPolicyPill,
    {
      icon: RULE_ICONS.noBlockFire,
      ro: 'NU BLOCAȚI ACCESUL LA MIJLOACELE DE APĂRARE',
      en: 'DO NOT BLOCK FIRE-FIGHTING EQUIPMENT',
    },
  ];

  const fireActionPills: RulePillSpec[] = [
    {
      icon: RULE_ICONS.alertRed,
      ro: 'PĂSTRAȚI-VĂ CALMUL, ALERTAȚI PERSONALUL',
      en: 'STAY CALM, ALERT PERSONNEL',
    },
    {
      icon: RULE_ICONS.phoneRed,
      ro: 'ANUNȚAȚI INCENDIUL LA NUMĂRUL UNIC 112',
      en: 'CALL EMERGENCY NUMBER 112',
    },
    {
      icon: RULE_ICONS.useExt,
      ro: 'FOLOSIȚI MIJLOACELE DE STINGERE DIN DOTARE',
      en: 'USE AVAILABLE FIRE EXTINGUISHERS',
    },
    {
      icon: RULE_ICONS.crawlSmoke,
      ro: 'ÎN FUM ȘI CĂLDURĂ RESPIRAȚI APROAPE DE SOL',
      en: 'STAY LOW IN SMOKE AND HEAT',
    },
    {
      icon: RULE_ICONS.shutOff,
      ro: 'ÎNTRERUPEȚI ENERGIA ELECTRICĂ ȘI GAZELE',
      en: 'SWITCH OFF POWER AND GAS',
    },
  ];

  const noLiftPill: RulePillSpec = {
    icon: RULE_ICONS.noLift,
    ro: 'ÎN CAZ DE URGENȚĂ NU UTILIZAȚI LIFTUL',
    en: 'DO NOT USE THE ELEVATOR',
  };

  const evacuationPills: RulePillSpec[] = [
    {
      icon: RULE_ICONS.alertGreen,
      ro: 'ÎN CAZ DE URGENȚĂ ALERTAȚI PERSONALUL',
      en: 'ALERT RESPONSIBLE PERSONNEL',
    },
    {
      icon: RULE_ICONS.followGreen,
      ro: 'URMĂRIȚI INDICATOARELE ȘI RESPONSABILUL',
      en: 'FOLLOW SIGNS AND WARDEN',
    },
    {
      icon: RULE_ICONS.exitGreen,
      ro: 'FOLOSIȚI TRASEELE VERZI DE EVACUARE',
      en: 'FOLLOW GREEN EVACUATION ROUTES',
    },
    {
      icon: RULE_ICONS.assemblyGreen,
      ro: 'ÎNDREPTAȚI-VĂ SPRE LOCUL DE ADUNARE',
      en: 'GO TO THE ASSEMBLY POINT',
    },
    ...(showNoLift ? [noLiftPill] : []),
  ];

  const earthquakePills: RulePillSpec[] = [
    {
      icon: RULE_ICONS.noStairsEq,
      ro: 'ÎN TIMPUL CUTREMURULUI NU FUGIȚI PE SCĂRI',
      en: 'DO NOT RUN ON STAIRS',
    },
    {
      icon: RULE_ICONS.protectHead,
      ro: 'PĂSTRAȚI-VĂ CALMUL, PROTEJAȚI-VĂ CAPUL',
      en: 'STAY CALM, PROTECT YOUR HEAD',
    },
    {
      icon: RULE_ICONS.doorFrame,
      ro: 'ADĂPOSTIȚI-VĂ SUB GRINZI SAU CADRUL UȘILOR',
      en: 'TAKE COVER UNDER BEAMS OR DOORWAYS',
    },
    {
      icon: RULE_ICONS.exitAfterEq,
      ro: 'PĂRĂSIȚI CLĂDIREA DUPĂ ÎNCETAREA SEISMULUI',
      en: 'EXIT ONLY AFTER SHAKING STOPS',
    },
    {
      icon: RULE_ICONS.noNearBldg,
      ro: 'NU CIRCULAȚI PE LÂNGĂ CLĂDIRI AVARIATE',
      en: 'STAY AWAY FROM DAMAGED BUILDINGS',
    },
  ];

  const titleText = bilingual
    ? 'PLAN DE EVACUARE ÎN CAZ DE URGENȚĂ  •  EMERGENCY EVACUATION PLAN'
    : 'PLAN DE EVACUARE ÎN CAZ DE URGENȚĂ';

  if (plan.meta.paperFormat === 'A3') {
    const pad = 6;
    elements.push(
      {
        type: 'text',
        x: widthMm / 2,
        y: pad + 5.8,
        text: titleText,
        fontSizeMm: 6.4,
        fontWeight: 'bold',
        fill: '#111827',
        anchor: 'middle',
      },
      {
        type: 'line',
        x1: pad,
        y1: pad + 8.5,
        x2: widthMm - pad,
        y2: pad + 8.5,
        stroke: ISO_COLORS.red,
        strokeWidth: 0.9,
      }
    );

    const bodyTop = pad + 11;
    const bodyBottom = heightMm - pad;
    const bodyH = bodyBottom - bodyTop;
    const colW = 82;
    const gap = 4.5;
    const leftX = pad;
    const centerX = leftX + colW + gap;
    const centerW = widthMm - pad * 2 - colW * 2 - gap * 2;
    const rightX = centerX + centerW + gap;

    const hdrH = bilingual ? 9.5 : 7.5;
    const sectionGap = 3;
    const pillGap = 1.8;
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
        bilingual ? 'FIRE PREVENTION' : null
      )
    );
    yL += hdrH + pillGap;
    for (const pill of preventionPills) {
      elements.push(...drawRulePill(leftX, yL, colW, leftPillH, pill, bilingual));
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
        bilingual ? 'IN CASE OF FIRE' : null
      )
    );
    yL += hdrH + pillGap;
    for (const pill of fireActionPills) {
      elements.push(...drawRulePill(leftX, yL, colW, leftPillH, pill, bilingual));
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
        bilingual ? 'EMERGENCY EVACUATION' : null
      )
    );
    yR += hdrH + pillGap;
    for (const pill of evacuationPills) {
      elements.push(...drawRulePill(rightX, yR, colW, rightPillH, pill, bilingual));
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
        bilingual ? 'IN CASE OF EARTHQUAKE' : null
      )
    );
    yR += hdrH + pillGap;
    for (const pill of earthquakePills) {
      elements.push(...drawRulePill(rightX, yR, colW, rightPillH, pill, bilingual));
      yR += rightPillH + pillGap;
    }

    const blueHdrH = 7;
    elements.push(
      ...drawSectionHeader(
        centerX,
        bodyTop,
        centerW,
        blueHdrH,
        '#1d6fb8',
        bilingual ? 'NUMĂR UNIC DE URGENȚĂ  /  EMERGENCY NUMBER' : 'NUMĂR UNIC DE URGENȚĂ',
        null
      )
    );

    const barY = bodyTop + blueHdrH + 1.8;
    const barH = 16.5;
    elements.push(
      {
        type: 'rect',
        x: centerX,
        y: barY,
        w: centerW,
        h: barH,
        rx: 1.8,
        fill: '#f8fbfe',
        stroke: '#1d6fb8',
        strokeWidth: 0.45,
      },
      placedIconGroup(RULE_ICONS.phoneBlue, centerX + 2.5, barY + 2.8, 10.8),
      {
        type: 'text',
        x: centerX + 15.5,
        y: barY + 6.8,
        text: 'APELAȚI',
        fontSizeMm: 2.9,
        fontWeight: 'bold',
        fill: '#1e293b',
      },
      {
        type: 'text',
        x: centerX + 15.5,
        y: barY + 10.6,
        text: bilingual ? 'EMERGENCY:' : 'URGENȚE:',
        fontSizeMm: 2.4,
        fill: '#475569',
      },
      {
        type: 'text',
        x: centerX + 35,
        y: barY + 12.2,
        text: '112',
        fontSizeMm: 10.5,
        fontWeight: 'bold',
        fill: ISO_COLORS.red,
      },
      {
        type: 'text',
        x: centerX + 56,
        y: barY + 5.5,
        text: 'POLIȚIE',
        fontSizeMm: 2.6,
        fontWeight: 'bold',
        fill: '#1e293b',
      },
      {
        type: 'text',
        x: centerX + 56,
        y: barY + 9.2,
        text: 'AMBULANȚĂ',
        fontSizeMm: 2.6,
        fontWeight: 'bold',
        fill: '#1e293b',
      },
      {
        type: 'text',
        x: centerX + 56,
        y: barY + 12.9,
        text: 'POMPIERI',
        fontSizeMm: 2.6,
        fontWeight: 'bold',
        fill: '#1e293b',
      },
      {
        type: 'line',
        x1: centerX + 79,
        y1: barY + 2.2,
        x2: centerX + 79,
        y2: barY + barH - 2.2,
        stroke: '#cbd5e1',
        strokeWidth: 0.35,
      }
    );

    const badgeMaxW = centerW - 83;
    const companyText = truncateText(
      plan.meta.companyName || 'Denumire organizație / obiectiv',
      badgeMaxW,
      3.5,
      true
    );
    const levelLabel = [plan.meta.levelTitle.trim(), activePin?.label.trim()]
      .filter(Boolean)
      .join(' · ');
    elements.push(
      {
        type: 'text',
        x: centerX + centerW - 3,
        y: barY + 5.6,
        text: companyText,
        fontSizeMm: 3.5,
        fontWeight: 'bold',
        fill: '#111827',
        anchor: 'end',
      },
      {
        type: 'text',
        x: centerX + centerW - 3,
        y: barY + 10.1,
        text: truncateText(levelLabel || 'PLAN DE NIVEL', badgeMaxW, 3.0, true),
        fontSizeMm: 3.0,
        fontWeight: 'bold',
        fill: ISO_COLORS.green,
        anchor: 'end',
      },
      {
        type: 'text',
        x: centerX + centerW - 3,
        y: barY + 14.1,
        text: truncateText(workplaceLine, badgeMaxW, 2.55, false),
        fontSizeMm: 2.55,
        fill: '#4b5563',
        anchor: 'end',
      }
    );

    const hasMetaStrip = Boolean(approvalLine || colophonText);
    const legendLayout = computeLegendGridLayout(legend.length, centerW - 6, 56, {
      minCols: 3,
      maxCols: 5,
      bilingual,
      idealRowH: bilingual ? 6.6 : 5.8,
      minComfortableRowH: bilingual ? 5.0 : 4.4,
    });
    const legendH = 7.6 + Math.max(6, legendLayout.contentH) + (hasMetaStrip ? 6.5 : 2);
    const mapY = barY + barH + 2.5;
    const mapH = bodyBottom - mapY - legendH - 2.5;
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
        strokeWidth: 0.6,
        rx: 1.8,
        captionStripH: 8.5,
        captionFontSize: 2.5,
      })
    );

    const legY = mapY + mapH + 2.5;
    elements.push(
      {
        type: 'rect',
        x: centerX,
        y: legY,
        w: centerW,
        h: legendH,
        rx: 1.8,
        fill: '#ffffff',
        stroke: '#4b5563',
        strokeWidth: 0.45,
      },
      {
        type: 'text',
        x: centerX + 3,
        y: legY + 5.0,
        text: bilingual ? 'LEGENDĂ  /  LEGEND' : 'LEGENDĂ — SEMNE CONVENȚIONALE',
        fontSizeMm: 2.95,
        fontWeight: 'bold',
        fill: '#111827',
      },
      ...drawLegendGrid(legend, centerX + 3, legY + 7.2, centerW - 6, legendLayout, bilingual, true)
    );

    if (hasMetaStrip) {
      const stripY = legY + legendH - 5.5;
      elements.push({
        type: 'line',
        x1: centerX + 3,
        y1: stripY,
        x2: centerX + centerW - 3,
        y2: stripY,
        stroke: '#d1d5db',
        strokeWidth: 0.3,
      });
      if (approvalLine) {
        elements.push({
          type: 'text',
          x: centerX + 3,
          y: stripY + 3.8,
          text: truncateText(approvalLine, colophonText ? centerW - 44 : centerW - 6, 2.45, false),
          fontSizeMm: 2.45,
          fill: '#374151',
        });
      }
      if (colophonText) {
        elements.push({
          type: 'text',
          x: centerX + centerW - 3,
          y: stripY + 3.8,
          text: colophonText,
          fontSizeMm: 2.4,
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
      y: pad + 4.4,
      text: bilingual ? 'PLAN DE EVACUARE • EVACUATION PLAN' : 'PLAN DE EVACUARE ÎN CAZ DE URGENȚĂ',
      fontSizeMm: 4.8,
      fontWeight: 'bold',
      fill: '#111827',
      anchor: 'middle',
    },
    {
      type: 'line',
      x1: pad,
      y1: pad + 6.4,
      x2: widthMm - pad,
      y2: pad + 6.4,
      stroke: ISO_COLORS.red,
      strokeWidth: 0.8,
    }
  );

  const innerW = widthMm - pad * 2;
  const barY = pad + 8.0;
  const barH = 13.8;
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
    placedIconGroup(RULE_ICONS.phoneBlue, pad + 2, barY + 2.2, 9.2),
    {
      type: 'text',
      x: pad + 13.2,
      y: barY + 10.2,
      text: '112',
      fontSizeMm: 8.6,
      fontWeight: 'bold',
      fill: ISO_COLORS.red,
    },
    {
      type: 'text',
      x: pad + 30.5,
      y: barY + 5.0,
      text: 'POLIȚIE · AMBULANȚĂ',
      fontSizeMm: 2.25,
      fontWeight: 'bold',
      fill: '#1e293b',
    },
    {
      type: 'text',
      x: pad + 30.5,
      y: barY + 8.8,
      text: 'POMPIERI',
      fontSizeMm: 2.25,
      fontWeight: 'bold',
      fill: '#1e293b',
    },
    {
      type: 'text',
      x: pad + innerW - 2.5,
      y: barY + 4.6,
      text: truncateText(plan.meta.companyName || 'Denumire organizație', innerW - 72, 3.0, true),
      fontSizeMm: 3.0,
      fontWeight: 'bold',
      fill: '#111827',
      anchor: 'end',
    },
    {
      type: 'text',
      x: pad + innerW - 2.5,
      y: barY + 8.6,
      text: truncateText(
        [plan.meta.levelTitle.trim(), activePin?.label.trim()].filter(Boolean).join(' · '),
        innerW - 72,
        2.6,
        true
      ),
      fontSizeMm: 2.6,
      fontWeight: 'bold',
      fill: ISO_COLORS.green,
      anchor: 'end',
    },
    {
      type: 'text',
      x: pad + innerW - 2.5,
      y: barY + 12.1,
      text: truncateText(workplaceLine, innerW - 72, 2.25, false),
      fontSizeMm: 2.25,
      fill: '#4b5563',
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

  const rulesHdrH = bilingual ? 7.6 : 5.8;
  const pGap = 1.2;
  const pillCountA4 = Math.max(compactFirePills.length, compactEvacEqPills.length);
  const rulesH = bilingual ? 72 : 64;
  const pH = (rulesH - rulesHdrH - pGap * pillCountA4) / pillCountA4;

  const legendLayout = computeLegendGridLayout(legend.length, innerW - 5, 44, {
    minCols: 3,
    maxCols: 5,
    bilingual,
    idealRowH: bilingual ? 5.8 : 5.2,
    minComfortableRowH: bilingual ? 4.6 : 4.2,
  });
  const legH = 6.8 + Math.max(5.2, legendLayout.contentH) + 1.2;

  const mapY = barY + barH + 2.2;
  const mapH = Math.max(80, heightMm - pad - footerH - rulesH - legH - 4.4 - mapY);
  const mapBox: PosterClipRect = { x: pad, y: mapY, w: innerW, h: mapH };

  const a4Caption = activePin ? `Orientare: ${rotationDeg}°` : null;
  elements.push(
    ...drawFramedSchematic(plan, mapBox, activePin, rotationDeg, a4Caption, {
      stroke: '#374151',
      strokeWidth: 0.55,
      rx: 1.5,
      captionStripH: 7.5,
      captionFontSize: 2.35,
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
      fontSizeMm: 2.65,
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
        2.3,
        true
      ),
      fontSizeMm: 2.3,
      fontWeight: 'bold',
      fill: ISO_COLORS.green,
      anchor: 'end',
    });
  }
  elements.push(
    ...drawLegendGrid(legend, pad + 2.5, legY + 6.4, innerW - 5, legendLayout, bilingual, true)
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
      bilingual ? 'FIRE PREVENTION & ACTION' : null
    ),
    ...drawSectionHeader(
      pad + halfW + colGap,
      rulesY,
      halfW,
      rulesHdrH,
      ISO_COLORS.green,
      'EVACUARE ȘI CUTREMUR',
      bilingual ? 'EVACUATION & EARTHQUAKE' : null
    )
  );

  compactFirePills.forEach((pill, i) => {
    elements.push(
      ...drawRulePill(pad, rulesY + rulesHdrH + pGap + i * (pH + pGap), halfW, pH, pill, bilingual)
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
        bilingual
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
        text: truncateText(approvalLine, colophonText ? innerW - 42 : innerW, 2.35, false),
        fontSizeMm: 2.35,
        fill: '#374151',
      });
    }
    if (colophonText) {
      elements.push({
        type: 'text',
        x: widthMm - pad,
        y: fY + 4.1,
        text: colophonText,
        fontSizeMm: 2.3,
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
  baseFontRo: number
): PosterElement[] {
  const out: PosterElement[] = [];
  const candidates = [baseFontRo, baseFontRo * 0.88, baseFontRo * 0.78, 1.75];

  let chosenRo = candidates[candidates.length - 1]!;
  let chosenEn = chosenRo * 0.84;
  let chosenLines: { ro: string[]; en: string[] }[] = [];

  for (const roSize of candidates) {
    const enSize = roSize * 0.84;
    const roLineH = roSize * 1.24;
    const enLineH = enSize * 1.2;
    const itemGap = bilingual ? roSize * 0.42 : roSize * 0.5;
    let totalH = 0;
    const built = instructions.map((item, idx) => {
      const num = `${idx + 1}. `;
      const roWrapped = wrapTextLines(`${num}${item.ro}`, w, roSize, false, 3);
      const enWrapped = bilingual ? wrapTextLines(item.en, w - 2.5, enSize, false, 2) : [];
      totalH += roWrapped.length * roLineH + enWrapped.length * enLineH + itemGap;
      return { ro: roWrapped, en: enWrapped };
    });
    chosenRo = roSize;
    chosenEn = enSize;
    chosenLines = built;
    if (totalH <= h) break;
  }

  const roLineH = chosenRo * 1.24;
  const enLineH = chosenEn * 1.2;
  const itemGap = bilingual ? chosenRo * 0.42 : chosenRo * 0.5;
  let ty = y + chosenRo * 0.9;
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
        fontWeight: bilingual ? 'bold' : 'normal',
        fill: '#1f2937',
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
        fill: '#4b5563',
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
  const pad = 8;
  const innerW = widthMm - pad * 2;
  const bilingual = plan.meta.bilingual;
  const legend = computeAutoLegend(plan);
  const showNoLift = isLiftProhibitionActive(plan);
  const approvalLine = buildApprovalLine(plan);
  const workplaceLine = buildWorkplaceLine(plan);

  const hdrH = plan.meta.paperFormat === 'A3' ? 20 : 18;
  elements.push(
    {
      type: 'rect',
      x: pad,
      y: pad,
      w: innerW,
      h: hdrH,
      rx: 2,
      fill: ISO_COLORS.green,
    },
    {
      type: 'text',
      x: pad + 6,
      y: pad + (bilingual ? 8.6 : 12.2),
      text: 'PLAN DE EVACUARE ÎN CAZ DE INCENDIU',
      fontSizeMm: plan.meta.paperFormat === 'A3' ? 6.8 : 4.8,
      fontWeight: 'bold',
      fill: '#ffffff',
    }
  );
  if (bilingual) {
    elements.push({
      type: 'text',
      x: pad + 6,
      y: pad + 15,
      text: 'FIRE EVACUATION PLAN',
      fontSizeMm: plan.meta.paperFormat === 'A3' ? 4.2 : 3.3,
      fill: '#dcfce7',
    });
  }

  const subMaxW = plan.meta.paperFormat === 'A3' ? 140 : 72;
  elements.push(
    {
      type: 'text',
      x: pad + innerW - 6,
      y: pad + 7.6,
      text: truncateText(plan.meta.companyName || '', subMaxW, 3.8, true),
      fontSizeMm: plan.meta.paperFormat === 'A3' ? 3.8 : 3.0,
      fontWeight: 'bold',
      fill: '#ffffff',
      anchor: 'end',
    },
    {
      type: 'text',
      x: pad + innerW - 6,
      y: pad + 13.6,
      text: truncateText(
        [plan.meta.levelTitle.trim(), workplaceLine].filter(Boolean).join(' · '),
        subMaxW,
        3.0,
        false
      ),
      fontSizeMm: plan.meta.paperFormat === 'A3' ? 3.0 : 2.4,
      fill: '#ecfdf5',
      anchor: 'end',
    }
  );

  const footerH = 12;
  const bodyTop = pad + hdrH + 4;
  const bodyBottom = heightMm - pad - footerH - 3;
  const bodyH = bodyBottom - bodyTop;

  const assemblyRo = plan.meta.assemblyPoint.trim() || 'zona exterioară desemnată';
  const assemblyEn = plan.meta.assemblyPoint.trim() || 'designated outdoor assembly point';
  const instructions: { ro: string; en: string }[] = [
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

  if (plan.meta.paperFormat === 'A3') {
    const sideW = 104;
    const gap = 5;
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
        strokeWidth: 0.7,
        rx: 1.5,
        captionStripH: 9,
        captionFontSize: 2.75,
      })
    );

    const noLiftH = showNoLift ? 18 : 0;
    const legendLayout = computeLegendGridLayout(legend.length, sideW - 5, 108, {
      minCols: legend.length <= 16 ? 1 : 2,
      maxCols: 3,
      bilingual,
      idealRowH: bilingual ? 6.6 : 6.0,
      minComfortableRowH: bilingual ? 4.8 : 4.4,
    });
    const legendBlockH = Math.max(36, 10 + legendLayout.contentH + 2);
    const instrY = bodyTop + legendBlockH + 4;
    const instrH = bodyBottom - instrY - (showNoLift ? noLiftH + 4 : 0);

    elements.push(
      {
        type: 'rect',
        x: sideX,
        y: bodyTop,
        w: sideW,
        h: legendBlockH,
        rx: 1.5,
        fill: '#ffffff',
        stroke: '#cbd5e1',
        strokeWidth: 0.45,
      },
      ...drawSectionHeader(
        sideX,
        bodyTop,
        sideW,
        8,
        ISO_COLORS.green,
        bilingual ? 'LEGENDĂ / LEGEND' : 'LEGENDĂ',
        null
      ),
      ...drawLegendGrid(
        legend,
        sideX + 2.5,
        bodyTop + 9.5,
        sideW - 5,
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
        rx: 1.5,
        fill: '#ffffff',
        stroke: '#cbd5e1',
        strokeWidth: 0.45,
      },
      ...drawSectionHeader(
        sideX,
        instrY,
        sideW,
        8,
        '#1f2937',
        bilingual ? 'ÎN CAZ DE INCENDIU / IN CASE OF FIRE' : 'ÎN CAZ DE INCENDIU',
        null
      ),
      ...drawIsoInstructions(
        instructions,
        sideX + 3.5,
        instrY + 10.2,
        sideW - 7,
        instrH - 12.2,
        bilingual,
        2.75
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
          rx: 1.5,
          fill: '#fef2f2',
          stroke: ISO_COLORS.red,
          strokeWidth: 0.7,
        },
        placedIconGroup(SYMBOL_BY_KIND.no_lift.svgPrimitives, sideX + 3, nlY + 3, 12),
        {
          type: 'text',
          x: sideX + 17.5,
          y: nlY + 8,
          text: 'NU FOLOSIȚI LIFTUL ÎN CAZ DE INCENDIU!',
          fontSizeMm: 2.9,
          fontWeight: 'bold',
          fill: '#991b1b',
        },
        {
          type: 'text',
          x: sideX + 17.5,
          y: nlY + 13,
          text: bilingual
            ? 'Utilizați scările. / Do not use lift — use stairs.'
            : 'Utilizați scările de evacuare.',
          fontSizeMm: 2.55,
          fill: '#991b1b',
        }
      );
    }
  } else {
    const halfW = (innerW - 4) / 2;
    const legendLayout = computeLegendGridLayout(legend.length, halfW - 4, 88, {
      minCols: legend.length <= 14 ? 1 : 2,
      maxCols: 3,
      bilingual,
      idealRowH: bilingual ? 6.0 : 5.4,
      minComfortableRowH: bilingual ? 4.5 : 4.0,
    });
    const panelsH = Math.min(104, Math.max(bilingual ? 84 : 72, 9.5 + legendLayout.contentH + 2));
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
        captionFontSize: 2.4,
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
        null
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
        null
      ),
      ...drawIsoInstructions(
        instructions,
        pad + halfW + 7,
        panelsY + 9.2,
        halfW - 6,
        panelsH - 11.2,
        bilingual,
        2.45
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
            ? 'NU FOLOSIȚI LIFTUL ÎN CAZ DE INCENDIU! / DO NOT USE LIFT IN CASE OF FIRE!'
            : 'NU FOLOSIȚI LIFTUL ÎN CAZ DE INCENDIU! Utilizați scările.',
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
      strokeWidth: 0.45,
    },
    {
      type: 'rect',
      x: pad,
      y: fY + 2.5,
      w: 36,
      h: 7.5,
      rx: 1.2,
      fill: ISO_COLORS.red,
    },
    {
      type: 'text',
      x: pad + 18,
      y: fY + 7.5,
      text: 'URGENȚE: 112',
      fontSizeMm: 3.3,
      fontWeight: 'bold',
      fill: '#ffffff',
      anchor: 'middle',
    }
  );
  if (approvalLine) {
    elements.push({
      type: 'text',
      x: pad + 41,
      y: fY + 7.4,
      text: truncateText(approvalLine, innerW - (colophonText ? 90 : 44), 2.8, false),
      fontSizeMm: 2.8,
      fill: '#374151',
    });
  }
  if (colophonText) {
    elements.push({
      type: 'text',
      x: pad + innerW,
      y: fY + 7.4,
      text: colophonText,
      fontSizeMm: 2.6,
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
