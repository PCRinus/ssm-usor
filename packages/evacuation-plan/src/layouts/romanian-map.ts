import { computeAutoLegend, type LegendEntry } from '../checks';
import { clamp, computeSceneBounds } from '../geometry';
import {
  estimateTextWidthMm,
  placedIconGroup,
  type PosterClipRect,
  type PosterElement,
  rectEl,
  textEl,
  truncateText,
} from '../poster-primitives';
import { drawFramedSchematic, drawPosterLabel, measurePosterLabel } from '../poster-shared';
import {
  isLegendSign,
  legendIconSize,
  MIN_FONT_MM,
  minLegendSignBoxMm,
  minSignBoxMm,
  signFieldUnits,
} from '../print-size-rules';
import type { EvacuationPlanScene, EvacuationPostingPoint } from '../schema';
import { ISO_COLORS } from '../symbols';

function measureGrid(
  entries: LegendEntry[],
  bilingual: boolean,
  width: number,
  cols: number,
  size: number,
  minIcon: number,
  plateFit: 'full' | 'expand' | 'compact'
) {
  const icon = Math.max(size * 2.1, minIcon);
  const compact = size <= (bilingual ? MIN_FONT_MM / 0.8 : MIN_FONT_MM);
  const gap = size * (compact ? 0.27 : 0.4);
  const rows: {
    cells: {
      iconSize: number;
      offset: number;
      entry: LegendEntry;
      label: ReturnType<typeof measurePosterLabel>;
    }[];
    cellW: number;
    rowH: number;
  }[] = [];
  let height = 0;
  for (let i = 0; i < entries.length; i += cols) {
    const row = entries.slice(i, i + cols);
    const cellW = width / row.length;
    const cells = row.map((entry) => {
      const capped = legendIconSize(entry, icon, cellW);
      const iconSize =
        plateFit === 'expand' && isLegendSign(entry)
          ? Math.max(capped, minSignBoxMm(signFieldUnits(entry.primitives)))
          : capped;
      const offset = iconSize + gap;
      return {
        iconSize,
        offset,
        entry,
        label: measurePosterLabel(
          entry.labelRo,
          bilingual ? entry.labelEn : '',
          cellW - offset - size * (compact ? 0.3 : 0.45),
          size,
          size * 0.8
        ),
      };
    });
    if (
      cells.some(
        ({ entry, iconSize, label, offset }) =>
          (plateFit === 'full' &&
            isLegendSign(entry) &&
            iconSize + 1e-6 < minSignBoxMm(signFieldUnits(entry.primitives))) ||
          label.roLines.some((line) => estimateTextWidthMm(line, size, true) > cellW - offset) ||
          label.enLines.some(
            (line) => estimateTextWidthMm(line, label.enSize, false) > cellW - offset
          )
      )
    ) {
      return { rows, height: Infinity };
    }
    const rowH =
      Math.max(icon, ...cells.map((cell) => cell.label.height)) + size * (compact ? 0.3 : 0.44);
    rows.push({ cells, cellW, rowH });
    height += rowH;
  }
  return { rows, height };
}

function fitLegend(
  entries: LegendEntry[],
  bilingual: boolean,
  width: number,
  maxHeight: number,
  scale: number,
  side: boolean
) {
  const minCols = side ? 1 : 3;
  const maxCols = side ? 2 : 5;
  const fullIcon = minLegendSignBoxMm(entries);
  const minText = bilingual ? 2.5 : 2;
  // A wide plate can borrow label space before it shrinks. Keep the other signs full size until both options fail.
  const passes = [
    { minIcon: fullIcon, minSize: bilingual ? MIN_FONT_MM / 0.8 : MIN_FONT_MM, plateFit: 'full' },
    { minIcon: fullIcon, minSize: minText, plateFit: 'full' },
    { minIcon: fullIcon, minSize: minText, plateFit: 'expand' },
    { minIcon: fullIcon, minSize: minText, plateFit: 'compact' },
    { minIcon: 0, minSize: 0.1, plateFit: 'compact' },
  ] as const;
  for (const { minIcon, minSize, plateFit } of passes) {
    for (let size = Math.max(4.7 * scale, minSize); ; size = Math.max(size * 0.96, minSize)) {
      let best = measureGrid(entries, bilingual, width, minCols, size, minIcon, plateFit);
      for (let cols = minCols + 1; cols <= maxCols; cols++) {
        const grid = measureGrid(entries, bilingual, width, cols, size, minIcon, plateFit);
        if (grid.height < best.height) best = grid;
      }
      if (best.height <= maxHeight) return best;
      if (size === minSize) break;
    }
  }
  throw new RangeError('Legenda nu încape în spațiul disponibil pe afiș.');
}

export function drawMapAndLegend(
  plan: EvacuationPlanScene,
  activePin: EvacuationPostingPoint | null,
  rotationDeg: number,
  box: PosterClipRect,
  s: number
): PosterElement[] {
  const { bilingual, assemblyPoint } = plan.meta;
  const legend = computeAutoLegend(plan);
  const { x, y, w, h } = box;
  const gap = 2.4 * s;
  const pad = 2.6 * s;
  const header = 8 * s;

  const bounds = computeSceneBounds(plan);
  const ratio =
    rotationDeg % 180 === 0 ? bounds.width / bounds.height : bounds.height / bounds.width;
  const side = legend.length >= 5 && ratio < (w / h) * 0.95;
  const caption = bilingual ? 'Punct de adunare / Assembly point' : 'Punct de adunare';
  const location = assemblyPoint.trim()
    ? `${caption}: ${assemblyPoint.trim().replaceAll('—', '·')}`
    : '';
  const captionSize = Math.max(MIN_FONT_MM, 3.35 * s);
  const titleW = (bilingual ? 49 : 29) * s;
  const orientationW = activePin ? 26 * s : 0;
  const captionInHeader =
    !side &&
    legend.length > 0 &&
    estimateTextWidthMm(location, captionSize, true) <= w - titleW - pad - orientationW;
  const captionH = !captionInHeader && (activePin || location) ? 8 * s : 0;
  const availableH = h - captionH;
  const fraction = clamp(0.28 + (legend.length - 13) * 0.006, 0.28, 0.39);
  const legendW = side ? clamp(w - availableH * ratio - gap, w * fraction, w * 0.4) : w;
  const grid = fitLegend(
    legend,
    bilingual,
    legendW - pad * 2,
    (side ? availableH : availableH * fraction) - header - pad,
    s,
    side
  );
  const legendH = side ? availableH : header + grid.height + pad;
  const mapBox = {
    x,
    y,
    w: side ? w - legendW - gap : w,
    h: side || !legend.length ? availableH : availableH - legendH - gap,
  };
  const out = drawFramedSchematic(plan, mapBox, activePin, rotationDeg, null, {
    stroke: '#374151',
    strokeWidth: 0.55 * s,
    rx: 1.8 * s,
  });

  if (legend.length) {
    const lx = x + w - legendW;
    const ly = y + availableH - legendH;
    out.push(
      rectEl(lx, ly, legendW, legendH, {
        rx: 1.8 * s,
        fill: '#ffffff',
        stroke: '#4b5563',
        strokeWidth: 0.45 * s,
      }),
      textEl(
        lx + pad,
        ly + 5.7 * s,
        bilingual ? 'LEGENDĂ / LEGEND' : 'LEGENDĂ',
        Math.max(MIN_FONT_MM, 4 * s),
        '#111827',
        {
          fontWeight: 'bold',
        }
      )
    );
    const extra = (legendH - header - pad - grid.height) / grid.rows.length;
    let top = ly + header;
    for (const row of grid.rows) {
      const center = top + (row.rowH + extra) / 2;
      row.cells.forEach(({ entry, label, iconSize, offset }, i) => {
        const left = lx + pad + i * row.cellW;
        out.push(
          placedIconGroup(entry.primitives, left, center - iconSize / 2, iconSize, {
            role: 'legend',
            id: entry.id,
            fieldUnits: isLegendSign(entry) ? signFieldUnits(entry.primitives) : undefined,
            container: { x: lx, y: ly, w: legendW, h: legendH },
          }),
          ...drawPosterLabel(label, left + offset, center)
        );
      });
      top += row.rowH + extra;
    }
  }

  const captionY = captionInHeader ? y + availableH - legendH + 5.7 * s : y + h - 2.2 * s;
  const captionX = captionInHeader ? x + titleW : x;
  const captionEnd = x + w - (captionInHeader ? pad : 0);
  if (location) {
    out.push(
      textEl(
        captionX,
        captionY,
        truncateText(location, captionEnd - captionX - orientationW, captionSize, true),
        captionSize,
        ISO_COLORS.green,
        { fontWeight: 'bold' }
      )
    );
  }
  if (activePin) {
    out.push(
      textEl(
        captionEnd,
        captionY,
        `Orientare: ${rotationDeg}°`,
        Math.max(MIN_FONT_MM, 3 * s),
        '#374151',
        {
          anchor: 'end',
        }
      )
    );
  }
  return out;
}
