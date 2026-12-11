import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';

import { computeAutoLegend } from './checks';
import { exportEvacuationPlanPdf } from './pdf';
import { buildPosterPages, type PosterElement, renderPosterPageToSvgString } from './poster';
import {
  evacuationOpeningKinds,
  evacuationPaperFormats,
  evacuationPosterLayouts,
  evacuationSymbolKinds,
} from './schema';
import { createStarterPlan } from './templates';

const MM_TO_PT = 72 / 25.4;

function extractSvgText(svg: string): string {
  return svg
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function collectElements(elements: readonly PosterElement[]): PosterElement[] {
  const result: PosterElement[] = [];
  for (const el of elements) {
    result.push(el);
    if (el.type === 'group') {
      result.push(...collectElements(el.children));
    }
  }
  return result;
}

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

  it('adapts smoking rule notice in romanian_3col layout on both A3 and A4 and keeps lift prohibition on A4', () => {
    for (const paperFormat of evacuationPaperFormats) {
      const plan = createStarterPlan('birou_parter');
      plan.meta.paperFormat = paperFormat;
      plan.meta.layout = 'romanian_3col';
      plan.meta.bilingual = true;
      plan.meta.smokingRule = 'designated_places';

      const pageDesignated = buildPosterPages(plan)[0]!;
      const designatedText = extractSvgText(renderPosterPageToSvgString(pageDesignated));
      expect(designatedText).toContain('FUMAȚI NUMAI ÎN LOCURILE SPECIAL AMENAJATE');
      expect(designatedText).toContain('SMOKE ONLY IN DESIGNATED AREAS');
      expect(designatedText).toContain('NU UTILIZAȚI LIFTUL');
      expect(designatedText).toContain('DO NOT USE THE ELEVATOR');

      for (const el of pageDesignated.elements) {
        if (el.type === 'rect') {
          expect(el.y + el.h).toBeLessThanOrEqual(pageDesignated.heightMm + 0.01);
          expect(el.x + el.w).toBeLessThanOrEqual(pageDesignated.widthMm + 0.01);
        }
      }

      plan.meta.smokingRule = 'forbidden_everywhere';
      const forbiddenText = extractSvgText(renderPosterPageToSvgString(buildPosterPages(plan)[0]!));
      expect(forbiddenText).toContain('FUMATUL ESTE INTERZIS ÎN TOATE SPAȚIILE UNITĂȚII');
      expect(forbiddenText).toContain('SMOKING IS FORBIDDEN EVERYWHERE');
      expect(forbiddenText).not.toContain('FUMAȚI NUMAI ÎN LOCURILE SPECIAL AMENAJATE');
    }
  });

  it('omits lift prohibition across all layouts and formats when liftProhibition is never or no lift exists', () => {
    for (const layout of evacuationPosterLayouts) {
      for (const paperFormat of evacuationPaperFormats) {
        const plan = createStarterPlan('birou_parter');
        plan.meta.layout = layout;
        plan.meta.paperFormat = paperFormat;
        plan.meta.liftProhibition = 'never';

        const svg = renderPosterPageToSvgString(buildPosterPages(plan)[0]!);
        const text = extractSvgText(svg);
        expect(text).not.toMatch(/LIFTUL/i);
        expect(text).not.toMatch(/ELEVATOR/i);
        expect(text).not.toMatch(/DO NOT USE LIFT/i);
      }
    }

    const noLiftAuto = createStarterPlan('cafenea_comercial');
    noLiftAuto.meta.layout = 'iso_23601';
    noLiftAuto.meta.liftProhibition = 'auto';
    const textAuto = extractSvgText(renderPosterPageToSvgString(buildPosterPages(noLiftAuto)[0]!));
    expect(textAuto).not.toMatch(/LIFTUL/i);
    expect(textAuto).not.toMatch(/DO NOT USE.*LIFT/i);
  });

  it('renders all legend entries without truncation on A3 and A4 for starter (13) and 20-symbol plans', () => {
    const starter = createStarterPlan('birou_parter');
    const starterLegend = computeAutoLegend(starter);
    expect(starterLegend.length).toBeGreaterThanOrEqual(13);

    const twentySymbolPlan = createStarterPlan('birou_parter');
    const existingKinds = new Set(twentySymbolPlan.symbols.map((s) => s.kind));
    let added = twentySymbolPlan.symbols.length;
    for (const kind of evacuationSymbolKinds) {
      if (existingKinds.has(kind)) continue;
      twentySymbolPlan.symbols.push({
        id: `extra_${added}`,
        x: 120 + (added % 6) * 80,
        y: 120 + Math.floor(added / 6) * 80,
        kind,
      });
      existingKinds.add(kind);
      added += 1;
      if (added >= 20) break;
    }
    const twentyLegend = computeAutoLegend(twentySymbolPlan);
    expect(twentyLegend.length).toBeGreaterThanOrEqual(24);

    for (const scene of [starter, twentySymbolPlan]) {
      const expectedLegend = computeAutoLegend(scene);
      for (const layout of ['romanian_3col', 'iso_23601'] as const) {
        for (const paperFormat of evacuationPaperFormats) {
          const clone = structuredClone(scene);
          clone.meta.layout = layout;
          clone.meta.paperFormat = paperFormat;
          clone.meta.bilingual = true;

          const page = buildPosterPages(clone)[0]!;
          const svg = renderPosterPageToSvgString(page);
          const text = extractSvgText(svg);

          for (const entry of expectedLegend) {
            const roPrefix = entry.labelRo.slice(0, 8);
            const enPrefix = entry.labelEn.slice(0, 6);
            expect(text).toContain(roPrefix);
            expect(text).toContain(enPrefix);
          }
        }
      }
    }
  });

  it('renders pvc_insert with header, schematic and assembly point only (no legend box)', () => {
    for (const paperFormat of evacuationPaperFormats) {
      const plan = createStarterPlan('birou_parter');
      plan.meta.layout = 'pvc_insert';
      plan.meta.paperFormat = paperFormat;

      const svg = renderPosterPageToSvgString(buildPosterPages(plan)[0]!);
      const text = extractSvgText(svg);
      expect(text).toContain('PUNCT DE ADUNARE');
      expect(text).toContain('Parcarea din fața clădirii');
      expect(text).not.toContain('LEGENDĂ');
    }
  });

  it('reserves a dedicated bottom caption strip below the schematic clipRect and adds room label halos', () => {
    for (const facing of [0, 90, 180, 270] as const) {
      const plan = createStarterPlan('birou_parter');
      plan.meta.layout = 'romanian_3col';
      plan.meta.paperFormat = 'A3';
      plan.postingPoints = [{ id: 'p1', x: 260, y: 400, label: 'Recepție', facing }];

      const page = buildPosterPages(plan)[0]!;
      const clippedGroup = page.elements.find(
        (el): el is Extract<PosterElement, { type: 'group' }> =>
          el.type === 'group' && Boolean(el.clipRect)
      );
      expect(clippedGroup?.clipRect).toBeDefined();

      const captionTextEl = page.elements.find(
        (el): el is Extract<PosterElement, { type: 'text' }> =>
          el.type === 'text' && el.text.includes('Orientare:')
      );
      expect(captionTextEl).toBeDefined();
      expect(captionTextEl!.y).toBeGreaterThan(
        clippedGroup!.clipRect!.y + clippedGroup!.clipRect!.h
      );

      const allSceneEls = collectElements(clippedGroup!.children);
      const hasRoomHalo = allSceneEls.some(
        (el) => el.type === 'rect' && el.fill === '#ffffff' && el.fillOpacity === 0.86
      );
      expect(hasRoomHalo).toBe(true);
    }
  });

  it('includes English subtitles on bilingual iso_23601 instructions across A3 and A4', () => {
    for (const paperFormat of evacuationPaperFormats) {
      const plan = createStarterPlan('birou_parter');
      plan.meta.layout = 'iso_23601';
      plan.meta.paperFormat = paperFormat;
      plan.meta.bilingual = true;

      const text = extractSvgText(renderPosterPageToSvgString(buildPosterPages(plan)[0]!));
      expect(text).toContain('Stay calm and alert people');
      expect(text).toContain('IN CASE OF FIRE');
      expect(text).toContain('LEGENDĂ / LEGEND');
    }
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
