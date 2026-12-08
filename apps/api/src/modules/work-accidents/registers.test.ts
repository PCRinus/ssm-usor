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

it.each(['commission', 'itm'] as const)(
  'prints only client-registered minor victims from a registered %s case in annex 17',
  (suggested_route) => {
    const accident = registerCaseFixture({
      suggested_route,
      ending: 'registered',
      work_accident_victims: [
        registerVictimFixture(),
        registerVictimFixture({
          id: 'minor-victim',
          consequence: 'minor',
          employees: null,
          outside_name: 'Ioana Pătrașcu',
        }),
        registerVictimFixture({
          id: 'other-employer',
          consequence: 'minor',
          registering_employer_name: 'Imobiliara Nord S.R.L.',
        }),
      ],
    });
    expect(buildEventRegisters([accident]).annex17.map(({ cells }) => cells[0])).toEqual([
      'Ioana Pătrașcu',
    ]);
    expect(buildEventRegisters([{ ...accident, ending: 'none' }]).annex17).toEqual([]);
  }
);

it('keeps an approved row after an insurer copy and prints the first ITM communication and its number', () => {
  const accident = registerCaseFixture({ clients: { county_code: 'B' } });
  const communication = accident.work_accident_sendings[1]!;
  const rows = buildEventRegisters([
    {
      ...accident,
      work_accident_sendings: [
        { ...approvedFiam, recipient: 'Inspectoratul Teritorial de Munca Bucuresti' },
        {
          ...approvedFiam,
          id: 'insurer',
          recipient: 'Asigurătorul (CNPP)',
          sent_on: '2026-12-18',
          answer: null,
        },
        { ...communication, recipient: 'I.T.M. Cluj', registration_number: 'CJ-193' },
        { ...communication, id: 'another-date', sent_on: '2026-11-28' },
        { ...communication, id: 'another-county', recipient: 'ITM Sibiu', sent_on: '2026-11-26' },
      ],
    },
  ]);
  expect(rows.annex15).toHaveLength(1);
  expect(rows.annex15[0]?.cells[9]).toBe('T: 27.11.2026, CJ-193');
});

it.each([
  ['1891024121234', 'căsătorit'],
  ['2891024121234', 'căsătorită'],
  [null, 'căsătorit(ă)'],
])('prints marital status from the CNP sex (%s)', (cnp, label) => {
  const victim = registerVictimFixture();
  const rows = buildEventRegisters([
    registerCaseFixture({
      work_accident_victims: [{ ...victim, employees: { ...victim.employees!, cnp } }],
    }),
  ]);
  expect(rows.annex15[0]?.cells[1]?.split('\n')).toContain(label);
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

it('counts open leave through the current Romanian day without printing an end date or total calendar days', () => {
  const accident = registerCaseFixture();
  const victim = registerVictimFixture({
    work_accident_incapacity_periods: [
      { started_on: '2026-11-27', ended_on: '2026-12-03', outcome: 'return_to_work' },
      { started_on: '2026-12-02', ended_on: null, outcome: null },
    ],
  });
  const rows = [{ ...accident, work_accident_victims: [victim] }];
  expect(buildEventRegisters(rows, new Date('2026-12-06T21:59:59Z')).annex18).toEqual([]);
  const result = buildEventRegisters(rows, new Date('2026-12-06T22:00:00Z'));
  expect(result.annex18[0]?.cells.slice(-2)).toEqual([
    '27.11.2026 – 03.12.2026\n02.12.2026 –',
    '4',
  ]);
  expect(result.annex15[0]?.cells[12]).toBe('');
  expect(result.annex15[0]?.cells[15]).toBe('');
});

it('keeps both approved victims when one reopens and updates only that row once its follow-up FIAM is approved', () => {
  const victim = registerVictimFixture();
  const other = registerVictimFixture({
    id: 'other-victim',
    outside_name: 'Ioana Pătrașcu',
    employees: null,
    consequence: 'death',
    work_accident_incapacity_periods: [],
  });
  const original = registerCaseFixture({
    work_accident_victims: [victim, other],
  });
  original.work_accident_sendings.push({ ...approvedFiam, id: 'other-fiam', victim_id: other.id });
  const previous = buildEventRegisters([original]);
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
  const startedAt = '2026-12-18T10:50:00Z';
  const withReport = registerCaseFixture({
    ...original,
    route_override: 'itm',
    itm_followup_at: startedAt,
    route_files: [report],
    work_accident_victims: [
      registerVictimFixture({
        consequence: 'confirmed_invalidity',
        fiam_answers: { invalidityDecisionNumber: '71', invalidityDecisionDate: '2026-12-19' },
        work_accident_incapacity_periods: [
          { started_on: '2026-11-27', ended_on: '2026-12-19', outcome: 'invalidity' },
        ],
        work_accident_register_followups: [
          {
            started_at: startedAt,
            previous_consequence: victim.consequence,
            previous_fiam_answers: victim.fiam_answers,
            previous_worker_facts_override: victim.worker_facts_override,
            previous_periods: victim.work_accident_incapacity_periods,
          },
        ],
      }),
      other,
    ],
  });
  expect(buildEventRegisters([withReport]).annex15).toEqual(previous.annex15);
  const sent = {
    ...approvedFiam,
    id: 'resending',
    sent_on: '2026-12-20',
    created_at: '2026-12-20T09:00:00Z',
  };
  expect(
    buildEventRegisters([
      {
        ...withReport,
        route_files: [],
        work_accident_sendings: [...original.work_accident_sendings, sent],
      },
    ])
  ).toEqual(previous);
  expect(
    buildEventRegisters([
      {
        ...withReport,
        work_accident_sendings: [
          ...original.work_accident_sendings,
          { ...sent, answer: 'returned' },
        ],
      },
    ])
  ).toEqual(previous);
  const revised = buildEventRegisters([
    {
      ...withReport,
      work_accident_sendings: [...original.work_accident_sendings, sent],
    },
  ]);
  expect(previous.annex15[0]?.cells[12]).toBe('17.12.2026');
  expect(revised.annex15).toHaveLength(2);
  expect(revised.annex15[1]).toEqual(previous.annex15[1]);
  expect(revised.annex15[1]?.cells[8]).toBe('27.11.2026 09:40');
  expect(revised.annex15[0]).toMatchObject({ caseId: original.id });
  expect(revised.annex15[0]?.cells[10]).toBe('71, 19.12.2026');
  expect(revised.annex15[0]?.cells[12]).toBe('');
  expect(revised.annex18[0]?.cells[9]).toBe('19.12.2026\n71, 19.12.2026');
});

it('prints the age and both seniorities on the event day, and leaves out a start after the event', () => {
  const victim = registerVictimFixture();
  const personal = (fiam_answers: Record<string, string>) =>
    buildEventRegisters([
      registerCaseFixture({ work_accident_victims: [{ ...victim, fiam_answers }] }),
    ]).annex15[0]?.cells[1]?.split('\n');

  expect(personal({ workplaceStartedOn: '2026-11-03' })).toEqual([
    '37 de ani',
    'căsătorit(ă)',
    'Șofer livrator',
    'În ocupație: 10 ani și 9 luni',
    'La locul de muncă: sub o lună',
  ]);
  expect(personal({ workplaceStartedOn: '2026-12-01' })).not.toContainEqual(
    expect.stringMatching(/^La locul de muncă/)
  );
});
