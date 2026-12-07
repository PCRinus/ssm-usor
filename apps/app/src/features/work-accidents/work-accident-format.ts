import {
  printedDate,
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

export type DeadlineTone = 'done' | 'late' | 'todo' | 'plain' | 'quiet';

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
  victims: readonly { id: string; displayName: string }[]
) => {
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

export type OverviewState = { tone: 'late' | 'todo' | 'fact'; text: string };

export function overviewState(overview: WorkAccidentOverview): OverviewState {
  if (!overview) return { tone: 'fact', text: 'niciun termen deschis' };
  const due = dueText(overview);
  return overview.overdue
    ? { tone: 'late', text: `termen depășit: ${due}` }
    : { tone: 'todo', text: `termen până pe ${due}` };
}
