import { z } from 'zod';

import { maxClientFileBytes } from './client-files';
import { workerFactsPatchSchema, workerFactsSchema } from './worker-facts';

export const workAccidentKinds = [
  'accident',
  'dangerous_incident',
  'commute',
  'road',
  'missing_person',
] as const;
export const workAccidentConsequences = [
  'unknown',
  'minor',
  'temporary_incapacity',
  'obvious_invalidity',
  'confirmed_invalidity',
  'death',
] as const;
export const workAccidentRoutes = ['commission', 'itm', 'minor'] as const;
export const workAccidentEndings = [
  'none',
  'registered',
  'not_work_accident',
  'declaration_archived',
] as const;
export const workAccidentSteps = [
  'medical_declaration',
  'communication',
  'commission_decision',
  'scene_note',
  'scene_changes',
  'statements',
  'evidence',
  'investigation',
  'dossier_to_itm',
  'dossier_rework',
  'itm_approval',
  'inspector_documents',
  'itm_report',
  'minor_report',
  'fiam',
  'fiam_annex',
  'registers',
] as const;
export const workAccidentIncapacityOutcomes = ['return_to_work', 'invalidity', 'death'] as const;
export const workAccidentSendingChannels = ['email', 'post', 'in_person', 'online_form'] as const;
export const workAccidentSendingAnswers = ['approved', 'returned', 'other'] as const;

export const workAccidentKindSchema = z.enum(workAccidentKinds);
export const workAccidentConsequenceSchema = z.enum(workAccidentConsequences);
export const workAccidentRouteSchema = z.enum(workAccidentRoutes);
export const workAccidentEndingSchema = z.enum(workAccidentEndings);
export const workAccidentStepKeySchema = z.enum(workAccidentSteps);
export const workAccidentStartSchema = z.enum(['event', 'medical_certificate']);
const timestamp = z.iso.datetime({ offset: true });
const day = z.iso.date();
const text = (length: number) => z.string().trim().min(1).max(length);

export type WorkAccidentKind = z.infer<typeof workAccidentKindSchema>;
export type WorkAccidentConsequence = z.infer<typeof workAccidentConsequenceSchema>;
export type WorkAccidentRoute = z.infer<typeof workAccidentRouteSchema>;
export type WorkAccidentEnding = z.infer<typeof workAccidentEndingSchema>;
export type WorkAccidentStepKey = z.infer<typeof workAccidentStepKeySchema>;

const workplace = z.discriminatedUnion('type', [
  z.object({ type: z.literal('client_workplace'), workplaceId: z.uuid() }),
  z.object({ type: z.literal('other'), companyName: text(300), address: text(500) }),
]);

const incapacityPeriod = z
  .object({
    startedOn: day,
    endedOn: day.nullable(),
    outcome: z.enum(workAccidentIncapacityOutcomes).nullable(),
  })
  .refine(
    ({ startedOn, endedOn, outcome }) =>
      (endedOn === null) === (outcome === null) && (!endedOn || endedOn >= startedOn),
    {
      path: ['endedOn'],
      message: 'An ended period needs a date on or after its start and an outcome.',
    }
  );

const person = z.discriminatedUnion('type', [
  z.object({ type: z.literal('employee'), employeeId: z.uuid() }),
  z.object({
    type: z.literal('outside'),
    name: text(300),
    cnp: z
      .string()
      .regex(/^\d{13}$/)
      .nullable()
      .optional(),
    employerName: text(300),
  }),
]);
const registration = z.discriminatedUnion('type', [
  z.object({ type: z.literal('client') }),
  z.object({ type: z.literal('other_employer'), employerName: text(300) }),
]);
const victimFacts = z.object({
  consequence: workAccidentConsequenceSchema,
  incapacityPeriods: z.array(incapacityPeriod),
});
export const workAccidentVictimInputSchema = victimFacts.extend({
  id: z.uuid().optional(),
  person,
  registration: registration.optional(),
  workerFactsOverride: workerFactsPatchSchema.optional(),
  incapacityPeriods: victimFacts.shape.incapacityPeriods.max(100).optional(),
});
export const workAccidentVictimSchema = victimFacts.extend({
  id: z.uuid(),
  person,
  displayName: z.string(),
  registration,
  workerFacts: workerFactsSchema,
  workerFactsOverride: workerFactsPatchSchema,
});

const caseFacts = z.object({
  kind: workAccidentKindSchema,
  occurredAt: timestamp,
  place: workplace,
  exactPlace: text(500).nullable(),
  description: text(10000),
  routeOverride: z.literal('itm').nullable(),
  hoursWorked: z.number().min(0).max(24).nullable(),
  shiftsWorked: z.int().min(0).max(24).nullable(),
  unitCaen: z
    .string()
    .regex(/^\d{4}$/)
    .nullable(),
  ownershipForm: text(150).nullable(),
  sceneChanged: z.boolean(),
  minorStatementsTaken: z.boolean(),
  minorDossierRequested: z.boolean(),
  missingPersonCourtRuled: z.boolean(),
});

const optionalCaseFacts = caseFacts
  .partial()
  .required({ kind: true, occurredAt: true, place: true, description: true });
export const createWorkAccidentRequestSchema = optionalCaseFacts.extend({
  start: workAccidentStartSchema,
  victims: z.array(workAccidentVictimInputSchema.omit({ id: true })).max(250),
});

export const updateWorkAccidentRequestSchema = optionalCaseFacts.partial().extend({
  victims: z.array(workAccidentVictimInputSchema).max(250).optional(),
});

export const workAccidentStepSchema = z.object({
  step: workAccidentStepKeySchema,
  victimId: z.uuid().nullable(),
  state: z.enum(['done', 'due', 'overdue', 'waiting_for_trigger']),
  dueOn: day.nullable(),
  dueAt: timestamp.nullable(),
  completedAt: timestamp.nullable(),
  note: z.string().nullable(),
  extendedDueOn: day.nullable(),
});

export const updateWorkAccidentStepRequestSchema = z.object({
  victimId: z.uuid().optional(),
  completed: z.boolean().optional(),
  note: text(4000).nullable().optional(),
  extendedDueOn: day.nullable().optional(),
});

const triggers = z.object({
  investigationEndedOn: day.nullable(),
  dossierReturnedOn: day.nullable(),
  itmApprovalReceivedOn: day.nullable(),
  itmReportReceivedOn: day.nullable(),
});
export const updateWorkAccidentTriggersRequestSchema = triggers.partial();

const sendingFacts = z.object({
  step: workAccidentStepKeySchema,
  victimId: z.uuid().nullable(),
  sentOn: day,
  recipient: text(300),
  channel: z.enum(workAccidentSendingChannels),
  registrationNumber: text(150).nullable(),
  answer: z.enum(workAccidentSendingAnswers).nullable(),
  answerNote: text(4000).nullable(),
  evidenceFileIds: z.array(z.uuid()),
});
export const createWorkAccidentSendingRequestSchema = sendingFacts
  .partial({
    victimId: true,
    registrationNumber: true,
    answer: true,
    answerNote: true,
    evidenceFileIds: true,
  })
  .extend({ evidenceFileIds: sendingFacts.shape.evidenceFileIds.max(250).optional() });
export const workAccidentSendingSchema = sendingFacts.extend({
  id: z.uuid(),
  createdAt: timestamp,
});

export const maxWorkAccidentEvidenceBytes = maxClientFileBytes;
export const uploadWorkAccidentEvidenceQuerySchema = z.object({
  fileName: text(255),
  explanation: text(4000),
});
export const workAccidentEvidenceSchema = z.object({
  id: z.uuid(),
  replacesId: z.uuid().nullable(),
  fileName: z.string(),
  explanation: z.string(),
  mimeType: z.string(),
  sizeBytes: z.int(),
  uploadedBy: z.uuid().nullable(),
  lockedAt: timestamp.nullable(),
  createdAt: timestamp,
});

export const closeWorkAccidentRequestSchema = z.object({
  ending: workAccidentEndingSchema.exclude(['none']),
});

const caseSummary = caseFacts.pick({ kind: true, occurredAt: true, description: true }).extend({
  id: z.uuid(),
  suggestedRoute: workAccidentRouteSchema,
  route: workAccidentRouteSchema,
  routeOverride: caseFacts.shape.routeOverride,
  ending: workAccidentEndingSchema,
  nextStep: workAccidentStepSchema.nullable(),
  victims: z.array(
    workAccidentVictimSchema.pick({ id: true, displayName: true, consequence: true })
  ),
});
export const workAccidentCaseSchema = caseSummary.extend(caseFacts.shape).extend({
  clientId: z.uuid(),
  start: workAccidentStartSchema,
  closedAt: timestamp.nullable(),
  reopenable: z.boolean(),
  availableEndings: z.array(closeWorkAccidentRequestSchema.shape.ending),
  triggers,
  victims: z.array(workAccidentVictimSchema),
  steps: z.array(workAccidentStepSchema),
  sendings: z.array(workAccidentSendingSchema),
  files: z.array(workAccidentEvidenceSchema),
  createdBy: z.uuid().nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export const workAccidentCaseResponseSchema = z.object({ case: workAccidentCaseSchema });
export const workAccidentListResponseSchema = z.object({ items: z.array(caseSummary) });
export const workAccidentSendingResponseSchema = z.object({ sending: workAccidentSendingSchema });
export const workAccidentEvidenceResponseSchema = z.object({ file: workAccidentEvidenceSchema });
export const workAccidentEvidenceLinkResponseSchema = z.object({
  url: z.url(),
  expiresInSeconds: z.int(),
});
export const workAccidentOverviewSchema = z
  .object({
    dueOn: day,
    dueAt: timestamp.nullable(),
    overdue: z.boolean(),
  })
  .nullable();

export type CreateWorkAccidentRequest = z.infer<typeof createWorkAccidentRequestSchema>;
export type UpdateWorkAccidentRequest = z.infer<typeof updateWorkAccidentRequestSchema>;
export type UpdateWorkAccidentStepRequest = z.infer<typeof updateWorkAccidentStepRequestSchema>;
export type UpdateWorkAccidentTriggersRequest = z.infer<
  typeof updateWorkAccidentTriggersRequestSchema
>;
export type CreateWorkAccidentSendingRequest = z.infer<
  typeof createWorkAccidentSendingRequestSchema
>;
export type CloseWorkAccidentRequest = z.infer<typeof closeWorkAccidentRequestSchema>;
export type WorkAccidentVictimInput = z.infer<typeof workAccidentVictimInputSchema>;
export type WorkAccidentVictim = z.infer<typeof workAccidentVictimSchema>;
export type WorkAccidentStep = z.infer<typeof workAccidentStepSchema>;
export type WorkAccidentSending = z.infer<typeof workAccidentSendingSchema>;
export type WorkAccidentEvidence = z.infer<typeof workAccidentEvidenceSchema>;
export type WorkAccidentCase = z.infer<typeof workAccidentCaseSchema>;
export type WorkAccidentCaseSummary = z.infer<typeof caseSummary>;
export type WorkAccidentOverview = z.infer<typeof workAccidentOverviewSchema>;
export type WorkAccidentListResponse = z.infer<typeof workAccidentListResponseSchema>;
export type WorkAccidentCaseResponse = z.infer<typeof workAccidentCaseResponseSchema>;
export type WorkAccidentSendingResponse = z.infer<typeof workAccidentSendingResponseSchema>;
export type WorkAccidentEvidenceResponse = z.infer<typeof workAccidentEvidenceResponseSchema>;

export const workAccidentErrorReasons = {
  changed: 'work_accident_changed',
  communicated: 'work_accident_communicated',
  closed: 'work_accident_closed',
  endingUnavailable: 'work_accident_ending_unavailable',
  evidenceLocked: 'work_accident_evidence_locked',
  evidenceUnavailable: 'work_accident_evidence_unavailable',
  invalidStep: 'work_accident_invalid_step',
} as const;
