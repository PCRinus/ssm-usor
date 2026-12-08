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
  it.each<[string, IntakeFormValues, Record<string, string>]>([
    ['takes a filled form as it is', filled, {}],
    [
      'asks for what an empty form misses',
      emptyIntakeForm,
      expect.objectContaining({
        date: 'Alege data evenimentului.',
        time: 'Scrie ora, de exemplu 10:40.',
        place: 'Alege unde s-a întâmplat.',
        kind: 'Alege felul evenimentului.',
        description: 'Scrie pe scurt ce s-a întâmplat.',
      }),
    ],
    [
      'asks for the address and the firm of another place',
      { ...filled, place: otherPlace },
      {
        otherAddress: 'Scrie adresa locului.',
        otherCompany: 'Scrie firma care deține locul.',
      },
    ],
    [
      'wants someone hurt in an accident',
      { ...filled, victims: [] },
      { victims: 'Adaugă persoana sau persoanele implicate.' },
    ],
    [
      'wants nobody hurt in a dangerous incident',
      { ...filled, kind: 'dangerous_incident', victims: [] },
      {},
    ],
    [
      'refuses a moment still to come',
      { ...filled, date: '2099-01-01' },
      { time: 'Momentul evenimentului nu poate fi în viitor.' },
    ],
    [
      'asks who registers when another employer does',
      { ...filled, victims: [{ ...employee, registration: 'other_employer' }] },
      { 'victims.0.registeringEmployer': 'Scrie angajatorul care înregistrează accidentul.' },
    ],
  ])('%s', (_, values, expected) => {
    expect(messages(values)).toEqual(expected);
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

  it.each<[string, IntakeFormValues, { suggested: string; route: string }]>([
    [
      'sends an accident with an incapacity to the commission',
      { ...filled, victims: [{ ...employee, consequence: 'temporary_incapacity' }] },
      { suggested: 'commission', route: 'commission' },
    ],
    [
      'sends a death to ITM',
      { ...filled, victims: [{ ...employee, consequence: 'death' }] },
      { suggested: 'itm', route: 'itm' },
    ],
    [
      'lets the specialist hand any case to ITM',
      { ...filled, itmOverride: true },
      { suggested: 'commission', route: 'itm' },
    ],
  ])('%s', (_, values, route) => {
    expect(intakeOutlook(values, now)).toMatchObject(route);
  });

  it('gives the communication its deadline from the moment of the event', () => {
    const outlook = intakeOutlook(filled, now);
    expect(outlook?.communication).toMatchObject({ step: 'communication', state: 'due' });
    expect(outlook?.communication?.dueOn).not.toBeNull();
    expect(intakeOutlook({ ...filled, time: '' }, now)?.communication).toBeNull();
  });
});
