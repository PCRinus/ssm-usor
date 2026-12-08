import { describe, expect, it } from 'vitest';

import { domicileFromLine } from './statement-values';

describe('the first guess at the domicile boxes', () => {
  it('takes the labelled building parts out of the street and the place', () => {
    expect(
      domicileFromLine('Str. Scărișoarei 5, bl. A2, sc. B, et. 3, ap. 14, Sector 3, București')
    ).toEqual({
      county: 'București',
      locality: '',
      sector: '3',
      street: 'Str. Scărișoarei 5',
      number: '',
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
  });

  it('leaves a street whose name begins like a label whole', () => {
    expect(domicileFromLine('Aleea Apusului nr 3A, Turda')).toMatchObject({
      locality: 'Turda',
      street: 'Aleea Apusului',
      number: '3A',
      apartment: '',
    });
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
