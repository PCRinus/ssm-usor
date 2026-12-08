import type {
  WorkAccidentCase,
  WorkAccidentConsequence,
  WorkAccidentKind,
  WorkAccidentRoute,
  WorkAccidentStep,
  WorkAccidentStepKey,
  WorkAccidentVictim,
} from './work-accidents';
import { addRomanianWorkingDays, romanianCalendarDay } from './working-days';

export function suggestWorkAccidentRoute(
  kind: WorkAccidentKind,
  victims: readonly { consequence: WorkAccidentConsequence }[]
): WorkAccidentRoute {
  if (
    kind === 'dangerous_incident' ||
    kind === 'missing_person' ||
    victims.length >= 3 ||
    victims.some(
      ({ consequence }) =>
        consequence === 'obvious_invalidity' ||
        consequence === 'confirmed_invalidity' ||
        consequence === 'death'
    )
  )
    return 'itm';
  if (victims.length > 0 && victims.every(({ consequence }) => consequence === 'minor'))
    return 'minor';
  return 'commission';
}

export function hasWorkAccidentDossier(accident: {
  route: WorkAccidentRoute;
  minorDossierRequested: boolean;
}) {
  return (
    accident.route === 'commission' ||
    (accident.route === 'minor' && accident.minorDossierRequested)
  );
}

type DeadlineVictim = Pick<
  WorkAccidentVictim,
  'id' | 'consequence' | 'registration' | 'incapacityPeriods'
>;
type CaseFacts = Pick<
  WorkAccidentCase,
  | 'kind'
  | 'start'
  | 'occurredAt'
  | 'route'
  | 'ending'
  | 'triggers'
  | 'sceneChanged'
  | 'minorStatementsTaken'
  | 'minorDossierRequested'
  | 'missingPersonCourtRuled'
> & { victims: readonly DeadlineVictim[] };
type StepRecord = Pick<
  WorkAccidentStep,
  'step' | 'victimId' | 'completedAt' | 'note' | 'extendedDueOn'
>;

const millisecondsPerDay = 86_400_000;

// Norme art. 120, 125 and 140, in working days from each deadline's trigger.
export const workAccidentWorkingDays = {
  investigation: 10,
  dossierToItm: 5,
  dossierRework: 5,
  fiam: 3,
  fiamAnnex: 5,
} as const;
const soonWorkingDays = 2;

function planSteps(accident: CaseFacts): { step: WorkAccidentStepKey; victimId: string | null }[] {
  const steps: { step: WorkAccidentStepKey; victimId: string | null }[] = [];
  const add = (...keys: WorkAccidentStepKey[]) =>
    steps.push(...keys.map((step) => ({ step, victimId: null })));
  if (accident.start === 'medical_certificate') add('medical_declaration');
  if (accident.ending === 'declaration_archived') return steps;
  add('communication');
  const registeredVictims = accident.victims.filter(
    (victim) => victim.registration.type === 'client'
  );
  switch (accident.route) {
    case 'commission':
      add('commission_decision', 'scene_note');
      if (accident.sceneChanged) add('scene_changes');
      add('statements', 'evidence', 'investigation', 'dossier_to_itm');
      if (accident.triggers.dossierReturnedOn) add('dossier_rework');
      add('itm_approval');
      break;
    case 'itm':
      if (accident.sceneChanged) add('scene_changes');
      add('inspector_documents', 'itm_report');
      break;
    case 'minor':
      if (accident.minorStatementsTaken) add('statements');
      add('minor_report');
      if (accident.minorDossierRequested) add('dossier_to_itm');
      break;
  }
  if (
    accident.ending === 'not_work_accident' ||
    (accident.kind === 'missing_person' && !accident.missingPersonCourtRuled)
  )
    return steps;
  if (accident.route !== 'minor' && accident.kind !== 'dangerous_incident') {
    const fiamVictims = registeredVictims.filter((victim) => victim.consequence !== 'minor');
    for (const victim of fiamVictims) {
      steps.push({ step: 'fiam', victimId: victim.id });
    }
    for (const victim of fiamVictims) {
      if (victim.consequence !== 'death' || victim.incapacityPeriods.length > 0) {
        steps.push({ step: 'fiam_annex', victimId: victim.id });
      }
    }
  }
  if (registeredVictims.length > 0 || accident.kind === 'dangerous_incident') add('registers');
  return steps;
}

function incapacityEndedOn(victim: DeadlineVictim | undefined) {
  const periods = victim?.incapacityPeriods ?? [];
  if (periods.some((period) => !period.endedOn)) return null;
  return (
    periods
      .flatMap((period) => (period.endedOn ? [period.endedOn] : []))
      .sort()
      .at(-1) ?? null
  );
}

export function workAccidentStepStates(
  accident: CaseFacts,
  records: readonly StepRecord[],
  now: Date
): WorkAccidentStep[] {
  const today = romanianCalendarDay(now);
  const eventDay = romanianCalendarDay(accident.occurredAt);
  const { triggers } = accident;
  const recordsByStep = new Map(
    records.map((record) => [`${record.step}:${record.victimId ?? ''}`, record])
  );
  return planSteps(accident).map(({ step, victimId }) => {
    const record = recordsByStep.get(`${step}:${victimId ?? ''}`);
    const extendedDueOn = record?.extendedDueOn ?? null;
    let waiting = false;
    let dueOn: string | null = null;
    let dueAt: string | null = null;
    const workingDeadline = (trigger: string | null, days: number) => {
      waiting = trigger === null;
      return trigger === null ? null : addRomanianWorkingDays(trigger, days);
    };
    switch (step) {
      case 'communication':
        dueAt = new Date(Date.parse(accident.occurredAt) + millisecondsPerDay).toISOString();
        dueOn = romanianCalendarDay(dueAt);
        break;
      case 'investigation':
        dueOn = extendedDueOn ?? workingDeadline(eventDay, workAccidentWorkingDays.investigation);
        break;
      case 'dossier_to_itm':
        if (accident.route === 'commission')
          dueOn = workingDeadline(
            triggers.investigationEndedOn,
            workAccidentWorkingDays.dossierToItm
          );
        break;
      case 'dossier_rework':
        dueOn = workingDeadline(triggers.dossierReturnedOn, workAccidentWorkingDays.dossierRework);
        break;
      case 'fiam':
        dueOn = workingDeadline(
          accident.route === 'itm' ? triggers.itmReportReceivedOn : triggers.itmApprovalReceivedOn,
          workAccidentWorkingDays.fiam
        );
        break;
      case 'fiam_annex':
        dueOn = workingDeadline(
          incapacityEndedOn(accident.victims.find((victim) => victim.id === victimId)),
          workAccidentWorkingDays.fiamAnnex
        );
        break;
    }
    const overdue = dueAt ? Date.parse(dueAt) < now.getTime() : dueOn !== null && dueOn < today;
    const completedAt = record?.completedAt ?? null;
    return {
      step,
      victimId,
      dueOn,
      dueAt,
      completedAt,
      extendedDueOn,
      note: record?.note ?? null,
      state: completedAt ? 'done' : waiting ? 'waiting_for_trigger' : overdue ? 'overdue' : 'due',
    };
  });
}

export function nearestWorkAccidentDeadline(steps: readonly WorkAccidentStep[]) {
  return (
    steps
      .filter((step) => step.dueOn !== null && (step.state === 'due' || step.state === 'overdue'))
      .sort((a, b) => a.dueOn!.localeCompare(b.dueOn!) || compareDeadlinesOnSameDay(a, b))[0] ??
    null
  );
}

function compareDeadlinesOnSameDay(a: WorkAccidentStep, b: WorkAccidentStep) {
  if (!a.dueAt) return b.dueAt ? 1 : 0;
  if (!b.dueAt) return -1;
  return a.dueAt.localeCompare(b.dueAt);
}

export function isWorkAccidentDeadlineSoon(dueOn: string, now: Date) {
  return dueOn <= addRomanianWorkingDays(romanianCalendarDay(now), soonWorkingDays);
}

export function nextWorkAccidentStep(steps: readonly WorkAccidentStep[]) {
  return (
    nearestWorkAccidentDeadline(steps.filter((step) => step.state === 'overdue')) ??
    steps.find((step) => step.state === 'due') ??
    steps.find((step) => step.state === 'waiting_for_trigger') ??
    null
  );
}

export function availableWorkAccidentEndings(
  accident: CaseFacts,
  steps: readonly WorkAccidentStep[],
  communicationSent: boolean
): WorkAccidentCase['availableEndings'] {
  if (accident.ending !== 'none') return [];
  const done = (key: WorkAccidentStepKey) =>
    steps.some((step) => step.step === key && step.state === 'done');
  const endings: WorkAccidentCase['availableEndings'] = [];
  if (
    accident.start === 'medical_certificate' &&
    !communicationSent &&
    !done('communication') &&
    done('medical_declaration')
  )
    endings.push('declaration_archived');
  if (accident.kind === 'missing_person' && !accident.missingPersonCourtRuled) return endings;
  const report: WorkAccidentStepKey =
    accident.route === 'commission'
      ? 'investigation'
      : accident.route === 'itm'
        ? 'itm_report'
        : 'minor_report';
  if (done(report) && done('communication')) endings.push('not_work_accident');
  const registration = steps.filter(
    ({ step }) => step === 'fiam' || step === 'fiam_annex' || step === 'registers'
  );
  if (
    done('communication') &&
    !accident.victims.some(
      ({ registration, consequence }) => registration.type === 'client' && consequence === 'unknown'
    ) &&
    registration.every(({ state }) => state === 'done') &&
    (registration.length > 0 || done(report))
  )
    endings.push('registered');
  return endings;
}
