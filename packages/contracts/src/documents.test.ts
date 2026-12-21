import { describe, expect, it } from 'vitest';

import {
  datedDocumentTypeKeys,
  documentNumberOf,
  documentSetGroups,
  documentSetOf,
  documentSetQuerySchema,
  documentSets,
  documentSetTypeKeys,
  existingFirstDecisionNumber,
  fireDecisionNumber,
  fireDecisionOrdinals,
  fireDecisionTypeKeys,
  fireSafetyDocumentTypeKeys,
  fireSafetyTypeKeysFromTenEmployees,
  generateDocumentsRequestSchema,
  halfYearPeriod,
  isDatedDocumentType,
  maxFirstFireDecisionNumber,
  nextPeriod,
  numberedTitle,
  periodDays,
  periodHalf,
  periodLabel,
  periodOfDay,
  periodYear,
} from './documents';
import { trainingSheetTypeKeys } from './training-sheets';

describe('existingFirstDecisionNumber', () => {
  it('requires consistent in-range decisions from the requested set', () => {
    const first = { typeKey: 'fire_decision_organization', decisionNumber: 9991 };
    const last = { typeKey: 'fire_decision_control', decisionNumber: 9999 };
    const other = { typeKey: 'decision_workers_representative', decisionNumber: 9999 };
    expect(existingFirstDecisionNumber('fire_safety', [first, other, last])).toBe(9991);
    expect(existingFirstDecisionNumber('occupational_safety', [first, other, last])).toBe(9995);
    expect(
      existingFirstDecisionNumber('fire_safety', [first, { ...last, decisionNumber: 9998 }])
    ).toBeNull();
    expect(
      existingFirstDecisionNumber('fire_safety', [{ ...first, decisionNumber: 9992 }])
    ).toBeNull();
    expect(existingFirstDecisionNumber('fire_safety', [{ ...last, decisionNumber: 8 }])).toBeNull();
    expect(
      existingFirstDecisionNumber('fire_safety', [{ ...last, decisionNumber: null }, other])
    ).toBeNull();
  });
});

describe('documentNumberOf', () => {
  it.each(documentSets)('numbers every built-in type of the %s set, each once', (set) => {
    const numbers = documentSetTypeKeys[set].map(documentNumberOf);
    expect(numbers.filter((number) => number === null)).toEqual([]);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it.each(documentSets)(
    'numbers the documents after a cover of the %s set X.1, X.2, … without a gap',
    (set) => {
      const numbers = documentSetTypeKeys[set].map((typeKey) => documentNumberOf(typeKey)!);
      const coveredSections = numbers
        .filter((number) => number.endsWith('.0'))
        .map((cover) => cover.split('.')[0]);
      expect(coveredSections.length).toBeGreaterThan(4);
      for (const section of coveredSections) {
        const places = numbers
          .filter((number) => number.startsWith(`${section}.`))
          .map((number) => Number(number.split('.')[1]))
          .sort((a, b) => a - b);
        expect(places).toEqual(places.map((_, index) => index));
      }
    }
  );

  it.each(documentSets)(
    'numbers the documents of a section of the %s set without a cover X.1, X.2, … without a gap',
    (set) => {
      const numbers = documentSetTypeKeys[set].map((typeKey) => documentNumberOf(typeKey)!);
      const sections = new Set(
        numbers.filter((number) => number.includes('.')).map((number) => number.split('.')[0])
      );
      const uncovered = [...sections].filter((section) => !numbers.includes(`${section}.0`));
      for (const section of uncovered) {
        const places = numbers
          .filter((number) => number.startsWith(`${section}.`))
          .map((number) => Number(number.split('.')[1]));
        expect(places).toEqual(places.map((_, index) => index + 1));
      }
    }
  );

  it('numbers the risk assessment and the record of risk zones 9.1 and 9.2, in that order', () => {
    const typeKeys = documentSetTypeKeys.occupational_safety;
    expect(
      typeKeys.slice(typeKeys.indexOf('risk_assessment'), typeKeys.indexOf('prevention_plan'))
    ).toEqual(['risk_assessment', 'risk_zones_record']);
    expect(typeKeys.map(documentNumberOf).filter((number) => number?.startsWith('9.'))).toEqual([
      '9.1',
      '9.2',
    ]);
  });

  it('ends with the SSM duties, the risk-factor sheets and the signing annex, in that order', () => {
    const typeKeys = documentSetTypeKeys.occupational_safety;
    expect(typeKeys.slice(typeKeys.indexOf('control_regulation'))).toEqual([
      'control_regulation',
      'ssm_duties',
      'risk_factor_sheets',
      'signing_regulation_annex',
    ]);
    expect(
      ['control_regulation', 'ssm_duties', 'risk_factor_sheets', 'signing_regulation_annex'].map(
        documentNumberOf
      )
    ).toEqual(['12', '13', '14', '15']);
  });

  it('numbers no type outside the binder', () => {
    expect(Object.values(trainingSheetTypeKeys).map(documentNumberOf)).toEqual([null, null]);
    expect(documentNumberOf('provider_own_form')).toBeNull();
    expect(documentNumberOf('constructor')).toBeNull();
  });
});

describe('numberedTitle', () => {
  it('puts the binder number before the title', () => {
    expect(
      numberedTitle('own_instructions', 'Instrucțiuni proprii de securitate și sănătate în muncă')
    ).toBe('3.1 Instrucțiuni proprii de securitate și sănătate în muncă');
    expect(numberedTitle('fire_annual_report', 'Raport de evaluare, semestrul II 2026')).toBe(
      '7.2 Raport de evaluare, semestrul II 2026'
    );
  });

  it('leaves the title alone for a type outside the binder', () => {
    expect(numberedTitle('service_contract', 'Contract de prestări servicii')).toBe(
      'Contract de prestări servicii'
    );
  });
});

describe('documentSetOf', () => {
  it.each(documentSets)('places every built-in type of the %s set in it', (set) => {
    expect(documentSetTypeKeys[set].map(documentSetOf)).toEqual(
      documentSetTypeKeys[set].map(() => set)
    );
  });

  it('places a type no list names by its prefix', () => {
    expect(documentSetOf('fire_smoking_decision')).toBe('fire_safety');
    expect(documentSetOf('provider_own_form')).toBe('occupational_safety');
  });
});

describe('the sets', () => {
  it('share no type key', () => {
    const occupational = new Set<string>(documentSetTypeKeys.occupational_safety);
    expect(fireSafetyDocumentTypeKeys.filter((key) => occupational.has(key))).toEqual([]);
  });

  it('hold none of the individual training sheets, which belong to an employee', () => {
    const inSets = new Set<string>(Object.values(documentSetTypeKeys).flat());
    expect(Object.values(trainingSheetTypeKeys).filter((key) => inSets.has(key))).toEqual([]);
  });

  it('each have a group of their own', () => {
    expect(new Set(Object.values(documentSetGroups)).size).toBe(documentSets.length);
  });

  it('default to the occupational safety one when a request names none', () => {
    expect(documentSetQuerySchema.parse({})).toEqual({ set: 'occupational_safety' });
    expect(documentSetQuerySchema.parse({ set: 'fire_safety' })).toEqual({ set: 'fire_safety' });
    expect(documentSetQuerySchema.safeParse({ set: 'other' }).success).toBe(false);
  });
});

describe('generateDocumentsRequestSchema', () => {
  it('leaves the first decision number to the set, which decides whether it is required', () => {
    expect(generateDocumentsRequestSchema.parse({ issueDate: '2026-10-06' })).toEqual({
      issueDate: '2026-10-06',
    });
    expect(
      generateDocumentsRequestSchema.parse({ issueDate: '2026-10-06', firstDecisionNumber: 4 })
    ).toEqual({ issueDate: '2026-10-06', firstDecisionNumber: 4 });
  });
});

describe('the dated document types', () => {
  it('are built-in types of a set, the annual report first', () => {
    const builtIn: readonly string[] = [
      ...documentSetTypeKeys.occupational_safety,
      ...documentSetTypeKeys.fire_safety,
    ];
    expect(datedDocumentTypeKeys.filter((typeKey) => !builtIn.includes(typeKey))).toEqual([]);
    expect(isDatedDocumentType('fire_annual_report')).toBe(true);
    expect(isDatedDocumentType('fire_site_sheet')).toBe(false);
  });

  it('hold the evaluation report for every client, whatever its headcount', () => {
    const fromTen: readonly string[] = fireSafetyTypeKeysFromTenEmployees;
    expect(fromTen).not.toContain('fire_annual_report');
  });

  it('take a half-year of a year from 2000 to 2100 as their period, at generation', () => {
    expect(
      generateDocumentsRequestSchema.parse({ issueDate: '2026-10-06', period: 20252 })
    ).toEqual({ issueDate: '2026-10-06', period: 20252 });
    for (const period of [2025, 20250, 20253, 19992, 21011]) {
      expect(
        generateDocumentsRequestSchema.safeParse({ issueDate: '2026-10-06', period }).success,
        String(period)
      ).toBe(false);
    }
  });
});

describe('a half-year period', () => {
  it('is written as its year followed by its half, and read back', () => {
    expect(halfYearPeriod(2026, 1)).toBe(20261);
    expect([periodYear(20262), periodHalf(20262)]).toEqual([2026, 2]);
    expect(periodLabel(20261)).toBe('semestrul I 2026');
    expect(periodLabel(20262)).toBe('semestrul II 2026');
  });

  it('is the half a day falls in, from its first to its last day', () => {
    expect(periodOfDay('2026-06-30')).toBe(20261);
    expect(periodOfDay('2026-07-01')).toBe(20262);
    expect(periodDays(20261)).toEqual(['2026-01-01', '2026-06-30']);
    expect(periodDays(20262)).toEqual(['2026-07-01', '2026-12-31']);
  });

  it('is followed by the other half, across the end of a year', () => {
    expect(nextPeriod(20261)).toBe(20262);
    expect(nextPeriod(20262)).toBe(20271);
  });
});

describe('the fire-safety decisions', () => {
  it('keep their places in the binder, whatever is built between them', () => {
    expect(
      Object.values(fireDecisionTypeKeys).map((typeKey) => fireDecisionNumber(typeKey, 1))
    ).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(fireDecisionNumber('fire_decision_waste', 11)).toBe(17);
    expect(fireDecisionNumber('fire_means_list', 11)).toBeNull();
    expect(fireDecisionNumber('decision_training', 11)).toBeNull();
  });

  it('are fire-safety types of the set', () => {
    expect(
      Object.values(fireDecisionTypeKeys).filter(
        (typeKey) => !(fireSafetyDocumentTypeKeys as readonly string[]).includes(typeKey)
      )
    ).toEqual([]);
  });

  it('fill the nine places of the binder, each once', () => {
    expect(Object.values(fireDecisionOrdinals).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
  });

  it('end with the ones required from ten employees, so a smaller client has no gap', () => {
    const fromTen: readonly string[] = fireSafetyTypeKeysFromTenEmployees;
    expect(
      Object.values(fireDecisionTypeKeys)
        .filter((typeKey) => fromTen.includes(typeKey))
        .map((typeKey) => fireDecisionNumber(typeKey, 1))
    ).toEqual([8, 9]);
  });

  it('are listed in the set in the order of their numbers', () => {
    const decisions = fireSafetyDocumentTypeKeys.filter((typeKey) =>
      (Object.values(fireDecisionTypeKeys) as string[]).includes(typeKey)
    );
    expect(decisions.map((typeKey) => fireDecisionNumber(typeKey, 1))).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
  });

  it('leave room for the ninth decision under the four-digit limit', () => {
    expect(maxFirstFireDecisionNumber + 9 - 1).toBe(9999);
    expect(Math.max(...Object.values(fireDecisionOrdinals))).toBeLessThanOrEqual(9);
  });
});

describe('the fire-safety forms every client keeps (ADR 020, note of 2026-12-06)', () => {
  const forms = [
    'fire_training_schedule',
    'fire_drills',
    'fire_control_report',
    'fire_outside_staff_training',
  ] as const;

  it('are types of the set whatever the headcount', () => {
    const fromTen: readonly string[] = fireSafetyTypeKeysFromTenEmployees;
    expect(forms.filter((typeKey) => !fireSafetyDocumentTypeKeys.includes(typeKey))).toEqual([]);
    expect(forms.filter((typeKey) => fromTen.includes(typeKey))).toEqual([]);
  });

  it('follow the themes and the extinguisher register in the binder', () => {
    expect(forms.map(documentNumberOf)).toEqual(['3.2', '6.5', '6.6', '6.7']);
    expect(fireSafetyDocumentTypeKeys.indexOf('fire_training_schedule')).toBe(
      fireSafetyDocumentTypeKeys.indexOf('fire_training_themes') + 1
    );
    expect(fireSafetyDocumentTypeKeys.indexOf('fire_drills')).toBe(
      fireSafetyDocumentTypeKeys.indexOf('fire_extinguisher_register') + 1
    );
  });
});
