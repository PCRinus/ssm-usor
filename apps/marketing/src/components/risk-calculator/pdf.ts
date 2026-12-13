import fontkit from '@pdf-lib/fontkit';
import {
  isUnacceptableRiskLevel,
  maxAcceptableGlobalRiskLevel,
  type WorkSystemComponent,
  workSystemComponentLabels,
} from '@ssm-usor/contracts/risk-levels';
import { PDFDocument, type PDFFont, type PDFPage, rgb } from 'pdf-lib';

import { loadLiberationSansFonts, type PdfFontBytes } from '../../lib/pdfFonts';
import { calculatorUi } from './copy';
import {
  type CalculatorFactor,
  computeSummary,
  factorCode,
  factorCountLabel,
  formatRomanianDecimal,
  formatRomanianPercent,
  type RiskSummary,
  shortGravityLabel,
  shortProbabilityLabel,
} from './model';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 36;
const MARGIN_TOP = 38;
const FOOTER_H = 26;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const MIN_Y = FOOTER_H + 16;

const C = {
  ink: rgb(0x18 / 255, 0x34 / 255, 0x2e / 255),
  muted: rgb(0x56 / 255, 0x64 / 255, 0x5e / 255),
  border: rgb(0xcb / 255, 0xd5 / 255, 0xce / 255),
  rowRule: rgb(0xe4 / 255, 0xe9 / 255, 0xe4 / 255),
  tableHead: rgb(0xef / 255, 0xf2 / 255, 0xec / 255),
  cream: rgb(0xf8 / 255, 0xf7 / 255, 0xf1 / 255),
  white: rgb(1, 1, 1),
  okBg: rgb(0xef / 255, 0xf6 / 255, 0xdc / 255),
  okBorder: rgb(0xbf / 255, 0xd9 / 255, 0x8a / 255),
  okText: rgb(0x2e / 255, 0x47 / 255, 0x12 / 255),
  okBar: rgb(0x2a / 255, 0x6f / 255, 0x5c / 255),
  highBg: rgb(0xfd / 255, 0xec / 255, 0xea / 255),
  highRowBg: rgb(0xff / 255, 0xf8 / 255, 0xf7 / 255),
  highBorder: rgb(0xef / 255, 0xb3 / 255, 0xad / 255),
  highText: rgb(0x8c / 255, 0x1c / 255, 0x13 / 255),
  highBar: rgb(0xc8 / 255, 0x4b / 255, 0x31 / 255),
  thresholdLine: rgb(0xb4 / 255, 0x23 / 255, 0x18 / 255),
  trackBg: rgb(0xed / 255, 0xf0 / 255, 0xeb / 255),
  axis: rgb(0x8a / 255, 0x97 / 255, 0x8f / 255),
} as const;

const COMPONENT_COLORS: Record<WorkSystemComponent, ReturnType<typeof rgb>> = {
  means_of_production: rgb(0x18 / 255, 0x34 / 255, 0x2e / 255),
  work_environment: rgb(0x2a / 255, 0x6f / 255, 0x5c / 255),
  work_task: rgb(0x6b / 255, 0x8f / 255, 0x3c / 255),
  executant: rgb(0x4a / 255, 0x6b / 255, 0x8a / 255),
};

export type { PdfFontBytes };

export interface RiskReportPdfInput {
  readonly jobPosition: string;
  readonly factors: readonly CalculatorFactor[];
}

export interface ExportRiskReportPdfOptions {
  readonly fonts?: PdfFontBytes;
}

function sanitizePdfText(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += text[i]!;
    } else if (code === 0x09 || code === 0x0a || code === 0x0d) {
      out += ' ';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function truncateToWidth(
  text: string,
  measure: (candidate: string) => number,
  maxWidth: number
): string {
  const clean = sanitizePdfText(text);
  if (!clean) return '';
  if (measure(clean) <= maxWidth) return clean;
  const ellipsis = '…';
  if (measure(ellipsis) > maxWidth) return '';

  const chars = Array.from(clean);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = chars.slice(0, mid).join('').trimEnd() + ellipsis;
    if (measure(candidate) <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return low > 0 ? chars.slice(0, low).join('').trimEnd() + ellipsis : ellipsis;
}

export function selectChartCodeIndices(
  count: number,
  slotW: number,
  maxCodeW: number,
  minGap = 3
): number[] {
  if (count <= 0) return [];
  const required = maxCodeW + minGap;
  const step = Math.max(1, Math.ceil(required / slotW));
  const indices: number[] = [];
  for (let i = 0; i < count; i += step) {
    indices.push(i);
  }
  const lastIndex = count - 1;
  const prev = indices.at(-1);
  if (prev !== undefined && prev !== lastIndex && (lastIndex - prev) * slotW >= required) {
    indices.push(lastIndex);
  }
  return indices;
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = sanitizePdfText(text);
  if (!clean) return ['-'];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  const pushOversizedWord = (word: string) => {
    let chunk = '';
    for (const ch of Array.from(word)) {
      const candidate = chunk + ch;
      if (chunk && font.widthOfTextAtSize(candidate, size) > maxWidth) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = candidate;
      }
    }
    if (chunk) current = chunk;
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) {
      lines.push(current);
      current = '';
    }
    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      current = word;
    } else {
      pushOversizedWord(word);
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['-'];
}

function drawDashedHorizontalLine(
  page: PDFPage,
  x1: number,
  x2: number,
  y: number,
  color: ReturnType<typeof rgb>,
  thickness = 1.2,
  dashLen = 5,
  gapLen = 3
): void {
  let x = x1;
  while (x < x2) {
    const end = Math.min(x + dashLen, x2);
    page.drawLine({
      start: { x, y },
      end: { x: end, y },
      thickness,
      color,
    });
    x += dashLen + gapLen;
  }
}

class ReportCursor {
  readonly doc: PDFDocument;
  readonly regular: PDFFont;
  readonly bold: PDFFont;
  page: PDFPage;
  y: number;

  constructor(doc: PDFDocument, regular: PDFFont, bold: PDFFont) {
    this.doc = doc;
    this.regular = regular;
    this.bold = bold;
    this.page = doc.addPage([PAGE_W, PAGE_H]);
    this.y = PAGE_H - MARGIN_TOP;
  }

  addPage(): void {
    this.page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.y = PAGE_H - MARGIN_TOP;
  }

  ensureSpace(heightNeeded: number): boolean {
    if (this.y - heightNeeded < MIN_Y) {
      this.addPage();
      return true;
    }
    return false;
  }
}

function drawFactorChart(
  cursor: ReportCursor,
  jobPosition: string,
  factors: readonly CalculatorFactor[],
  summary: RiskSummary
): void {
  const count = factors.length;
  const chartH = 228;
  cursor.ensureSpace(chartH + 14);

  const boxTop = cursor.y;
  const boxBottom = boxTop - chartH;
  cursor.page.drawRectangle({
    x: MARGIN_X,
    y: boxBottom,
    width: CONTENT_W,
    height: chartH,
    color: C.white,
    borderColor: C.border,
    borderWidth: 0.75,
  });

  const padL = 38;
  const padR = 64;
  const plotLeft = MARGIN_X + padL;
  const plotRight = MARGIN_X + CONTENT_W - padR;
  const plotW = plotRight - plotLeft;
  const plotTop = boxTop - 48;
  const plotBottom = boxBottom + 40;
  const plotH = plotTop - plotBottom;

  let pillX = MARGIN_X + CONTENT_W - 14;
  if (summary.globalLevel !== null) {
    const pillText = `Nivel global Nr = ${formatRomanianDecimal(summary.globalLevel)}`;
    const pillW = cursor.bold.widthOfTextAtSize(pillText, 8.5) + 16;
    const pillH = 18;
    pillX = MARGIN_X + CONTENT_W - 14 - pillW;
    const pillY = boxTop - 26;
    cursor.page.drawRectangle({
      x: pillX,
      y: pillY,
      width: pillW,
      height: pillH,
      color: summary.isOverLimit ? C.highBg : C.okBg,
      borderColor: summary.isOverLimit ? C.highBorder : C.okBorder,
      borderWidth: 0.75,
    });
    cursor.page.drawText(pillText, {
      x: pillX + 8,
      y: pillY + 5.5,
      size: 8.5,
      font: cursor.bold,
      color: summary.isOverLimit ? C.highText : C.okText,
    });
  }

  cursor.page.drawText(calculatorUi.factorChartTitle, {
    x: MARGIN_X + 14,
    y: boxTop - 20,
    size: 11,
    font: cursor.bold,
    color: C.ink,
  });

  const subtitleMaxW =
    summary.globalLevel !== null ? Math.max(120, pillX - 10 - (MARGIN_X + 14)) : CONTENT_W - 28;
  const rawSubtitle = jobPosition.trim()
    ? `Post de lucru: ${sanitizePdfText(jobPosition)}`
    : 'Niveluri parțiale calculate prin grila 7×6 (Metoda I.N.C.D.P.M.)';
  const subtitle = truncateToWidth(
    rawSubtitle,
    (candidate) => cursor.regular.widthOfTextAtSize(candidate, 8.5),
    subtitleMaxW
  );
  cursor.page.drawText(subtitle, {
    x: MARGIN_X + 14,
    y: boxTop - 33,
    size: 8.5,
    font: cursor.regular,
    color: C.muted,
  });

  const yForValue = (value: number) => plotBottom + (value / 7) * plotH;

  for (let lvl = 0; lvl <= 7; lvl += 1) {
    const gy = yForValue(lvl);
    cursor.page.drawLine({
      start: { x: plotLeft, y: gy },
      end: { x: plotRight, y: gy },
      thickness: lvl === 0 ? 0.9 : 0.5,
      color: lvl === 0 ? C.axis : C.rowRule,
    });
    if (lvl >= 1) {
      const label = String(lvl);
      const tw = cursor.regular.widthOfTextAtSize(label, 8);
      cursor.page.drawText(label, {
        x: plotLeft - 7 - tw,
        y: gy - 2.5,
        size: 8,
        font: cursor.regular,
        color: C.muted,
      });
    }
  }

  if (count === 0) {
    const emptyMsg = 'Nu există factori de risc introduși.';
    const tw = cursor.regular.widthOfTextAtSize(emptyMsg, 9.5);
    cursor.page.drawText(emptyMsg, {
      x: plotLeft + (plotW - tw) / 2,
      y: yForValue(5.2),
      size: 9.5,
      font: cursor.regular,
      color: C.muted,
    });
  } else {
    const slotW = plotW / count;
    const barW = Math.max(2, Math.min(26, slotW * 0.62));
    const codeFont = count > 36 ? 6.5 : count > 18 ? 7 : 8;
    const valFont = count > 45 ? 5.5 : count > 24 ? 7 : 8;
    const widestCodeW = cursor.regular.widthOfTextAtSize(factorCode(count - 1), codeFont);
    const visibleCodeIndices = new Set(selectChartCodeIndices(count, slotW, widestCodeW, 3));
    const widestValW = cursor.bold.widthOfTextAtSize('7', valFont);
    const drawValues = slotW >= widestValW + 2;

    for (let i = 0; i < count; i += 1) {
      const level = summary.levels[i]!;
      const centerX = plotLeft + slotW * i + slotW / 2;
      const barH = Math.max(2, (level / 7) * plotH);
      const unacceptable = isUnacceptableRiskLevel(level);
      cursor.page.drawRectangle({
        x: centerX - barW / 2,
        y: plotBottom,
        width: barW,
        height: barH,
        color: unacceptable ? C.highBar : C.okBar,
      });

      if (drawValues) {
        const valStr = String(level);
        const vw = cursor.bold.widthOfTextAtSize(valStr, valFont);
        cursor.page.drawText(valStr, {
          x: centerX - vw / 2,
          y: plotBottom + barH + 3,
          size: valFont,
          font: cursor.bold,
          color: unacceptable ? C.highText : C.ink,
        });
      }

      if (visibleCodeIndices.has(i)) {
        const code = factorCode(i);
        const cw = cursor.regular.widthOfTextAtSize(code, codeFont);
        cursor.page.drawText(code, {
          x: centerX - cw / 2,
          y: plotBottom - 11,
          size: codeFont,
          font: cursor.regular,
          color: C.muted,
        });
      }
    }
  }

  const thresholdDecimal = formatRomanianDecimal(maxAcceptableGlobalRiskLevel);
  const thresholdY = yForValue(maxAcceptableGlobalRiskLevel);
  drawDashedHorizontalLine(cursor.page, plotLeft, plotRight, thresholdY, C.thresholdLine, 1.1);
  const tagText = `Prag ${thresholdDecimal}`;
  const tagW = cursor.bold.widthOfTextAtSize(tagText, 7.5) + 10;
  const tagX = plotRight + 6;
  const tagY = thresholdY - 7;
  cursor.page.drawRectangle({
    x: tagX,
    y: tagY,
    width: tagW,
    height: 14,
    color: C.highBg,
    borderColor: C.highBorder,
    borderWidth: 0.6,
  });
  cursor.page.drawText(tagText, {
    x: tagX + 5,
    y: tagY + 4,
    size: 7.5,
    font: cursor.bold,
    color: C.highText,
  });

  const legendY = boxBottom + 12;
  cursor.page.drawRectangle({
    x: plotLeft,
    y: legendY,
    width: 8,
    height: 8,
    color: C.okBar,
  });
  cursor.page.drawText('Nivel acceptabil (1-3)', {
    x: plotLeft + 12,
    y: legendY + 1,
    size: 8,
    font: cursor.regular,
    color: C.muted,
  });
  cursor.page.drawRectangle({
    x: plotLeft + 114,
    y: legendY,
    width: 8,
    height: 8,
    color: C.highBar,
  });
  cursor.page.drawText('Nivel inacceptabil (4-7)', {
    x: plotLeft + 126,
    y: legendY + 1,
    size: 8,
    font: cursor.regular,
    color: C.muted,
  });
  drawDashedHorizontalLine(
    cursor.page,
    plotLeft + 236,
    plotLeft + 252,
    legendY + 4,
    C.thresholdLine,
    1.1,
    4,
    2
  );
  cursor.page.drawText(`Prag de acceptabilitate (${thresholdDecimal})`, {
    x: plotLeft + 257,
    y: legendY + 1,
    size: 8,
    font: cursor.regular,
    color: C.muted,
  });

  cursor.y = boxBottom - 14;
}

function drawComponentChart(cursor: ReportCursor, jobPosition: string, summary: RiskSummary): void {
  const rowCount = summary.componentBreakdown.length;
  const rowStep = 28;
  const chartH = 66 + rowCount * rowStep;
  cursor.ensureSpace(chartH + 14);

  const boxTop = cursor.y;
  const boxBottom = boxTop - chartH;
  cursor.page.drawRectangle({
    x: MARGIN_X,
    y: boxBottom,
    width: CONTENT_W,
    height: chartH,
    color: C.white,
    borderColor: C.border,
    borderWidth: 0.75,
  });

  cursor.page.drawText(calculatorUi.componentChartTitle, {
    x: MARGIN_X + 14,
    y: boxTop - 20,
    size: 11,
    font: cursor.bold,
    color: C.ink,
  });

  const totalSuffix = `Total: ${factorCountLabel(summary.totalCount)}`;
  let subtitle = totalSuffix;
  if (jobPosition.trim()) {
    const suffixWithDot = ` · ${totalSuffix}`;
    const maxJobW = CONTENT_W - 28 - cursor.regular.widthOfTextAtSize(suffixWithDot, 8.5);
    const jobPart = truncateToWidth(
      `Post de lucru: ${sanitizePdfText(jobPosition)}`,
      (candidate) => cursor.regular.widthOfTextAtSize(candidate, 8.5),
      Math.max(80, maxJobW)
    );
    subtitle = `${jobPart}${suffixWithDot}`;
  }
  cursor.page.drawText(subtitle, {
    x: MARGIN_X + 14,
    y: boxTop - 33,
    size: 8.5,
    font: cursor.regular,
    color: C.muted,
  });

  const plotLeft = MARGIN_X + 122;
  const plotRight = MARGIN_X + CONTENT_W - 102;
  const plotW = plotRight - plotLeft;
  const barsTop = boxTop - 48;
  const barsBottom = barsTop - rowCount * rowStep + 6;

  for (const pct of [0, 25, 50, 75, 100]) {
    const gx = plotLeft + (pct / 100) * plotW;
    cursor.page.drawLine({
      start: { x: gx, y: barsTop + 2 },
      end: { x: gx, y: barsBottom },
      thickness: pct === 0 ? 0.8 : 0.5,
      color: pct === 0 ? C.axis : C.rowRule,
    });
    const label = `${pct}%`;
    const lw = cursor.regular.widthOfTextAtSize(label, 7.5);
    cursor.page.drawText(label, {
      x: gx - lw / 2,
      y: barsBottom - 11,
      size: 7.5,
      font: cursor.regular,
      color: C.muted,
    });
  }

  summary.componentBreakdown.forEach((item, index) => {
    const barH = 15;
    const barY = barsTop - index * rowStep - barH - 4;
    const labelW = cursor.bold.widthOfTextAtSize(item.label, 8.5);
    cursor.page.drawText(item.label, {
      x: plotLeft - 8 - labelW,
      y: barY + 4.5,
      size: 8.5,
      font: cursor.bold,
      color: C.ink,
    });

    cursor.page.drawRectangle({
      x: plotLeft,
      y: barY,
      width: plotW,
      height: barH,
      color: C.trackBg,
    });

    if (item.share > 0) {
      cursor.page.drawRectangle({
        x: plotLeft,
        y: barY,
        width: Math.max(3, (item.share / 100) * plotW),
        height: barH,
        color: COMPONENT_COLORS[item.component],
      });
    }

    const valText = `${formatRomanianPercent(item.share)} (${factorCountLabel(item.count)})`;
    cursor.page.drawText(valText, {
      x: plotRight + 8,
      y: barY + 4.5,
      size: 8,
      font: cursor.bold,
      color: C.ink,
    });
  });

  cursor.y = boxBottom - 14;
}

export async function exportRiskReportPdf(
  input: RiskReportPdfInput,
  options?: ExportRiskReportPdfOptions
): Promise<Uint8Array> {
  const fonts = options?.fonts ?? (await loadLiberationSansFonts());
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  const regular = await pdfDoc.embedFont(fonts.regular, { subset: true });
  const bold = await pdfDoc.embedFont(fonts.bold, { subset: true });

  const jobClean = sanitizePdfText(input.jobPosition);
  pdfDoc.setTitle(
    jobClean ? `Evaluare nivel de risc global: ${jobClean}` : 'Evaluare nivel de risc global'
  );
  pdfDoc.setCreator('SSM Ușor (ssmusor.ro)');

  const summary = computeSummary(input.factors);
  const cursor = new ReportCursor(pdfDoc, regular, bold);

  cursor.page.drawText(calculatorUi.printMetaPrefix.toUpperCase(), {
    x: MARGIN_X,
    y: cursor.y,
    size: 8,
    font: bold,
    color: C.muted,
  });
  cursor.y -= 18;

  const titleText = jobClean
    ? `Post de lucru: ${jobClean}`
    : 'Calcul nivel de risc global (Metoda I.N.C.D.P.M.)';
  const titleLines = wrapText(titleText, bold, 16, CONTENT_W);
  for (const line of titleLines) {
    cursor.page.drawText(line, {
      x: MARGIN_X,
      y: cursor.y,
      size: 16,
      font: bold,
      color: C.ink,
    });
    cursor.y -= 20;
  }

  cursor.page.drawLine({
    start: { x: MARGIN_X, y: cursor.y + 8 },
    end: { x: MARGIN_X + CONTENT_W, y: cursor.y + 8 },
    thickness: 1.5,
    color: C.ink,
  });
  cursor.y -= 10;

  const summaryH = 88;
  const summaryTop = cursor.y;
  const summaryBottom = summaryTop - summaryH;
  cursor.page.drawRectangle({
    x: MARGIN_X,
    y: summaryBottom,
    width: CONTENT_W,
    height: summaryH,
    color: C.cream,
    borderColor: C.border,
    borderWidth: 0.75,
  });

  const col1X = MARGIN_X + 14;
  const col2X = MARGIN_X + 210;
  const col3X = MARGIN_X + 340;

  cursor.page.drawText('Nivel de risc global (Nr)', {
    x: col1X,
    y: summaryTop - 18,
    size: 8.5,
    font: bold,
    color: C.muted,
  });

  const globalDisplay =
    summary.globalLevel === null ? '-' : formatRomanianDecimal(summary.globalLevel);
  cursor.page.drawText(globalDisplay, {
    x: col1X,
    y: summaryTop - 48,
    size: 26,
    font: bold,
    color: C.ink,
  });

  const statusText =
    summary.globalLevel === null
      ? calculatorUi.summaryEmptyPill
      : summary.isOverLimit
        ? calculatorUi.summaryOverLimitPill
        : calculatorUi.summaryAcceptablePill;
  const globalW = bold.widthOfTextAtSize(globalDisplay, 26);
  const pillX = col1X + globalW + 10;
  const pillY = summaryTop - 44;
  const pillW = bold.widthOfTextAtSize(statusText, 8) + 14;
  cursor.page.drawRectangle({
    x: pillX,
    y: pillY,
    width: pillW,
    height: 17,
    color: summary.globalLevel === null ? C.white : summary.isOverLimit ? C.highBg : C.okBg,
    borderColor:
      summary.globalLevel === null ? C.border : summary.isOverLimit ? C.highBorder : C.okBorder,
    borderWidth: 0.75,
  });
  cursor.page.drawText(statusText, {
    x: pillX + 7,
    y: pillY + 5,
    size: 8,
    font: bold,
    color: summary.globalLevel === null ? C.muted : summary.isOverLimit ? C.highText : C.okText,
  });

  cursor.page.drawText(calculatorUi.summaryThresholdFootnote, {
    x: col1X,
    y: summaryBottom + 12,
    size: 7.5,
    font: regular,
    color: C.muted,
  });

  for (const rx of [col2X - 12, col3X - 12]) {
    cursor.page.drawLine({
      start: { x: rx, y: summaryTop - 12 },
      end: { x: rx, y: summaryBottom + 12 },
      thickness: 0.6,
      color: C.border,
    });
  }

  cursor.page.drawText(calculatorUi.summaryTotalLabel, {
    x: col2X,
    y: summaryTop - 18,
    size: 8,
    font: regular,
    color: C.muted,
  });
  cursor.page.drawText(String(summary.totalCount), {
    x: col2X,
    y: summaryTop - 37,
    size: 16,
    font: bold,
    color: C.ink,
  });
  cursor.page.drawText(calculatorUi.summaryUnacceptableLabel, {
    x: col2X,
    y: summaryTop - 55,
    size: 8,
    font: regular,
    color: C.muted,
  });
  cursor.page.drawText(String(summary.unacceptable.length), {
    x: col2X,
    y: summaryTop - 74,
    size: 16,
    font: bold,
    color: summary.unacceptable.length > 0 ? C.highText : C.ink,
  });

  cursor.page.drawText('Ponderi pe elemente', {
    x: col3X,
    y: summaryTop - 18,
    size: 8,
    font: bold,
    color: C.muted,
  });
  summary.componentBreakdown.forEach((item, idx) => {
    const sy = summaryTop - 33 - idx * 14;
    cursor.page.drawText(item.label, {
      x: col3X,
      y: sy,
      size: 8,
      font: regular,
      color: C.muted,
    });
    const val = `${formatRomanianPercent(item.share)} (${item.count})`;
    const vw = bold.widthOfTextAtSize(val, 8);
    cursor.page.drawText(val, {
      x: MARGIN_X + CONTENT_W - 12 - vw,
      y: sy,
      size: 8,
      font: bold,
      color: C.ink,
    });
  });

  cursor.y = summaryBottom - 14;

  if (summary.unacceptable.length > 0) {
    const itemEntries = summary.unacceptable.map((item) => {
      const desc = sanitizePdfText(item.factor.description);
      const comp = workSystemComponentLabels[item.factor.component];
      const text = desc ? `${desc} (${comp})` : comp;
      const prefix = `${item.code} (Nivel ${item.level}): `;
      return wrapText(prefix + text, regular, 8.5, CONTENT_W - 24);
    });

    const totalLines = itemEntries.reduce((sum, lines) => sum + lines.length, 0);
    const boxH = 26 + totalLines * 11.5 + itemEntries.length * 3;

    if (cursor.y - boxH >= MIN_Y) {
      const top = cursor.y;
      const bottom = top - boxH;
      cursor.page.drawRectangle({
        x: MARGIN_X,
        y: bottom,
        width: CONTENT_W,
        height: boxH,
        color: C.highBg,
        borderColor: C.highBorder,
        borderWidth: 0.75,
      });
      cursor.page.drawText(calculatorUi.unacceptableTitle, {
        x: MARGIN_X + 12,
        y: top - 16,
        size: 9,
        font: bold,
        color: C.highText,
      });
      let ly = top - 30;
      for (const lines of itemEntries) {
        for (const line of lines) {
          cursor.page.drawText(line, {
            x: MARGIN_X + 12,
            y: ly,
            size: 8.5,
            font: regular,
            color: C.ink,
          });
          ly -= 11.5;
        }
        ly -= 3;
      }
      cursor.y = bottom - 14;
    } else {
      const firstEntryH = (itemEntries[0]?.length ?? 1) * 11.5 + 4;
      cursor.ensureSpace(14 + firstEntryH + 6);
      cursor.page.drawText(calculatorUi.unacceptableTitle, {
        x: MARGIN_X,
        y: cursor.y,
        size: 9.5,
        font: bold,
        color: C.highText,
      });
      cursor.y -= 14;
      for (const lines of itemEntries) {
        cursor.ensureSpace(lines.length * 11.5 + 4);
        for (const line of lines) {
          cursor.page.drawText(line, {
            x: MARGIN_X + 6,
            y: cursor.y,
            size: 8.5,
            font: regular,
            color: C.ink,
          });
          cursor.y -= 11.5;
        }
        cursor.y -= 3;
      }
      cursor.y -= 8;
    }
  }

  const cols = [
    { label: 'Cod', w: 32, align: 'center' as const },
    { label: 'Componentă', w: 96, align: 'left' as const },
    { label: 'Factor de risc', w: 201, align: 'left' as const },
    { label: 'Gravitate', w: 82, align: 'left' as const },
    { label: 'Probabilitate', w: 74, align: 'left' as const },
    { label: 'Nivel', w: CONTENT_W - (32 + 96 + 201 + 82 + 74), align: 'center' as const },
  ];

  const colX: number[] = [];
  let runningX = MARGIN_X;
  for (const col of cols) {
    colX.push(runningX);
    runningX += col.w;
  }

  const cellFont = 8;
  const lineH = 10.5;
  const padY = 5.5;
  const headH = 22;

  const preparedRows = input.factors.map((factor, index) => {
    const code = factorCode(index);
    const level = summary.levels[index]!;
    const high = isUnacceptableRiskLevel(level);
    const compLines = wrapText(
      workSystemComponentLabels[factor.component],
      regular,
      cellFont,
      cols[1]!.w - 10
    );
    const descLines = wrapText(
      factor.description.trim() || '-',
      regular,
      cellFont,
      cols[2]!.w - 10
    );
    const gravLines = wrapText(
      `${factor.gravityClass}: ${shortGravityLabel(factor.gravityClass)}`,
      regular,
      cellFont,
      cols[3]!.w - 10
    );
    const probLines = wrapText(
      `${factor.probabilityClass}: ${shortProbabilityLabel(factor.probabilityClass)}`,
      regular,
      cellFont,
      cols[4]!.w - 10
    );
    const maxLines = Math.max(
      1,
      compLines.length,
      descLines.length,
      gravLines.length,
      probLines.length
    );
    const rowH = Math.max(20, maxLines * lineH + padY * 2);
    return { code, level, high, compLines, descLines, gravLines, probLines, rowH };
  });

  const firstRowH = preparedRows[0]?.rowH ?? 24;
  cursor.ensureSpace(14 + headH + firstRowH + 4);
  cursor.page.drawText('Factori de risc identificați', {
    x: MARGIN_X,
    y: cursor.y,
    size: 11.5,
    font: bold,
    color: C.ink,
  });
  cursor.y -= 14;

  const drawTableHeader = () => {
    const top = cursor.y;
    const bottom = top - headH;
    cursor.page.drawRectangle({
      x: MARGIN_X,
      y: bottom,
      width: CONTENT_W,
      height: headH,
      color: C.tableHead,
      borderColor: C.border,
      borderWidth: 0.75,
    });
    cols.forEach((col, i) => {
      if (i > 0) {
        cursor.page.drawLine({
          start: { x: colX[i]!, y: top },
          end: { x: colX[i]!, y: bottom },
          thickness: 0.5,
          color: C.border,
        });
      }
      const tw = bold.widthOfTextAtSize(col.label, 8);
      const tx = col.align === 'center' ? colX[i]! + (col.w - tw) / 2 : colX[i]! + 5;
      cursor.page.drawText(col.label, {
        x: tx,
        y: bottom + 7.5,
        size: 8,
        font: bold,
        color: C.ink,
      });
    });
    cursor.y = bottom;
  };

  drawTableHeader();

  if (preparedRows.length === 0) {
    const rowH = 24;
    cursor.page.drawRectangle({
      x: MARGIN_X,
      y: cursor.y - rowH,
      width: CONTENT_W,
      height: rowH,
      color: C.white,
      borderColor: C.border,
      borderWidth: 0.6,
    });
    cursor.page.drawText('Nu există factori de risc în tabel.', {
      x: MARGIN_X + 8,
      y: cursor.y - 15,
      size: 8.5,
      font: regular,
      color: C.muted,
    });
    cursor.y -= rowH;
  } else {
    for (const row of preparedRows) {
      if (cursor.ensureSpace(row.rowH + 2)) {
        drawTableHeader();
      }

      const top = cursor.y;
      const bottom = top - row.rowH;

      cursor.page.drawRectangle({
        x: MARGIN_X,
        y: bottom,
        width: CONTENT_W,
        height: row.rowH,
        color: row.high ? C.highRowBg : C.white,
        borderColor: C.border,
        borderWidth: 0.6,
      });

      if (row.high) {
        cursor.page.drawRectangle({
          x: colX[5]!,
          y: bottom + 0.5,
          width: cols[5]!.w - 0.5,
          height: row.rowH - 1,
          color: C.highBg,
        });
      }

      for (let i = 1; i < cols.length; i += 1) {
        cursor.page.drawLine({
          start: { x: colX[i]!, y: top },
          end: { x: colX[i]!, y: bottom },
          thickness: 0.5,
          color: C.border,
        });
      }

      const codeW = bold.widthOfTextAtSize(row.code, cellFont);
      cursor.page.drawText(row.code, {
        x: colX[0]! + (cols[0]!.w - codeW) / 2,
        y: top - padY - 7.5,
        size: cellFont,
        font: bold,
        color: C.ink,
      });

      const drawCellLines = (lines: string[], ci: number) => {
        lines.forEach((line, li) => {
          cursor.page.drawText(line, {
            x: colX[ci]! + 5,
            y: top - padY - 7.5 - li * lineH,
            size: cellFont,
            font: regular,
            color: C.ink,
          });
        });
      };

      drawCellLines(row.compLines, 1);
      drawCellLines(row.descLines, 2);
      drawCellLines(row.gravLines, 3);
      drawCellLines(row.probLines, 4);

      const lvlStr = String(row.level);
      const lvlW = bold.widthOfTextAtSize(lvlStr, 9);
      cursor.page.drawText(lvlStr, {
        x: colX[5]! + (cols[5]!.w - lvlW) / 2,
        y: top - padY - 8,
        size: 9,
        font: bold,
        color: row.high ? C.highText : C.ink,
      });

      cursor.y = bottom;
    }
  }

  const footH = 22;
  if (cursor.ensureSpace(footH + 4)) {
    drawTableHeader();
  }
  const footTop = cursor.y;
  const footBottom = footTop - footH;
  cursor.page.drawRectangle({
    x: MARGIN_X,
    y: footBottom,
    width: CONTENT_W,
    height: footH,
    color: C.cream,
    borderColor: C.border,
    borderWidth: 0.75,
  });
  cursor.page.drawRectangle({
    x: colX[5]!,
    y: footBottom + 0.5,
    width: cols[5]!.w - 0.5,
    height: footH - 1,
    color: summary.globalLevel === null ? C.cream : summary.isOverLimit ? C.highBg : C.okBg,
  });
  cursor.page.drawLine({
    start: { x: colX[5]!, y: footTop },
    end: { x: colX[5]!, y: footBottom },
    thickness: 0.6,
    color: C.border,
  });
  cursor.page.drawText(`Nivel de risc global (Nr): ${statusText}`, {
    x: MARGIN_X + 6,
    y: footBottom + 7.5,
    size: 8.5,
    font: bold,
    color: C.ink,
  });
  const gValW = bold.widthOfTextAtSize(globalDisplay, 9);
  cursor.page.drawText(globalDisplay, {
    x: colX[5]! + (cols[5]!.w - gValW) / 2,
    y: footBottom + 7,
    size: 9,
    font: bold,
    color: summary.globalLevel === null ? C.muted : summary.isOverLimit ? C.highText : C.okText,
  });
  cursor.y = footBottom - 18;

  drawFactorChart(cursor, input.jobPosition, input.factors, summary);
  drawComponentChart(cursor, input.jobPosition, summary);

  const disclaimerLines = wrapText(calculatorUi.disclaimer, regular, 7.5, CONTENT_W);
  cursor.ensureSpace(disclaimerLines.length * 10 + 4);
  for (const line of disclaimerLines) {
    cursor.page.drawText(line, {
      x: MARGIN_X,
      y: cursor.y,
      size: 7.5,
      font: regular,
      color: C.muted,
    });
    cursor.y -= 10;
  }

  const pages = pdfDoc.getPages();
  const totalPages = pages.length;
  pages.forEach((page, index) => {
    page.drawLine({
      start: { x: MARGIN_X, y: FOOTER_H + 6 },
      end: { x: MARGIN_X + CONTENT_W, y: FOOTER_H + 6 },
      thickness: 0.5,
      color: C.rowRule,
    });
    page.drawText('Metoda I.N.C.D.P.M. București · Realizat cu ssmusor.ro', {
      x: MARGIN_X,
      y: 14,
      size: 7.5,
      font: regular,
      color: C.muted,
    });
    const pageNum = `Pagina ${index + 1} / ${totalPages}`;
    const pw = regular.widthOfTextAtSize(pageNum, 7.5);
    page.drawText(pageNum, {
      x: MARGIN_X + CONTENT_W - pw,
      y: 14,
      size: 7.5,
      font: regular,
      color: C.muted,
    });
  });

  return pdfDoc.save();
}

export async function downloadRiskReportPdf(
  input: RiskReportPdfInput,
  filename: string
): Promise<void> {
  const bytes = await exportRiskReportPdf(input);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
