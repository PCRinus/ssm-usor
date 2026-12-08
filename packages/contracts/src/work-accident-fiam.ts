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

export const workAccidentFiamAnswersSchema = z
  .object({
    registerSequence: z.int().min(1).max(9999),
    itmReportNumber: text(100),
    itmReportDate: day,
    employerType: option('employerType'),
    legalForm: option('legalForm'),
    ownership: option('ownership'),
    safetyOrganization: options('safetyOrganization'),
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
  .strict();

export type WorkAccidentFiamAnswers = z.infer<typeof workAccidentFiamAnswersSchema>;

// A stored answer that no longer fits its list counts as not given, so one bad value never
// blocks the form.
export function readWorkAccidentFiamAnswers(stored: unknown): WorkAccidentFiamAnswers {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
  const shape = workAccidentFiamAnswersSchema.shape;
  return Object.fromEntries(
    Object.entries(stored).flatMap(([key, value]) => {
      const field = shape[key as keyof typeof shape];
      const parsed = field?.safeParse(value);
      return parsed?.success && parsed.data !== undefined ? [[key, parsed.data]] : [];
    })
  ) as WorkAccidentFiamAnswers;
}

export const workAccidentFiamGapSourceSchema = z.enum([
  'fiam',
  'case',
  'client',
  'worker',
  'organization',
]);
export const workAccidentFiamGapSchema = z.object({
  field: z.string(),
  label: z.string(),
  source: workAccidentFiamGapSourceSchema,
});
export type WorkAccidentFiamGap = z.infer<typeof workAccidentFiamGapSchema>;

const derivedCode = z.string().nullable();
export const workAccidentFiamResponseSchema = z.object({
  answers: workAccidentFiamAnswersSchema,
  // What the app reads from the case, the client and the worker, where the form needs a code
  // of its own. Null asks the dialog for it.
  derived: z.object({
    legalForm: derivedCode,
    ownership: derivedCode,
    citizenship: derivedCode,
    shiftLength: derivedCode,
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
