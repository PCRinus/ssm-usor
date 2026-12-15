import type { LegendEntry } from './checks';
import { buildFloorSchematicElements } from './floor-plan';
import { clamp } from './geometry';
import { INSTRUCTION_ICONS } from './instruction-icons';
import {
  estimateTextWidthMm,
  lineEl,
  placedIconGroup,
  type PosterClipRect,
  type PosterElement,
  rectEl,
  textEl,
  truncateText,
  wrapTextLines,
} from './poster-primitives';
import { isLegendSign, legendIconSize, MIN_FONT_MM, signFieldUnits } from './print-size-rules';
import { safetySigns } from './safety-signs';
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

export const RULE_ICONS = {
  noSmoke: safetySigns.P002,
  noFire: INSTRUCTION_ICONS.noFire,
  noFireOrSmoking: safetySigns.P003,
  noFaultElec: INSTRUCTION_ICONS.noFaultElec,
  smokeAllowed: SYMBOL_BY_KIND.smoking_area.svgPrimitives,
  alertRed: INSTRUCTION_ICONS.alertRed,
  phone: safetySigns['PI PF 017'],
  useExt: SYMBOL_BY_KIND.extinguisher.svgPrimitives,
  crawlSmoke: INSTRUCTION_ICONS.crawlSmoke,
  shutOff: INSTRUCTION_ICONS.shutOff,
  alertGreen: INSTRUCTION_ICONS.alertGreen,
  followGreen: INSTRUCTION_ICONS.followGreen,
  keepClear: safetySigns.P023,
  exitGreen: INSTRUCTION_ICONS.exitGreen,
  assemblyGreen: SYMBOL_BY_KIND.assembly_point.svgPrimitives,
  noLift: SYMBOL_BY_KIND.no_lift.svgPrimitives,
  noStairsEq: INSTRUCTION_ICONS.noStairsEq,
  protectHead: INSTRUCTION_ICONS.protectHead,
  shelter: INSTRUCTION_ICONS.shelter,
  exitAfterEq: INSTRUCTION_ICONS.exitAfterEq,
  noNearBldg: INSTRUCTION_ICONS.noNearBldg,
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
    const roSize = Math.max(MIN_FONT_MM, Math.min(4.0 * scale, h * 0.37));
    const enSize = Math.max(MIN_FONT_MM, Math.min(3.5 * scale, h * 0.3));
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
    const roSize = Math.max(MIN_FONT_MM, Math.min(4.2 * scale, h * 0.48));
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
  const enSize = compact ? MIN_FONT_MM : Math.max(MIN_FONT_MM, (isConcise ? 3.6 : 3.55) * scale);
  let label = measurePosterLabel(roText, bilingual ? enText : '', maxTextW, roSize, enSize);
  for (const minimum of [MIN_FONT_MM, 2.5]) {
    while (label.height > h - 1.5 * scale && Math.max(label.roSize, label.enSize) > minimum) {
      label = measurePosterLabel(
        roText,
        bilingual ? enText : '',
        maxTextW,
        Math.max(minimum, label.roSize * 0.96),
        Math.max(minimum, label.enSize * 0.96)
      );
    }
    if (label.height <= h) break;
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
  const iconSize = Math.min(
    rowH - 0.6,
    clamp(rowH * 0.56, 3.0 * scale, (count > expandAfter ? 5.2 : 6.0) * scale)
  );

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
  boldRo: boolean,
  container?: PosterClipRect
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
    const iconSize = legendIconSize(entry, layout.iconSize, cellW);
    const iconY = cy + (layout.rowH - iconSize) / 2;
    const textX = cx + iconSize + iconGap;
    const maxTextW = Math.max(8, cellW - iconSize - iconGap - 1.4);

    out.push(
      placedIconGroup(entry.primitives, cx, iconY, iconSize, {
        role: 'legend',
        id: entry.id,
        fieldUnits: isLegendSign(entry) ? signFieldUnits(entry.primitives) : undefined,
        container,
      })
    );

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
        // Spaces and slashes in both embedded Liberation Sans weights are 0.278 em.
        const letters = label.replace(/[ /]/g, '');
        const width =
          estimateTextWidthMm(letters, roSize, boldRo) +
          (label.length - letters.length) * 0.28 * roSize;
        lines =
          iconSize > layout.iconSize && width <= maxTextW
            ? [label]
            : wrapTextLines(label, maxTextW, roSize, boldRo, maxLines);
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
  const candidates = [baseFontRo, Math.max(MIN_FONT_MM, baseFontRo * 0.9), MIN_FONT_MM, 2.5];

  let chosenRo = candidates[candidates.length - 1]!;
  let chosenEn = Math.max(minFontEn, chosenRo * 0.85);
  let chosenLines: { ro: string[]; en: string[] }[] = [];

  for (const roSize of candidates) {
    const enSize = Math.max(roSize < MIN_FONT_MM ? 2.5 : minFontEn, roSize * 0.85);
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
