import { z } from 'zod';

import { type CountyCode, countyNames } from './counties';
import { type FiamCodeLists, fiamCodeLists, fiamMaterialAgents, fiamOptionKey } from './fiam-codes';
import { foldText } from './fold-text';
import { companyName } from './legal-forms';

type FiamList = keyof FiamCodeLists;

const listKeys = (list: FiamList) => new Set(fiamCodeLists[list].map(fiamOptionKey));

function option(list: FiamList) {
  const keys = listKeys(list);
  return z.string().refine((key) => keys.has(key), { message: `Not a code of the ${list} list.` });
}

function options(list: FiamList) {
  return z
    .array(option(list))
    .max(fiamCodeLists[list].length)
    .refine((keys) => new Set(keys).size === keys.length, { message: 'A code is chosen twice.' });
}

const agentRows = new Set(fiamMaterialAgents.map(fiamOptionKey));
const materialAgent = z
  .string()
  .refine((rowId) => agentRows.has(rowId), { message: 'Not a material agent of the order.' });
const day = z.iso.date();
const text = (length: number) => z.string().trim().min(1).max(length);

export const workAccidentFiamCaseAnswersSchema = z
  .object({
    registerSequence: z.int().min(1).max(9999),
    employerType: option('employerType'),
    legalForm: option('legalForm'),
    ownership: option('ownership'),
    safetyOrganization: options('safetyOrganization'),
  })
  .partial()
  .strict()
  .meta({ id: 'WorkAccidentFiamCaseAnswers' });

export const workAccidentFiamAnswersSchema = z
  .object({
    outsideSurname: text(150),
    outsideGivenName: text(150),
    outsideDomicile: text(300),
    outsideOccupation: text(200),
    workplaceStartedOn: day,
    shifts: z.int().min(1).max(24),
    employmentStatus: option('employmentStatus'),
    citizenship: option('citizenship'),
    disability: z.boolean(),
    shiftLength: option('shiftLength'),
    workDaysPerWeek: z.int().min(1).max(7),
    shiftStartedAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    hospitalDays: z.int().min(0).max(36500),
    invalidityGrade: option('invalidityGrade'),
    invalidityDecisionNumber: text(100),
    invalidityDecisionDate: day,
    fiamNumber: text(50),
    injuryType: option('injuryType'),
    bodyPart: option('bodyPart'),
    activityFrequency: option('activityFrequency'),
    activityParticipation: option('activityParticipation'),
    activityTraining: option('activityTraining'),
    ppeRequired: z.boolean(),
    ppeUsed: z.boolean(),
    rescue: options('rescue'),
    preventedDanger: z.boolean(),
    workAbroad: z.boolean(),
    sports: z.boolean(),
    organisedVisit: z.boolean(),
    employmentTest: z.boolean(),
    assault: z.boolean(),
    workstation: option('workstation'),
    workEnvironment: option('workEnvironment'),
    workingProcess: option('workingProcess'),
    physicalActivity: option('physicalActivity'),
    physicalAgent: materialAgent,
    deviation: option('deviation'),
    deviationAgent: materialAgent,
    contact: option('contact'),
    contactAgent: materialAgent,
    workerCauses: options('workerCauses'),
    equipmentCauses: options('equipmentCauses'),
    taskCauses: options('taskCauses'),
    environmentCauses: options('environmentCauses'),
  })
  .partial()
  .strict()
  .meta({ id: 'WorkAccidentFiamAnswers' });

export type WorkAccidentFiamAnswers = z.infer<typeof workAccidentFiamAnswersSchema>;
export type WorkAccidentFiamCaseAnswers = z.infer<typeof workAccidentFiamCaseAnswersSchema>;

export const saveWorkAccidentFiamRequestSchema = z
  .strictObject({
    expectedUpdatedAt: z.iso.datetime({ offset: true }),
    answers: workAccidentFiamAnswersSchema.optional(),
    caseAnswers: workAccidentFiamCaseAnswersSchema.optional(),
  })
  .refine(({ answers, caseAnswers }) => answers !== undefined || caseAnswers !== undefined);

export type SaveWorkAccidentFiamRequest = z.infer<typeof saveWorkAccidentFiamRequestSchema>;

// A stored answer that no longer fits its list counts as not given, so one bad value never
// blocks the form.
function readAnswers<Shape extends z.ZodRawShape>(schema: z.ZodObject<Shape>, stored: unknown) {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
  return Object.fromEntries(
    Object.entries(stored).flatMap(([key, value]) => {
      const field = schema.shape[key];
      const parsed = field instanceof z.ZodType ? field.safeParse(value) : undefined;
      return parsed?.success && parsed.data !== undefined ? [[key, parsed.data]] : [];
    })
  );
}

export function readWorkAccidentFiamAnswers(stored: unknown): WorkAccidentFiamAnswers {
  return readAnswers(workAccidentFiamAnswersSchema, stored);
}

export function readWorkAccidentFiamCaseAnswers(stored: unknown): WorkAccidentFiamCaseAnswers {
  return readAnswers(workAccidentFiamCaseAnswersSchema, stored);
}

export const workAccidentFiamGapSourceSchema = z
  .enum(['fiam', 'fiam_case', 'itm_report', 'profile', 'case', 'client', 'worker', 'organization'])
  .meta({ id: 'WorkAccidentFiamGapSource' });
export const workAccidentFiamGapSchema = z
  .object({
    field: z.string(),
    label: z.string(),
    source: workAccidentFiamGapSourceSchema,
  })
  .meta({ id: 'WorkAccidentFiamGap' });
export type WorkAccidentFiamGap = z.infer<typeof workAccidentFiamGapSchema>;

const derivedCode = z.string().nullable();
export const workAccidentFiamResponseSchema = z.object({
  answers: workAccidentFiamAnswersSchema,
  caseAnswers: workAccidentFiamCaseAnswersSchema,
  updatedAt: z.iso.datetime({ offset: true }),
  hasWorkerRecord: z.boolean(),
  itmReport: z.object({ number: text(150), receivedOn: day }).nullable(),
  derived: z.object({
    legalForm: derivedCode,
    ownership: derivedCode,
    citizenship: derivedCode,
    shiftLength: derivedCode,
    shifts: z.int().nullable(),
    workplaceStartedOn: day.nullable(),
    citizenshipSource: z.enum(['case', 'worker']),
  }),
  route: z.enum(['commission', 'itm', 'minor']),
  incapacityOutcome: z.enum(['return_to_work', 'invalidity', 'death']).nullable(),
  gaps: z.object({
    form: z.array(workAccidentFiamGapSchema),
    annex: z.array(workAccidentFiamGapSchema),
  }),
});
export type WorkAccidentFiamResponse = z.infer<typeof workAccidentFiamResponseSchema>;

const fiamCountyByName = new Map(
  fiamCodeLists.county.map((county) => [foldText(county.label), county])
);

export function fiamCounty(code: CountyCode) {
  const county = code === 'B' ? fiamCodeLists.county.find((each) => each.code === '42') : undefined;
  return county ?? fiamCountyByName.get(foldText(countyNames[code]))!;
}

const legalFormCodes: Readonly<Record<string, string>> = {
  srl: 'SRL',
  sa: 'SA',
  snc: 'SNC',
  scs: 'SCS',
  sag: 'SAG',
  scm: 'OC1',
};

export function fiamLegalForm(legalName: string) {
  const formId = companyName(legalName).form?.id;
  return (formId && legalFormCodes[formId]) ?? null;
}

export function fiamOwnership(text: string | null) {
  if (!text) return null;
  const folded = foldText(text);
  return (
    fiamCodeLists.ownership.find(
      (option) => foldText(option.label) === folded || foldText(option.key) === folded
    )?.key ?? null
  );
}

const romanianCitizenship = new Set(['romana', 'roman', 'romania', 'ro', 'rou']);

export function fiamCitizenship(text: string | null) {
  return text && romanianCitizenship.has(foldText(text)) ? '1' : null;
}

export function fiamShiftLength(hours: number | null) {
  if (hours === null) return null;
  if (hours <= 6) return 'cel_mult_6';
  if (hours === 8) return '8_ore';
  if (hours === 12) return '12_ore';
  if (hours > 12) return 'peste_12';
  return null;
}

// The FIAM's box 23 and its lists a–d: a code repeats across them, so a printed code carries its
// letter.
const fiamCauseLists = {
  workerCauses: 'a',
  equipmentCauses: 'b',
  taskCauses: 'c',
  environmentCauses: 'd',
} as const;

function chosenCauses(answers: WorkAccidentFiamAnswers[]) {
  return (Object.entries(fiamCauseLists) as [keyof typeof fiamCauseLists, string][]).flatMap(
    ([list, letter]) =>
      fiamCodeLists[list]
        .filter((option) => answers.some((entry) => entry[list]?.includes(fiamOptionKey(option))))
        .map((option) => ({ ...option, letter }))
  );
}

export function fiamCauseLabels(...answers: WorkAccidentFiamAnswers[]): string[] {
  return chosenCauses(answers).map(({ label }) => label);
}

export function fiamCauseCodes(...answers: WorkAccidentFiamAnswers[]): string[] {
  return chosenCauses(answers).map(({ letter, code }) => `${letter}.${code}`);
}
