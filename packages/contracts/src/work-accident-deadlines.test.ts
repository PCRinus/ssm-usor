import { describe, expect, it } from 'vitest';

import {
  availableWorkAccidentEndings,
  hasWorkAccidentDossier,
  isWorkAccidentDeadlineSoon,
  nearestWorkAccidentDeadline,
  nextWorkAccidentStep,
  suggestWorkAccidentRoute,
  workAccidentStepStates,
} from './work-accident-deadlines';
import type { WorkAccidentStepKey } from './work-accidents';

type Case = Parameters<typeof workAccidentStepStates>[0];
type Record = Parameters<typeof workAccidentStepStates>[1][number];
const victim = {
  id: 'victim',
  consequence: 'temporary_incapacity',
  registration: { type: 'client' },
  incapacityPeriods: [],
} satisfies Case['victims'][number];
const accident: Case = {
  kind: 'accident',
  start: 'event',
  occurredAt: '2026-04-09T15:00:00+03:00',
  route: 'commission',
  ending: 'none',
  sceneChanged: true,
  minorStatementsTaken: false,
  minorDossierRequested: false,
  missingPersonCourtRuled: false,
  triggers: {
    investigationEndedOn: null,
    dossierReturnedOn: null,
    itmApprovalReceivedOn: null,
    itmReportReceivedOn: null,
  },
  victims: [victim],
};
const now = new Date('2026-04-09T13:00:00Z');
const stepsFor = (patch: Partial<Case> = {}, records: Record[] = [], at = now) =>
  workAccidentStepStates({ ...accident, ...patch }, records, at);
const done = (step: WorkAccidentStepKey, victimId: string | null = null): Record => ({
  step,
  victimId,
  completedAt: now.toISOString(),
  note: null,
  extendedDueOn: null,
});

it('suggests the commission for unknown, commute, and road cases with fewer than three victims', () => {
  for (const kind of ['accident', 'commute', 'road'] as const) {
    expect(suggestWorkAccidentRoute(kind, [{ consequence: 'unknown' }])).toBe('commission');
  }
  expect(suggestWorkAccidentRoute('accident', [])).toBe('commission');
});

it('suggests the ITM for serious consequences, collective accidents, dangerous incidents and disappearances', () => {
  for (const consequence of ['obvious_invalidity', 'confirmed_invalidity', 'death'] as const) {
    expect(suggestWorkAccidentRoute('accident', [{ consequence }])).toBe('itm');
  }
  expect(suggestWorkAccidentRoute('accident', [victim, victim, victim])).toBe('itm');
  expect(suggestWorkAccidentRoute('dangerous_incident', [])).toBe('itm');
  expect(suggestWorkAccidentRoute('missing_person', [])).toBe('itm');
});

it('suggests the minor route only when every known victim has a minor accident', () => {
  const minor = { consequence: 'minor' } as const;
  expect(suggestWorkAccidentRoute('road', [minor, minor])).toBe('minor');
  expect(suggestWorkAccidentRoute('road', [minor, victim])).toBe('commission');
});

it('lists the steps for each route with case and victim scope', () => {
  expect(stepsFor().map(({ step }) => step)).toEqual([
    'communication',
    'commission_decision',
    'scene_note',
    'scene_changes',
    'statements',
    'evidence',
    'investigation',
    'dossier_to_itm',
    'itm_approval',
    'fiam',
    'fiam_annex',
    'registers',
  ]);
  expect(stepsFor({ route: 'itm', sceneChanged: false }).map(({ step }) => step)).toEqual([
    'communication',
    'inspector_documents',
    'itm_report',
    'fiam',
    'fiam_annex',
    'registers',
  ]);
  expect(stepsFor({ route: 'minor' }).map(({ step }) => step)).toEqual([
    'communication',
    'minor_report',
    'registers',
  ]);
  expect(
    stepsFor({ route: 'minor', minorStatementsTaken: true, minorDossierRequested: true }).map(
      ({ step }) => step
    )
  ).toEqual(['communication', 'statements', 'minor_report', 'dossier_to_itm', 'registers']);
  expect(hasWorkAccidentDossier({ route: 'commission', minorDossierRequested: false })).toBe(true);
  expect(hasWorkAccidentDossier({ route: 'minor', minorDossierRequested: true })).toBe(true);
  expect(hasWorkAccidentDossier({ route: 'minor', minorDossierRequested: false })).toBe(false);
  expect(hasWorkAccidentDossier({ route: 'itm', minorDossierRequested: true })).toBe(false);
});

it('skips registration and FIAM for victims registered elsewhere and skips FIAM for minor injuries', () => {
  const external = {
    ...victim,
    id: 'external',
    registration: { type: 'other_employer', employerName: 'Imobiliara Nord' },
  } as const;
  const minor = { ...victim, id: 'minor', consequence: 'minor' } as const;
  const steps = stepsFor({ victims: [victim, external, minor] });
  expect(
    steps.filter((step) => step.victimId).map(({ victimId, step }) => [victimId, step])
  ).toEqual([
    ['victim', 'fiam'],
    ['victim', 'fiam_annex'],
  ]);
  expect(stepsFor({ victims: [external] }).map(({ step }) => step)).toContain('investigation');
  expect(stepsFor({ victims: [external] }).map(({ step }) => step)).not.toContain('registers');
  expect(
    stepsFor({ kind: 'dangerous_incident', route: 'itm', victims: [] }).map(({ step }) => step)
  ).toEqual(['communication', 'scene_changes', 'inspector_documents', 'itm_report', 'registers']);
  expect(stepsFor({ kind: 'missing_person', route: 'itm' }).map(({ step }) => step)).not.toContain(
    'registers'
  );
});

describe('employer deadlines', () => {
  it('uses a full 24 hours through a Romanian daylight-saving transition and a nonworking day', () => {
    const occurredAt = '2026-03-28T15:00:00+02:00';
    const due = stepsFor({ occurredAt }, [], new Date('2026-03-29T13:00:00Z'))[0]!;
    expect(due).toMatchObject({
      dueAt: '2026-03-29T13:00:00.000Z',
      dueOn: '2026-03-29',
      state: 'due',
    });
    expect(
      stepsFor(
        { occurredAt, start: 'medical_certificate' },
        [],
        new Date('2026-03-29T13:00:01Z')
      ).find(({ step }) => step === 'communication')?.state
    ).toBe('overdue');
  });

  it('computes 10, 5, 5, 3 and 5 working days from their own triggers', () => {
    const triggers = {
      investigationEndedOn: '2026-04-09',
      dossierReturnedOn: '2026-04-17',
      itmApprovalReceivedOn: '2026-04-30',
      itmReportReceivedOn: null,
    };
    const datedVictim = {
      ...victim,
      incapacityPeriods: [
        { startedOn: '2026-04-09', endedOn: '2026-04-30', outcome: 'return_to_work' as const },
      ],
    };
    const steps = stepsFor({ victims: [datedVictim], triggers });
    expect(
      Object.fromEntries(steps.filter(({ dueOn }) => dueOn).map(({ step, dueOn }) => [step, dueOn]))
    ).toEqual({
      communication: '2026-04-10',
      investigation: '2026-04-27',
      dossier_to_itm: '2026-04-20',
      dossier_rework: '2026-04-24',
      fiam: '2026-05-06',
      fiam_annex: '2026-05-08',
    });
    const itm = stepsFor({
      victims: [datedVictim],
      route: 'itm',
      triggers: { ...triggers, itmReportReceivedOn: '2026-04-17' },
    });
    expect(itm.find(({ step }) => step === 'fiam')?.dueOn).toBe('2026-04-22');
    expect(itm.find(({ step }) => step === 'itm_report')?.dueOn).toBeNull();
  });

  it('waits for trigger dates and uses the investigation extension with its note', () => {
    const steps = stepsFor({}, [
      {
        ...done('investigation'),
        completedAt: null,
        extendedDueOn: '2026-05-06',
        note: 'Aviz ITM',
      },
    ]);
    expect(steps.find(({ step }) => step === 'dossier_to_itm')).toMatchObject({
      state: 'waiting_for_trigger',
      dueOn: null,
    });
    expect(steps.find(({ step }) => step === 'fiam_annex')).toMatchObject({
      state: 'waiting_for_trigger',
      dueOn: null,
    });
    expect(steps.find(({ step }) => step === 'investigation')).toMatchObject({
      dueOn: '2026-05-06',
      note: 'Aviz ITM',
    });
    const sameDay = stepsFor({}, [], new Date('2026-04-27T20:59:59Z'));
    expect(sameDay.find(({ step }) => step === 'investigation')?.state).toBe('due');
    const afterMidnight = stepsFor({}, [], new Date('2026-04-27T21:00:00Z'));
    expect(afterMidnight.find(({ step }) => step === 'investigation')?.state).toBe('overdue');
  });

  it('waits while any period is open and takes the last recorded end, including death', () => {
    const periods = [
      { startedOn: '2026-04-09', endedOn: '2026-04-17', outcome: 'return_to_work' as const },
      { startedOn: '2026-04-18', endedOn: null, outcome: null },
    ];
    const annex = (incapacityPeriods: Case['victims'][number]['incapacityPeriods']) =>
      stepsFor({ victims: [{ ...victim, incapacityPeriods }] }).find(
        ({ step }) => step === 'fiam_annex'
      );
    expect(annex(periods)?.dueOn).toBeNull();
    expect(
      annex([periods[0]!, { startedOn: '2026-04-18', endedOn: '2026-04-30', outcome: 'death' }])
        ?.dueOn
    ).toBe('2026-05-08');
  });

  it('skips completed deadlines and prioritizes overdue steps in the list', () => {
    const steps = stepsFor({}, [done('communication')]);
    expect(steps[0]?.state).toBe('done');
    expect(nearestWorkAccidentDeadline(steps)?.step).toBe('investigation');
    expect(nextWorkAccidentStep(steps)?.step).toBe('commission_decision');
    expect(nextWorkAccidentStep(stepsFor({}, [], new Date('2026-04-12T12:00:00Z')))?.step).toBe(
      'communication'
    );
  });
});

describe('case endings', () => {
  it.each(['unknown', 'obvious_invalidity', 'confirmed_invalidity', 'death'] as const)(
    'plans the FIAM annex for %s according to whether incapacity was recorded',
    (consequence) => {
      const outcomes =
        consequence === 'death'
          ? 'death'
          : consequence === 'unknown'
            ? 'return_to_work'
            : 'invalidity';
      const periods = [
        { startedOn: '2026-04-09', endedOn: '2026-04-30', outcome: outcomes },
      ] as const;
      const records = [done('communication'), done('registers'), done('fiam', victim.id)];
      const withoutPeriod: Case = {
        ...accident,
        route: 'itm',
        victims: [{ ...victim, consequence }],
      };
      const withoutPeriodSteps = workAccidentStepStates(withoutPeriod, records, now);
      expect(withoutPeriodSteps.find(({ step }) => step === 'fiam_annex')?.state).toBe(
        consequence === 'death' ? undefined : 'waiting_for_trigger'
      );
      expect(availableWorkAccidentEndings(withoutPeriod, withoutPeriodSteps, true)).toEqual(
        consequence === 'death' ? ['registered'] : []
      );

      const withPeriod: Case = {
        ...withoutPeriod,
        victims: [{ ...victim, consequence, incapacityPeriods: [...periods] }],
      };
      const withPeriodSteps = workAccidentStepStates(withPeriod, records, now);
      expect(withPeriodSteps.find(({ step }) => step === 'fiam_annex')).toMatchObject({
        dueOn: '2026-05-08',
        state: 'due',
      });
      expect(availableWorkAccidentEndings(withPeriod, withPeriodSteps, true)).toEqual([]);
      for (const facts of [withoutPeriod, withPeriod]) {
        const completed = workAccidentStepStates(
          facts,
          [...records, done('fiam_annex', victim.id)],
          now
        );
        expect(availableWorkAccidentEndings(facts, completed, true)).toEqual(
          consequence === 'unknown' ? [] : ['registered']
        );
      }
    }
  );

  it('allows closure as registered after each applicable annex and the register are done', () => {
    const records = [done('communication'), done('registers'), done('fiam', victim.id)];
    expect(availableWorkAccidentEndings(accident, stepsFor({}, records), true)).toEqual([]);
    expect(
      availableWorkAccidentEndings(
        accident,
        stepsFor({}, [...records, done('fiam_annex', victim.id)]),
        true
      )
    ).toEqual(['registered']);
    for (const patch of [
      { route: 'minor' },
      { kind: 'dangerous_incident', route: 'itm', victims: [] },
    ] as const) {
      expect(
        availableWorkAccidentEndings({ ...accident, ...patch }, stepsFor(patch, records), true)
      ).toEqual(['registered']);
    }
  });

  it('keeps a missing-person case open pending the court ruling and suppresses registration after a negative finding', () => {
    const patch = { kind: 'missing_person', route: 'itm' } as const;
    const records = [done('communication'), done('itm_report')];
    expect(
      availableWorkAccidentEndings({ ...accident, ...patch }, stepsFor(patch, records), true)
    ).toEqual([]);
    expect(
      availableWorkAccidentEndings(
        accident,
        stepsFor({}, [done('communication'), done('investigation')]),
        true
      )
    ).toEqual(['not_work_accident']);
    expect(
      stepsFor({ ending: 'not_work_accident' }).some(
        ({ step }) => step === 'fiam' || step === 'registers'
      )
    ).toBe(false);
  });

  it('archives an art. 134 declaration only after it has been obtained and before communication', () => {
    const medical = { ...accident, start: 'medical_certificate' as const };
    const steps = stepsFor(medical, [done('medical_declaration')]);
    expect(availableWorkAccidentEndings(medical, steps, false)).toEqual(['declaration_archived']);
    expect(availableWorkAccidentEndings(medical, steps, true)).toEqual([]);
    expect(
      stepsFor({ ...medical, ending: 'declaration_archived' }).map(({ step }) => step)
    ).toEqual(['medical_declaration']);
  });
});

describe('a deadline due soon', () => {
  it('counts today and the next two working days, skipping the weekend and public holidays', () => {
    const friday = new Date('2026-11-27T10:00:00+02:00');
    expect(isWorkAccidentDeadlineSoon('2026-11-27', friday)).toBe(true);
    expect(isWorkAccidentDeadlineSoon('2026-12-03', friday)).toBe(true);
    expect(isWorkAccidentDeadlineSoon('2026-12-04', friday)).toBe(false);
    expect(isWorkAccidentDeadlineSoon('2026-11-20', friday)).toBe(true);
  });
});
