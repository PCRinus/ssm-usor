import {
  isWorkAccidentDeadlineSoon,
  printedDate,
  romanianCalendarDay,
  type WorkAccidentCaseSummary,
  type WorkAccidentConsequence,
  type WorkAccidentOverview,
  type WorkAccidentRoute,
  type WorkAccidentStep,
} from '@ssm-usor/contracts';

import { formatRoDateOf, timeFormat } from '@/lib/dates';

import {
  consequenceLabels,
  fiamWaitingLabel,
  kindLabels,
  routeLabels,
  stepTitles,
  waitingLabels,
} from './work-accident-labels';

export const eventDay = (accident: { occurredAt: string }) =>
  romanianCalendarDay(accident.occurredAt);

export type DeadlineTone = 'done' | 'late' | 'todo' | 'plain' | 'quiet';
export const itmReportStepId = 'work-accident-itm-report';

type StepDeadline = Pick<
  WorkAccidentStep,
  'step' | 'state' | 'dueOn' | 'dueAt' | 'completedAt' | 'extendedDueOn'
>;

export const momentText = (timestamp: string) =>
  `${formatRoDateOf(timestamp)}, ${timeFormat.format(new Date(timestamp))}`;

export function dueText({ dueOn, dueAt }: Pick<WorkAccidentStep, 'dueOn' | 'dueAt'>) {
  if (dueAt) return momentText(dueAt);
  return dueOn ? printedDate(dueOn) : null;
}

export function stepDeadline(
  step: StepDeadline,
  route: WorkAccidentRoute
): { tone: DeadlineTone; text: string | null } {
  if (step.state === 'done') {
    return {
      tone: 'done',
      text: step.completedAt ? `făcut pe ${formatRoDateOf(step.completedAt)}` : 'făcut',
    };
  }
  if (step.state === 'waiting_for_trigger') {
    return {
      tone: 'quiet',
      text: step.step === 'fiam' ? fiamWaitingLabel(route) : (waitingLabels[step.step] ?? null),
    };
  }
  const due = dueText(step);
  if (!due) return { tone: 'plain', text: null };
  const extended = step.extendedDueOn ? ' (prelungit)' : '';
  if (step.state === 'overdue') return { tone: 'late', text: `termen depășit: ${due}${extended}` };
  return { tone: 'todo', text: `până pe ${due}${extended}` };
}

export const stepTitle = (
  step: Pick<WorkAccidentStep, 'step' | 'victimId'>,
  victims: readonly { id: string; displayName: string }[],
  accident?: Pick<WorkAccidentCaseSummary, 'kind' | 'route'>
) => {
  if (step.step === 'registers') {
    if (accident?.kind === 'dangerous_incident')
      return 'Registrul incidentelor periculoase (anexa 16)';
    if (accident?.route === 'minor') return 'Registrul accidentelor ușoare (anexa 17)';
  }
  if (step.step === 'dossier_to_itm' && accident?.route === 'minor') return 'Dosarul cerut de ITM';
  const victim = step.victimId && victims.find(({ id }) => id === step.victimId);
  return victim ? `${stepTitles[step.step]} · ${victim.displayName}` : stepTitles[step.step];
};

export const stepKey = (step: Pick<WorkAccidentStep, 'step' | 'victimId'>) =>
  `${step.step}:${step.victimId ?? ''}`;

export function caseTitle(accident: Pick<WorkAccidentCaseSummary, 'kind' | 'victims'>) {
  const names = accident.victims.map((victim) => victim.displayName).filter(Boolean);
  return names.length > 0 ? names.join(', ') : kindLabels[accident.kind];
}

export function consequenceSummary(
  victims: readonly { consequence: WorkAccidentConsequence }[]
): string | null {
  const distinct = [...new Set(victims.map((victim) => victim.consequence))];
  if (distinct.length === 0) return null;
  return distinct.map((consequence) => consequenceLabels[consequence]).join(', ');
}

export const investigatorLabel = (route: WorkAccidentRoute, itmName?: string | null) =>
  route === 'itm' && itmName ? itmName : routeLabels[route];

// A title starts a sentence; inside one it keeps capitals only for an acronym such as FIAM.
const inSentence = (title: string) =>
  /^\p{Lu}\p{Ll}/u.test(title) ? title[0]!.toLocaleLowerCase('ro') + title.slice(1) : title;

const deadlinePhrase = (
  label: string,
  deadline: Pick<WorkAccidentStep, 'dueOn' | 'dueAt'> & { overdue: boolean }
) =>
  deadline.overdue
    ? `${label}, termen depășit: ${dueText(deadline)}`
    : `${label} până pe ${dueText(deadline)}`;

const soonTone = (dueOn: string, overdue: boolean, now: Date): DeadlineTone =>
  overdue ? 'late' : isWorkAccidentDeadlineSoon(dueOn, now) ? 'todo' : 'plain';

// The list shows the deadline the client's home row counts, even when it is not the next step's.
export function caseDeadline(
  accident: Pick<WorkAccidentCaseSummary, 'nextStep' | 'nearestDeadline' | 'route' | 'victims'>,
  now: Date
): { tone: DeadlineTone; text: string } | null {
  const { nextStep, nearestDeadline, route } = accident;
  if (!nearestDeadline?.dueOn) {
    const own = nextStep && stepDeadline(nextStep, route);
    return own?.text ? { tone: own.tone, text: own.text } : null;
  }
  const overdue = nearestDeadline.state === 'overdue';
  const tone = soonTone(nearestDeadline.dueOn, overdue, now);
  if (nextStep && stepKey(nextStep) === stepKey(nearestDeadline)) {
    return { tone, text: stepDeadline(nearestDeadline, route).text! };
  }
  return {
    tone,
    text: deadlinePhrase(stepTitle(nearestDeadline, accident.victims), {
      ...nearestDeadline,
      overdue,
    }),
  };
}

export type OverviewState = { tone: 'late' | 'todo' | 'fact'; text: string };

export function overviewState(overview: WorkAccidentOverview, now = new Date()): OverviewState {
  if (!overview) return { tone: 'fact', text: 'niciun eveniment în lucru' };
  const open = `${overview.openCount} în lucru`;
  const { nearest } = overview;
  if (!nearest) return { tone: 'fact', text: open };
  const text = `${open} · ${deadlinePhrase(inSentence(stepTitles[nearest.step]), nearest)}`;
  const tone = soonTone(nearest.dueOn, nearest.overdue, now);
  return { tone: tone === 'plain' ? 'fact' : tone === 'late' ? 'late' : 'todo', text };
}

export const deadlineToneText: Record<DeadlineTone, string> = {
  done: 'text-success-foreground',
  late: 'font-medium text-destructive-foreground',
  todo: 'text-warning-foreground',
  plain: 'text-muted-foreground',
  quiet: 'text-muted-foreground',
};
