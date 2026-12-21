import { z } from 'zod';

import { type ClientFileType, maxClientFileBytes } from './client-files';
import { nullableCountyCodeSchema } from './counties';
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
export type WorkAccidentSendingChannel = (typeof workAccidentSendingChannels)[number];
export type WorkAccidentSendingAnswer = (typeof workAccidentSendingAnswers)[number];

export const workAccidentKindLabels: Record<WorkAccidentKind, string> = {
  accident: 'Accident',
  dangerous_incident: 'Incident periculos',
  commute: 'Accident de traseu',
  road: 'Accident de circulație',
  missing_person: 'Persoană dispărută',
};

export const workAccidentConsequenceLabels: Record<WorkAccidentConsequence, string> = {
  unknown: 'Nu știm încă',
  minor: 'Accident ușor',
  temporary_incapacity: 'Incapacitate temporară de muncă',
  obvious_invalidity: 'Invaliditate evidentă',
  confirmed_invalidity: 'Invaliditate confirmată',
  death: 'Deces',
};

export const workAccidentRouteLabels: Record<WorkAccidentRoute, string> = {
  commission: 'Comisia angajatorului',
  itm: 'ITM',
  minor: 'Fără comisie (accident ușor)',
};

export const workAccidentEndingLabels: Record<Exclude<WorkAccidentEnding, 'none'>, string> = {
  registered: 'Înregistrat',
  not_work_accident: 'Nu este accident de muncă',
  declaration_archived: 'Declarație arhivată',
};

export const workAccidentStepTitles: Record<WorkAccidentStepKey, string> = {
  medical_declaration: 'Declarația lucrătorului',
  communication: 'Comunicarea evenimentului',
  commission_decision: 'Decizia de numire a comisiei',
  scene_note: 'Nota de constatare la fața locului',
  scene_changes: 'Procesul-verbal al modificărilor la locul evenimentului',
  statements: 'Declarații',
  evidence: 'Probe',
  investigation: 'Cercetarea comisiei',
  dossier_to_itm: 'Dosarul trimis la ITM pentru avizare',
  dossier_rework: 'Dosarul refăcut după returnare',
  itm_approval: 'Avizul ITM',
  inspector_documents: 'Actele cerute de inspector',
  itm_report: 'Procesul-verbal de cercetare de la ITM',
  minor_report: 'Procesul-verbal al accidentului ușor',
  fiam: 'FIAM',
  fiam_annex: 'Anexa FIAM',
  registers: 'Registrele clientului',
};

export const workAccidentSendingChannelLabels: Record<WorkAccidentSendingChannel, string> = {
  online_form: 'Formularul online',
  email: 'Email',
  post: 'Poștă',
  in_person: 'Depus personal',
};

export const workAccidentSendingAnswerLabels: Record<WorkAccidentSendingAnswer, string> = {
  approved: 'Avizat',
  returned: 'Returnat',
  other: 'Alt răspuns',
};

const workplace = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('client_workplace'), workplaceId: z.uuid() }),
    z.object({
      type: z.literal('other'),
      companyName: text(300),
      address: text(500),
      // Left out on an update, the stored county stays.
      countyCode: nullableCountyCodeSchema.optional(),
    }),
  ])
  .meta({ id: 'WorkAccidentPlace' });
// The workplace's name and county come with it, so a workplace archived since still shows.
const casePlace = z
  .discriminatedUnion('type', [
    z.object({
      type: z.literal('client_workplace'),
      workplaceId: z.uuid(),
      name: z.string(),
      countyCode: nullableCountyCodeSchema,
      archived: z.boolean(),
    }),
    z.object({
      type: z.literal('other'),
      companyName: z.string(),
      address: z.string(),
      countyCode: nullableCountyCodeSchema,
    }),
  ])
  .meta({ id: 'WorkAccidentCasePlace' });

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
  )
  .meta({ id: 'WorkAccidentIncapacityPeriod' });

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
export const workAccidentVictimInputSchema = victimFacts
  .extend({
    id: z.uuid().optional(),
    person,
    registration: registration.optional(),
    workerFactsOverride: workerFactsPatchSchema.optional(),
    incapacityPeriods: victimFacts.shape.incapacityPeriods.max(100).optional(),
  })
  .meta({ id: 'WorkAccidentVictimInput' });
export const workAccidentVictimSchema = victimFacts
  .extend({
    id: z.uuid(),
    person,
    displayName: z.string(),
    registration,
    workerFacts: workerFactsSchema,
    workerFactsOverride: workerFactsPatchSchema,
  })
  .meta({ id: 'WorkAccidentVictim' });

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

const triggers = z
  .object({
    investigationEndedOn: day.nullable(),
    dossierReturnedOn: day.nullable(),
    itmApprovalReceivedOn: day.nullable(),
    itmReportReceivedOn: day.nullable(),
  })
  .meta({ id: 'WorkAccidentTriggers' });

export const updateWorkAccidentRequestSchema = optionalCaseFacts
  .partial()
  .extend(triggers.partial().shape)
  .extend({
    victims: z.array(workAccidentVictimInputSchema).max(250).optional(),
    // The case's `updatedAt` as the change was started on, sent back verbatim.
    expectedUpdatedAt: timestamp,
  });

export const workAccidentStepSchema = z
  .object({
    step: workAccidentStepKeySchema,
    victimId: z.uuid().nullable(),
    state: z.enum(['done', 'due', 'overdue', 'waiting_for_trigger']),
    dueOn: day.nullable(),
    dueAt: timestamp.nullable(),
    completedAt: timestamp.nullable(),
    note: z.string().nullable(),
    extendedDueOn: day.nullable(),
  })
  .meta({ id: 'WorkAccidentStep' });

export const updateWorkAccidentStepRequestSchema = z.object({
  victimId: z.uuid().optional(),
  completed: z.boolean().optional(),
  note: text(4000).nullable().optional(),
  extendedDueOn: day.nullable().optional(),
});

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
  documentRevisionIds: z.array(z.uuid()),
});
export const createWorkAccidentSendingRequestSchema = sendingFacts
  .partial({
    victimId: true,
    registrationNumber: true,
    answer: true,
    answerNote: true,
    evidenceFileIds: true,
    documentRevisionIds: true,
  })
  .extend({
    evidenceFileIds: sendingFacts.shape.evidenceFileIds.max(250).optional(),
    documentRevisionIds: sendingFacts.shape.documentRevisionIds.max(250).optional(),
  });
export const updateWorkAccidentSendingRequestSchema = sendingFacts
  .pick({ registrationNumber: true, answer: true, answerNote: true })
  .partial()
  .strict()
  .refine((fields) => Object.keys(fields).length > 0, 'At least one field is required.');
export const workAccidentSendingSchema = sendingFacts
  .extend({
    id: z.uuid(),
    createdAt: timestamp,
  })
  .meta({ id: 'WorkAccidentSending' });

export const maxWorkAccidentEvidenceBytes = maxClientFileBytes;
// The minor accident report always enters the numbered dossier, which can only print these.
export const workAccidentMinorReportFileTypes: readonly ClientFileType[] = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
export const workAccidentDossierEvidenceSectionSchema = z.enum([
  'c',
  'd',
  'g',
  'h',
  'i',
  'j',
  'k',
  'l',
  'm',
  'n',
  'o',
  'p',
  'q',
  'r',
]);
export type WorkAccidentDossierEvidenceSection = z.infer<
  typeof workAccidentDossierEvidenceSectionSchema
>;
export const workAccidentEvidencePurposeSchema = z.enum([
  'inspector_document',
  'itm_report',
  'minor_report',
  'medical_certificate',
]);
export type WorkAccidentEvidencePurpose = z.infer<typeof workAccidentEvidencePurposeSchema>;

export const uploadWorkAccidentEvidenceQuerySchema = z.object({
  fileName: text(255),
  explanation: text(4000),
  dossierSection: workAccidentDossierEvidenceSectionSchema.optional(),
  purpose: workAccidentEvidencePurposeSchema.optional(),
  reportNumber: text(150).optional(),
  reportReceivedOn: day.optional(),
});
export const workAccidentEvidenceSchema = z
  .object({
    id: z.uuid(),
    replacesId: z.uuid().nullable(),
    fileName: z.string(),
    explanation: z.string(),
    dossierSection: workAccidentDossierEvidenceSectionSchema.nullable(),
    purpose: workAccidentEvidencePurposeSchema.nullable(),
    reportNumber: z.string().nullable(),
    reportReceivedOn: day.nullable(),
    mimeType: z.string(),
    sizeBytes: z.int(),
    uploadedBy: z.uuid().nullable(),
    state: z.enum(['pending', 'ready', 'deleting']),
    lockedAt: timestamp.nullable(),
    createdAt: timestamp,
  })
  .meta({ id: 'WorkAccidentEvidence' });

export const closeWorkAccidentRequestSchema = z.object({
  ending: workAccidentEndingSchema.exclude(['none']),
  expectedUpdatedAt: timestamp,
});
export const reopenWorkAccidentQuerySchema = z.object({ expectedUpdatedAt: timestamp });

export const workAccidentCommissionRoleSchema = z.enum(['chair', 'member']);
export const workAccidentCommissionMemberInputSchema = z
  .object({
    role: workAccidentCommissionRoleSchema,
    person: z.discriminatedUnion('type', [
      z.object({ type: z.literal('organization_member'), userId: z.uuid() }),
      z.object({ type: z.literal('named'), name: text(300), jobTitle: text(300) }),
    ]),
  })
  .meta({ id: 'WorkAccidentCommissionMemberInput' });
export const workAccidentCommissionMemberSchema = workAccidentCommissionMemberInputSchema
  .extend({
    displayName: z.string().optional(),
    id: z.uuid(),
    sortOrder: z.int().nonnegative(),
  })
  .meta({ id: 'WorkAccidentCommissionMember' });
export const minimumWorkAccidentCommissionSize = 3;
export const replaceWorkAccidentCommissionRequestSchema = z.object({
  expectedUpdatedAt: timestamp,
  members: z.array(workAccidentCommissionMemberInputSchema).superRefine((members, ctx) => {
    if (members.filter(({ role }) => role === 'chair').length > 1) {
      ctx.addIssue({ code: 'custom', message: 'A commission can have at most one chair.' });
    }
    const users = members.flatMap(({ person }) =>
      person.type === 'organization_member' ? [person.userId.toLowerCase()] : []
    );
    if (new Set(users).size !== users.length) {
      ctx.addIssue({ code: 'custom', message: 'Each organization member can appear only once.' });
    }
  }),
});
export const workAccidentCommissionWarningSchema = z.enum(['commission_too_small']);

export const workAccidentStatementRoleSchema = z.enum([
  'victim',
  'witness',
  'other',
  'medical_declaration',
]);
export const workAccidentStatementStateSchema = z.enum([
  'requested',
  'signed',
  'in_dossier',
  'on_paper',
  'voided',
]);
export const workAccidentIdDocumentTypeSchema = z.enum(['ci', 'passport', 'residence_permit']);
export const workAccidentStatementDeclarantSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('employee'), employeeId: z.uuid(), displayName: z.string() }),
  z.object({ type: z.literal('outside'), displayName: text(300), employerName: text(300) }),
]);
export const workAccidentStatementSummarySchema = z
  .object({
    id: z.uuid(),
    declarant: workAccidentStatementDeclarantSchema,
    victimId: z.uuid().nullable(),
    role: workAccidentStatementRoleSchema,
    state: workAccidentStatementStateSchema,
    requestedAt: timestamp,
    signedAt: timestamp.nullable(),
    filedAt: timestamp.nullable(),
    voidedAt: timestamp.nullable(),
  })
  .meta({ id: 'WorkAccidentStatementSummary' });
export const workAccidentStatementsBucket = 'work-accident-statements';

export const workAccidentDocumentTypeKeys = [
  'accident_communication',
  'accident_commission_appointment',
  'accident_scene_note',
  'accident_scene_changes',
  'accident_statement',
  'accident_statement_copy',
  'accident_investigation_report',
  'accident_dossier_index',
  'accident_cover_letter',
  'accident_dossier',
  'work_accident_fiam',
  'work_accident_fiam_annex',
] as const;
export const workAccidentDocumentTypeKeySchema = z.enum(workAccidentDocumentTypeKeys);

const caseSummary = caseFacts
  .pick({ kind: true, occurredAt: true, description: true })
  .extend({
    id: z.uuid(),
    suggestedRoute: workAccidentRouteSchema,
    route: workAccidentRouteSchema,
    routeOverride: caseFacts.shape.routeOverride,
    ending: workAccidentEndingSchema,
    deletingAt: timestamp.nullable(),
    nextStep: z.union([workAccidentStepSchema, z.null()]),
    nearestDeadline: z.union([workAccidentStepSchema, z.null()]),
    victims: z.array(
      workAccidentVictimSchema.pick({ id: true, displayName: true, consequence: true })
    ),
  })
  .meta({ id: 'WorkAccidentCaseSummary' });
export const workAccidentCaseSchema = caseSummary
  .extend(caseFacts.shape)
  .extend({
    place: casePlace,
    clientId: z.uuid(),
    start: workAccidentStartSchema,
    closedAt: timestamp.nullable(),
    availableEndings: z.array(closeWorkAccidentRequestSchema.shape.ending),
    registerState: z.enum(['pending', 'ready', 'included', 'outdated']).optional(),
    triggers,
    victims: z.array(workAccidentVictimSchema),
    steps: z.array(workAccidentStepSchema),
    sendings: z.array(workAccidentSendingSchema),
    files: z.array(workAccidentEvidenceSchema),
    commission: z.array(workAccidentCommissionMemberSchema),
    commissionWarnings: z.array(workAccidentCommissionWarningSchema),
    statements: z.array(workAccidentStatementSummarySchema),
    createdBy: z.uuid().nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .meta({ id: 'WorkAccidentCase' });
export const workAccidentCaseResponseSchema = z.object({ case: workAccidentCaseSchema });
export const workAccidentListResponseSchema = z.object({ items: z.array(caseSummary) });
export const workAccidentSendingResponseSchema = z.object({ sending: workAccidentSendingSchema });
export const workAccidentEvidenceResponseSchema = z.object({ file: workAccidentEvidenceSchema });
export const workAccidentEvidenceLinkResponseSchema = z.object({
  url: z.url(),
  expiresInSeconds: z.int(),
});
// Null while the client has no open case.
export const workAccidentOverviewSchema = z
  .object({
    openCount: z.int().positive(),
    nearest: z
      .object({
        step: workAccidentStepKeySchema,
        dueOn: day,
        dueAt: timestamp.nullable(),
        overdue: z.boolean(),
      })
      .nullable(),
  })
  .nullable();

export type CreateWorkAccidentRequest = z.infer<typeof createWorkAccidentRequestSchema>;
export type UpdateWorkAccidentRequest = z.infer<typeof updateWorkAccidentRequestSchema>;
export type UpdateWorkAccidentStepRequest = z.infer<typeof updateWorkAccidentStepRequestSchema>;
export type CreateWorkAccidentSendingRequest = z.infer<
  typeof createWorkAccidentSendingRequestSchema
>;
export type CloseWorkAccidentRequest = z.infer<typeof closeWorkAccidentRequestSchema>;
export type WorkAccidentVictimInput = z.infer<typeof workAccidentVictimInputSchema>;
export type WorkAccidentVictim = z.infer<typeof workAccidentVictimSchema>;
export type WorkAccidentStep = z.infer<typeof workAccidentStepSchema>;
export type WorkAccidentSending = z.infer<typeof workAccidentSendingSchema>;
export type WorkAccidentEvidence = z.infer<typeof workAccidentEvidenceSchema>;
export type WorkAccidentCommissionMember = z.infer<typeof workAccidentCommissionMemberSchema>;
export type ReplaceWorkAccidentCommissionRequest = z.infer<
  typeof replaceWorkAccidentCommissionRequestSchema
>;
export type WorkAccidentIdDocumentType = z.infer<typeof workAccidentIdDocumentTypeSchema>;
export type WorkAccidentStatementSummary = z.infer<typeof workAccidentStatementSummarySchema>;
export type WorkAccidentDocumentTypeKey = z.infer<typeof workAccidentDocumentTypeKeySchema>;
export type WorkAccidentCase = z.infer<typeof workAccidentCaseSchema>;
export type WorkAccidentCaseSummary = z.infer<typeof caseSummary>;
export type WorkAccidentPlace = z.infer<typeof casePlace>;
export type WorkAccidentOverview = z.infer<typeof workAccidentOverviewSchema>;
export type WorkAccidentListResponse = z.infer<typeof workAccidentListResponseSchema>;
export type WorkAccidentCaseResponse = z.infer<typeof workAccidentCaseResponseSchema>;
export type WorkAccidentSendingResponse = z.infer<typeof workAccidentSendingResponseSchema>;
export type WorkAccidentEvidenceResponse = z.infer<typeof workAccidentEvidenceResponseSchema>;

export const workAccidentErrorReasons = {
  revisionUnavailable: 'work_accident_revision_unavailable',
  dossierTooLarge: 'dossier_too_large',
  dossierCommissionTooLarge: 'dossier_commission_too_large',
  dossierStale: 'dossier_stale',
  dossierInvalidPdf: 'dossier_invalid_pdf',
  dossierInvalidImage: 'dossier_invalid_image',
  dossierUnsupportedEvidence: 'dossier_unsupported_evidence',
  dossierStatementIncomplete: 'dossier_statement_incomplete',
  dossierIndexUnstable: 'dossier_index_unstable',
  dossierEmpty: 'dossier_empty',
  changed: 'work_accident_changed',
  communicated: 'work_accident_communicated',
  closed: 'work_accident_closed',
  endingUnavailable: 'work_accident_ending_unavailable',
  evidenceLocked: 'work_accident_evidence_locked',
  evidenceUnavailable: 'work_accident_evidence_unavailable',
  invalidStep: 'work_accident_invalid_step',
  minorStatementsInUse: 'work_accident_minor_statements_in_use',
  victimInUse: 'work_accident_victim_in_use',
} as const;
