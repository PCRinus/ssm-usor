import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';

import { type CalculatorFactor, createDemoState, orderedComponents } from './model';
import { exportRiskReportPdf } from './pdf';

function makeFactors(count: number): CalculatorFactor[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `f-${index + 1}`,
    component: orderedComponents[index % orderedComponents.length]!,
    description: `Factor de risc nr. ${index + 1} cu descriere mai lungă pentru verificarea trecerii pe rând nou (ăâîșț)`,
    gravityClass: ((index % 7) + 1) as CalculatorFactor['gravityClass'],
    probabilityClass: ((index % 6) + 1) as CalculatorFactor['probabilityClass'],
  }));
}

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

  it('paginates cleanly when there are 35 factors with long wrapped descriptions', async () => {
    const bytes = await exportRiskReportPdf({
      jobPosition: 'Operator linie automatizată și întreținere mecanică',
      factors: makeFactors(35),
    });

    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2);
  });

  it('exports cleanly when the factor list is empty', async () => {
    const bytes = await exportRiskReportPdf({
      jobPosition: '',
      factors: [],
    });

    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
  });
});
