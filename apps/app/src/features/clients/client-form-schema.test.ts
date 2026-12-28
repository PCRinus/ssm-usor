import { describe, expect, it } from 'vitest';

import {
  clientFormSchema,
  emptyClientForm,
  toCreateClientRequest,
  toUpdateClientRequest,
} from './client-form-schema';

describe('the declared employee count', () => {
  const count = clientFormSchema.shape.declaredEmployeeCount;

  it('accepts an empty count and one up to a million', () => {
    expect(count.safeParse('').success).toBe(true);
    expect(count.safeParse('1000000').success).toBe(true);
  });

  it('refuses more than a million, as the API does', () => {
    const result = count.safeParse('1000001');
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      'Numărul de lucrători este de cel mult 1.000.000.'
    );
  });
});

describe('legal representative role and registered office activity', () => {
  const base = {
    ...emptyClientForm,
    cui: '1590082',
    legalName: 'Firma Test SRL',
  };

  it('validates the legal representative role length', () => {
    const role = clientFormSchema.shape.legalRepresentativeRole;
    expect(role.safeParse('').success).toBe(true);
    expect(role.safeParse('Administrator').success).toBe(true);
    expect(role.safeParse('A').success).toBe(false);
    expect(role.safeParse('x'.repeat(81)).success).toBe(false);
  });

  it('maps representative role and explicit office activity on create, and omits both on update', () => {
    expect(
      toCreateClientRequest({
        ...base,
        legalRepresentativeName: 'Ion Popescu',
        legalRepresentativeRole: 'Administrator',
        registeredOfficeHasActivity: 'yes',
      })
    ).toMatchObject({
      legalRepresentativeName: 'Ion Popescu',
      legalRepresentativeRole: 'Administrator',
      registeredOfficeHasActivity: true,
    });

    expect(toCreateClientRequest({ ...base, registeredOfficeHasActivity: 'no' })).toMatchObject({
      registeredOfficeHasActivity: false,
    });

    expect(toCreateClientRequest(base)).not.toHaveProperty('registeredOfficeHasActivity');

    const updated = toUpdateClientRequest(
      {
        ...base,
        legalRepresentativeName: 'Ion Popescu',
        legalRepresentativeRole: 'Administrator',
        registeredOfficeHasActivity: 'yes',
      },
      'client'
    );
    expect(updated).not.toHaveProperty('legalRepresentativeName');
    expect(updated).not.toHaveProperty('legalRepresentativeRole');
    expect(updated).not.toHaveProperty('registeredOfficeHasActivity');
    expect(updated).not.toHaveProperty('stage');
  });
});
