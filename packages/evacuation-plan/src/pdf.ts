import type { PDFDocument, PDFFont, PDFPage } from 'pdf-lib';

import {
  type BuildPosterOptions,
  buildPosterPages,
  type PosterElement,
  type PosterPageDoc,
  type PosterTransform,
} from './poster';
import type { EvacuationPlanScene } from './schema';

const MM_TO_PT = 72 / 25.4;

export interface PdfFontBytes {
  regular: Uint8Array;
  bold: Uint8Array;
}

export interface ExportPdfOptions extends BuildPosterOptions {
  fonts?: PdfFontBytes;
}

type PdfLibModule = typeof import('pdf-lib');

type FontkitInstance = Parameters<PDFDocument['registerFontkit']>[0];

let cachedFontsPromise: Promise<PdfFontBytes> | null = null;
let cachedPdfDepsPromise: Promise<{
  pdfLib: PdfLibModule;
  fontkit: FontkitInstance;
}> | null = null;

function loadPdfDeps() {
  if (!cachedPdfDepsPromise) {
    cachedPdfDepsPromise = Promise.all([import('pdf-lib'), import('@pdf-lib/fontkit')])
      .then(([pdfLib, fontkitMod]) => {
        const mod = fontkitMod as unknown as { default?: FontkitInstance };
        return {
          pdfLib,
          fontkit: mod.default ?? (fontkitMod as unknown as FontkitInstance),
        };
      })
      .catch((err) => {
        cachedPdfDepsPromise = null;
        throw err;
      });
  }
  return cachedPdfDepsPromise;
}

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
      const { FONT_ASSET_ROOT, loadDefaultFonts } = await import('@docx-editor.dev/fonts');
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

interface AffineMatrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

const IDENTITY_MATRIX: AffineMatrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

function multiplyMatrix(m1: AffineMatrix, m2: AffineMatrix): AffineMatrix {
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    e: m1.a * m2.e + m1.c * m2.f + m1.e,
    f: m1.b * m2.e + m1.d * m2.f + m1.f,
  };
}

function matrixFromTransform(t?: PosterTransform): AffineMatrix {
  if (!t) return IDENTITY_MATRIX;
  let m = IDENTITY_MATRIX;
  if (t.translateX || t.translateY) {
    m = multiplyMatrix(m, { a: 1, b: 0, c: 0, d: 1, e: t.translateX ?? 0, f: t.translateY ?? 0 });
  }
  if (t.rotateDeg) {
    const rad = (t.rotateDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    m = multiplyMatrix(m, { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 });
  }
  if (t.scale != null && t.scale !== 1) {
    m = multiplyMatrix(m, { a: t.scale, b: 0, c: 0, d: t.scale, e: 0, f: 0 });
  }
  return m;
}

function applyPoint(m: AffineMatrix, x: number, y: number): { x: number; y: number } {
  return {
    x: m.a * x + m.c * y + m.e,
    y: m.b * x + m.d * y + m.f,
  };
}

function decomposeMatrix(m: AffineMatrix): {
  tx: number;
  ty: number;
  scale: number;
  angleDeg: number;
} {
  return {
    tx: m.e,
    ty: m.f,
    scale: Math.hypot(m.a, m.b),
    angleDeg: (Math.atan2(m.b, m.a) * 180) / Math.PI,
  };
}

function parseHexColor(pdfLib: PdfLibModule, hex: string) {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return pdfLib.rgb(0, 0, 0);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return pdfLib.rgb(r, g, b);
}

function toLineCap(pdfLib: PdfLibModule, cap?: 'round' | 'butt' | 'square') {
  if (cap === 'round') return pdfLib.LineCapStyle.Round;
  if (cap === 'square') return pdfLib.LineCapStyle.Projecting;
  if (cap === 'butt') return pdfLib.LineCapStyle.Butt;
  return undefined;
}

function roundedRectSvgPath(x: number, y: number, w: number, h: number, rx: number): string {
  const r = Math.min(rx, w / 2, h / 2);
  if (r <= 0) {
    return `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
  }
  return [
    `M ${x + r} ${y}`,
    `L ${x + w - r} ${y}`,
    `A ${r} ${r} 0 0 1 ${x + w} ${y + r}`,
    `L ${x + w} ${y + h - r}`,
    `A ${r} ${r} 0 0 1 ${x + w - r} ${y + h}`,
    `L ${x + r} ${y + h}`,
    `A ${r} ${r} 0 0 1 ${x} ${y + h - r}`,
    `L ${x} ${y + r}`,
    `A ${r} ${r} 0 0 1 ${x + r} ${y}`,
    'Z',
  ].join(' ');
}

function pointsToSvgPath(points: readonly (readonly [number, number])[], close: boolean): string {
  if (points.length === 0) return '';
  const cmds = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`);
  if (close) cmds.push('Z');
  return cmds.join(' ');
}

function drawSvgPathUnderMatrix(
  pdfLib: PdfLibModule,
  page: PDFPage,
  pageHeightPt: number,
  matrix: AffineMatrix,
  d: string,
  style: {
    fill?: string;
    fillOpacity?: number;
    stroke?: string;
    strokeWidth?: number;
    strokeLinecap?: 'round' | 'butt' | 'square';
    strokeDash?: readonly number[];
  }
) {
  if (!d) return;
  const { tx, ty, scale, angleDeg } = decomposeMatrix(matrix);
  const hasFill = Boolean(style.fill && style.fill !== 'none');
  const hasStroke = Boolean(
    style.stroke && style.stroke !== 'none' && (style.strokeWidth ?? 0) > 0
  );
  if (!hasFill && !hasStroke) return;

  page.drawSvgPath(d, {
    x: tx * MM_TO_PT,
    y: pageHeightPt - ty * MM_TO_PT,
    scale: scale * MM_TO_PT,
    rotate: angleDeg ? pdfLib.degrees(-angleDeg) : undefined,
    color: hasFill && style.fill ? parseHexColor(pdfLib, style.fill) : undefined,
    opacity: style.fillOpacity,
    borderColor: hasStroke && style.stroke ? parseHexColor(pdfLib, style.stroke) : undefined,
    borderWidth: hasStroke ? style.strokeWidth : undefined,
    borderLineCap: toLineCap(pdfLib, style.strokeLinecap),
    borderDashArray: style.strokeDash ? [...style.strokeDash] : undefined,
  });
}

function renderElementsToPdfPage(
  pdfLib: PdfLibModule,
  page: PDFPage,
  pageHeightPt: number,
  elements: readonly PosterElement[],
  matrix: AffineMatrix,
  fonts: { regular: PDFFont; bold: PDFFont }
) {
  const { scale, angleDeg } = decomposeMatrix(matrix);

  for (const el of elements) {
    switch (el.type) {
      case 'rect': {
        const d = roundedRectSvgPath(el.x, el.y, el.w, el.h, el.rx ?? 0);
        drawSvgPathUnderMatrix(pdfLib, page, pageHeightPt, matrix, d, {
          fill: el.fill,
          fillOpacity: el.fillOpacity,
          stroke: el.stroke,
          strokeWidth: el.strokeWidth,
          strokeDash: el.strokeDash,
        });
        break;
      }
      case 'line': {
        const p1 = applyPoint(matrix, el.x1, el.y1);
        const p2 = applyPoint(matrix, el.x2, el.y2);
        page.drawLine({
          start: { x: p1.x * MM_TO_PT, y: pageHeightPt - p1.y * MM_TO_PT },
          end: { x: p2.x * MM_TO_PT, y: pageHeightPt - p2.y * MM_TO_PT },
          color: parseHexColor(pdfLib, el.stroke),
          thickness: el.strokeWidth * scale * MM_TO_PT,
          opacity: el.opacity,
          lineCap: toLineCap(pdfLib, el.strokeLinecap),
          dashArray: el.strokeDash?.map((v) => v * scale * MM_TO_PT),
        });
        break;
      }
      case 'polyline': {
        const d = pointsToSvgPath(el.points, false);
        drawSvgPathUnderMatrix(pdfLib, page, pageHeightPt, matrix, d, {
          stroke: el.stroke,
          strokeWidth: el.strokeWidth,
          strokeLinecap: el.strokeLinecap,
          strokeDash: el.strokeDash,
        });
        break;
      }
      case 'polygon': {
        const d = pointsToSvgPath(el.points, true);
        drawSvgPathUnderMatrix(pdfLib, page, pageHeightPt, matrix, d, {
          fill: el.fill,
          fillOpacity: el.fillOpacity,
          stroke: el.stroke,
          strokeWidth: el.strokeWidth,
          strokeDash: el.strokeDash,
        });
        break;
      }
      case 'circle': {
        const c = applyPoint(matrix, el.cx, el.cy);
        const rPt = el.r * scale * MM_TO_PT;
        const hasFill = Boolean(el.fill && el.fill !== 'none');
        const hasStroke = Boolean(el.stroke && el.stroke !== 'none' && (el.strokeWidth ?? 0) > 0);
        if (!hasFill && !hasStroke) break;
        page.drawCircle({
          x: c.x * MM_TO_PT,
          y: pageHeightPt - c.y * MM_TO_PT,
          size: rPt,
          color: hasFill && el.fill ? parseHexColor(pdfLib, el.fill) : undefined,
          opacity: el.fillOpacity,
          borderColor: hasStroke && el.stroke ? parseHexColor(pdfLib, el.stroke) : undefined,
          borderWidth: hasStroke && el.strokeWidth ? el.strokeWidth * scale * MM_TO_PT : undefined,
        });
        break;
      }
      case 'path': {
        drawSvgPathUnderMatrix(pdfLib, page, pageHeightPt, matrix, el.d, {
          fill: el.fill,
          fillOpacity: el.fillOpacity,
          stroke: el.stroke,
          strokeWidth: el.strokeWidth,
          strokeLinecap: el.strokeLinecap,
          strokeDash: el.strokeDash,
        });
        break;
      }
      case 'text': {
        if (!el.text) break;
        const font = el.fontWeight === 'bold' ? fonts.bold : fonts.regular;
        const sizePt = el.fontSizeMm * scale * MM_TO_PT;
        if (sizePt <= 0.1) break;
        const textWidthPt = font.widthOfTextAtSize(el.text, sizePt);
        const anchorPt = applyPoint(matrix, el.x, el.y);
        const baseX = anchorPt.x * MM_TO_PT;
        const baseY = pageHeightPt - anchorPt.y * MM_TO_PT;

        let offsetAlongPt = 0;
        if (el.anchor === 'middle') offsetAlongPt = -textWidthPt / 2;
        else if (el.anchor === 'end') offsetAlongPt = -textWidthPt;

        const rad = (-angleDeg * Math.PI) / 180;
        const drawX = baseX + Math.cos(rad) * offsetAlongPt;
        const drawY = baseY + Math.sin(rad) * offsetAlongPt;

        page.drawText(el.text, {
          x: drawX,
          y: drawY,
          size: sizePt,
          font,
          color: parseHexColor(pdfLib, el.fill),
          rotate: angleDeg ? pdfLib.degrees(-angleDeg) : undefined,
        });
        break;
      }
      case 'group': {
        const nextMatrix = multiplyMatrix(matrix, matrixFromTransform(el.transform));
        if (el.clipRect) {
          const p1 = applyPoint(matrix, el.clipRect.x, el.clipRect.y);
          const p2 = applyPoint(matrix, el.clipRect.x + el.clipRect.w, el.clipRect.y);
          const p3 = applyPoint(
            matrix,
            el.clipRect.x + el.clipRect.w,
            el.clipRect.y + el.clipRect.h
          );
          const p4 = applyPoint(matrix, el.clipRect.x, el.clipRect.y + el.clipRect.h);
          page.pushOperators(
            pdfLib.pushGraphicsState(),
            pdfLib.moveTo(p1.x * MM_TO_PT, pageHeightPt - p1.y * MM_TO_PT),
            pdfLib.lineTo(p2.x * MM_TO_PT, pageHeightPt - p2.y * MM_TO_PT),
            pdfLib.lineTo(p3.x * MM_TO_PT, pageHeightPt - p3.y * MM_TO_PT),
            pdfLib.lineTo(p4.x * MM_TO_PT, pageHeightPt - p4.y * MM_TO_PT),
            pdfLib.closePath(),
            pdfLib.clip(),
            pdfLib.endPath()
          );
          renderElementsToPdfPage(pdfLib, page, pageHeightPt, el.children, nextMatrix, fonts);
          page.pushOperators(pdfLib.popGraphicsState());
        } else {
          renderElementsToPdfPage(pdfLib, page, pageHeightPt, el.children, nextMatrix, fonts);
        }
        break;
      }
    }
  }
}

export async function renderPosterPagesToPdf(
  pages: readonly PosterPageDoc[],
  options: { fonts?: PdfFontBytes; title?: string } = {}
): Promise<Uint8Array> {
  const [{ pdfLib, fontkit }, fontBytes] = await Promise.all([
    loadPdfDeps(),
    options.fonts ? Promise.resolve(options.fonts) : loadLiberationSansFonts(),
  ]);
  const pdfDoc = await pdfLib.PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  if (options.title) {
    pdfDoc.setTitle(options.title);
  }
  pdfDoc.setCreator('SSM Ușor — Editor Plan de Evacuare');

  const regularFont = await pdfDoc.embedFont(fontBytes.regular, { subset: true });
  const boldFont = await pdfDoc.embedFont(fontBytes.bold, { subset: true });

  for (const posterPage of pages) {
    const widthPt = posterPage.widthMm * MM_TO_PT;
    const heightPt = posterPage.heightMm * MM_TO_PT;
    const pdfPage = pdfDoc.addPage([widthPt, heightPt]);
    renderElementsToPdfPage(pdfLib, pdfPage, heightPt, posterPage.elements, IDENTITY_MATRIX, {
      regular: regularFont,
      bold: boldFont,
    });
  }

  return pdfDoc.save();
}

export async function exportEvacuationPlanPdf(
  plan: EvacuationPlanScene,
  options: ExportPdfOptions = {}
): Promise<Uint8Array> {
  const pages = buildPosterPages(plan, options);
  const titleParts = [
    'Plan de evacuare',
    plan.meta.companyName.trim(),
    plan.meta.levelTitle.trim(),
  ].filter(Boolean);
  return renderPosterPagesToPdf(pages, {
    fonts: options.fonts,
    title: titleParts.join(' — '),
  });
}
