import {
  CATEGORY_BY_ID,
  type SafetyCategory,
  type SafetySign,
  type SheetLayoutId,
  SIGN_BY_CODE,
} from './catalogue';
import {
  PICTOGRAM_VIEWBOX,
  PICTOGRAMS,
  type PictogramShape,
  SAFETY_COLORS,
  type SignCode,
} from './pictograms';

export interface SignConfig {
  readonly code: SignCode;
  readonly layout: SheetLayoutId;
  readonly showTextPanel: boolean;
  readonly bilingual: boolean;
  readonly headlineRo: string;
  readonly headlineEn: string;
  readonly detailRo: string;
}

export interface SheetLayoutOption {
  readonly id: SheetLayoutId;
  readonly label: string;
  readonly shortLabel: string;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly cols: number;
  readonly rows: number;
  readonly count: number;
  readonly tileFormatLabel: string;
}

export const SHEET_LAYOUTS: readonly SheetLayoutOption[] = [
  {
    id: 'a4-portrait',
    label: 'A4 portret (1 indicator)',
    shortLabel: 'A4 portret',
    widthMm: 210,
    heightMm: 297,
    cols: 1,
    rows: 1,
    count: 1,
    tileFormatLabel: 'A4 portret (210 × 297 mm)',
  },
  {
    id: 'a4-landscape',
    label: 'A4 peisaj (1 indicator)',
    shortLabel: 'A4 peisaj',
    widthMm: 297,
    heightMm: 210,
    cols: 1,
    rows: 1,
    count: 1,
    tileFormatLabel: 'A4 peisaj (297 × 210 mm)',
  },
  {
    id: 'a4-2up',
    label: '2 pe A4 (format A5)',
    shortLabel: '2 × A5',
    widthMm: 210,
    heightMm: 297,
    cols: 1,
    rows: 2,
    count: 2,
    tileFormatLabel: '2 × A5 peisaj pe A4',
  },
  {
    id: 'a4-4up',
    label: '4 pe A4 (format A6)',
    shortLabel: '4 × A6',
    widthMm: 210,
    heightMm: 297,
    cols: 2,
    rows: 2,
    count: 4,
    tileFormatLabel: '4 × A6 portret pe A4',
  },
];

export const LAYOUT_BY_ID: Record<SheetLayoutId, SheetLayoutOption> = Object.fromEntries(
  SHEET_LAYOUTS.map((layout) => [layout.id, layout])
) as Record<SheetLayoutId, SheetLayoutOption>;

export const SHEET_FOOTER_TEXT = 'Uz interior (recomandat plastifiat) · Realizat cu ssmusor.ro';

export interface TextLineSpec {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly fontSizeMm: number;
  readonly weight: 'bold' | 'regular';
  readonly fill: string;
  readonly anchor: 'middle' | 'start';
}

export interface RectSpec {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly rx?: number;
  readonly fill?: string;
  readonly stroke?: string;
  readonly strokeWidth?: number;
}

export interface LineSpec {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly dash?: readonly [number, number];
}

export interface TileDoc {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly outerRect: RectSpec;
  readonly panelRect?: RectSpec;
  readonly detailRect?: RectSpec;
  readonly dividerLine?: LineSpec;
  readonly pictogramBox: {
    readonly x: number;
    readonly y: number;
    readonly size: number;
  };
  readonly shapes: readonly PictogramShape[];
  readonly texts: readonly TextLineSpec[];
  readonly codeLabel?: TextLineSpec;
  readonly hasOverflow: boolean;
}

export interface SheetDoc {
  readonly widthMm: number;
  readonly heightMm: number;
  readonly layout: SheetLayoutOption;
  readonly sign: SafetySign;
  readonly category: SafetyCategory;
  readonly tiles: readonly TileDoc[];
  readonly cutGuides: readonly LineSpec[];
  readonly footer?: TextLineSpec;
  readonly hasOverflow: boolean;
}

// Conservative average character-width ratios for sans-serif glyphs so SVG preview and PDF
// Liberation Sans stay within the card width without clipping.
function estimateTextWidthMm(text: string, fontSizeMm: number, weight: 'bold' | 'regular'): number {
  let units = 0;
  for (const ch of text) {
    if (ch === ' ') units += 0.3;
    else if ('ilI1|.,:;!\'"`·'.includes(ch)) units += 0.32;
    else if ('MW@#%&'.includes(ch)) units += 0.92;
    else if (ch >= 'A' && ch <= 'Z') units += 0.72;
    else if ('ĂÂÎȘȚ'.includes(ch)) units += 0.72;
    else units += 0.58;
  }
  return units * fontSizeMm * (weight === 'bold' ? 1.04 : 0.98);
}

export function sanitizeSignText(rawText: string): string {
  let out = '';
  for (let i = 0; i < rawText.length; i += 1) {
    const code = rawText.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += rawText[i]!;
    } else if (code === 0x09 || code === 0x0a || code === 0x0d) {
      out += ' ';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function wrapAllWords(
  cleaned: string,
  maxWidthMm: number,
  fontSizeMm: number,
  weight: 'bold' | 'regular'
): string[] {
  if (!cleaned) return [];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (estimateTextWidthMm(candidate, fontSizeMm, weight) <= maxWidthMm || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function wrapTextLines(
  rawText: string,
  maxWidthMm: number,
  fontSizeMm: number,
  weight: 'bold' | 'regular',
  maxLines: number
): string[] {
  const cleaned = sanitizeSignText(rawText);
  return wrapAllWords(cleaned, maxWidthMm, fontSizeMm, weight).slice(0, maxLines);
}

function truncateLineWithEllipsis(
  line: string,
  maxWidthMm: number,
  fontSizeMm: number,
  weight: 'bold' | 'regular'
): string {
  const chars = Array.from(line.trim());
  while (
    chars.length > 1 &&
    estimateTextWidthMm(`${chars.join('')}…`, fontSizeMm, weight) > maxWidthMm
  ) {
    chars.pop();
  }
  return `${chars.join('').trimEnd()}…`;
}

function fitTextBlock(
  rawText: string,
  maxWidthMm: number,
  maxFontMm: number,
  minFontMm: number,
  weight: 'bold' | 'regular',
  maxLines: number,
  hardMinFontMm = 2.0
): { lines: string[]; fontSizeMm: number; truncated: boolean } {
  const cleaned = sanitizeSignText(rawText);
  if (!cleaned) return { lines: [], fontSizeMm: minFontMm, truncated: false };

  const floor = Math.min(minFontMm, hardMinFontMm);
  for (let size = maxFontMm; size >= floor - 0.001; size -= 0.25) {
    const clampedSize = Math.max(floor, size);
    const lines = wrapAllWords(cleaned, maxWidthMm, clampedSize, weight);
    const fitsCount = lines.length <= maxLines;
    const fitsWidth = lines.every(
      (line) => estimateTextWidthMm(line, clampedSize, weight) <= maxWidthMm * 1.02
    );
    if (fitsCount && fitsWidth) {
      return { lines, fontSizeMm: Math.round(clampedSize * 100) / 100, truncated: false };
    }
  }

  const allLines = wrapAllWords(cleaned, maxWidthMm, floor, weight);
  const kept = allLines.slice(0, maxLines);
  const lastIdx = kept.length - 1;
  if (lastIdx >= 0) {
    kept[lastIdx] = truncateLineWithEllipsis(kept[lastIdx]!, maxWidthMm, floor, weight);
  }
  return {
    lines: kept,
    fontSizeMm: Math.round(floor * 100) / 100,
    truncated: true,
  };
}

function buildTile(
  x: number,
  y: number,
  w: number,
  h: number,
  config: SignConfig,
  sign: SafetySign,
  category: SafetyCategory
): TileDoc {
  const shapes = PICTOGRAMS[sign.code];
  const minDim = Math.min(w, h);
  const borderWidth = Math.max(0.7, Math.min(1.8, minDim * 0.0085));
  const cornerRadius = Math.max(2.2, Math.min(5, minDim * 0.025));
  const frameStroke = category.id === 'W' ? SAFETY_COLORS.black : category.color;

  const outerRect: RectSpec = {
    x,
    y,
    w,
    h,
    rx: cornerRadius,
    fill: SAFETY_COLORS.white,
    stroke: frameStroke,
    strokeWidth: borderWidth,
  };

  const headlineRo = sanitizeSignText(config.headlineRo);
  const headlineEn = config.bilingual ? sanitizeSignText(config.headlineEn) : '';
  const detailRo = sanitizeSignText(config.detailRo);
  const hasHeadline = Boolean(headlineRo || headlineEn);
  const hasAnyText = config.showTextPanel && Boolean(hasHeadline || detailRo);

  const codeFontSize = Math.max(2.2, Math.min(3.4, minDim * 0.018));

  if (!hasAnyText) {
    const pad = minDim * 0.08;
    const size = Math.min(w - pad * 2, h - pad * 2);
    return {
      x,
      y,
      w,
      h,
      outerRect,
      pictogramBox: {
        x: x + (w - size) / 2,
        y: y + (h - size) / 2,
        size,
      },
      shapes,
      texts: [],
      codeLabel: {
        text: sign.code,
        x: x + w - pad * 0.45,
        y: y + h - pad * 0.35,
        fontSizeMm: codeFontSize,
        weight: 'regular',
        fill: '#7b8782',
        anchor: 'middle',
      },
      hasOverflow: false,
    };
  }

  const isLandscapeTile = w > h * 1.15;
  const inset = borderWidth + Math.max(2.5, minDim * 0.032);
  const texts: TextLineSpec[] = [];
  let hasOverflow = false;

  if (isLandscapeTile) {
    const leftW = w * 0.46;
    const picPad = Math.max(4, h * 0.08);
    const picSize = Math.min(leftW - picPad * 1.5, h - picPad * 2);
    const picX = x + (leftW - picSize) / 2;
    const picY = y + (h - picSize) / 2;

    const panelX = x + leftW;
    const panelY = y + inset;
    const panelW = w - leftW - inset;
    const panelH = h - inset * 2;
    const detailRatio = !hasHeadline ? 1 : detailRo ? 0.34 : 0;
    const headerH = hasHeadline ? (detailRo ? panelH * (1 - detailRatio) : panelH) : 0;
    const detailH = detailRo ? panelH * detailRatio : 0;
    const innerPadX = Math.max(4, panelW * 0.065);
    const textMaxW = panelW - innerPadX * 2;
    const centerX = panelX + panelW / 2;

    let dividerLine: LineSpec | undefined;
    if (hasHeadline) {
      const roFit = fitTextBlock(
        headlineRo,
        textMaxW,
        Math.min(18, headerH * 0.24),
        Math.max(3.0, headerH * 0.06),
        'bold',
        headlineEn ? 3 : 4,
        2.2
      );
      const enFit = headlineEn
        ? fitTextBlock(
            headlineEn,
            textMaxW,
            Math.min(roFit.fontSizeMm * 0.72, headerH * 0.14),
            Math.max(2.5, headerH * 0.05),
            'regular',
            3,
            2.0
          )
        : { lines: [], fontSizeMm: 0, truncated: false };
      hasOverflow ||= roFit.truncated || enFit.truncated;

      const roLineH0 = roFit.fontSizeMm * 1.2;
      const enLineH0 = enFit.fontSizeMm * 1.24;
      const gapRoEn0 =
        enFit.lines.length > 0 && roFit.lines.length > 0 ? roFit.fontSizeMm * 0.55 : 0;
      const rawHeaderTextH =
        roFit.lines.length * roLineH0 + gapRoEn0 + enFit.lines.length * enLineH0;
      const headerScale = rawHeaderTextH > headerH * 0.84 ? (headerH * 0.84) / rawHeaderTextH : 1;
      const roSize = Math.round(roFit.fontSizeMm * headerScale * 100) / 100;
      const enSize = Math.round(enFit.fontSizeMm * headerScale * 100) / 100;
      const roLineH = roLineH0 * headerScale;
      const enLineH = enLineH0 * headerScale;
      const gapRoEn = gapRoEn0 * headerScale;
      const totalHeaderTextH = rawHeaderTextH * headerScale;
      let cursorY = panelY + (headerH - totalHeaderTextH) / 2;

      for (const line of roFit.lines) {
        cursorY += roLineH * 0.82;
        texts.push({
          text: line,
          x: centerX,
          y: cursorY,
          fontSizeMm: roSize,
          weight: 'bold',
          fill: category.textOnColor,
          anchor: 'middle',
        });
        cursorY += roLineH * 0.18;
      }

      if (enFit.lines.length > 0) {
        if (roFit.lines.length > 0) {
          const divY = cursorY + gapRoEn * 0.45;
          dividerLine = {
            x1: panelX + innerPadX * 2,
            y1: divY,
            x2: panelX + panelW - innerPadX * 2,
            y2: divY,
            stroke: category.id === 'W' ? 'rgba(17,17,17,0.35)' : 'rgba(255,255,255,0.45)',
            strokeWidth: 0.35,
          };
        }
        cursorY += gapRoEn;
        for (const line of enFit.lines) {
          cursorY += enLineH * 0.82;
          texts.push({
            text: line,
            x: centerX,
            y: cursorY,
            fontSizeMm: enSize,
            weight: 'regular',
            fill: category.textOnColor,
            anchor: 'middle',
          });
          cursorY += enLineH * 0.18;
        }
      }
    }

    let detailRect: RectSpec | undefined;
    if (detailRo) {
      const detailY = hasHeadline ? panelY + headerH + 2 : panelY;
      const boxH = Math.max(0, hasHeadline ? detailH - 2 : detailH);
      detailRect = {
        x: panelX,
        y: detailY,
        w: panelW,
        h: boxH,
        rx: Math.max(1.5, cornerRadius * 0.55),
        fill: '#f8f9f8',
        stroke: '#d4ddd5',
        strokeWidth: 0.45,
      };
      const detailFit = fitTextBlock(
        detailRo,
        textMaxW,
        Math.min(7.4, boxH * 0.28),
        Math.max(2.4, boxH * 0.1),
        'regular',
        hasHeadline ? 4 : 5,
        2.0
      );
      hasOverflow ||= detailFit.truncated;
      const dLineH0 = detailFit.fontSizeMm * 1.28;
      const rawDetailH = detailFit.lines.length * dLineH0;
      const dScale = rawDetailH > boxH * 0.86 ? (boxH * 0.86) / rawDetailH : 1;
      const dSize = Math.round(detailFit.fontSizeMm * dScale * 100) / 100;
      const dLineH = dLineH0 * dScale;
      const totalDetailH = rawDetailH * dScale;
      let dY = detailY + (boxH - totalDetailH) / 2;
      for (const line of detailFit.lines) {
        dY += dLineH * 0.82;
        texts.push({
          text: line,
          x: centerX,
          y: dY,
          fontSizeMm: dSize,
          weight: 'regular',
          fill: SAFETY_COLORS.black,
          anchor: 'middle',
        });
        dY += dLineH * 0.18;
      }
    }

    return {
      x,
      y,
      w,
      h,
      outerRect,
      panelRect: hasHeadline
        ? {
            x: panelX,
            y: panelY,
            w: panelW,
            h: headerH,
            rx: Math.max(1.8, cornerRadius * 0.65),
            fill: category.color,
          }
        : undefined,
      detailRect,
      dividerLine,
      pictogramBox: { x: picX, y: picY, size: picSize },
      shapes,
      texts,
      hasOverflow,
    };
  }

  const panelShare = !hasHeadline ? 0.22 : detailRo ? 0.37 : headlineEn ? 0.32 : 0.27;
  const topAreaH = h * (1 - panelShare);
  const picPad = Math.max(4, Math.min(w, topAreaH) * 0.085);
  const picSize = Math.min(w - picPad * 2, topAreaH - picPad * 1.8);
  const picX = x + (w - picSize) / 2;
  const picY = y + (topAreaH - picSize) / 2 + inset * 0.15;

  const panelX = x + inset;
  const panelY = y + topAreaH;
  const panelW = w - inset * 2;
  const panelTotalH = h - topAreaH - inset;
  const detailGap = hasHeadline && detailRo ? Math.max(1.8, panelTotalH * 0.05) : 0;
  const headerH = hasHeadline ? (detailRo ? (panelTotalH - detailGap) * 0.64 : panelTotalH) : 0;
  const detailH = detailRo ? (hasHeadline ? panelTotalH - headerH - detailGap : panelTotalH) : 0;
  const innerPadX = Math.max(3.5, panelW * 0.055);
  const textMaxW = panelW - innerPadX * 2;
  const centerX = panelX + panelW / 2;

  let dividerLine: LineSpec | undefined;
  if (hasHeadline) {
    const roFit = fitTextBlock(
      headlineRo,
      textMaxW,
      Math.min(16, headerH * 0.34),
      Math.max(2.6, headerH * 0.1),
      'bold',
      headlineEn ? 3 : 4,
      2.0
    );
    const enFit = headlineEn
      ? fitTextBlock(
          headlineEn,
          textMaxW,
          Math.min(roFit.fontSizeMm * 0.72, headerH * 0.22),
          Math.max(2.2, headerH * 0.08),
          'regular',
          3,
          1.8
        )
      : { lines: [], fontSizeMm: 0, truncated: false };
    hasOverflow ||= roFit.truncated || enFit.truncated;

    const roLineH0 = roFit.fontSizeMm * 1.18;
    const enLineH0 = enFit.fontSizeMm * 1.22;
    const gapRoEn0 = enFit.lines.length > 0 && roFit.lines.length > 0 ? roFit.fontSizeMm * 0.48 : 0;
    const rawHeaderH = roFit.lines.length * roLineH0 + gapRoEn0 + enFit.lines.length * enLineH0;
    const headerScale = rawHeaderH > headerH * 0.84 ? (headerH * 0.84) / rawHeaderH : 1;
    const roSize = Math.round(roFit.fontSizeMm * headerScale * 100) / 100;
    const enSize = Math.round(enFit.fontSizeMm * headerScale * 100) / 100;
    const roLineH = roLineH0 * headerScale;
    const enLineH = enLineH0 * headerScale;
    const gapRoEn = gapRoEn0 * headerScale;
    const totalHeaderH = rawHeaderH * headerScale;
    let cursorY = panelY + (headerH - totalHeaderH) / 2;

    for (const line of roFit.lines) {
      cursorY += roLineH * 0.82;
      texts.push({
        text: line,
        x: centerX,
        y: cursorY,
        fontSizeMm: roSize,
        weight: 'bold',
        fill: category.textOnColor,
        anchor: 'middle',
      });
      cursorY += roLineH * 0.18;
    }

    if (enFit.lines.length > 0) {
      if (roFit.lines.length > 0) {
        const divY = cursorY + gapRoEn * 0.42;
        dividerLine = {
          x1: panelX + innerPadX * 2.4,
          y1: divY,
          x2: panelX + panelW - innerPadX * 2.4,
          y2: divY,
          stroke: category.id === 'W' ? 'rgba(17,17,17,0.35)' : 'rgba(255,255,255,0.45)',
          strokeWidth: 0.35,
        };
      }
      cursorY += gapRoEn;
      for (const line of enFit.lines) {
        cursorY += enLineH * 0.82;
        texts.push({
          text: line,
          x: centerX,
          y: cursorY,
          fontSizeMm: enSize,
          weight: 'regular',
          fill: category.textOnColor,
          anchor: 'middle',
        });
        cursorY += enLineH * 0.18;
      }
    }
  }

  let detailRect: RectSpec | undefined;
  if (detailRo) {
    const detailY = hasHeadline ? panelY + headerH + detailGap : panelY;
    detailRect = {
      x: panelX,
      y: detailY,
      w: panelW,
      h: detailH,
      rx: Math.max(1.5, cornerRadius * 0.55),
      fill: '#f8f9f8',
      stroke: '#d4ddd5',
      strokeWidth: 0.45,
    };
    const detailFit = fitTextBlock(
      detailRo,
      textMaxW,
      Math.min(7.2, detailH * 0.34),
      Math.max(2.2, detailH * 0.12),
      'regular',
      3,
      1.8
    );
    hasOverflow ||= detailFit.truncated;
    const dLineH0 = detailFit.fontSizeMm * 1.25;
    const rawDetailH = detailFit.lines.length * dLineH0;
    const dScale = rawDetailH > detailH * 0.86 ? (detailH * 0.86) / rawDetailH : 1;
    const dSize = Math.round(detailFit.fontSizeMm * dScale * 100) / 100;
    const dLineH = dLineH0 * dScale;
    const totalDetailH = rawDetailH * dScale;
    let dY = detailY + (detailH - totalDetailH) / 2;
    for (const line of detailFit.lines) {
      dY += dLineH * 0.82;
      texts.push({
        text: line,
        x: centerX,
        y: dY,
        fontSizeMm: dSize,
        weight: 'regular',
        fill: SAFETY_COLORS.black,
        anchor: 'middle',
      });
      dY += dLineH * 0.18;
    }
  }

  return {
    x,
    y,
    w,
    h,
    outerRect,
    panelRect: hasHeadline
      ? {
          x: panelX,
          y: panelY,
          w: panelW,
          h: headerH,
          rx: Math.max(1.8, cornerRadius * 0.65),
          fill: category.color,
        }
      : undefined,
    detailRect,
    dividerLine,
    pictogramBox: { x: picX, y: picY, size: picSize },
    shapes,
    texts,
    hasOverflow,
  };
}

export function buildSheetDoc(config: SignConfig): SheetDoc {
  const layout = LAYOUT_BY_ID[config.layout];
  const sign = SIGN_BY_CODE[config.code];
  const category = CATEGORY_BY_ID[sign.category];
  const { widthMm, heightMm, cols, rows } = layout;

  const marginX = 9;
  const marginTop = 9;
  const footerBand = 8;
  const marginBottom = 7 + footerBand;
  const cellGap = cols > 1 || rows > 1 ? 8 : 0;

  const usableW = widthMm - marginX * 2;
  const usableH = heightMm - marginTop - marginBottom;
  const tileW = (usableW - cellGap * (cols - 1)) / cols;
  const tileH = (usableH - cellGap * (rows - 1)) / rows;

  const tiles: TileDoc[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const tx = marginX + col * (tileW + cellGap);
      const ty = marginTop + row * (tileH + cellGap);
      tiles.push(buildTile(tx, ty, tileW, tileH, config, sign, category));
    }
  }

  const cutGuides: LineSpec[] = [];
  if (rows > 1) {
    for (let r = 1; r < rows; r++) {
      const cy = marginTop + r * tileH + (r - 0.5) * cellGap;
      cutGuides.push({
        x1: 4,
        y1: cy,
        x2: widthMm - 4,
        y2: cy,
        stroke: '#94a39c',
        strokeWidth: 0.3,
        dash: [2.5, 2],
      });
    }
  }
  if (cols > 1) {
    for (let c = 1; c < cols; c++) {
      const cx = marginX + c * tileW + (c - 0.5) * cellGap;
      cutGuides.push({
        x1: cx,
        y1: 4,
        x2: cx,
        y2: heightMm - footerBand - 2,
        stroke: '#94a39c',
        strokeWidth: 0.3,
        dash: [2.5, 2],
      });
    }
  }

  return {
    widthMm,
    heightMm,
    layout,
    sign,
    category,
    tiles,
    cutGuides,
    hasOverflow: tiles.some((tile) => tile.hasOverflow),
    footer: {
      text: `${sign.code} · ${SHEET_FOOTER_TEXT}`,
      x: widthMm / 2,
      y: heightMm - 5.2,
      fontSizeMm: 2.8,
      weight: 'regular',
      fill: '#5a6962',
      anchor: 'middle',
    },
  };
}

function escapeXml(text: string): string {
  return sanitizeSignText(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderRectSvg(r: RectSpec): string {
  const attrs = [
    `x="${r.x.toFixed(2)}"`,
    `y="${r.y.toFixed(2)}"`,
    `width="${r.w.toFixed(2)}"`,
    `height="${r.h.toFixed(2)}"`,
    r.rx ? `rx="${r.rx.toFixed(2)}"` : '',
    `fill="${r.fill ?? 'none'}"`,
    r.stroke ? `stroke="${r.stroke}"` : '',
    r.strokeWidth ? `stroke-width="${r.strokeWidth.toFixed(2)}"` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return `<rect ${attrs}/>`;
}

function renderLineSvg(l: LineSpec): string {
  const attrs = [
    `x1="${l.x1.toFixed(2)}"`,
    `y1="${l.y1.toFixed(2)}"`,
    `x2="${l.x2.toFixed(2)}"`,
    `y2="${l.y2.toFixed(2)}"`,
    `stroke="${l.stroke}"`,
    `stroke-width="${l.strokeWidth.toFixed(2)}"`,
    l.dash ? `stroke-dasharray="${l.dash[0]} ${l.dash[1]}"` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return `<line ${attrs}/>`;
}

function renderTextSvg(t: TextLineSpec): string {
  const fontFamily = "Inter, 'Liberation Sans', Arial, sans-serif";
  return `<text x="${t.x.toFixed(2)}" y="${t.y.toFixed(2)}" font-family="${fontFamily}" font-size="${t.fontSizeMm.toFixed(2)}" font-weight="${t.weight === 'bold' ? '700' : '500'}" fill="${t.fill}" text-anchor="${t.anchor}">${escapeXml(t.text)}</text>`;
}

export function renderPictogramGroupSvg(
  shapes: readonly PictogramShape[],
  x: number,
  y: number,
  size: number
): string {
  const scale = size / PICTOGRAM_VIEWBOX;
  const inner = shapes
    .map((s) => {
      const attrs = [
        `d="${s.d}"`,
        `fill="${s.fill ?? 'none'}"`,
        s.stroke ? `stroke="${s.stroke}"` : '',
        s.strokeWidth ? `stroke-width="${s.strokeWidth}"` : '',
        s.lineJoin ? `stroke-linejoin="${s.lineJoin}"` : '',
        s.lineCap ? `stroke-linecap="${s.lineCap}"` : '',
        s.fillRule ? `fill-rule="${s.fillRule}"` : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `<path ${attrs}/>`;
    })
    .join('');
  return `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(5)})">${inner}</g>`;
}

function renderTileSvg(tile: TileDoc): string {
  const parts: string[] = [renderRectSvg(tile.outerRect)];
  if (tile.panelRect) parts.push(renderRectSvg(tile.panelRect));
  if (tile.detailRect) parts.push(renderRectSvg(tile.detailRect));
  if (tile.dividerLine) parts.push(renderLineSvg(tile.dividerLine));
  parts.push(
    renderPictogramGroupSvg(
      tile.shapes,
      tile.pictogramBox.x,
      tile.pictogramBox.y,
      tile.pictogramBox.size
    )
  );
  for (const text of tile.texts) parts.push(renderTextSvg(text));
  if (tile.codeLabel) parts.push(renderTextSvg(tile.codeLabel));
  return parts.join('');
}

export function renderSheetSvg(doc: SheetDoc): string {
  const parts: string[] = [
    `<rect x="0" y="0" width="${doc.widthMm}" height="${doc.heightMm}" fill="#ffffff"/>`,
    ...doc.cutGuides.map(renderLineSvg),
    ...doc.tiles.map(renderTileSvg),
  ];
  if (doc.footer) parts.push(renderTextSvg(doc.footer));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${doc.widthMm} ${doc.heightMm}" width="${doc.widthMm}mm" height="${doc.heightMm}mm" role="img" aria-label="${escapeXml(`${doc.sign.code} — ${doc.sign.titleRo}`)}">${parts.join('')}</svg>`;
}

export function renderSingleSignSvg(config: SignConfig): string {
  const sign = SIGN_BY_CODE[config.code];
  const category = CATEGORY_BY_ID[sign.category];
  const isLandscape = config.layout === 'a4-landscape' || config.layout === 'a4-2up';
  const hasText =
    config.showTextPanel &&
    Boolean(
      config.headlineRo.trim() ||
      (config.bilingual && config.headlineEn.trim()) ||
      config.detailRo.trim()
    );
  const widthMm = hasText ? (isLandscape ? 260 : 200) : 200;
  const heightMm = hasText ? (isLandscape ? 170 : 268) : 200;
  const pad = 4;
  const tile = buildTile(pad, pad, widthMm - pad * 2, heightMm - pad * 2, config, sign, category);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${widthMm} ${heightMm}" width="${widthMm}mm" height="${heightMm}mm">${renderTileSvg(tile)}</svg>`;
}

export function renderPictogramThumbSvg(code: SignCode): string {
  const shapes = PICTOGRAMS[code];
  const inner = shapes
    .map((s) => {
      const attrs = [
        `d="${s.d}"`,
        `fill="${s.fill ?? 'none'}"`,
        s.stroke ? `stroke="${s.stroke}"` : '',
        s.strokeWidth ? `stroke-width="${s.strokeWidth}"` : '',
        s.lineJoin ? `stroke-linejoin="${s.lineJoin}"` : '',
        s.lineCap ? `stroke-linecap="${s.lineCap}"` : '',
        s.fillRule ? `fill-rule="${s.fillRule}"` : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `<path ${attrs}/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PICTOGRAM_VIEWBOX} ${PICTOGRAM_VIEWBOX}" aria-hidden="true">${inner}</svg>`;
}

export function buildExportFileName(config: SignConfig, ext: 'pdf' | 'svg'): string {
  const sign = SIGN_BY_CODE[config.code];
  const slug = sign.titleRo
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return `indicator-${sign.code.toLowerCase()}-${slug}-${config.layout}.${ext}`;
}
