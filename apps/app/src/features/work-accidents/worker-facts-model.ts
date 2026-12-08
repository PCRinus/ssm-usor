import { printedDate, type WorkerFacts } from '@ssm-usor/contracts';

import type { AccidentCase } from './steps/step-parts';
import { registersWithClient, type Victim } from './victim-input';
import { maritalStatusLabels } from './work-accident-labels';

export const factKeys = [
  'corCode',
  'citizenship',
  'firstEmploymentOn',
  'occupationStartedOn',
  'maritalStatus',
  'childrenInCare',
  'minorChildrenInCare',
  'otherDependants',
] as const satisfies readonly (keyof WorkerFacts)[];

export type FactKey = (typeof factKeys)[number];

export const factLabels: Record<FactKey, string> = {
  corCode: 'Codul COR',
  citizenship: 'Cetățenia',
  firstEmploymentOn: 'Prima angajare',
  occupationStartedOn: 'În ocupație din',
  maritalStatus: 'Starea civilă',
  childrenInCare: 'Copii în întreținere',
  minorChildrenInCare: 'Dintre care minori',
  otherDependants: 'Alte persoane în întreținere',
};

// A key the override holds stands for the case, even when its value is a blank.
export function effectiveFacts(victim: Victim): WorkerFacts {
  const override = victim.workerFactsOverride as Partial<WorkerFacts>;
  return Object.fromEntries(
    factKeys.map((fact) => [
      fact,
      override[fact] !== undefined ? override[fact] : victim.workerFacts[fact],
    ])
  ) as WorkerFacts;
}

export const victimsWithFacts = (accident: AccidentCase) =>
  accident.victims.filter(
    (victim) => victim.person.type === 'employee' || registersWithClient(victim)
  );

export const missingCount = (facts: WorkerFacts) =>
  factKeys.filter((fact) => facts[fact] === null).length;

export function factText(facts: WorkerFacts, fact: FactKey) {
  const value = facts[fact];
  if (value === null) return null;
  if (fact === 'maritalStatus')
    return maritalStatusLabels[value as WorkerFacts['maritalStatus'] & string];
  if (fact === 'firstEmploymentOn' || fact === 'occupationStartedOn')
    return printedDate(String(value));
  return String(value);
}
