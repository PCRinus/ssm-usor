import { expect, it } from 'vitest';

import { buildEventRegisters } from './registers';
import { approvedFiam, registerCaseFixture, registerVictimFixture } from './registers.fixture';

it('takes final registrations only, in event order, for victims the client registers', () => {
  const commission = registerCaseFixture();
  const other = registerVictimFixture({
    id: 'other-victim',
    registering_employer_name: 'Imobiliara Nord S.R.L.',
  });
  const minor = registerCaseFixture({
    id: 'minor',
    occurred_at: '2026-11-28T07:40:00Z',
    suggested_route: 'minor',
    ending: 'registered',
    work_accident_victims: [registerVictimFixture({ consequence: 'minor' }), other],
  });
  const incident = registerCaseFixture({
    id: 'incident',
    kind: 'dangerous_incident',
    suggested_route: 'itm',
    ending: 'registered',
    work_accident_victims: [],
    description: 'Un palet s-a desprins din raft.',
  });
  const rows = buildEventRegisters([
    registerCaseFixture({ id: 'later', occurred_at: '2026-12-01T10:00:00Z' }),
    {
      ...commission,
      work_accident_sendings: [
        ...commission.work_accident_sendings,
        { ...approvedFiam, victim_id: other.id },
      ],
      work_accident_victims: [...commission.work_accident_victims, other],
    },
    { ...commission, id: 'waiting', work_accident_sendings: [{ ...approvedFiam, answer: null }] },
    { ...commission, id: 'not-work', ending: 'not_work_accident' },
    { ...commission, id: 'missing', kind: 'missing_person' },
    incident,
    { ...incident, id: 'incident-open', ending: 'none' },
    minor,
    { ...minor, id: 'minor-open', ending: 'none' },
    { ...minor, id: 'minor-other-employer', work_accident_victims: [other] },
  ]);
  expect(rows.annex15.map(({ caseId }) => caseId)).toEqual([commission.id, 'later']);
  expect(rows.annex16).toEqual([
    {
      caseId: 'incident',
      cells: [
        'Un palet s-a desprins din raft.',
        'Rampa de încărcare, Depozit Cluj',
        '4941',
        '',
        'T: 27.11.2026',
        '',
      ],
    },
  ]);
  expect(rows.annex17.map(({ caseId, cells }) => [caseId, cells[0]])).toEqual([
    ['minor', 'Andrei Mihăilescu'],
  ]);
});

it('uses the Romanian day, counts overlapping periods once, and excludes the event, weekends and public holidays from annex 18', () => {
  const accident = registerCaseFixture({ occurred_at: '2026-11-26T23:40:00Z' });
  const victim = registerVictimFixture({
    work_accident_incapacity_periods: [
      { started_on: '2026-11-27', ended_on: '2026-12-03', outcome: 'return_to_work' },
      { started_on: '2026-12-02', ended_on: '2026-12-07', outcome: 'return_to_work' },
    ],
  });
  const registered = (periods: typeof victim.work_accident_incapacity_periods) =>
    buildEventRegisters([
      {
        ...accident,
        work_accident_victims: [{ ...victim, work_accident_incapacity_periods: periods }],
      },
    ]);
  const rows = registered(victim.work_accident_incapacity_periods);
  expect(rows.annex15[0]?.cells[7]).toBe('27.11.2026 01:40');
  expect(rows.annex15[0]?.cells[15]).toBe('11');
  expect(rows.annex18[0]?.cells.slice(-2)).toEqual([
    '27.11.2026 – 03.12.2026\n02.12.2026 – 07.12.2026',
    '4',
  ]);
  expect(
    registered([{ ...victim.work_accident_incapacity_periods[0]!, ended_on: '2026-12-04' }]).annex18
  ).toEqual([]);
});

it('uses the approved follow-up FIAM and updates the consequence and dates in the same rows', () => {
  const original = registerCaseFixture();
  const report = {
    id: 'report',
    replaces_id: null,
    purpose: 'itm_report' as const,
    ready_at: '2026-12-19T10:00:00Z',
    deleting_at: null,
    report_number: '2207',
    report_received_on: '2026-12-19',
    created_at: '2026-12-19T09:00:00Z',
  };
  const reopened = registerCaseFixture({
    route_override: 'itm',
    itm_followup_at: '2026-12-18T10:50:00Z',
    last_closed_at: '2026-12-18T09:00:00Z',
    route_files: [report],
    work_accident_victims: [
      registerVictimFixture({
        consequence: 'confirmed_invalidity',
        fiam_answers: { invalidityDecisionNumber: '71', invalidityDecisionDate: '2026-12-19' },
        work_accident_incapacity_periods: [
          { started_on: '2026-11-27', ended_on: '2026-12-19', outcome: 'invalidity' },
        ],
      }),
    ],
  });
  expect(buildEventRegisters([reopened]).annex15).toEqual([]);
  const sent = {
    ...approvedFiam,
    id: 'resending',
    sent_on: '2026-12-20',
    created_at: '2026-12-20T09:00:00Z',
  };
  expect(
    buildEventRegisters([{ ...reopened, route_files: [], work_accident_sendings: [sent] }]).annex15
  ).toEqual([]);
  expect(
    buildEventRegisters([
      {
        ...reopened,
        work_accident_sendings: [
          sent,
          { ...sent, id: 'returned', sent_on: '2026-12-21', answer: 'returned' },
        ],
      },
    ]).annex15
  ).toEqual([]);
  const revised = buildEventRegisters([{ ...reopened, work_accident_sendings: [sent] }]);
  expect(buildEventRegisters([original]).annex15[0]?.cells[12]).toBe('17.12.2026');
  expect(revised.annex15).toHaveLength(1);
  expect(revised.annex15[0]).toMatchObject({ caseId: original.id });
  expect(revised.annex15[0]?.cells[10]).toBe('71, 19.12.2026');
  expect(revised.annex15[0]?.cells[12]).toBe('');
  expect(revised.annex18[0]?.cells[9]).toBe('19.12.2026\n71, 19.12.2026');
});
