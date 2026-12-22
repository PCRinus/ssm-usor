import { statementDeclaredFields } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { domicileFromLine, stepOf, stepsOf } from './statement-values';

describe('the steps of a statement', () => {
  it('ask for every annex 14 box before the reading', () => {
    const steps = stepsOf({ role: 'witness' });
    for (const field of statementDeclaredFields) {
      expect(steps.indexOf(stepOf[field])).toBeGreaterThanOrEqual(0);
      expect(steps.indexOf(stepOf[field])).toBeLessThan(steps.indexOf('read'));
    }
  });
});

describe('the first guess at the domicile boxes', () => {
  it('takes the labelled building parts out of the street and the place', () => {
    expect(
      domicileFromLine('Str. Scărișoarei 5, bl. A2, sc. B, et. 3, ap. 14, Sector 3, București')
    ).toEqual({
      county: 'București',
      locality: '',
      sector: '3',
      street: 'Str. Scărișoarei',
      number: '5',
      block: 'A2',
      entrance: 'B',
      floor: '3',
      apartment: '14',
    });
    expect(domicileFromLine('Sat Ciurila nr. 101, jud. Cluj')).toMatchObject({
      county: 'Cluj',
      locality: 'Ciurila',
      street: '',
      number: '101',
    });
    expect(domicileFromLine('Sat Ciurila 101, jud. Cluj')).toMatchObject({
      locality: 'Ciurila',
      street: '',
      number: '101',
    });
  });

  it('leaves Mila 23 its number', () => {
    expect(domicileFromLine('Sat Mila 23, jud. Tulcea')).toMatchObject({
      locality: 'Mila 23',
      number: '',
    });
  });

  it('leaves a street whose name begins like a label whole', () => {
    expect(domicileFromLine('Aleea Apusului nr 3A, Turda')).toMatchObject({
      locality: 'Turda',
      street: 'Aleea Apusului',
      number: '3A',
      apartment: '',
    });
  });

  it.each([
    ['Str. Lungă 5, Lugoj, Timiș', 'Str. Lungă', '5'],
    ['Horea 12 A, Cluj-Napoca', 'Horea', '12 A'],
    ['Bd. Eroilor 12-14, Florești', 'Bd. Eroilor', '12-14'],
    ['Str. 1 Decembrie 1918, Lugoj', 'Str. 1 Decembrie 1918', ''],
    ['Str. 1 Decembrie 1918 7, Lugoj', 'Str. 1 Decembrie 1918', '7'],
    ['Str. 22 Decembrie nr. 4, Lugoj', 'Str. 22 Decembrie', '4'],
  ])('reads the number of %s', (line, street, number) => {
    expect(domicileFromLine(line)).toMatchObject({ street, number });
  });

  it.each(['Sect. 3', 'Sector 3', 'Sec. 3', 'Sec.3'])(
    'recognizes %s inline with București',
    (label) => {
      expect(domicileFromLine(`Aleea Apusului nr. 3A, București ${label}`)).toMatchObject({
        county: 'București',
        sector: '3',
        street: 'Aleea Apusului',
        number: '3A',
      });
    }
  );
});
