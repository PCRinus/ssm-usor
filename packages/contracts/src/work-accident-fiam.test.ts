import { describe, expect, it } from 'vitest';

import { countyCodes } from './counties';
import { fiamCodeLists } from './fiam-codes';
import {
  fiamCauseCodes,
  fiamCauseLabels,
  fiamCitizenship,
  fiamCounty,
  fiamLegalForm,
  fiamOwnership,
  fiamShiftLength,
  readWorkAccidentFiamAnswers,
  workAccidentFiamAnswersSchema,
} from './work-accident-fiam';

describe('the FIAM counties', () => {
  it('maps each of the 42 counties to its own code of the order', () => {
    const codes = countyCodes.map((code) => fiamCounty(code).code);
    expect(new Set(codes).size).toBe(42);
    expect(new Set(codes)).toEqual(new Set(fiamCodeLists.county.map(({ code }) => code)));
    expect(fiamCounty('B')).toMatchObject({ code: '42', geographicCode: '842' });
    expect(fiamCounty('CJ')).toMatchObject({ code: '13', geographicCode: '613' });
  });
});

describe('the codes the app reads', () => {
  it('reads the legal form from the end of the name and leaves an unclear one to ask', () => {
    expect(fiamLegalForm('Rapid Livrări S.R.L.')).toBe('SRL');
    expect(fiamLegalForm('Transport SA')).toBe('SA');
    expect(fiamLegalForm('Rapid Livrări')).toBeNull();
    expect(fiamLegalForm('Popescu Ion PFA')).toBeNull();
  });

  it('reads Romanian citizenship, ownership by its label and shift lengths the form prints', () => {
    expect(fiamCitizenship('Română')).toBe('1');
    expect(fiamCitizenship('moldovenească')).toBeNull();
    expect(fiamOwnership('Capital social integral privat românesc sau românesc și străin')).toBe(
      'privat_integral'
    );
    expect(fiamOwnership('privat')).toBeNull();
    expect([6, 8, 12, 13, 10].map(fiamShiftLength)).toEqual([
      'cel_mult_6',
      '8_ore',
      '12_ore',
      'peste_12',
      null,
    ]);
  });
});

describe('the FIAM answers', () => {
  it('accepts codes of their own list only', () => {
    expect(workAccidentFiamAnswersSchema.safeParse({ workerCauses: ['00'] }).success).toBe(true);
    expect(workAccidentFiamAnswersSchema.safeParse({ workerCauses: ['000'] }).success).toBe(false);
    expect(workAccidentFiamAnswersSchema.safeParse({ physicalAgent: '03.01.02.00' }).success).toBe(
      true
    );
    expect(workAccidentFiamAnswersSchema.safeParse({ physicalAgent: '03.01' }).success).toBe(false);
    expect(workAccidentFiamAnswersSchema.safeParse({ shiftStartedAt: '24:00' }).success).toBe(
      false
    );
  });

  it('drops a stored answer that no longer fits and keeps the rest', () => {
    expect(readWorkAccidentFiamAnswers({ injuryType: '998', bodyPart: '62', other: 1 })).toEqual({
      bodyPart: '62',
    });
    expect(readWorkAccidentFiamAnswers(null)).toEqual({});
  });

  it('names the causes of several FIAMs once, in the order of box 23, each code with its list letter', () => {
    const first = { taskCauses: ['092'], workerCauses: ['01'] };
    const second = { workerCauses: ['01'], environmentCauses: ['108'] };
    expect(fiamCauseCodes(first, second)).toEqual(['a.01', 'c.092', 'd.108']);
    expect(fiamCauseLabels(first, second)).toEqual([
      'Neutilizarea mijloacelor de protecție din dotare',
      'Omisiuni în prestabilirea operațiilor de muncă',
      'Temperatura aerului ridicată',
    ]);
    expect(fiamCauseCodes({ workerCauses: ['00'] }, { equipmentCauses: ['00'] })).toEqual([
      'a.00',
      'b.00',
    ]);
  });
});
