import type { LegendEntry } from './checks';
import { buildFloorSchematicElements } from './floor-plan';
import { clamp } from './geometry';
import {
  lineEl,
  placedIconGroup,
  type PosterClipRect,
  type PosterElement,
  rectEl,
  textEl,
  truncateText,
  wrapTextLines,
} from './poster-primitives';
import type {
  EvacuationInstructionStyle,
  EvacuationPlanScene,
  EvacuationPostingPoint,
} from './schema';
import { ISO_COLORS, SYMBOL_BY_KIND, type VectorPrimitive } from './symbols';

export interface RulePillSpec {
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

export const RULE_ICONS = {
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
  clearRoute: makeProhibitionIcon([
    {
      type: 'path',
      d: 'M23 56 H44 V76 H23 Z M49 56 H73 V76 H49 Z M37 33 H59 V52 H37 Z',
      fill: ISO_COLORS.ink,
    },
  ]),
  exitGreen: makeSolidSquareIcon(ISO_COLORS.green, [
    { type: 'path', d: 'M19 80 V17 H81 V80 H73 V25 H27 V80 Z', fill: ISO_COLORS.white },
    { type: 'circle', cx: 50, cy: 37, r: 7, fill: ISO_COLORS.white },
    {
      type: 'path',
      d: 'M43 47 C47.67 45 52.33 45 57 47 L68 61 L63 65 L56 57 L56 65 L62 81 L54 83 L49 69 L46 83 L38 82 L43 62 V55 L36 65 L31 61 Z',
      fill: ISO_COLORS.white,
    },
  ]),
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
  shelter: makeSolidSquareIcon('#1e293b', [
    { type: 'rect', x: 14, y: 29, width: 72, height: 7, fill: ISO_COLORS.white },
    { type: 'rect', x: 20, y: 36, width: 6, height: 41, fill: ISO_COLORS.white },
    { type: 'rect', x: 74, y: 36, width: 6, height: 41, fill: ISO_COLORS.white },
    { type: 'circle', cx: 40, cy: 52, r: 7, fill: ISO_COLORS.white },
    {
      type: 'polyline',
      points: [
        [37, 73],
        [46, 61],
        [60, 61],
        [64, 73],
        [52, 73],
      ],
      stroke: ISO_COLORS.white,
      strokeWidth: 6,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  ]),
  exitAfterEq: makeSolidSquareIcon('#1e293b', [
    { type: 'circle', cx: 50, cy: 41, r: 23, stroke: ISO_COLORS.white, strokeWidth: 5 },
    {
      type: 'path',
      d: 'M50 25 V42 L61 49',
      stroke: ISO_COLORS.white,
      strokeWidth: 5,
      strokeLinecap: 'round',
    },
    {
      type: 'path',
      d: 'M16 77 H24 L29 67 L36 85 L41 72 L46 77 H84',
      stroke: ISO_COLORS.white,
      strokeWidth: 4,
      strokeLinejoin: 'round',
    },
  ]),
  noNearBldg: makeProhibitionIcon([
    { type: 'rect', x: 32, y: 26, width: 36, height: 48, fill: ISO_COLORS.ink },
    { type: 'rect', x: 40, y: 34, width: 8, height: 8, fill: ISO_COLORS.white },
    { type: 'rect', x: 52, y: 34, width: 8, height: 8, fill: ISO_COLORS.white },
    { type: 'rect', x: 40, y: 48, width: 8, height: 8, fill: ISO_COLORS.white },
    { type: 'rect', x: 52, y: 48, width: 8, height: 8, fill: ISO_COLORS.white },
  ]),
};

export function drawSectionHeader(
  x: number,
  y: number,
  w: number,
  h: number,
  bg: string,
  titleRo: string,
  titleEn: string | null,
  scale: number = 1
): PosterElement[] {
  const out: PosterElement[] = [rectEl(x, y, w, h, { rx: 1.5 * scale, fill: bg })];
  if (titleEn) {
    const roSize = Math.min(4.0 * scale, h * 0.37);
    const enSize = Math.max(2.5, Math.min(3.5 * scale, h * 0.3));
    out.push(
      textEl(
        x + w / 2,
        y + h * 0.43,
        truncateText(titleRo, w - 3 * scale, roSize, true),
        roSize,
        '#ffffff',
        {
          fontWeight: 'bold',
          anchor: 'middle',
        }
      ),
      textEl(
        x + w / 2,
        y + h * 0.84,
        truncateText(titleEn, w - 3 * scale, enSize, false),
        enSize,
        '#f1f5f9',
        {
          fontWeight: 'normal',
          anchor: 'middle',
        }
      )
    );
  } else {
    const roSize = Math.min(4.2 * scale, h * 0.48);
    out.push(
      textEl(
        x + w / 2,
        y + h * 0.5 + roSize * 0.35,
        truncateText(titleRo, w - 3 * scale, roSize, true),
        roSize,
        '#ffffff',
        { fontWeight: 'bold', anchor: 'middle' }
      )
    );
  }
  return out;
}

export function drawRulePill(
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
  const targetIconMm = compact ? 11 : (isConcise ? 16 : 14.5) * scale;
  const iconSize = Math.min(targetIconMm, h - (compact ? 1 : 2.2) * scale);
  const iconX = x + iconPad;
  const iconY = y + (h - iconSize) / 2;
  const textX = iconX + iconSize + (compact ? 1.8 : 2.2 * scale);
  const maxTextW = Math.max(10, w - (textX - x) - iconPad);

  const out: PosterElement[] = [
    rectEl(x, y, w, h, {
      rx: (compact ? 1.4 : 1.8) * scale,
      fill: '#ffffff',
      stroke: '#9ca3af',
      strokeWidth: 0.35 * scale,
    }),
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

  let label = measurePosterLabel(roText, bilingual ? enText : '', maxTextW, roSize, enSize);
  while (label.height > h - 1.5 * scale) {
    label = measurePosterLabel(
      roText,
      bilingual ? enText : '',
      maxTextW,
      label.roSize * 0.96,
      label.enSize * 0.96
    );
  }
  out.push(...drawPosterLabel(label, textX, y + h / 2));
  return out;
}

export function measurePosterLabel(
  ro: string,
  en: string,
  width: number,
  roSize: number,
  enSize: number
) {
  const roLines = wrapTextLines(ro, width, roSize, true);
  const enLines = wrapTextLines(en, width, enSize);
  const roLineH = roSize * 1.12;
  const enLineH = enSize * 1.12;
  const gap = en ? enSize * 0.2 : 0;
  const height = roLines.length * roLineH + gap + enLines.length * enLineH;
  return { roLines, enLines, roSize, enSize, roLineH, enLineH, gap, height };
}

export function drawPosterLabel(
  label: ReturnType<typeof measurePosterLabel>,
  x: number,
  centerY: number
): PosterElement[] {
  const out: PosterElement[] = [];
  let y = centerY - label.height / 2;
  for (const line of label.roLines) {
    out.push(
      textEl(x, y + label.roSize * 0.86, line, label.roSize, '#111827', { fontWeight: 'bold' })
    );
    y += label.roLineH;
  }
  y += label.gap;
  for (const line of label.enLines) {
    out.push(textEl(x, y + label.enSize * 0.86, line, label.enSize, '#374151'));
    y += label.enLineH;
  }
  return out;
}

export interface LegendGridLayout {
  cols: number;
  rows: number;
  rowH: number;
  contentH: number;
  iconSize: number;
  stackedBilingual: boolean;
  fontSizeRo: number;
  fontSizeEn: number;
}

export function computeLegendGridLayout(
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

export function drawLegendGrid(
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

      // Shrink English first, then Romanian, and cap line counts as a last resort so dense
      // bilingual legends never overflow into the next row.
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

      if (metrics.total > maxBlockH) {
        const maxEnLines = Math.max(1, Math.min(2, enLines.length));
        const maxRoLines = Math.max(
          1,
          Math.floor((maxBlockH - metrics.gap - maxEnLines * metrics.enLineH) / metrics.roLineH)
        );
        roLines = wrapTextLines(entry.labelRo, maxTextW, roSize, boldRo, maxRoLines);
        const remainingForEn = Math.max(
          metrics.enLineH,
          maxBlockH - roLines.length * metrics.roLineH - metrics.gap
        );
        const cappedEnLines = Math.max(1, Math.floor(remainingForEn / metrics.enLineH));
        enLines = wrapTextLines(entry.labelEn, maxTextW, enSize, false, cappedEnLines);
        metrics = measureBlock();
      }

      let curY = cy + Math.max(0.35, (layout.rowH - metrics.total) / 2) + roSize * 0.84;
      for (const line of roLines) {
        out.push(
          textEl(textX, curY, line, roSize, '#111827', {
            fontWeight: boldRo ? 'bold' : 'normal',
          })
        );
        curY += metrics.roLineH;
      }
      curY += metrics.gap;
      for (const line of enLines) {
        out.push(textEl(textX, curY, line, enSize, '#374151', { fontWeight: 'normal' }));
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
      const maxLines = Math.max(1, Math.floor(maxBlockH / lineH));
      if (lines.length > maxLines) {
        lines = wrapTextLines(label, maxTextW, roSize, boldRo, maxLines);
      }
      const totalH = lines.length * lineH;
      let curY = cy + Math.max(0.3, (layout.rowH - totalH) / 2) + roSize * 0.82;
      for (const line of lines) {
        out.push(
          textEl(textX, curY, line, roSize, '#111827', {
            fontWeight: boldRo ? 'bold' : 'normal',
          })
        );
        curY += lineH;
      }
    }
  });

  return out;
}

export function drawFramedSchematic(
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
    rectEl(outerBox.x, outerBox.y, outerBox.w, outerBox.h, {
      rx: options.rx,
      fill: '#ffffff',
      stroke: options.stroke,
      strokeWidth: options.strokeWidth,
    }),
    buildFloorSchematicElements(plan, schematicBox, activePin, rotationDeg),
  ];

  if (captionText && stripH > 0) {
    const stripY = outerBox.y + outerBox.h - stripH;
    const fontSize = options.captionFontSize ?? 2.55;
    const capText = truncateText(captionText, outerBox.w - 7, fontSize, true);
    out.push(
      rectEl(outerBox.x + 0.4, stripY, outerBox.w - 0.8, stripH - 0.4, { fill: '#f8fafc' }),
      lineEl(outerBox.x, stripY, outerBox.x + outerBox.w, stripY, '#cbd5e1', 0.35),
      textEl(
        outerBox.x + 3.5,
        stripY + stripH * 0.5 + fontSize * 0.34,
        capText,
        fontSize,
        ISO_COLORS.blue,
        {
          fontWeight: 'bold',
        }
      )
    );
  }

  return out;
}

export function buildApprovalLine(plan: EvacuationPlanScene): string {
  const parts: string[] = [];
  if (plan.meta.draftedBy.trim()) parts.push(`Întocmit: ${plan.meta.draftedBy.trim()}`);
  if (plan.meta.approvedBy.trim()) parts.push(`Aprobat: ${plan.meta.approvedBy.trim()}`);
  if (plan.meta.date.trim()) parts.push(`Data: ${plan.meta.date.trim()}`);
  return parts.join('   •   ');
}

export function buildWorkplaceLine(plan: EvacuationPlanScene): string {
  return [plan.meta.workplaceName.trim(), plan.meta.workplaceAddress.trim()]
    .filter(Boolean)
    .join(' · ');
}

export function drawIsoInstructions(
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
      out.push(
        textEl(x, ty, wl, chosenRo, '#111827', {
          fontWeight: boldAlways || bilingual ? 'bold' : 'normal',
        })
      );
      ty += roLineH;
    }
    for (const wl of item.en) {
      if (ty > maxY) break;
      out.push(textEl(x + 2.5, ty, wl, chosenEn, '#374151', { fontWeight: 'normal' }));
      ty += enLineH;
    }
    ty += itemGap;
  }

  return out;
}
