import type { UpdateWorkAccidentRequestVictimsItem } from '@/api/generated/api';

import type { AccidentCase } from './steps/step-parts';

export type Victim = AccidentCase['victims'][number];
export type VictimChange = Partial<
  Pick<
    UpdateWorkAccidentRequestVictimsItem,
    'consequence' | 'registration' | 'incapacityPeriods' | 'workerFactsOverride'
  >
>;

// Left out, the outside victim's CNP, incapacity periods and fact override stay as stored.
export function toVictimInput(
  victim: Victim,
  change: VictimChange = {}
): UpdateWorkAccidentRequestVictimsItem {
  return {
    id: victim.id,
    person:
      victim.person.type === 'employee'
        ? { type: 'employee', employeeId: victim.person.employeeId }
        : {
            type: 'outside',
            name: victim.person.name,
            employerName: victim.person.employerName,
          },
    consequence: victim.consequence,
    registration: victim.registration,
    ...change,
  };
}

// The update replaces the whole list of victims, so every other victim is sent as it is.
export const victimsWith = (accident: AccidentCase, victimId: string, change: VictimChange) =>
  accident.victims.map((victim) =>
    toVictimInput(victim, victim.id === victimId ? change : undefined)
  );

export const registersWithClient = (victim: Victim) => victim.registration.type === 'client';
