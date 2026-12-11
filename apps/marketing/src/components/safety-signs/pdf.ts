import { FONT_ASSET_ROOT, loadDefaultFonts } from '@docx-editor.dev/fonts';
import fontkit from '@pdf-lib/fontkit';
import {
  drawSvgPath,
  LineCapStyle,
  LineJoinStyle,
  PDFDocument,
  type PDFFont,
  PDFOperator,
  PDFOperatorNames,
  type PDFPage,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setLineJoin,
} from 'pdf-lib';

import {
  buildSheetDoc,
  type LineSpec,
  type RectSpec,
  type SheetDoc,
  type SignConfig,
  type TextLineSpec,
  type TileDoc,
} from './layout';
import { PICTOGRAM_VIEWBOX, type PictogramShape } from './pictograms';

const MM_TO_PT = 72 / 25.4;

export interface PdfFontBytes {
  readonly regular: Uint8Array;
  readonly bold: Uint8Array;
}

export interface ExportSafetySignPdfOptions {
  readonly fonts?: PdfFontBytes;
}

let cachedFontsPromise: Promise<PdfFontBytes> | null = null;

interface NodeFsPromisesLike {
  readFile(path: string): Promise<ArrayBufferView | ArrayBuffer>;
}

interface NodeUrlLike {
  fileURLToPath(url: string): string;
}

async function createNodeFileFetcher(): Promise<typeof fetch> {
  const fsModuleName = 'node:' + 'fs/promises';
  const urlModuleName = 'node:' + 'url';
  const fs = (await import(/* @vite-ignore */ fsModuleName)) as unknown as NodeFsPromisesLike;
  const url = (await import(/* @vite-ignore */ urlModuleName)) as unknown as NodeUrlLike;

  const nodeFetch = async (input: string | URL | Request): Promise<Response> => {
    const target =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const data = await fs.readFile(url.fileURLToPath(target));
    const view =
      data instanceof ArrayBuffer
        ? new Uint8Array(data)
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const bytes = new Uint8Array(view.byteLength);
    bytes.set(view);
    return new Response(bytes, { status: 200 });
  };
  return nodeFetch as typeof fetch;
}

async function loadLiberationSansFonts(): Promise<PdfFontBytes> {
  if (!cachedFontsPromise) {
    cachedFontsPromise = (async () => {
      const fetcher =
        FONT_ASSET_ROOT.protocol === 'file:' ? await createNodeFileFetcher() : undefined;
      const fragment = await loadDefaultFonts({
        families: ['Arial'],
        faces: [
          { weight: 400, style: 'normal' },
          { weight: 700, style: 'normal' },
        ],
        fetcher,
      });

      const regular = fragment.sources.find((s) => s.request.weight === 400)?.bytes;
      const bold = fragment.sources.find((s) => s.request.weight === 700)?.bytes;
      if (!regular || !bold) {
        const reason = fragment.failures.map((f) => `${f.file}: ${f.diagnostic}`).join('; ');
        throw new Error(
          `Nu s-au putut încărca fonturile PDF Liberation Sans (${reason || 'lipsă'}).`
        );
      }
      return { regular, bold };
    })().catch((err) => {
      cachedFontsPromise = null;
      throw err;
    });
  }
  return cachedFontsPromise;
}

function parseColor(color: string): { rgb: ReturnType<typeof rgb>; opacity?: number } {
  const rgbaMatch = color
    .trim()
    .match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)$/i);
  if (rgbaMatch) {
    return {
      rgb: rgb(Number(rgbaMatch[1]) / 255, Number(rgbaMatch[2]) / 255, Number(rgbaMatch[3]) / 255),
      opacity: rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : undefined,
    };
  }
  const clean = color.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return { rgb: rgb(0, 0, 0) };
  return {
    rgb: rgb(((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255),
  };
}

function roundedRectPath(x: number, y: number, w: number, h: number, rx = 0): string {
  const r = Math.min(rx, w / 2, h / 2);
  if (r <= 0) {
    return `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
  }
  const k = r * 0.5522847498;
  return [
    `M ${x + r} ${y}`,
    `L ${x + w - r} ${y}`,
    `C ${x + w - r + k} ${y} ${x + w} ${y + r - k} ${x + w} ${y + r}`,
    `L ${x + w} ${y + h - r}`,
    `C ${x + w} ${y + h - r + k} ${x + w - r + k} ${y + h} ${x + w - r} ${y + h}`,
    `L ${x + r} ${y + h}`,
    `C ${x + r - k} ${y + h} ${x} ${y + h - r + k} ${x} ${y + h - r}`,
    `L ${x} ${y + r}`,
    `C ${x} ${y + r - k} ${x + r - k} ${y} ${x + r} ${y}`,
    'Z',
  ].join(' ');
}

function drawVectorPath(
  page: PDFPage,
  pageHeightPt: number,
  xMm: number,
  yMm: number,
  scaleMmToPt: number,
  shape: PictogramShape
) {
  const hasFill = Boolean(shape.fill);
  const hasStroke = Boolean(shape.stroke && (shape.strokeWidth ?? 0) > 0);
  if (!hasFill && !hasStroke) return;

  // pdf-lib's drawSvgPath always emits non-zero fill (f) and omits lineJoin; emit the
  // operators directly so even-odd cutouts and rounded ISO warning triangle corners match SVG.
  const ops = drawSvgPath(shape.d, {
    x: xMm * MM_TO_PT,
    y: pageHeightPt - yMm * MM_TO_PT,
    scale: scaleMmToPt,
    color: hasFill && shape.fill ? parseColor(shape.fill).rgb : undefined,
    borderColor: hasStroke && shape.stroke ? parseColor(shape.stroke).rgb : undefined,
    borderWidth: hasStroke && shape.strokeWidth ? shape.strokeWidth : 0,
    borderLineCap: shape.lineCap === 'round' ? LineCapStyle.Round : undefined,
  });

  const patchedOps =
    shape.fillRule === 'evenodd'
      ? ops.map((op) => {
          const opName = (op as unknown as { name?: string }).name;
          if (opName === PDFOperatorNames.FillNonZero) {
            return PDFOperator.of(PDFOperatorNames.FillEvenOdd);
          }
          if (opName === PDFOperatorNames.FillNonZeroAndStroke) {
            return PDFOperator.of(PDFOperatorNames.FillEvenOddAndStroke);
          }
          return op;
        })
      : ops;

  if (shape.lineJoin === 'round') {
    page.pushOperators(pushGraphicsState(), setLineJoin(LineJoinStyle.Round));
    page.pushOperators(...patchedOps);
    page.pushOperators(popGraphicsState());
  } else {
    page.pushOperators(...patchedOps);
  }
}

function drawRect(page: PDFPage, pageHeightPt: number, rect: RectSpec) {
  const hasFill = Boolean(rect.fill && rect.fill !== 'none');
  const hasStroke = Boolean(rect.stroke && rect.stroke !== 'none' && (rect.strokeWidth ?? 0) > 0);
  if (!hasFill && !hasStroke) return;

  const d = roundedRectPath(rect.x, rect.y, rect.w, rect.h, rect.rx ?? 0);
  page.drawSvgPath(d, {
    x: 0,
    y: pageHeightPt,
    scale: MM_TO_PT,
    color: hasFill && rect.fill ? parseColor(rect.fill).rgb : undefined,
    borderColor: hasStroke && rect.stroke ? parseColor(rect.stroke).rgb : undefined,
    borderWidth: hasStroke ? rect.strokeWidth : undefined,
  });
}

function drawLine(page: PDFPage, pageHeightPt: number, line: LineSpec) {
  const parsed = parseColor(line.stroke);
  page.drawLine({
    start: { x: line.x1 * MM_TO_PT, y: pageHeightPt - line.y1 * MM_TO_PT },
    end: { x: line.x2 * MM_TO_PT, y: pageHeightPt - line.y2 * MM_TO_PT },
    color: parsed.rgb,
    opacity: parsed.opacity,
    thickness: line.strokeWidth * MM_TO_PT,
    dashArray: line.dash ? [line.dash[0] * MM_TO_PT, line.dash[1] * MM_TO_PT] : undefined,
  });
}

function drawText(
  page: PDFPage,
  pageHeightPt: number,
  text: TextLineSpec,
  fonts: { regular: PDFFont; bold: PDFFont },
  maxWidthMm?: number
) {
  if (!text.text) return;
  const font = text.weight === 'bold' ? fonts.bold : fonts.regular;
  let sizePt = text.fontSizeMm * MM_TO_PT;
  let widthPt = font.widthOfTextAtSize(text.text, sizePt);
  if (maxWidthMm && widthPt > maxWidthMm * MM_TO_PT) {
    const shrink = (maxWidthMm * MM_TO_PT) / widthPt;
    sizePt *= shrink;
    widthPt = font.widthOfTextAtSize(text.text, sizePt);
  }
  const drawX = text.anchor === 'middle' ? text.x * MM_TO_PT - widthPt / 2 : text.x * MM_TO_PT;
  const drawY = pageHeightPt - text.y * MM_TO_PT;

  page.drawText(text.text, {
    x: drawX,
    y: drawY,
    size: sizePt,
    font,
    color: parseColor(text.fill).rgb,
  });
}

function renderTileToPdf(
  page: PDFPage,
  pageHeightPt: number,
  tile: TileDoc,
  fonts: { regular: PDFFont; bold: PDFFont }
) {
  drawRect(page, pageHeightPt, tile.outerRect);
  if (tile.panelRect) drawRect(page, pageHeightPt, tile.panelRect);
  if (tile.detailRect) drawRect(page, pageHeightPt, tile.detailRect);
  if (tile.dividerLine) drawLine(page, pageHeightPt, tile.dividerLine);

  const scaleMmToPt = (tile.pictogramBox.size / PICTOGRAM_VIEWBOX) * MM_TO_PT;
  for (const shape of tile.shapes) {
    drawVectorPath(
      page,
      pageHeightPt,
      tile.pictogramBox.x,
      tile.pictogramBox.y,
      scaleMmToPt,
      shape
    );
  }

  const textMaxW = tile.panelRect ? tile.panelRect.w - 4 : tile.w - 8;
  for (const line of tile.texts) {
    drawText(page, pageHeightPt, line, fonts, textMaxW);
  }
  if (tile.codeLabel) {
    drawText(page, pageHeightPt, tile.codeLabel, fonts);
  }
}

export async function renderSheetDocToPdf(
  doc: SheetDoc,
  options: ExportSafetySignPdfOptions = {}
): Promise<Uint8Array> {
  const fontBytes = options.fonts ?? (await loadLiberationSansFonts());
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  pdfDoc.setTitle(`${doc.sign.code} — ${doc.sign.titleRo}`);
  pdfDoc.setCreator('SSM Ușor — Generator indicatoare de securitate');

  const regular = await pdfDoc.embedFont(fontBytes.regular, { subset: true });
  const bold = await pdfDoc.embedFont(fontBytes.bold, { subset: true });

  const widthPt = doc.widthMm * MM_TO_PT;
  const heightPt = doc.heightMm * MM_TO_PT;
  const page = pdfDoc.addPage([widthPt, heightPt]);

  for (const guide of doc.cutGuides) {
    drawLine(page, heightPt, guide);
  }
  for (const tile of doc.tiles) {
    renderTileToPdf(page, heightPt, tile, { regular, bold });
  }
  if (doc.footer) {
    drawText(page, heightPt, doc.footer, { regular, bold });
  }

  return pdfDoc.save();
}

export async function exportSafetySignPdf(
  config: SignConfig,
  options: ExportSafetySignPdfOptions = {}
): Promise<Uint8Array> {
  return renderSheetDocToPdf(buildSheetDoc(config), options);
}
