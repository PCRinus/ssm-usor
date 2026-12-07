import { describe, expect, it } from 'vitest';

import {
  emptyIntakeForm,
  intakeFormSchema,
  type IntakeFormValues,
  intakeOutlook,
  newVictim,
  otherPlace,
  toCreateRequest,
} from './intake-schema';

const employee = newVictim(
  {
    type: 'employee',
    employeeId: 'e7a1c3d5-9b2f-4e8a-8c6d-4f2a1b3c5d7e',
    name: 'Andrei Mihăilescu',
    detail: 'Șofer livrator',
  },
  '00000000-0000-4000-8000-00000000000a'
);

const filled: IntakeFormValues = {
  ...emptyIntakeForm,
  date: '2026-12-07',
  time: '10:40',
  place: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  kind: 'accident',
  victims: [employee],
  description: 'A alunecat de pe rampa de încărcare.',
};

const messages = (values: IntakeFormValues) => {
  const result = intakeFormSchema.safeParse(values);
  return result.success
    ? {}
    : Object.fromEntries(result.error.issues.map((issue) => [issue.path.join('.'), issue.message]));
};

describe('the intake of an event', () => {
  it('takes a filled form as it is', () => {
    expect(messages(filled)).toEqual({});
  });

  it('asks for what an empty form misses', () => {
    expect(messages(emptyIntakeForm)).toMatchObject({
      date: 'Alege data evenimentului.',
      time: 'Scrie ora, de exemplu 10:40.',
      place: 'Alege unde s-a întâmplat.',
      kind: 'Alege felul evenimentului.',
      description: 'Scrie pe scurt ce s-a întâmplat.',
    });
  });

  it('asks for the address and the firm of another place', () => {
    expect(messages({ ...filled, place: otherPlace })).toEqual({
      otherAddress: 'Scrie adresa locului.',
      otherCompany: 'Scrie firma care deține locul.',
    });
  });

  it('wants someone hurt in an accident, but not in a dangerous incident', () => {
    expect(messages({ ...filled, victims: [] })).toEqual({
      victims: 'Adaugă persoana sau persoanele implicate.',
    });
    expect(messages({ ...filled, kind: 'dangerous_incident', victims: [] })).toEqual({});
  });

  it('refuses a moment still to come', () => {
    expect(messages({ ...filled, date: '2099-01-01' })).toEqual({
      time: 'Momentul evenimentului nu poate fi în viitor.',
    });
  });

  it('asks who registers when another employer does', () => {
    expect(
      messages({ ...filled, victims: [{ ...employee, registration: 'other_employer' }] })
    ).toEqual({
      'victims.0.registeringEmployer': 'Scrie angajatorul care înregistrează accidentul.',
    });
  });

  it('lets an outside person be registered by their own employer', () => {
    const outside = newVictim(
      { type: 'outside', name: 'Mihai Dobre', employerName: 'Imobiliara Nord S.R.L.' },
      '00000000-0000-4000-8000-00000000000b'
    );
    expect(outside.registration).toBe('own_employer');
    const request = toCreateRequest({
      ...filled,
      place: otherPlace,
      otherAddress: 'Str. Fabricii nr. 12, Cluj-Napoca',
      otherCompany: 'Imobiliara Nord S.R.L.',
      victims: [outside],
      itmOverride: true,
    });
    expect(request).toMatchObject({
      start: 'event',
      place: {
        type: 'other',
        address: 'Str. Fabricii nr. 12, Cluj-Napoca',
        companyName: 'Imobiliara Nord S.R.L.',
      },
      routeOverride: 'itm',
      victims: [
        {
          person: { type: 'outside', name: 'Mihai Dobre', employerName: 'Imobiliara Nord S.R.L.' },
          consequence: 'unknown',
          registration: { type: 'other_employer', employerName: 'Imobiliara Nord S.R.L.' },
          incapacityPeriods: [],
        },
      ],
    });
    expect(new Date(request.occurredAt).getHours()).toBe(10);
  });
});

describe('the route an intake suggests', () => {
  const now = new Date('2026-12-07T12:00:00Z');

  it('waits for the kind', () => {
    expect(intakeOutlook({ ...filled, kind: '' as IntakeFormValues['kind'] }, now)).toBeNull();
  });

  it('sends an accident with an incapacity to the commission, a death to ITM', () => {
    const incapacity = { ...employee, consequence: 'temporary_incapacity' as const };
    expect(intakeOutlook({ ...filled, victims: [incapacity] }, now)).toMatchObject({
      suggested: 'commission',
      route: 'commission',
    });
    expect(
      intakeOutlook({ ...filled, victims: [{ ...employee, consequence: 'death' }] }, now)
    ).toMatchObject({ suggested: 'itm', route: 'itm' });
  });

  it('lets the specialist hand any case to ITM', () => {
    expect(intakeOutlook({ ...filled, itmOverride: true }, now)).toMatchObject({
      suggested: 'commission',
      route: 'itm',
    });
  });

  it('gives the communication its deadline from the moment of the event', () => {
    const outlook = intakeOutlook(filled, now);
    expect(outlook?.communication).toMatchObject({ step: 'communication', state: 'due' });
    expect(outlook?.communication?.dueOn).not.toBeNull();
    expect(intakeOutlook({ ...filled, time: '' }, now)?.communication).toBeNull();
  });
});
