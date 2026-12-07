import { describe, expect, it } from 'vitest';

import {
  formatTrainingDuration,
  isLegalRepresentative,
  periodicTrainingMinutesOptions,
  requiredWorkersRepresentatives,
  responsiblePersonRequestSchema,
  trainingMonths,
  updateClientDocumentDetailsRequestSchema,
} from './document-data';

describe('trainingMonths', () => {
  it('starts at the first month and repeats by the interval', () => {
    // The two sample documentation sets: February and August; January, April, July, October.
    expect(trainingMonths(2, 6)).toEqual([2, 8]);
    expect(trainingMonths(1, 3)).toEqual([1, 4, 7, 10]);
    expect(trainingMonths(2, 3)).toEqual([2, 5, 8, 11]);
  });

  it('wraps around the year and lists the months in calendar order', () => {
    expect(trainingMonths(11, 6)).toEqual([5, 11]);
    expect(trainingMonths(10, 3)).toEqual([1, 4, 7, 10]);
    expect(trainingMonths(12, 4)).toEqual([4, 8, 12]);
    expect(trainingMonths(9, 2)).toEqual([1, 3, 5, 7, 9, 11]);
  });

  it('gives as many sessions as the interval fits in a year, whatever the first month', () => {
    for (const interval of [1, 2, 3, 4, 6, 12]) {
      for (let first = 1; first <= 12; first += 1) {
        expect(trainingMonths(first, interval)).toHaveLength(12 / interval);
      }
    }
    expect(trainingMonths(5, 12)).toEqual([5]);
    expect(trainingMonths(10, 1)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
});

describe('formatTrainingDuration', () => {
  it('reads as the first decision prints it', () => {
    expect(periodicTrainingMinutesOptions.map(formatTrainingDuration)).toEqual([
      '1 oră',
      '1 oră și 30 de minute',
      '2 ore',
    ]);
    expect(formatTrainingDuration(61)).toBe('1 oră și 1 minut');
  });
});

describe('updateClientDocumentDetailsRequestSchema', () => {
  it('takes a single field, and refuses a body with none', () => {
    expect(
      updateClientDocumentDetailsRequestSchema.parse({ legalRepresentativeRole: null })
    ).toEqual({ legalRepresentativeRole: null });
    expect(updateClientDocumentDetailsRequestSchema.safeParse({}).success).toBe(false);
  });

  it('takes the two days together, and an interval with its not-applicable choice', () => {
    const parse = (body: object) => updateClientDocumentDetailsRequestSchema.safeParse(body);
    expect(parse({ trainingDayFrom: 2, trainingDayTo: null }).success).toBe(true);
    expect(parse({ trainingDayTo: 7 }).error?.issues[0]?.path).toEqual(['trainingDayTo']);
    expect(parse({ workerTrainingIntervalMonths: 3 }).error?.issues[0]?.path).toEqual([
      'workerTrainingNotApplicable',
    ]);
    expect(parse({ administrativeTrainingNotApplicable: true }).error?.issues[0]?.path).toEqual([
      'administrativeTrainingNotApplicable',
    ]);
  });

  it('refuses days out of order, on the last day', () => {
    const result = updateClientDocumentDetailsRequestSchema.safeParse({
      trainingDayFrom: 12,
      trainingDayTo: 7,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['trainingDayTo']);
  });

  it('takes a periodic training of one to two hours, in half hours', () => {
    const parse = (body: object) => updateClientDocumentDetailsRequestSchema.safeParse(body);
    for (const minutes of [60, 90, 120]) {
      expect(parse({ periodicTrainingMinutes: minutes }).success).toBe(true);
    }
    for (const minutes of [0, 30, 45, 150, 180]) {
      expect(parse({ periodicTrainingMinutes: minutes }).success).toBe(false);
    }
  });

  it('stops the worker interval at six months and the administrative one at twelve', () => {
    const worker = (months: number) =>
      updateClientDocumentDetailsRequestSchema.safeParse({
        workerTrainingIntervalMonths: months,
        workerTrainingNotApplicable: false,
      }).success;
    const administrative = (months: number) =>
      updateClientDocumentDetailsRequestSchema.safeParse({
        administrativeTrainingIntervalMonths: months,
        administrativeTrainingNotApplicable: false,
      }).success;
    expect(worker(6)).toBe(true);
    expect(worker(7)).toBe(false);
    expect(administrative(12)).toBe(true);
    expect(administrative(13)).toBe(false);
  });

  it('keeps an excluded category separate from an interval', () => {
    const parse = (body: object) => updateClientDocumentDetailsRequestSchema.safeParse(body);
    expect(
      parse({ workerTrainingNotApplicable: true, workerTrainingIntervalMonths: null }).success
    ).toBe(true);
    expect(
      parse({ workerTrainingNotApplicable: true, workerTrainingIntervalMonths: 3 }).success
    ).toBe(false);
    expect(
      parse({ administrativeTrainingNotApplicable: true, administrativeTrainingIntervalMonths: 6 })
        .success
    ).toBe(false);
  });
});

describe('responsiblePersonRequestSchema', () => {
  const person = { fullName: 'Ion Popescu', jobTitle: 'Manager magazin' };

  it('needs at least one role, each given once', () => {
    const parse = (roles: string[]) =>
      responsiblePersonRequestSchema.safeParse({ ...person, roles });
    expect(parse(['workplace_manager', 'first_aid']).success).toBe(true);
    expect(parse([]).success).toBe(false);
    expect(parse(['first_aid', 'first_aid']).success).toBe(false);
  });

  it("takes a workers' representative only from the employees", () => {
    const parse = (employeeId: string | null) =>
      responsiblePersonRequestSchema.safeParse({
        ...person,
        employeeId,
        roles: ['workers_representative'],
      });
    expect(parse('0b8a3a39-7a55-4c7e-9a07-1f3c8f3a3c11').success).toBe(true);
    expect(parse(null).error?.issues[0]?.path).toEqual(['employeeId']);
  });
});

describe('isLegalRepresentative', () => {
  const person = (fullName: string) => ({ employeeId: null, fullName });

  it('tells by name someone not on the employee list', () => {
    expect(isLegalRepresentative(person('Pop Ana'), person(' Ana POP '))).toBe(true);
    expect(isLegalRepresentative(person('Pop Ana'), person('Ana Popa'))).toBe(false);
    expect(isLegalRepresentative(person('Pop Ana'), { employeeId: null, fullName: null })).toBe(
      false
    );
  });

  it('tells an employee by the link alone, whatever the names', () => {
    const employee = { employeeId: 'e-1', fullName: 'Ana Pop' };
    expect(isLegalRepresentative(employee, person('Ana Pop'))).toBe(false);
    expect(isLegalRepresentative(employee, { employeeId: 'e-2', fullName: 'Ana Pop' })).toBe(false);
    expect(isLegalRepresentative(employee, { employeeId: 'e-1', fullName: 'Maria Ionescu' })).toBe(
      true
    );
    expect(
      isLegalRepresentative(person('Pop Ana'), { employeeId: 'e-1', fullName: 'Ana Pop' })
    ).toBe(true);
  });

  it('takes no one for a representative whose name has no letters', () => {
    expect(isLegalRepresentative(person('-'), person('--'))).toBe(false);
  });
});

describe('requiredWorkersRepresentatives', () => {
  it('asks for none under 10, one from 10 and two from 50', () => {
    expect([0, 9, 10, 49, 50, 100].map(requiredWorkersRepresentatives)).toEqual([0, 0, 1, 1, 2, 2]);
  });
});
