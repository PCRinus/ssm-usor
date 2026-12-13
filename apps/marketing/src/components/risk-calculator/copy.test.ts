import { describe, expect, it } from 'vitest';

import {
  calculatorBottomCta,
  calculatorComparison,
  calculatorFaq,
  calculatorHero,
  calculatorUi,
  riskCalculatorPage,
} from './copy';

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value && typeof value === 'object') {
    for (const entry of Object.values(value)) collectStrings(entry, out);
  }
  return out;
}

describe('risk calculator copy', () => {
  it('contains no em dashes or en dashes', () => {
    const allStrings = collectStrings([
      riskCalculatorPage,
      calculatorHero,
      calculatorUi,
      calculatorComparison,
      calculatorFaq,
      calculatorBottomCta,
    ]);

    for (const text of allStrings) {
      expect(text).not.toMatch(/[—–]/);
    }
  });

  it('keeps the FAQ export button references aligned with UI labels', () => {
    const wordFaq = calculatorFaq.items.find((item) => item.q.includes('Word'));
    expect(wordFaq?.a).toContain(`„${calculatorUi.copyTable}”`);
    expect(wordFaq?.a).toContain(`„${calculatorUi.downloadPdf}”`);
  });
});
