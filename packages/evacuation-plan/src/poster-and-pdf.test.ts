import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';

import { exportEvacuationPlanPdf } from './pdf';
import { buildPosterPages, renderPosterPageToSvgString } from './poster';
import {
  evacuationOpeningKinds,
  evacuationPaperFormats,
  evacuationPosterLayouts,
  evacuationSymbolKinds,
} from './schema';
import { createStarterPlan } from './templates';

const MM_TO_PT = 72 / 25.4;

describe('poster engine & SVG output', () => {
  it('renders all 3 layouts across A3 and A4 in both RO and RO+EN without dead 928/929 or PSI', () => {
    for (const layout of evacuationPosterLayouts) {
      for (const paperFormat of evacuationPaperFormats) {
        for (const bilingual of [true, false]) {
          const plan = createStarterPlan('birou_parter');
          plan.meta.layout = layout;
          plan.meta.paperFormat = paperFormat;
          plan.meta.bilingual = bilingual;

          const pages = buildPosterPages(plan, { colophonText: 'Realizat cu ssmusor.ro' });
          expect(pages).toHaveLength(2);
          const first = pages[0];
          const second = pages[1];
          expect(first?.rotationDeg).toBe(0);
          expect(second?.rotationDeg).toBe(180);

          const svg = renderPosterPageToSvgString(first!);
          expect(svg).toMatch(/^<svg /);
          expect(svg).toContain('Realizat cu ssmusor.ro');
          expect(svg).not.toContain('928');
          expect(svg).not.toContain('929');
          expect(svg).not.toMatch(/\bPSI\b/);
        }
      }
    }
  });

  it('adapts smoking rule notice in romanian_3col layout', () => {
    const extractText = (svg: string) =>
      svg
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const plan = createStarterPlan('birou_parter');
    plan.meta.layout = 'romanian_3col';
    plan.meta.smokingRule = 'designated_places';
    const designatedText = extractText(renderPosterPageToSvgString(buildPosterPages(plan)[0]!));
    expect(designatedText).toContain('FUMAȚI NUMAI ÎN LOCURILE SPECIAL AMENAJATE');

    plan.meta.smokingRule = 'forbidden_everywhere';
    const forbiddenText = extractText(renderPosterPageToSvgString(buildPosterPages(plan)[0]!));
    expect(forbiddenText).toContain('FUMATUL ESTE INTERZIS ÎN TOATE SPAȚIILE UNITĂȚII');
    expect(forbiddenText).not.toContain('FUMAȚI NUMAI ÎN LOCURILE SPECIAL AMENAJATE');
  });

  it('respects maxPostingPoints cap', () => {
    const plan = createStarterPlan('birou_parter');
    expect(buildPosterPages(plan)).toHaveLength(2);
    expect(buildPosterPages(plan, { maxPostingPoints: 1 })).toHaveLength(1);
  });
});

describe('vector PDF export with Liberation Sans & Romanian diacritics', () => {
  it('exports valid A3 multi-page PDF and respects maxPostingPoints', async () => {
    const plan = createStarterPlan('birou_parter');
    plan.meta.companyName = 'S.C. ȘTIINȚĂ ȘI ÎNCREDERE ĂÂÎȘȚ S.R.L.';
    plan.meta.draftedBy = 'Ing. Ștefan Țăranu';

    const fullBytes = await exportEvacuationPlanPdf(plan, {
      colophonText: 'Realizat cu ssmusor.ro',
    });
    expect(new TextDecoder('ascii').decode(fullBytes.slice(0, 5))).toBe('%PDF-');

    const loadedFull = await PDFDocument.load(fullBytes);
    expect(loadedFull.getPageCount()).toBe(2);
    const page0 = loadedFull.getPage(0);
    expect(page0.getWidth()).toBeCloseTo(420 * MM_TO_PT, 1);
    expect(page0.getHeight()).toBeCloseTo(297 * MM_TO_PT, 1);

    const cappedBytes = await exportEvacuationPlanPdf(plan, {
      maxPostingPoints: 1,
      colophonText: 'Realizat cu ssmusor.ro',
    });
    const loadedCapped = await PDFDocument.load(cappedBytes);
    expect(loadedCapped.getPageCount()).toBe(1);
  });

  it('exports valid A4 portrait PDFs across all 3 poster layouts', async () => {
    for (const layout of evacuationPosterLayouts) {
      const plan = createStarterPlan('pensiune_camera');
      plan.meta.paperFormat = 'A4';
      plan.meta.layout = layout;

      const bytes = await exportEvacuationPlanPdf(plan);
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBe(1);
      const page = doc.getPage(0);
      expect(page.getWidth()).toBeCloseTo(210 * MM_TO_PT, 1);
      expect(page.getHeight()).toBeCloseTo(297 * MM_TO_PT, 1);
    }
  });

  it('exports a stress-test scene containing every symbol, opening kind, wall, pillar, ramp and label', async () => {
    const plan = createStarterPlan('plan_gol');
    plan.meta.companyName = 'TEST DIACRITICE: Ă Â Î Ș Ț ă â î ș ț';
    plan.meta.levelTitle = 'PARTER — TOATE ELEMENTELE';
    plan.meta.assemblyPoint = 'Piața Unirii nr. 1';
    plan.rooms.push(
      { id: 'r1', x: 60, y: 60, w: 300, h: 180, label: 'Birou', kind: 'office' },
      { id: 'r2', x: 360, y: 60, w: 140, h: 180, label: 'Scări', kind: 'spiral_stairs' },
      { id: 'r3', x: 500, y: 60, w: 140, h: 180, label: 'Terasă', kind: 'terrace_refuge' },
      { id: 'r4', x: 640, y: 60, w: 120, h: 180, label: 'Lift', kind: 'lift' }
    );
    plan.walls.push({ id: 'w1', x1: 180, y1: 60, x2: 180, y2: 240, thickness: 5 });
    plan.pillars.push({ id: 'pl1', x: 260, y: 120, w: 20, h: 20 });
    plan.ramps.push({ id: 'rm1', x: 60, y: 260, w: 120, h: 60, direction: 90, label: 'Rampă' });
    plan.labels.push(
      { id: 'lb1', x: 400, y: 30, text: 'Str. Principală', size: 'lg', kind: 'text' },
      { id: 'lb2', x: 780, y: 40, text: 'N', kind: 'north_arrow', rotation: 90 }
    );
    evacuationOpeningKinds.forEach((kind, idx) => {
      plan.openings.push({
        id: `op_${idx}`,
        x: 100 + idx * 90,
        y: 240,
        orientation: idx % 2 === 0 ? 'h' : 'v',
        width: 50,
        kind,
        isExit: kind !== 'window' && idx % 2 === 0,
      });
    });
    plan.routes.push(
      {
        id: 'rt1',
        kind: 'primary',
        points: [
          { x: 100, y: 120 },
          { x: 100, y: 240 },
          { x: 300, y: 240 },
        ],
      },
      {
        id: 'rt2',
        kind: 'secondary',
        points: [
          { x: 400, y: 120 },
          { x: 560, y: 120 },
        ],
      }
    );
    evacuationSymbolKinds.forEach((kind, idx) => {
      const col = idx % 10;
      const row = Math.floor(idx / 10);
      plan.symbols.push({
        id: `sym_${idx}`,
        x: 80 + col * 72,
        y: 350 + row * 50,
        kind,
        label: kind === 'extinguisher' ? 'P6' : undefined,
      });
    });
    plan.postingPoints.push({
      id: 'p1',
      x: 200,
      y: 160,
      label: 'Perete Vest',
      facing: 270,
    });

    const bytes = await exportEvacuationPlanPdf(plan);
    expect(bytes.byteLength).toBeGreaterThan(5_000);
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(1);
  });
});
