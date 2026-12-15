import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';

import { computeAutoLegend } from './checks';
import { exportEvacuationPlanPdf } from './pdf';
import { buildPosterPages, type PosterElement, renderPosterPageToSvgString } from './poster';
import { estimateTextWidthMm } from './poster-primitives';
import { computeLegendGridLayout, drawLegendGrid, RULE_ICONS } from './poster-shared';
import { safetySigns } from './safety-signs';
import {
  evacuationInstructionStyles,
  evacuationOpeningKinds,
  evacuationPaperFormats,
  evacuationPosterLayouts,
  evacuationSymbolKinds,
} from './schema';
import { SYMBOL_BY_KIND } from './symbols';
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
  it('renders all 3 layouts across A3, A4 and A4_landscape in both RO and RO+EN without dead 928/929 or PSI', () => {
    for (const layout of evacuationPosterLayouts) {
      for (const paperFormat of evacuationPaperFormats) {
        for (const bilingual of [true, false]) {
          for (const instructionStyle of evacuationInstructionStyles) {
            const plan = createStarterPlan('birou_parter');
            plan.meta.layout = layout;
            plan.meta.paperFormat = paperFormat;
            plan.meta.bilingual = bilingual;
            plan.meta.instructionStyle = instructionStyle;

            const pages = buildPosterPages(plan, { colophonText: 'Realizat cu ssmusor.ro' });
            expect(pages).toHaveLength(2);
            const first = pages[0];
            const second = pages[1];
            expect(first?.rotationDeg).toBe(0);
            expect(second?.rotationDeg).toBe(180);

            const svg = renderPosterPageToSvgString(first!);
            const text = extractSvgText(svg);
            expect(svg).toMatch(/^<svg /);
            expect(text).toContain('Realizat cu ssmusor.ro');
            expect(text).not.toContain('928');
            expect(text).not.toContain('929');
            expect(text).not.toMatch(/\bPSI\b/);
          }
        }
      }
    }
  });

  it('uses sentence-case detailed copy, legible typography sizes, and adapts smoking rule across formats', () => {
    for (const paperFormat of evacuationPaperFormats) {
      const plan = createStarterPlan('birou_parter');
      plan.meta.paperFormat = paperFormat;
      plan.meta.layout = 'romanian_3col';
      plan.meta.instructionStyle = 'detailed';
      plan.meta.bilingual = true;
      plan.meta.smokingRule = 'designated_places';

      const pageDesignated = buildPosterPages(plan)[0]!;
      const designatedSvg = renderPosterPageToSvgString(pageDesignated);
      const designatedText = extractSvgText(designatedSvg);
      expect(designatedSvg).toContain(safetySigns['PI PF 015'][1].d);
      expect(designatedSvg).not.toContain(safetySigns.P003[1].d);
      if (paperFormat !== 'A4') {
        expect(designatedSvg.split(safetySigns.P023[1].d)).toHaveLength(2);
        expect(designatedText).toContain(
          'Nu blocați căile de evacuare sau accesul la stingătoare și hidranți'
        );
      }
      expect(designatedText).toContain('Fumați doar în locurile special amenajate');
      expect(designatedText).toContain('Smoke only in designated areas');
      expect(designatedText).not.toMatch(/[—…]/);
      expect(designatedText).toContain('Sunați la 112 și spuneți adresa');
      expect(designatedText).toContain(
        'Folosiți stingătorul doar dacă sunteți instruiți și e sigur'
      );
      expect(designatedText).toContain('Take cover under a sturdy table');
      expect(designatedText).not.toContain('Nu fumați');
      expect(designatedText).toContain('Nu folosiți liftul la evacuare');
      expect(designatedText).toContain('Do not use the lift');
      expect(designatedText).not.toContain('FUMAȚI DOAR ÎN LOCURILE SPECIAL AMENAJATE');

      for (const el of pageDesignated.elements) {
        if (el.type === 'rect') {
          expect(el.y + el.h).toBeLessThanOrEqual(pageDesignated.heightMm + 0.01);
          expect(el.x + el.w).toBeLessThanOrEqual(pageDesignated.widthMm + 0.01);
        }
      }

      const allText = collectElements(pageDesignated.elements).filter(
        (el): el is Extract<PosterElement, { type: 'text' }> => el.type === 'text'
      );
      const enSmoke = allText.find((t) => t.text.includes('Smoke only'));
      expect(enSmoke).toBeDefined();
      expect(enSmoke!.fill).toBe('#374151');
      if (paperFormat === 'A3') {
        expect(enSmoke!.fontSizeMm).toBeGreaterThanOrEqual(3.5);
        const emergency112 = allText.find((t) => t.text === '112');
        expect(emergency112?.fontSizeMm).toBeCloseTo(17, 1);
      } else {
        expect(enSmoke!.fontSizeMm).toBeGreaterThanOrEqual(2.5);
      }

      plan.meta.smokingRule = 'forbidden_everywhere';
      const forbiddenSvg = renderPosterPageToSvgString(buildPosterPages(plan)[0]!);
      const forbiddenText = extractSvgText(forbiddenSvg);
      expect(forbiddenSvg).toContain(safetySigns.P003[1].d);
      expect(forbiddenSvg).not.toContain(safetySigns['PI PF 015'][1].d);
      expect(forbiddenText).toContain('Fumatul este interzis peste tot');
      expect(forbiddenText).toContain('No smoking anywhere on site');
      expect(forbiddenText).not.toContain('Fumați doar în locurile special amenajate');
    }
  });

  it('keeps handed exit signs off generic instructions', () => {
    for (const icon of [RULE_ICONS.keepClear, RULE_ICONS.exitGreen, RULE_ICONS.exitAfterEq]) {
      expect(icon).not.toEqual(SYMBOL_BY_KIND.exit_sign_right.svgPrimitives);
      expect(icon).not.toEqual(SYMBOL_BY_KIND.exit_sign_left.svgPrimitives);
    }
  });

  it('keeps staff and post-earthquake instructions legible on A4 portrait', () => {
    const plan = createStarterPlan('birou_parter');
    plan.meta.paperFormat = 'A4';
    for (const style of evacuationInstructionStyles) {
      plan.meta.instructionStyle = style;
      for (const bilingual of [true, false]) {
        plan.meta.bilingual = bilingual;
        const page = buildPosterPages(plan)[0]!;
        const icons = page.elements.flatMap((el) =>
          el.type === 'group' && (el.transform?.translateY ?? 0) > 205 && el.transform?.scale
            ? [el.transform.scale * 100]
            : []
        );
        expect(icons).toHaveLength(14);
        expect(Math.min(...icons)).toBeGreaterThan(9);
        const text = extractSvgText(renderPosterPageToSvgString(page));
        expect(text).toContain('personalul și pe cei din jur');
        expect(text).toContain('Ieșiți doar după');
        expect(text).toContain('clădirile avariate');
        if (bilingual) {
          expect(text).toContain('Alert staff and others nearby');
          expect(text).toContain('shaking stops');
          expect(text).toContain('damaged buildings');
        }
        for (const element of page.elements) {
          if (
            element.type === 'text' &&
            /personalul|clădirile avariate|Ieșiți doar|Alert staff|shaking stops|damaged buildings/.test(
              element.text
            )
          ) {
            expect(element.fontSizeMm).toBeGreaterThanOrEqual(2.5);
          }
        }
      }
    }
  });

  it('keeps bilingual rule text readable in both styles without losing the extinguisher', () => {
    const plan = createStarterPlan('birou_parter');
    for (const paperFormat of evacuationPaperFormats) {
      plan.meta.paperFormat = paperFormat;
      for (const instructionStyle of evacuationInstructionStyles) {
        plan.meta.instructionStyle = instructionStyle;
        const page = buildPosterPages(plan)[0]!;
        const text = extractSvgText(renderPosterPageToSvgString(page));
        expect(text).toMatch(/Use (the|an) extinguisher only if/);
        const boxes = page.elements.filter((el) => el.type === 'rect' && el.stroke === '#9ca3af');
        expect(boxes.length).toBeGreaterThanOrEqual(14);
        for (const box of boxes) {
          if (box.type !== 'rect') continue;
          const lines = page.elements.filter(
            (el) =>
              el.type === 'text' &&
              el.x >= box.x &&
              el.x < box.x + box.w &&
              el.y >= box.y &&
              el.y < box.y + box.h
          );
          expect(lines.length).toBeGreaterThanOrEqual(2);
          for (const line of lines) {
            if (line.type !== 'text') continue;
            expect(line.fontSizeMm).toBeGreaterThanOrEqual(2.5);
            expect(line.y - line.fontSizeMm * 0.82).toBeGreaterThanOrEqual(box.y);
            expect(line.y + line.fontSizeMm * 0.2).toBeLessThanOrEqual(box.y + box.h);
          }
        }
      }
    }
  });

  it('renders concise mode in RO-only (6.8mm bold) and bilingual RO+EN with concise English on every card', () => {
    const planRo = createStarterPlan('birou_parter');
    planRo.meta.paperFormat = 'A3';
    planRo.meta.layout = 'romanian_3col';
    planRo.meta.instructionStyle = 'concise';
    planRo.meta.bilingual = false;

    const roPage = buildPosterPages(planRo)[0]!;
    const roTextEls = collectElements(roPage.elements).filter(
      (el): el is Extract<PosterElement, { type: 'text' }> => el.type === 'text'
    );
    const call112Ro = roTextEls.find((t) => t.text === 'Sunați la 112');
    expect(call112Ro).toBeDefined();
    expect(call112Ro!.fontWeight).toBe('bold');
    expect(call112Ro!.fontSizeMm).toBeCloseTo(6.8, 1);
    expect(extractSvgText(renderPosterPageToSvgString(roPage))).toContain('Fără foc deschis');

    const planBi = createStarterPlan('birou_parter');
    planBi.meta.paperFormat = 'A3';
    planBi.meta.layout = 'romanian_3col';
    planBi.meta.instructionStyle = 'concise';
    planBi.meta.bilingual = true;

    const biPage = buildPosterPages(planBi)[0]!;
    const biText = extractSvgText(renderPosterPageToSvgString(biPage));
    expect(biText).toContain('Fără foc deschis');
    expect(biText).toContain('No open flame');
    expect(biText).toContain('Sunați la 112');
    expect(biText).toContain('Call 112');
    expect(biText).toContain('Nu folosiți liftul');
    expect(biText).toContain('Do not use the lift');

    const biTextEls = collectElements(biPage.elements).filter(
      (el): el is Extract<PosterElement, { type: 'text' }> => el.type === 'text'
    );
    const call112BiRo = biTextEls.find((t) => t.text === 'Sunați la 112');
    const call112BiEn = biTextEls.find((t) => t.text === 'Call 112');
    expect(call112BiRo?.fontSizeMm).toBeCloseTo(5.4, 1);
    expect(call112BiEn?.fontSizeMm).toBeGreaterThanOrEqual(3.5);
    expect(call112BiEn?.fill).toBe('#374151');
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
        expect(text).not.toMatch(/DO NOT USE (THE )?LIFT/i);
      }
    }

    const noLiftAuto = createStarterPlan('cafenea_comercial');
    noLiftAuto.meta.layout = 'iso_23601';
    noLiftAuto.meta.liftProhibition = 'auto';
    const textAuto = extractSvgText(renderPosterPageToSvgString(buildPosterPages(noLiftAuto)[0]!));
    expect(textAuto).not.toMatch(/LIFTUL/i);
    expect(textAuto).not.toMatch(/DO NOT USE.*LIFT/i);
  });

  it('keeps A3 legend text legible as the symbol count increases across formats', () => {
    const compactPlan = createStarterPlan('cafenea_comercial');
    compactPlan.meta.paperFormat = 'A3';
    compactPlan.meta.layout = 'romanian_3col';
    compactPlan.meta.bilingual = false;
    const compactLegend = computeAutoLegend(compactPlan);
    expect(compactLegend.length).toBeLessThanOrEqual(12);
    const compactPage = buildPosterPages(compactPlan)[0]!;
    const compactTextEls = collectElements(compactPage.elements).filter(
      (el): el is Extract<PosterElement, { type: 'text' }> => el.type === 'text'
    );
    const compactLegendEntry = compactTextEls.find((t) => t.text === 'Vă aflați aici');
    expect(compactLegendEntry?.fontSizeMm).toBeGreaterThanOrEqual(4.5);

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

          if (layout === 'romanian_3col' && paperFormat === 'A3') {
            const textEls = collectElements(page.elements).filter(
              (el): el is Extract<PosterElement, { type: 'text' }> => el.type === 'text'
            );
            const legendItem = textEls.find((t) => t.text === 'Vă aflați aici');
            expect(legendItem?.fontSizeMm).toBeGreaterThanOrEqual(3.2);
          }

          if (scene === starter) {
            const textEls = collectElements(page.elements).filter(
              (el): el is Extract<PosterElement, { type: 'text' }> => el.type === 'text'
            );
            const legendHeadingIdx = textEls.findIndex((t) => t.text.includes('LEGENDĂ'));
            expect(legendHeadingIdx).toBeGreaterThanOrEqual(0);
            const legendTexts = textEls
              .slice(legendHeadingIdx + 1)
              .filter(
                (t) =>
                  !t.text.startsWith('Întocmit:') &&
                  !t.text.startsWith('Aprobat:') &&
                  !t.text.startsWith('Realizat cu') &&
                  !t.text.startsWith('Data:')
              );
            const truncatedLegendTexts = legendTexts.filter((t) => t.text.endsWith('…'));
            expect(truncatedLegendTexts).toEqual([]);
          }
        }
      }
    }
  });

  it('enlarges the office schematic and legend and uses the spare width on quarter turns', () => {
    const plan = createStarterPlan('birou_parter');
    for (const facing of [0, 90, 180, 270] as const) {
      plan.postingPoints[0]!.facing = facing;
      const [page] = buildPosterPages(plan, {
        maxPostingPoints: 1,
        colophonText: 'Realizat cu ssmusor.ro',
      });
      const map = page!.elements.find((el) => el.type === 'group' && el.clipRect);
      if (map?.type !== 'group' || !map.clipRect) throw new Error('Missing floor plan');
      const scene = map.children[0];
      if (scene?.type !== 'group') throw new Error('Missing scene');
      expect(scene.transform?.scale).toBeGreaterThan(0.33);
      const heading = page!.elements.findIndex(
        (el) => el.type === 'text' && el.text.startsWith('LEGENDĂ')
      );
      const label = page!.elements.find((el) => el.type === 'text' && el.text === 'Vă aflați aici');
      if (label?.type !== 'text') throw new Error('Missing legend label');
      expect(label.fontSizeMm).toBeGreaterThanOrEqual(4);
      const icon = page!.elements[heading + 1];
      if (icon?.type !== 'group') throw new Error('Missing legend icon');
      expect(icon.transform?.scale).toBeGreaterThanOrEqual(0.08);
      if (facing % 180 === 0) {
        expect(map.clipRect.w).toBeGreaterThan(240);
        expect(label.y).toBeGreaterThan(map.clipRect.y + map.clipRect.h);
      } else {
        expect(map.clipRect.h).toBeGreaterThan(230);
        expect(label.x).toBeGreaterThan(map.clipRect.x + map.clipRect.w);
      }
    }
  });

  it('fits every automatic legend entry in both languages without overlap on every paper size', () => {
    const plan = createStarterPlan('birou_parter');
    plan.symbols = evacuationSymbolKinds.map((kind, i) => ({
      kind,
      id: `symbol-${i}`,
      x: 120 + (i % 8) * 70,
      y: 120 + Math.floor(i / 8) * 70,
    }));
    plan.rooms.push({
      id: 'terrace',
      kind: 'terrace_refuge',
      x: 740,
      y: 60,
      w: 80,
      h: 180,
      label: 'Terasă',
    });
    const entries = computeAutoLegend(plan);
    for (const paperFormat of evacuationPaperFormats) {
      plan.meta.paperFormat = paperFormat;
      for (const facing of [0, 90, 180, 270] as const) {
        plan.postingPoints[0]!.facing = facing;
        for (const bilingual of [true, false]) {
          plan.meta.bilingual = bilingual;
          const [page] = buildPosterPages(plan, {
            maxPostingPoints: 1,
            colophonText: 'Realizat cu ssmusor.ro',
          });
          const start = page!.elements.findIndex(
            (el) => el.type === 'text' && el.text.startsWith('LEGENDĂ')
          );
          const frame = page!.elements[start - 1];
          if (frame?.type !== 'rect') throw new Error('Missing legend frame');
          const boxes: { x: number; y: number; w: number; h: number }[] = [];
          const labels: string[] = [];
          for (const el of page!.elements.slice(start + 1)) {
            if (el.type === 'group' && el.transform) {
              const { translateX, translateY, scale } = el.transform;
              const plate = el.sign?.id === 'symbol:dry_riser' ? el.children[0] : null;
              const bounds = plate?.type === 'rect' ? plate : { y: 0, h: 100 };
              boxes.push({
                x: translateX!,
                y: translateY! + bounds.y * scale!,
                w: scale! * 100,
                h: scale! * bounds.h,
              });
            } else if (el.type === 'text') {
              if (el.y <= frame.y + 6 || el.y > frame.y + frame.h) break;
              labels.push(el.text);
              boxes.push({
                x: el.x,
                y: el.y - el.fontSizeMm * 0.85,
                w: estimateTextWidthMm(el.text, el.fontSizeMm, el.fontWeight === 'bold'),
                h: el.fontSizeMm * 1.06,
              });
            }
          }
          expect(labels.join(' ')).toBe(
            entries
              .flatMap((entry) => (bilingual ? [entry.labelRo, entry.labelEn] : [entry.labelRo]))
              .join(' ')
          );
          for (const [i, box] of boxes.entries()) {
            expect(box.x).toBeGreaterThanOrEqual(frame.x);
            expect(box.y).toBeGreaterThanOrEqual(frame.y);
            expect(box.x + box.w).toBeLessThanOrEqual(frame.x + frame.w);
            expect(box.y + box.h).toBeLessThanOrEqual(frame.y + frame.h);
            const overlaps = boxes
              .slice(i + 1)
              .filter(
                (other) =>
                  box.x < other.x + other.w &&
                  box.x + box.w > other.x &&
                  box.y < other.y + other.h &&
                  box.y + box.h > other.y
              );
            expect(overlaps).toEqual([]);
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

  it('keeps captions below the schematic clipRect and adds room label halos', () => {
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
      expect(text).toContain('Stay calm and warn those nearby.');
      expect(text).toContain('Proceed to the assembly point: ' + plan.meta.assemblyPoint);
      expect(text).toContain('IN CASE OF FIRE');
      expect(text).toContain('LEGENDĂ / LEGEND');
    }
  });

  it('respects maxPostingPoints cap and single selected postingPointId', () => {
    const plan = createStarterPlan('birou_parter');
    expect(buildPosterPages(plan)).toHaveLength(2);
    expect(buildPosterPages(plan, { maxPostingPoints: 1 })).toHaveLength(1);
    const secondOnly = buildPosterPages(plan, { postingPointId: 'p2' });
    expect(secondOnly).toHaveLength(1);
    expect(secondOnly[0]?.postingPointId).toBe('p2');
    expect(secondOnly[0]?.rotationDeg).toBe(180);
  });
});

describe('vector PDF export with Liberation Sans & Romanian diacritics', () => {
  it('exports valid %PDF-1.7 A3, A4, and A4_landscape PDFs across detailed and concise styles', async () => {
    const plan = createStarterPlan('birou_parter');
    plan.meta.companyName = 'S.C. ȘTIINȚĂ ȘI ÎNCREDERE ĂÂÎȘȚ S.R.L.';
    plan.meta.draftedBy = 'Ing. Ștefan Țăranu';

    const fullBytes = await exportEvacuationPlanPdf(plan, {
      colophonText: 'Realizat cu ssmusor.ro',
    });
    expect(new TextDecoder('ascii').decode(fullBytes.slice(0, 8))).toBe('%PDF-1.7');

    const loadedFull = await PDFDocument.load(fullBytes);
    expect(loadedFull.getPageCount()).toBe(2);
    const page0 = loadedFull.getPage(0);
    expect(page0.getWidth()).toBeCloseTo(420 * MM_TO_PT, 1);
    expect(page0.getHeight()).toBeCloseTo(297 * MM_TO_PT, 1);

    const selectedPinBytes = await exportEvacuationPlanPdf(plan, {
      postingPointId: 'p2',
      colophonText: 'Realizat cu ssmusor.ro',
    });
    const loadedPin2 = await PDFDocument.load(selectedPinBytes);
    expect(loadedPin2.getPageCount()).toBe(1);

    const conciseLandscape = createStarterPlan('birou_parter');
    conciseLandscape.meta.paperFormat = 'A4_landscape';
    conciseLandscape.meta.instructionStyle = 'concise';
    conciseLandscape.meta.bilingual = true;
    const conciseBytes = await exportEvacuationPlanPdf(conciseLandscape, {
      postingPointId: 'p1',
    });
    expect(new TextDecoder('ascii').decode(conciseBytes.slice(0, 8))).toBe('%PDF-1.7');
    const loadedConcise = await PDFDocument.load(conciseBytes);
    expect(loadedConcise.getPageCount()).toBe(1);
    expect(loadedConcise.getPage(0).getWidth()).toBeCloseTo(297 * MM_TO_PT, 1);
    expect(loadedConcise.getPage(0).getHeight()).toBeCloseTo(210 * MM_TO_PT, 1);
  }, 15_000);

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
  }, 15_000);

  it('exports a stress-test scene containing every symbol, opening kind, wall, pillar, ramp and label', async () => {
    const plan = createStarterPlan('plan_gol');
    plan.meta.companyName = 'TEST DIACRITICE: Ă Â Î Ș Ț ă â î ș ț';
    plan.meta.levelTitle = 'PARTER — TOATE ELEMENTELE';
    plan.meta.assemblyPoint = 'Piața Unirii nr. 1';
    plan.rooms.push(
      { id: 'r1', x: 60, y: 60, w: 300, h: 180, rotation: 30, label: 'Birou', kind: 'office' },
      { id: 'r2', x: 360, y: 60, w: 140, h: 180, label: 'Scări', kind: 'spiral_stairs' },
      { id: 'r3', x: 500, y: 60, w: 140, h: 180, label: 'Terasă', kind: 'terrace_refuge' },
      { id: 'r4', x: 640, y: 60, w: 120, h: 180, label: 'Lift', kind: 'lift' }
    );
    plan.walls.push(
      { id: 'w1', x1: 180, y1: 60, x2: 180, y2: 240, thickness: 5 },
      { id: 'w2', x1: 200, y1: 260, x2: 340, y2: 340, thickness: 4 }
    );
    plan.pillars.push({ id: 'pl1', x: 260, y: 120, w: 20, h: 20, rotation: 45 });
    plan.ramps.push({
      id: 'rm1',
      x: 60,
      y: 260,
      w: 120,
      h: 60,
      direction: 90,
      rotation: 15,
      label: 'Rampă',
    });
    plan.labels.push(
      { id: 'lb1', x: 400, y: 30, text: 'Str. Principală', size: 'lg', kind: 'text', rotation: 15 },
      { id: 'lb2', x: 780, y: 40, text: 'N', kind: 'north_arrow', rotation: 35 }
    );
    evacuationOpeningKinds.forEach((kind, idx) => {
      plan.openings.push({
        id: `op_${idx}`,
        x: 100 + idx * 90,
        y: 240,
        angle: idx === 0 ? 30 : idx % 2 === 0 ? 0 : 90,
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
  }, 15_000);

  it('prints the full bilingual inlet name on a crowded ISO A4 legend', () => {
    const plan = createStarterPlan('birou_parter');
    plan.meta.layout = 'iso_23601';
    plan.meta.paperFormat = 'A4';
    plan.symbols = evacuationSymbolKinds.map((kind, i) => ({
      kind,
      id: String(i),
      x: 120 + (i % 10) * 60,
      y: 90 + Math.floor(i / 10) * 110,
    }));
    const [page] = buildPosterPages(plan, { colophonText: 'Realizat cu ssmusor.ro' });
    expect(extractSvgText(renderPosterPageToSvgString(page!))).toContain(
      'Racord coloană uscată / Dry riser inlet'
    );
  });

  it('truncates long headers on ISO A4 and PVC A4 and keeps 17+ legend rows within their cell height', () => {
    const plan = createStarterPlan('birou_parter');
    plan.meta.paperFormat = 'A4';
    plan.meta.companyName =
      'S.C. COMPANIA FOARTE LUNGĂ DE PRODUCȚIE INDUSTRIALĂ ȘI SERVICII TEHNICE S.R.L.';
    plan.meta.levelTitle = 'PARTER — CORP ADMINISTRATIV PRINCIPAL ARIPIA NORD';
    plan.meta.workplaceName = 'Sediu secundar și hală de depozitare';
    plan.meta.assemblyPoint = 'Parcarea exterioară din fața porții principale nr. 2';

    plan.symbols = evacuationSymbolKinds.slice(0, 20).map((kind, idx) => ({
      id: `dense_${idx}`,
      x: 60 + (idx % 5) * 60,
      y: 80 + Math.floor(idx / 5) * 60,
      kind,
    }));

    plan.meta.layout = 'iso_23601';
    const [isoPage] = buildPosterPages(plan);
    expect(isoPage).toBeDefined();
    const isoHeaderTexts = isoPage!.elements.filter(
      (el) => el.type === 'text' && el.y >= 7 && el.y <= 25
    );
    expect(isoHeaderTexts.some((el) => el.type === 'text' && el.text.endsWith('…'))).toBe(true);

    plan.meta.layout = 'pvc_insert';
    const [pvcPage] = buildPosterPages(plan);
    expect(pvcPage).toBeDefined();
    const pvcHeaderTexts = pvcPage!.elements.filter(
      (el) => el.type === 'text' && el.y >= 7 && el.y <= 23
    );
    expect(pvcHeaderTexts.some((el) => el.type === 'text' && el.text.endsWith('…'))).toBe(true);

    const entries = computeAutoLegend(plan);
    expect(entries.length).toBeGreaterThanOrEqual(17);
    const gridY = 100;
    const gridLayout = computeLegendGridLayout(entries.length, 190, 52, {
      minCols: 3,
      maxCols: 4,
      bilingual: true,
      scale: 0.78,
      baseRoSizeMm: 3.4,
      minRoSizeMm: 2.7,
      minEnSizeMm: 2.5,
      expandAfterCount: 12,
    });
    const gridElements = drawLegendGrid(entries, 10, gridY, 190, gridLayout, true, false);
    const gridTexts = gridElements.filter(
      (el): el is Extract<(typeof gridElements)[number], { type: 'text' }> => el.type === 'text'
    );
    expect(gridTexts.length).toBeGreaterThan(entries.length);
    for (const txt of gridTexts) {
      expect(txt.y).toBeGreaterThanOrEqual(gridY);
      expect(txt.y).toBeLessThanOrEqual(gridY + gridLayout.contentH);
    }
  });

  it('keeps rotated text labels readable on 180-degree rotated posters', () => {
    const plan = createStarterPlan('birou_parter');
    plan.postingPoints = [{ id: 'p-south', x: 200, y: 200, label: 'Afiș Sud', facing: 180 }];
    plan.labels = [
      { id: 'lb-angled', x: 300, y: 250, text: 'Str. Exemplu', kind: 'text', rotation: 15 },
    ];
    const [page] = buildPosterPages(plan);
    expect(page).toBeDefined();
    expect(page!.rotationDeg).toBe(180);
    const svg = renderPosterPageToSvgString(page!);
    expect(svg).toContain('Str. Exemplu');
    expect(svg).toContain('translate(300 250) rotate(195)');
  });

  it('renders dashed polygon rooms in poster SVG and exports to valid PDF', async () => {
    const plan = createStarterPlan('birou_parter');
    plan.rooms.push({
      id: 'r-trap',
      x: 100,
      y: 360,
      w: 180,
      h: 100,
      points: [
        { x: 130, y: 360 },
        { x: 250, y: 360 },
        { x: 280, y: 460 },
        { x: 100, y: 460 },
      ],
      label: 'Terasă trapez',
      kind: 'terrace_refuge',
    });
    const [page] = buildPosterPages(plan);
    expect(page).toBeDefined();
    const svg = renderPosterPageToSvgString(page!);
    expect(svg).toContain('130,360 250,360 280,460 100,460');
    expect(svg).toContain('stroke-dasharray="8 5"');
    expect(svg).toContain('Terasă trapez');

    const pdfBytes = await exportEvacuationPlanPdf(plan);
    expect(pdfBytes.byteLength).toBeGreaterThan(2000);
    expect(String.fromCharCode(...pdfBytes.slice(0, 5))).toBe('%PDF-');
  });

  it('renders U-turn, single-flight, spiral, and exterior architectural stairs to SVG and PDF', async () => {
    const plan = createStarterPlan('plan_gol');
    plan.postingPoints.push({ id: 'p1', x: 80, y: 80, label: 'Afiș 1', facing: 0 });
    plan.rooms.push(
      {
        id: 'st_u',
        x: 60,
        y: 120,
        w: 160,
        h: 140,
        label: 'Scară U',
        kind: 'stairs',
        stairLayout: 'u_turn',
      },
      {
        id: 'st_u_flip',
        x: 240,
        y: 120,
        w: 160,
        h: 140,
        label: 'Scară U oglindită',
        kind: 'stairs',
        stairLayout: 'u_turn',
        stairFlip: true,
      },
      {
        id: 'st_single',
        x: 420,
        y: 120,
        w: 100,
        h: 160,
        label: 'Scară dreaptă',
        kind: 'stairs',
        stairLayout: 'single',
      },
      {
        id: 'st_spiral',
        x: 540,
        y: 120,
        w: 120,
        h: 120,
        label: 'Scară spirală',
        kind: 'spiral_stairs',
        stairFlip: true,
      },
      {
        id: 'st_ext',
        x: 60,
        y: 300,
        w: 160,
        h: 100,
        label: 'Scară exterioară',
        kind: 'exterior_stairs',
        stairLayout: 'single',
      }
    );

    const [page] = buildPosterPages(plan);
    expect(page).toBeDefined();
    const svg = renderPosterPageToSvgString(page!);
    expect(svg).toContain('Scară U');
    expect(svg).toContain('Scară dreaptă');
    expect(svg).toContain('Scară spirală');
    expect(svg).toContain('Scară exterioară');
    expect(svg).toContain('<polyline');
    expect(svg).toContain('<polygon');

    const pdfBytes = await exportEvacuationPlanPdf(plan);
    expect(pdfBytes.byteLength).toBeGreaterThan(3000);
    const loaded = await PDFDocument.load(pdfBytes);
    expect(loaded.getPageCount()).toBe(1);
  });

  it('renders ISO 23601 redesigned openings, ramps, lift, WC, round pillar, route halo, and solid posting point to SVG and PDF', async () => {
    const plan = createStarterPlan('plan_gol');
    plan.postingPoints.push({ id: 'p1', x: 100, y: 100, label: 'Afiș Intrare', facing: 180 });
    plan.rooms.push(
      { id: 'r_lift', x: 60, y: 140, w: 80, h: 80, label: 'Ascensor', kind: 'lift' },
      { id: 'r_wc', x: 160, y: 140, w: 80, h: 80, label: 'WC', kind: 'wc' }
    );
    plan.pillars.push(
      { id: 'pil_sq', x: 280, y: 140, w: 30, h: 30 },
      { id: 'pil_rd', x: 340, y: 140, w: 30, h: 30, shape: 'round' }
    );
    plan.ramps.push(
      { id: 'rm_e', x: 420, y: 140, w: 120, h: 60, direction: 90, label: 'Rampă E' },
      { id: 'rm_s', x: 560, y: 140, w: 60, h: 120, direction: 180, label: 'Rampă S' },
      { id: 'rm_n', x: 640, y: 140, w: 60, h: 120, direction: 0, label: 'Rampă N' },
      { id: 'rm_w', x: 420, y: 210, w: 120, h: 60, direction: 270, label: 'Rampă V' }
    );
    plan.openings.push(
      { id: 'op_s', x: 100, y: 280, angle: 0, width: 52, kind: 'single', isExit: false },
      {
        id: 'op_d',
        x: 200,
        y: 280,
        angle: 0,
        width: 76,
        kind: 'double',
        isExit: false,
        flipSwing: true,
      },
      { id: 'op_e', x: 300, y: 280, angle: 0, width: 56, kind: 'single', isExit: true },
      { id: 'op_f', x: 400, y: 280, angle: 90, width: 56, kind: 'fire_rated', isExit: false },
      { id: 'op_w', x: 500, y: 280, angle: 0, width: 70, kind: 'window', isExit: false },
      { id: 'op_sl', x: 600, y: 280, angle: 0, width: 70, kind: 'sliding', isExit: false },
      { id: 'op_g', x: 140, y: 360, angle: 0, width: 100, kind: 'garage', isExit: false },
      { id: 'op_r', x: 300, y: 360, angle: 0, width: 64, kind: 'revolving', isExit: false }
    );
    plan.routes.push(
      {
        id: 'rt_1',
        kind: 'primary',
        points: [
          { x: 100, y: 100 },
          { x: 300, y: 100 },
          { x: 300, y: 280 },
        ],
      },
      {
        id: 'rt_2',
        kind: 'secondary',
        points: [
          { x: 200, y: 200 },
          { x: 300, y: 200 },
        ],
      }
    );

    const [page] = buildPosterPages(plan);
    expect(page).toBeDefined();
    expect(page!.rotationDeg).toBe(180);
    const svg = renderPosterPageToSvgString(page!);
    expect(svg).toMatch(/rotate\(90\)"><text x="0" y="3"[^>]*>EI<\/text>/);
    expect(svg).not.toContain('#0284c7');
    expect(svg).toContain('cx="355" cy="155" r="15"');
    expect(svg).toContain('Rampă E');
    expect(svg).toContain('Rampă S');
    expect(svg).toContain('Rampă N');
    expect(svg).toContain('Rampă V');

    const lastWhiteHaloIdx = svg.lastIndexOf('stroke="#ffffff" stroke-width="5.8"');
    const firstGreenRouteIdx = svg.indexOf('stroke="#007a45" stroke-width="4.5"');
    expect(lastWhiteHaloIdx).toBeGreaterThan(-1);
    expect(firstGreenRouteIdx).toBeGreaterThan(lastWhiteHaloIdx);

    const pdfBytes = await exportEvacuationPlanPdf(plan);
    expect(pdfBytes.byteLength).toBeGreaterThan(3000);
    const loaded = await PDFDocument.load(pdfBytes);
    expect(loaded.getPageCount()).toBe(1);
  });
});
