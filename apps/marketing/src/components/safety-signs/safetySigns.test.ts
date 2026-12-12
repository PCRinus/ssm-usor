import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';

import {
  CATEGORY_BY_ID,
  filterSigns,
  SAFETY_CATEGORIES,
  SAFETY_SIGNS,
  SIGN_BY_CODE,
  SIGN_PRESETS,
  signCountLabel,
} from './catalogue';
import { safetySignsHero } from './copy';
import {
  buildExportFileName,
  buildSheetDoc,
  renderSheetSvg,
  renderSingleSignSvg,
  sanitizeSignText,
  SHEET_FOOTER_TEXT,
  SHEET_LAYOUTS,
  type SignConfig,
} from './layout';
import { exportSafetySignPdf } from './pdf';
import { PICTOGRAMS, SAFETY_COLORS } from './pictograms';
import sources from './sources.json';

const ALLOWED_COLORS = new Set<string>(Object.values(SAFETY_COLORS));

describe('safety signs catalogue & provenance', () => {
  it('covers all 5 categories with unique valid ISO 7010 codes', () => {
    expect(SAFETY_CATEGORIES.map((c) => c.id)).toEqual(['P', 'W', 'M', 'E', 'F']);
    expect(SAFETY_SIGNS).toHaveLength(161);
    expect(safetySignsHero.facts[0]).toContain(signCountLabel(SAFETY_SIGNS.length));

    const codes = new Set<string>();
    for (const sign of SAFETY_SIGNS) {
      expect(sign.code).toMatch(/^[PWMEF]\d{3}$/);
      expect(sign.code[0]).toBe(sign.category);
      expect(codes.has(sign.code)).toBe(false);
      codes.add(sign.code);

      expect(sign.titleRo.trim().length).toBeGreaterThan(2);
      expect(sign.titleEn.trim().length).toBeGreaterThan(2);
      expect(sign.headlineRo.trim().length).toBeGreaterThan(2);
      expect(sign.headlineEn.trim().length).toBeGreaterThan(2);
      expect(sign.headlineRo).not.toContain('—');
      expect(sign.headlineEn).not.toContain('—');
      expect(sign.detailPlaceholderRo).not.toContain('—');
    }
    for (const preset of SIGN_PRESETS) {
      expect(preset.label).not.toContain('—');
      expect(preset.headlineRo).not.toContain('—');
      expect(preset.headlineEn).not.toContain('—');
      expect(preset.detailRo).not.toContain('—');
    }
  });

  it('reflects post-HG 359/2015 rules and excludes escape-route signs', () => {
    const allText = SAFETY_SIGNS.map((s) => `${s.code} ${s.titleRo} ${s.titleEn}`).join('\n');
    expect(allText.toLowerCase()).not.toContain('nocive sau iritante');

    const excludedEscapeCodes = ['E001', 'E002', 'E005', 'E006', 'E016', 'E017', 'E026', 'E030'];
    for (const code of excludedEscapeCodes) {
      expect(SAFETY_SIGNS.some((s) => s.code === code)).toBe(false);
    }

    expect(SIGN_BY_CODE.W028.titleRo).toBe('Materiale comburante sau oxidante');
    expect(SIGN_BY_CODE.W001.legalNote).toContain('H.G. 359/2015');

    expect(CATEGORY_BY_ID.F.label).toBe('Mijloace de apărare împotriva incendiilor');
    for (const category of SAFETY_CATEGORIES) {
      expect(category.label).not.toMatch(/\bPSI\b/);
    }
  });

  it('has clean vector paths in exact ISO 3864 colors for every sign', () => {
    for (const sign of SAFETY_SIGNS) {
      const shapes = PICTOGRAMS[sign.code];
      expect(shapes.length).toBeGreaterThan(0);
      for (const shape of shapes) {
        expect(shape.d).toMatch(/^M[-0-9.]/);
        expect(shape.d).not.toMatch(/[a-z]/);
        if (shape.fill) expect(ALLOWED_COLORS.has(shape.fill)).toBe(true);
        if (shape.stroke) expect(ALLOWED_COLORS.has(shape.stroke)).toBe(true);
      }
    }
  });

  it('records verified Public Domain, CC0, or clean-room provenance for every sign', () => {
    expect(sources).toHaveLength(SAFETY_SIGNS.length);
    const byCode = new Map(sources.map((entry) => [entry.code, entry]));

    for (const sign of SAFETY_SIGNS) {
      const entry = byCode.get(sign.code);
      expect(entry).toBeDefined();
      expect(entry!.license).not.toMatch(/cc-by(?!-?0)/i);
      if (entry!.source === 'wikimedia-commons') {
        expect(['Public domain', 'CC0']).toContain(entry!.license);
        expect(entry!.wikimediaTitle).toMatch(/^File:ISO 7010 /);
      } else {
        expect(entry!.source).toBe('clean-room');
      }
    }
  });

  it('filters signs by diacritic-insensitive Romanian, English, ISO code, and category', () => {
    expect(filterSigns('w012').map((s) => s.code)).toContain('W012');
    expect(filterSigns('casca').map((s) => s.code)).toContain('M014');
    expect(filterSigns('stingator').map((s) => s.code)).toContain('F001');
    expect(filterSigns('forklift').map((s) => s.code)).toEqual(
      expect.arrayContaining(['P006', 'W014'])
    );
    expect(filterSigns('', 'F').every((s) => s.category === 'F')).toBe(true);
    expect(filterSigns('curent', 'W').map((s) => s.code)).toContain('W012');
    expect(filterSigns('curent', 'P')).toHaveLength(0);
    expect(signCountLabel(1)).toBe('1 indicator');
    expect(signCountLabel(14)).toBe('14 indicatoare');
    expect(signCountLabel(20)).toBe('20 de indicatoare');
    expect(signCountLabel(100)).toBe('100 de indicatoare');
    expect(signCountLabel(119)).toBe('119 indicatoare');
    expect(signCountLabel(161)).toBe('161 de indicatoare');
  });
});

describe('safety sign sheet layout & SVG rendering', () => {
  const baseConfig: SignConfig = {
    code: 'W012',
    layout: 'a4-portrait',
    showTextPanel: true,
    bilingual: false,
    headlineRo: 'PERICOL ELECTRIC',
    headlineEn: 'ELECTRICITY',
    detailRo: '400V · Acces doar electricienilor autorizați',
  };

  it('builds A4 portrait, landscape, 2-up (A5), and 4-up (A6) layouts with cut guides', () => {
    const p1 = buildSheetDoc(baseConfig);
    expect(p1.widthMm).toBe(210);
    expect(p1.heightMm).toBe(297);
    expect(p1.tiles).toHaveLength(1);
    expect(p1.cutGuides).toHaveLength(0);

    const l1 = buildSheetDoc({ ...baseConfig, layout: 'a4-landscape' });
    expect(l1.widthMm).toBe(297);
    expect(l1.heightMm).toBe(210);
    expect(l1.tiles).toHaveLength(1);
    expect(l1.cutGuides).toHaveLength(0);

    const p2 = buildSheetDoc({ ...baseConfig, layout: 'a4-2up' });
    expect(p2.tiles).toHaveLength(2);
    expect(p2.cutGuides).toHaveLength(1);

    const p4 = buildSheetDoc({ ...baseConfig, layout: 'a4-4up' });
    expect(p4.tiles).toHaveLength(4);
    expect(p4.cutGuides).toHaveLength(2);
  });

  it('renders sheet SVG with footer, bilingual text, and panel toggle', () => {
    const bilingualDoc = buildSheetDoc({ ...baseConfig, code: 'M014', bilingual: true });
    const bilingualSvg = renderSheetSvg(bilingualDoc);
    const renderedText = bilingualDoc.tiles[0].texts.map((t) => t.text).join(' ');
    expect(bilingualSvg).toContain('<svg');
    expect(renderedText).toContain('PERICOL ELECTRIC');
    expect(renderedText).toContain('ELECTRICITY');
    expect(bilingualSvg).toContain(`ISO 7010 M014 · ${SHEET_FOOTER_TEXT}`);
    expect(bilingualSvg).not.toContain('plastifiat');

    const noPanelDoc = buildSheetDoc({ ...baseConfig, showTextPanel: false });
    expect(noPanelDoc.tiles[0].panelRect).toBeUndefined();
    expect(noPanelDoc.tiles[0].texts).toHaveLength(0);
    expect(noPanelDoc.footer?.text).toBe(`ISO 7010 W012 · ${SHEET_FOOTER_TEXT}`);

    const singleSvg = renderSingleSignSvg(baseConfig);
    expect(singleSvg).toContain('<svg');
    expect(singleSvg).not.toContain(SHEET_FOOTER_TEXT);
  });

  it('fits every built-in sign headline across all 4 layouts and both language modes without dropping words', () => {
    for (const sign of SAFETY_SIGNS) {
      for (const layout of SHEET_LAYOUTS) {
        for (const bilingual of [false, true]) {
          const doc = buildSheetDoc({
            code: sign.code,
            layout: layout.id,
            showTextPanel: true,
            bilingual,
            headlineRo: sign.headlineRo,
            headlineEn: sign.headlineEn,
            detailRo: '',
          });
          expect(doc.hasOverflow, `${sign.code} / ${layout.id} / bilingual=${bilingual}`).toBe(
            false
          );
          const rendered = doc.tiles[0]!.texts.map((t) => t.text).join(' ');
          expect(rendered, `${sign.code} RO in ${layout.id}`).toContain(
            sanitizeSignText(sign.headlineRo)
          );
          if (bilingual) {
            expect(rendered, `${sign.code} EN in ${layout.id}`).toContain(
              sanitizeSignText(sign.headlineEn)
            );
          }
        }
      }
    }
  });

  it('omits empty colored headline panel when only detail text is provided and strips control chars', () => {
    const doc = buildSheetDoc({
      ...baseConfig,
      layout: 'a4-landscape',
      headlineRo: '   ',
      headlineEn: '',
      detailRo: 'Instrucțiune\u0007 specială',
    });
    expect(doc.tiles[0]!.panelRect).toBeUndefined();
    expect(doc.tiles[0]!.detailRect).toBeDefined();
    const svg = renderSheetSvg(doc);
    expect(svg).not.toContain('\u0007');
    expect(svg).toContain('Instrucțiune specială');
  });

  it('fits an 80-character custom headline in landscape and flags genuine overflow with an ellipsis', () => {
    const longHeadline =
      'ATENȚIE ZONĂ CU RISC ELECTRIC RIDICAT ACCES STRICT INTERZIS PERSONALULUI NEAUTORIZAT';
    const fitted = buildSheetDoc({
      ...baseConfig,
      layout: 'a4-landscape',
      headlineRo: longHeadline,
      detailRo: '',
    });
    expect(fitted.hasOverflow).toBe(false);
    expect(fitted.tiles[0]!.texts.map((t) => t.text).join(' ')).toContain('NEAUTORIZAT');

    const overflowed = buildSheetDoc({
      ...baseConfig,
      layout: 'a4-4up',
      bilingual: true,
      headlineRo: 'M'.repeat(80),
      headlineEn: 'W'.repeat(80),
      detailRo: '',
    });
    expect(overflowed.hasOverflow).toBe(true);
    expect(overflowed.tiles[0]!.texts.some((t) => t.text.endsWith('…'))).toBe(true);
  });

  it('produces clean export file names without trailing hyphens', () => {
    expect(buildExportFileName(baseConfig, 'pdf')).toBe(
      'indicator-w012-pericol-electric-tensiune-periculoasa-a4-portrait.pdf'
    );
    for (const sign of SAFETY_SIGNS) {
      const name = buildExportFileName({ ...baseConfig, code: sign.code }, 'pdf');
      expect(name).not.toContain('--');
    }
  });
});

describe('safety sign vector PDF export', () => {
  it('exports valid A4 portrait and landscape vector PDFs with Romanian diacritics', async () => {
    const bilingualPreset = SIGN_PRESETS.find((p) => p.bilingual)!;
    const portraitBytes = await exportSafetySignPdf({
      code: bilingualPreset.code,
      layout: 'a4-portrait',
      showTextPanel: true,
      bilingual: true,
      headlineRo: 'PURTAȚI CASCĂ ȘI ÎNCĂLȚĂMINTE',
      headlineEn: 'WEAR HEAD & FOOT PROTECTION',
      detailRo: 'Zonă de șantier · obligatoriu pentru toți lucrătorii (ăâîșț ĂÂÎȘȚ)',
    });

    expect(portraitBytes.byteLength).toBeGreaterThan(2000);
    expect(new TextDecoder().decode(portraitBytes.slice(0, 5))).toBe('%PDF-');

    const portraitPdf = await PDFDocument.load(portraitBytes);
    expect(portraitPdf.getPageCount()).toBe(1);
    const pSize = portraitPdf.getPage(0).getSize();
    expect(pSize.width).toBeCloseTo(595.28, 0);
    expect(pSize.height).toBeCloseTo(841.89, 0);

    const landscapeBytes = await exportSafetySignPdf({
      code: 'P002',
      layout: 'a4-landscape',
      showTextPanel: true,
      bilingual: false,
      headlineRo: 'FUMATUL INTERZIS',
      headlineEn: 'NO SMOKING',
      detailRo: 'Spațiu interior',
    });
    const landscapePdf = await PDFDocument.load(landscapeBytes);
    const lSize = landscapePdf.getPage(0).getSize();
    expect(lSize.width).toBeCloseTo(841.89, 0);
    expect(lSize.height).toBeCloseTo(595.28, 0);
  });

  it('exports 4-up A6 sheet PDF cleanly', async () => {
    const bytes = await exportSafetySignPdf({
      code: 'F001',
      layout: 'a4-4up',
      showTextPanel: true,
      bilingual: false,
      headlineRo: 'STINGĂTOR DE INCENDIU',
      headlineEn: 'FIRE EXTINGUISHER',
      detailRo: 'Tip P6 · Verificare anuală',
    });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(bytes.byteLength).toBeGreaterThan(2000);
  });
});
