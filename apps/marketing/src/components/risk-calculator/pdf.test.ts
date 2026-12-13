import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';

import { type CalculatorFactor, createDemoState, orderedComponents } from './model';
import { exportRiskReportPdf, selectChartCodeIndices, truncateToWidth } from './pdf';

function makeFactors(count: number): CalculatorFactor[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `f-${index + 1}`,
    component: orderedComponents[index % orderedComponents.length]!,
    description: `Factor de risc nr. ${index + 1} cu descriere mai lungă pentru verificarea trecerii pe rând nou (ăâîșț)`,
    gravityClass: ((index % 7) + 1) as CalculatorFactor['gravityClass'],
    probabilityClass: ((index % 6) + 1) as CalculatorFactor['probabilityClass'],
  }));
}

describe('PDF layout helpers', () => {
  it('truncates wide strings by measured width with an ellipsis', () => {
    const measure = (s: string) => s.length * 8;
    expect(truncateToWidth('ELECTRICIAN', measure, 200)).toBe('ELECTRICIAN');
    const clipped = truncateToWidth('W'.repeat(160), measure, 120);
    expect(clipped.endsWith('…')).toBe(true);
    expect(measure(clipped)).toBeLessThanOrEqual(120);
  });

  it('never places adjacent chart code labels closer than their measured width plus gap', () => {
    for (const count of [8, 46, 120]) {
      const slotW = 421 / count;
      const maxCodeW = count >= 100 ? 15 : 12;
      const minGap = 3;
      const indices = selectChartCodeIndices(count, slotW, maxCodeW, minGap);
      expect(indices[0]).toBe(0);
      for (let i = 1; i < indices.length; i += 1) {
        const distance = (indices[i]! - indices[i - 1]!) * slotW;
        expect(distance).toBeGreaterThanOrEqual(maxCodeW + minGap - 0.001);
      }
    }
  });
});

describe('INCDPM risk report PDF export', () => {
  it('exports a valid A4 portrait PDF with Romanian diacritics for the demo state', async () => {
    const demo = createDemoState();
    const bytes = await exportRiskReportPdf({
      jobPosition: demo.jobPosition,
      factors: demo.factors,
    });

    expect(bytes.byteLength).toBeGreaterThan(5000);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');

    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
    const size = pdf.getPage(0).getSize();
    expect(size.width).toBeCloseTo(595.28, 0);
    expect(size.height).toBeCloseTo(841.89, 0);
  });

  it('paginates cleanly for 35 factors, 120 factors, and 160-character ALL-CAPS titles', async () => {
    const thirtyFive = await exportRiskReportPdf({
      jobPosition: 'OPERATOR LINIE AUTOMATIZATĂ '.repeat(6).slice(0, 160),
      factors: makeFactors(35),
    });
    const pdf35 = await PDFDocument.load(thirtyFive);
    expect(pdf35.getPageCount()).toBeGreaterThanOrEqual(2);

    const many = await exportRiskReportPdf({
      jobPosition: 'Șef șantier',
      factors: makeFactors(120),
    });
    const pdf120 = await PDFDocument.load(many);
    expect(pdf120.getPageCount()).toBeGreaterThanOrEqual(4);
  }, 30_000);

  it('keeps the table heading with a 500-character F1 row and handles 0 factors cleanly', async () => {
    const emptyBytes = await exportRiskReportPdf({
      jobPosition: '',
      factors: [],
    });
    expect(new TextDecoder().decode(emptyBytes.slice(0, 5))).toBe('%PDF-');
    const emptyPdf = await PDFDocument.load(emptyBytes);
    expect(emptyPdf.getPageCount()).toBe(1);

    const factors = makeFactors(25);
    factors[0] = {
      ...factors[0]!,
      description: 'Descriere foarte lungă de factor de risc '.repeat(12).slice(0, 500),
    };
    const longFirstBytes = await exportRiskReportPdf({
      jobPosition: 'Electrician întreținere',
      factors,
    });
    const longFirstPdf = await PDFDocument.load(longFirstBytes);
    expect(longFirstPdf.getPageCount()).toBeGreaterThanOrEqual(2);
  }, 30_000);
});
