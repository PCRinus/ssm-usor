import { describe, expect, it } from 'vitest';

import { caseDeadline, stepDeadline, stepTitle } from './work-accident-format';

const step = {
  step: 'investigation' as const,
  state: 'due' as const,
  dueOn: '2026-12-15',
  dueAt: null,
  completedAt: null,
  extendedDueOn: null,
};

describe('the deadline of a step', () => {
  it('reads as a date ahead, a date past or an extension', () => {
    expect(stepDeadline(step, 'commission')).toEqual({ tone: 'todo', text: 'până pe 15.12.2026' });
    expect(stepDeadline({ ...step, state: 'overdue' }, 'commission')).toEqual({
      tone: 'late',
      text: 'termen depășit: 15.12.2026',
    });
    expect(
      stepDeadline({ ...step, dueOn: '2026-12-22', extendedDueOn: '2026-12-22' }, 'commission')
    ).toEqual({ tone: 'todo', text: 'până pe 22.12.2026 (prelungit)' });
  });

  it('says what a step waits for before it has a date', () => {
    expect(
      stepDeadline(
        { ...step, step: 'dossier_to_itm', state: 'waiting_for_trigger', dueOn: null },
        'commission'
      )
    ).toEqual({ tone: 'quiet', text: 'în 5 zile lucrătoare de la încheierea cercetării' });
  });

  it('names the person on a step kept for each of them', () => {
    const victims = [{ id: 'v1', displayName: 'Andrei Mihăilescu', consequence: 'minor' as const }];
    expect(stepTitle({ step: 'fiam_annex', victimId: 'v1' }, victims)).toMatch(
      /· Andrei Mihăilescu$/
    );
    expect(stepTitle({ step: 'investigation', victimId: null }, victims)).toBe(
      'Cercetarea comisiei'
    );
  });
});

describe('the deadline a case shows in the list', () => {
  const now = new Date('2026-11-27T10:00:00+02:00');
  const victims = [{ id: 'v1', displayName: 'Andrei Mihăilescu', consequence: 'minor' as const }];

  it('names the step when the nearest deadline is not the next step', () => {
    const nextStep = {
      ...step,
      step: 'commission_decision' as const,
      victimId: null,
      dueOn: null,
      note: null,
    };
    const nearestDeadline = { ...step, victimId: null, dueOn: '2026-12-03', note: null };
    expect(caseDeadline({ nextStep, nearestDeadline, route: 'commission', victims }, now)).toEqual({
      tone: 'todo',
      text: 'Cercetarea comisiei până pe 03.12.2026',
    });
  });

  it('keeps the next step’s own text when it holds the nearest deadline', () => {
    const nearestDeadline = { ...step, victimId: null, dueOn: '2026-12-10', note: null };
    expect(
      caseDeadline(
        { nextStep: nearestDeadline, nearestDeadline, route: 'commission', victims },
        now
      )
    ).toEqual({ tone: 'plain', text: 'până pe 10.12.2026' });
  });
});
