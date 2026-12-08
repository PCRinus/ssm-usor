import type { buildEventRegisters } from './registers';

type RegisterCase = Parameters<typeof buildEventRegisters>[0][number];
type Victim = RegisterCase['work_accident_victims'][number];
type Sending = RegisterCase['work_accident_sendings'][number];

export const approvedFiam: Sending = {
  id: '55000000-0000-4000-8000-000000000001',
  step: 'fiam',
  victim_id: '55000000-0000-4000-8000-000000000002',
  sent_on: '2026-12-17',
  created_at: '2026-12-17T09:00:00Z',
  answer: 'approved',
  recipient: 'ITM Cluj',
  registration_number: null,
};

export function registerVictimFixture(overrides: Partial<Victim> = {}): Victim {
  return {
    id: approvedFiam.victim_id!,
    created_at: '2026-11-27T09:00:00Z',
    consequence: 'temporary_incapacity',
    registering_employer_name: null,
    outside_name: null,
    outside_cnp: null,
    worker_facts_override: {},
    fiam_answers: { workplaceStartedOn: '2021-08-03' },
    employees: {
      first_name: 'Andrei',
      last_name: 'Mihăilescu',
      cnp: null,
      birth_date: '1989-10-24',
      job_title: 'Șofer livrator',
      hired_at: '2019-05-01',
      client_workplaces: { name: 'Depozit Cluj' },
      cor_code: null,
      citizenship: null,
      first_employment_on: null,
      occupation_started_on: '2016-02-01',
      marital_status: 'married',
      children_in_care: null,
      minor_children_in_care: null,
      other_dependants: null,
    },
    work_accident_incapacity_periods: [
      { started_on: '2026-11-27', ended_on: '2026-12-17', outcome: 'return_to_work' },
    ],
    work_accident_register_followups: [],
    ...overrides,
  };
}

export function registerCaseFixture(overrides: Partial<RegisterCase> = {}): RegisterCase {
  return {
    id: '55000000-0000-4000-8000-000000000003',
    occurred_at: '2026-11-27T07:40:00Z',
    kind: 'accident',
    description: 'A alunecat în timpul descărcării unui palet.',
    exact_place: 'Rampa de încărcare',
    outside_company_name: null,
    outside_address: null,
    outside_county_code: null,
    unit_caen: '4941',
    suggested_route: 'commission',
    route_override: null,
    ending: 'none',
    itm_followup_at: null,
    missing_person_court_ruled: false,
    clients: { county_code: 'CJ' },
    client_workplaces: { name: 'Depozit Cluj', county_code: 'CJ' },
    route_files: [],
    work_accident_sendings: [
      approvedFiam,
      {
        ...approvedFiam,
        id: '55000000-0000-4000-8000-000000000004',
        step: 'communication',
        victim_id: null,
        sent_on: '2026-11-27',
        created_at: '2026-11-27T09:00:00Z',
        answer: null,
      },
    ],
    work_accident_victims: [registerVictimFixture()],
    ...overrides,
  };
}
