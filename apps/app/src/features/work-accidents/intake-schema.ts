import {
  type CountyCode,
  type CreateWorkAccidentRequest,
  suggestWorkAccidentRoute,
  type WorkAccidentConsequence,
  workAccidentConsequences,
  type WorkAccidentKind,
  workAccidentKinds,
  type WorkAccidentRoute,
  workAccidentStartSchema,
  type WorkAccidentStep,
  workAccidentStepStates,
  type WorkAccidentVictimInput,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import { isoToDate } from '@/lib/dates';

export const otherPlace = 'other';

const required = (message: string) => z.string().trim().min(1, message);

export const victimSchema = z
  .object({
    key: z.string(),
    person: z.discriminatedUnion('type', [
      z.object({
        type: z.literal('employee'),
        employeeId: z.string(),
        name: z.string(),
        detail: z.string(),
      }),
      z.object({
        type: z.literal('outside'),
        name: required('Scrie numele persoanei.').max(300, 'Numele are cel mult 300 de caractere.'),
        employerName: required('Scrie angajatorul persoanei.').max(
          300,
          'Angajatorul are cel mult 300 de caractere.'
        ),
      }),
    ]),
    consequence: z.enum(workAccidentConsequences),
    registration: z.enum(['client', 'own_employer', 'other_employer']),
    registeringEmployer: z.string().max(300, 'Angajatorul are cel mult 300 de caractere.'),
  })
  .superRefine((victim, ctx) => {
    if (victim.registration === 'other_employer' && !victim.registeringEmployer.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['registeringEmployer'],
        message: 'Scrie angajatorul care înregistrează accidentul.',
      });
    }
  });

export type VictimDraft = z.infer<typeof victimSchema>;

export const eventDetailsSchema = z.object({
  date: z.string().refine((value) => isoToDate(value) !== undefined, 'Alege data evenimentului.'),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Scrie ora, de exemplu 10:40.'),
  place: required('Alege unde s-a întâmplat.'),
  otherAddress: z.string().max(500, 'Adresa are cel mult 500 de caractere.'),
  otherCompany: z.string().max(300, 'Firma are cel mult 300 de caractere.'),
  otherCounty: z.string(),
  exactPlace: z.string().max(500, 'Locul exact are cel mult 500 de caractere.'),
  kind: z.enum(workAccidentKinds, { error: 'Alege felul evenimentului.' }),
  description: required('Scrie pe scurt ce s-a întâmplat.').max(
    10000,
    'Descrierea are cel mult 10.000 de caractere.'
  ),
  itmOverride: z.boolean(),
});

export type EventDetailsValues = z.input<typeof eventDetailsSchema>;

export function refineEventDetails(values: EventDetailsValues, ctx: z.RefinementCtx) {
  if (values.place === otherPlace) {
    if (!values.otherAddress.trim()) {
      ctx.addIssue({ code: 'custom', path: ['otherAddress'], message: 'Scrie adresa locului.' });
    }
    if (!values.otherCompany.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['otherCompany'],
        message: 'Scrie firma care deține locul.',
      });
    }
  }
  const moment = occurredAt(values);
  if (moment && Date.parse(moment) > Date.now()) {
    ctx.addIssue({
      code: 'custom',
      path: ['time'],
      message: 'Momentul evenimentului nu poate fi în viitor.',
    });
  }
}

export const intakeFormSchema = eventDetailsSchema
  .extend({
    start: workAccidentStartSchema,
    victims: z.array(victimSchema).max(250, 'Poți trece cel mult 250 de persoane.'),
  })
  .superRefine((values, ctx) => {
    refineEventDetails(values, ctx);
    if (values.kind !== 'dangerous_incident' && values.victims.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['victims'],
        message: 'Adaugă persoana sau persoanele implicate.',
      });
    }
  });

export type IntakeFormValues = z.input<typeof intakeFormSchema>;

export const emptyIntakeForm: IntakeFormValues = {
  start: 'event',
  date: '',
  time: '',
  place: '',
  otherAddress: '',
  otherCompany: '',
  otherCounty: '',
  exactPlace: '',
  kind: '' as WorkAccidentKind,
  victims: [],
  description: '',
  itmOverride: false,
};

// The date and hour are the browser's, as every other date the app takes.
export function occurredAt({ date, time }: Pick<IntakeFormValues, 'date' | 'time'>) {
  const day = isoToDate(date);
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!day || !match) return null;
  day.setHours(Number(match[1]), Number(match[2]));
  return day.toISOString();
}

export const textOrNull = (value: string) => value.trim() || null;

export function eventDetailsPayload(values: EventDetailsValues) {
  return {
    kind: values.kind,
    occurredAt: occurredAt(values)!,
    place:
      values.place === otherPlace
        ? {
            type: 'other' as const,
            companyName: values.otherCompany.trim(),
            address: values.otherAddress.trim(),
            countyCode: (values.otherCounty || null) as CountyCode | null,
          }
        : { type: 'client_workplace' as const, workplaceId: values.place },
    exactPlace: textOrNull(values.exactPlace),
    description: values.description.trim(),
    routeOverride: values.itmOverride ? ('itm' as const) : null,
  };
}

export function toCreateRequest(values: IntakeFormValues): CreateWorkAccidentRequest {
  return {
    start: values.start,
    ...eventDetailsPayload(values),
    victims: values.victims.map(victimDraftInput),
  };
}

export function victimDraftInput(victim: VictimDraft): WorkAccidentVictimInput {
  return {
    person:
      victim.person.type === 'employee'
        ? { type: 'employee', employeeId: victim.person.employeeId }
        : {
            type: 'outside',
            name: victim.person.name.trim(),
            employerName: victim.person.employerName.trim(),
          },
    consequence: victim.consequence,
    registration:
      victim.registration === 'client'
        ? { type: 'client' }
        : {
            type: 'other_employer',
            employerName:
              victim.registration === 'own_employer' && victim.person.type === 'outside'
                ? victim.person.employerName.trim()
                : victim.registeringEmployer.trim(),
          },
    incapacityPeriods: [],
  };
}

export type IntakeOutlook = {
  suggested: WorkAccidentRoute;
  route: WorkAccidentRoute;
  communication: WorkAccidentStep | null;
};

export function intakeOutlook(
  values: Pick<IntakeFormValues, 'kind' | 'victims' | 'itmOverride' | 'date' | 'time'>,
  now: Date
): IntakeOutlook | null {
  if (!values.kind) return null;
  const victims = values.victims as { consequence: WorkAccidentConsequence }[];
  const suggested = suggestWorkAccidentRoute(values.kind, victims);
  const route = values.itmOverride ? 'itm' : suggested;
  const moment = occurredAt(values);
  const communication = moment
    ? (workAccidentStepStates(
        {
          kind: values.kind,
          start: 'event',
          occurredAt: moment,
          route,
          ending: 'none',
          triggers: {
            investigationEndedOn: null,
            dossierReturnedOn: null,
            itmApprovalReceivedOn: null,
            itmReportReceivedOn: null,
          },
          sceneChanged: false,
          minorStatementsTaken: false,
          minorDossierRequested: false,
          missingPersonCourtRuled: false,
          victims: [],
        },
        [],
        now
      ).find((step) => step.step === 'communication') ?? null)
    : null;
  return { suggested, route, communication };
}

export function newVictim(person: VictimDraft['person'], key = crypto.randomUUID()): VictimDraft {
  return {
    key,
    person,
    consequence: 'unknown',
    registration: person.type === 'employee' ? 'client' : 'own_employer',
    registeringEmployer: '',
  };
}
