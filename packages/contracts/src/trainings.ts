import { z } from 'zod';

import {
  listQuerySchema,
  listSearchSchema,
  pageSchema,
  repeatedQueryValue,
  sortOrderSchema,
} from './list';
import {
  inMinutesRange,
  minutesRange,
  type TrainingDomain,
  trainingDomainLabels,
  trainingDomains,
} from './training-constants';

export { inMinutesRange, minutesRange, type TrainingDomain, trainingDomainLabels, trainingDomains };

export const trainingDomainSchema = z.enum(trainingDomains);

export const trainingPhases = [
  'introductory_general',
  'workplace',
  'periodic',
  'supplementary',
] as const;
export const trainingPhaseSchema = z.enum(trainingPhases);
export type TrainingPhase = z.infer<typeof trainingPhaseSchema>;

export const trainingPhaseLabels: Record<TrainingPhase, string> = {
  introductory_general: 'Introductiv-generală',
  workplace: 'La locul de muncă',
  periodic: 'Periodică',
  supplementary: 'Periodică suplimentară',
};

export const supplementaryTrainingReasons = [
  'absence_over_thirty_days',
  'rules_changed',
  'after_accident',
  'special_works',
  'new_equipment',
  'changed_procedure',
  'new_technology',
  'after_emergency',
] as const;
export const supplementaryTrainingReasonSchema = z.enum(supplementaryTrainingReasons);
export type SupplementaryTrainingReason = z.infer<typeof supplementaryTrainingReasonSchema>;

/**
 * SSM: the cases of H.G. 1425/2006 art. 98. SU: those of OMAI 712/2005 art. 17^1, and the changed
 * instructions, which the order does not ask for (ADR 042).
 */
export const supplementaryTrainingReasonsOf = {
  ssm: [
    'absence_over_thirty_days',
    'rules_changed',
    'after_accident',
    'special_works',
    'new_equipment',
    'changed_procedure',
    'new_technology',
  ],
  su: [
    'absence_over_thirty_days',
    'changed_procedure',
    'new_technology',
    'after_emergency',
    'rules_changed',
  ],
} as const satisfies Record<TrainingDomain, readonly SupplementaryTrainingReason[]>;

export const isSupplementaryTrainingReasonOf = (domain: TrainingDomain, reason: unknown) =>
  (supplementaryTrainingReasonsOf[domain] as readonly unknown[]).includes(reason);

const repeatedFireTrainingReasons: readonly SupplementaryTrainingReason[] = [
  'absence_over_thirty_days',
  'changed_procedure',
  'new_technology',
  'after_emergency',
];

/** OMAI 712/2005 art. 17^1 repeats the workplace training, to which art. 18 gives eight hours. */
export const repeatsFireWorkplaceTraining = (
  reason: SupplementaryTrainingReason | null | undefined
) => reason != null && repeatedFireTrainingReasons.includes(reason);

const supplementaryTrainingReasonLabels: Record<SupplementaryTrainingReason, string> = {
  absence_over_thirty_days: 'Absență de peste 30 de zile lucrătoare',
  rules_changed:
    'Modificarea prevederilor de securitate și sănătate în muncă sau a instrucțiunilor proprii',
  after_accident: 'Reluarea activității după un accident de muncă',
  special_works: 'Executarea unor lucrări speciale',
  new_equipment: 'Introducerea unui echipament de muncă sau modificarea celui existent',
  changed_procedure: 'Modificarea tehnologiilor existente sau a procedurilor de lucru',
  new_technology: 'Introducerea unei noi tehnologii sau proceduri de lucru',
  after_emergency: 'Reluarea activității după un incendiu, o explozie sau altă situație de urgență',
};

// Art. 17^1 counts calendar days where art. 98 counts working days.
const fireSafetyReasonLabels: Partial<Record<SupplementaryTrainingReason, string>> = {
  absence_over_thirty_days: 'Absență de peste 30 de zile calendaristice',
  changed_procedure: 'Modificarea procesului tehnologic',
  new_technology: 'Introducerea unor noi tehnologii',
  rules_changed:
    'Modificarea regulilor sau a instrucțiunilor proprii de apărare împotriva incendiilor',
};

export const supplementaryTrainingReasonLabel = (
  domain: TrainingDomain,
  reason: SupplementaryTrainingReason
) =>
  (domain === 'su' ? fireSafetyReasonLabels[reason] : undefined) ??
  supplementaryTrainingReasonLabels[reason];

// A training typed from a sheet filled by hand, its signatures on the paper (ADR 021).
export const trainingSources = ['app', 'paper'] as const;
export const trainingSourceSchema = z.enum(trainingSources);
export type TrainingSource = z.infer<typeof trainingSourceSchema>;

export const trainingSourceLabels: Record<TrainingSource, string> = {
  app: 'În aplicație',
  paper: 'Pe hârtie',
};

export const trainingStates = ['untrained', 'current', 'due', 'overdue'] as const;
export const trainingStateSchema = z.enum(trainingStates);
export type TrainingState = z.infer<typeof trainingStateSchema>;

export const trainingStateLabels: Record<TrainingState, string> = {
  untrained: 'Neinstruit',
  current: 'La zi',
  due: 'Scadentă',
  overdue: 'Depășită',
};

export const trainingStateFilters = ['current', 'due', 'overdue', 'untrained'] as const;
export const trainingStateFilterSchema = z.enum(trainingStateFilters);
export type TrainingStateFilter = z.infer<typeof trainingStateFilterSchema>;

// One client's workers can also be filtered to those "de instruit": untrained or overdue in
// either domain, whom the clients list counts together.
export const employeeTrainingStateFilters = [...trainingStateFilters, 'attention'] as const;
export const employeeTrainingStateFilterSchema = z.enum(employeeTrainingStateFilters);
export type EmployeeTrainingStateFilter = z.infer<typeof employeeTrainingStateFilterSchema>;

export const trainingIntervalSources = ['position', 'client'] as const;
export const trainingIntervalSourceSchema = z.enum(trainingIntervalSources);
export type TrainingIntervalSource = z.infer<typeof trainingIntervalSourceSchema>;

/** One domain's standing, computed from the records and never stored (ADR 021). */
export const trainingStatusSchema = z.object({
  // Null for a leaver.
  state: trainingStateSchema.nullable(),
  // Null while the interval is undecided or the category is not trained, and before a hiring
  // training is recorded.
  dueOn: z.iso.date().nullable(),
  lastPeriodicOn: z.iso.date().nullable(),
  // Null while undecided.
  intervalMonths: z.int().min(1).nullable(),
  // A position overrides the client's programme for SSM only; never for SU (#371).
  intervalSource: trainingIntervalSourceSchema.nullable(),
});

export type TrainingStatus = z.infer<typeof trainingStatusSchema>;

export const employeeTrainingSchema = z.object({
  ssm: trainingStatusSchema,
  su: trainingStatusSchema,
});

export type EmployeeTraining = z.infer<typeof employeeTrainingSchema>;

const personText = z.string().trim().min(1).max(160);

export const trainingPersonRequestSchema = z.object({ name: personText, jobTitle: personText });

// A paper sheet may not write the trainer's name or function (ADR 042).
export const trainingTrainerRequestSchema = z.object({
  name: personText.nullish(),
  jobTitle: personText.nullish(),
});

export const trainingAdmissionRequestSchema = z.object({
  admittedOn: z.iso.date(),
  name: personText,
  jobTitle: personText,
});

/**
 * `admission`, "admis la lucru", is the same for every attendee and belongs to a workplace
 * training only. A training from paper holds what its sheet gives, so its duration, material and
 * trainer may be left out; one held in the app names them all (ADR 042).
 */
export const trainingRequestSchema = z
  .object({
    domain: trainingDomainSchema,
    phase: trainingPhaseSchema,
    heldOn: z.iso.date(),
    durationMinutes: z.int().min(minutesRange.min).max(minutesRange.max).nullish(),
    material: z.string().trim().min(1).max(4000).nullish(),
    trainer: trainingTrainerRequestSchema,
    verifier: trainingPersonRequestSchema.nullish(),
    supplementaryReason: supplementaryTrainingReasonSchema.nullish(),
    source: trainingSourceSchema.default('app'),
    themesRevisionId: z.uuid().nullish(),
    notes: z.string().trim().min(1).max(2000).nullish(),
    // Any status: a record typed from paper may belong to someone who has left.
    employeeIds: z.array(z.uuid()).min(1).max(500),
    admission: trainingAdmissionRequestSchema.nullish(),
    // The accounts asked to sign each slot electronically (ADR 023); a slot left out or null is
    // signed on paper. The trainee's signer is the employee's own participant, found by the API.
    // Without the field nothing is requested.
    signers: z
      .object({
        trainer: z.uuid().nullish(),
        verifier: z.uuid().nullish(),
        admitter: z.uuid().nullish(),
      })
      .nullish(),
  })
  .superRefine((body, ctx) => {
    if (body.source === 'app') {
      const required: [string[], unknown][] = [
        [['durationMinutes'], body.durationMinutes],
        [['material'], body.material],
        [['trainer', 'name'], body.trainer.name],
        [['trainer', 'jobTitle'], body.trainer.jobTitle],
      ];
      for (const [path, value] of required) {
        if (value === null || value === undefined) {
          ctx.addIssue({
            code: 'custom',
            path,
            message: 'A training held in the app names its duration, material and trainer.',
          });
        }
      }
    }
    if (body.phase === 'supplementary' && !body.supplementaryReason) {
      ctx.addIssue({
        code: 'custom',
        path: ['supplementaryReason'],
        message: 'A supplementary training needs its reason.',
      });
    }
    if (
      body.phase === 'supplementary' &&
      body.supplementaryReason &&
      !isSupplementaryTrainingReasonOf(body.domain, body.supplementaryReason)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['supplementaryReason'],
        message: 'This reason belongs to the other domain.',
      });
    }
    if (body.phase !== 'supplementary' && body.supplementaryReason) {
      ctx.addIssue({
        code: 'custom',
        path: ['supplementaryReason'],
        message: 'Only a supplementary training has a reason.',
      });
    }
    if (body.phase !== 'workplace' && body.admission) {
      ctx.addIssue({
        code: 'custom',
        path: ['admission'],
        message: 'Only a workplace training admits to work.',
      });
    }
    if (body.signers?.verifier && !body.verifier) {
      ctx.addIssue({
        code: 'custom',
        path: ['signers', 'verifier'],
        message: 'Only a training with a verifier has a verifier to sign.',
      });
    }
    if (body.signers?.admitter && !body.admission) {
      ctx.addIssue({
        code: 'custom',
        path: ['signers', 'admitter'],
        message: 'Only a training that admits to work has an admitter to sign.',
      });
    }
    if (new Set(body.employeeIds).size !== body.employeeIds.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['employeeIds'],
        message: 'Each employee attends once.',
      });
    }
  });

export type TrainingRequest = z.infer<typeof trainingRequestSchema>;

const personSchema = z.object({ name: z.string(), jobTitle: z.string() });

// Null where a training from paper has a sheet that does not write it; never on one held in the
// app (ADR 042).
export const trainingTrainerSchema = z.object({
  name: z.string().nullable(),
  jobTitle: z.string().nullable(),
});

export type TrainingTrainer = z.infer<typeof trainingTrainerSchema>;

export const trainingSchema = z.object({
  id: z.uuid(),
  clientId: z.uuid(),
  domain: trainingDomainSchema,
  phase: trainingPhaseSchema,
  heldOn: z.iso.date(),
  durationMinutes: z.int().nullable(),
  material: z.string().nullable(),
  trainer: trainingTrainerSchema,
  verifier: personSchema.nullable(),
  supplementaryReason: supplementaryTrainingReasonSchema.nullable(),
  source: trainingSourceSchema,
  themesRevisionId: z.uuid().nullable(),
  notes: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export type Training = z.infer<typeof trainingSchema>;

// The training's signing state (ADR 023), over all its records: `signed` while any carries a live
// electronic signature, which freezes the training; `hasSignatures` once any carries a signature
// row, voided and paper ones included, or sits on a stored sheet, which keeps it from deletion;
// `printed` when a training from paper is printed as text on a live row of a certified sheet,
// which freezes it too.
const trainingSigningSchema = {
  signed: z.boolean(),
  hasSignatures: z.boolean(),
  printed: z.boolean(),
};

// A training transcribed from paper is `paper`: the sheet is its signed original (ADR 042). One
// held in the app is `pending` while any slot lacks a live signature, requested, voided or never
// addressed; else `electronic` once any is electronic, which freezes it; else `paper`, every slot
// marked signed by hand (ADR 023). The same three name one slot or one attendee's signature.
export const trainingSignatureStates = ['pending', 'electronic', 'paper'] as const;
export const trainingSignatureStateSchema = z.enum(trainingSignatureStates);
export type TrainingSignatureState = z.infer<typeof trainingSignatureStateSchema>;

export const trainingListItemSchema = trainingSchema.extend({
  attendeeCount: z.int().min(0),
  signatureState: trainingSignatureStateSchema,
  // The attendees still to sign, each counted, and the trainer, verifier and admitter slots still
  // to sign on any record, each counted once.
  pendingTraineeSignatures: z.int().min(0),
  pendingSignerSignatures: z.int().min(0),
  ...trainingSigningSchema,
});

export type TrainingListItem = z.infer<typeof trainingListItemSchema>;

export const trainingAdmissionSchema = z.object({
  admittedOn: z.iso.date(),
  name: z.string(),
  jobTitle: z.string(),
});

export type TrainingAdmission = z.infer<typeof trainingAdmissionSchema>;

export const trainingRecordSchema = z.object({
  id: z.uuid(),
  employee: z.object({ id: z.uuid(), lastName: z.string(), firstName: z.string() }),
  // The position's name when the record was made.
  occupation: z.string(),
  admission: trainingAdmissionSchema.nullable(),
  signature: trainingSignatureStateSchema,
});

export type TrainingRecord = z.infer<typeof trainingRecordSchema>;

export const trainingDetailSchema = trainingSchema.extend({
  records: z.array(trainingRecordSchema),
  ...trainingSigningSchema,
  // The account each slot is addressed to by a live request, pending or signed, on any record;
  // null when none is, a slot on paper among them. The form starts its signer pickers from these.
  signers: z.object({
    trainer: z.uuid().nullable(),
    verifier: z.uuid().nullable(),
    admitter: z.uuid().nullable(),
  }),
  // Each slot over every record: null where the training has no such slot.
  slotSignatures: z.object({
    trainer: trainingSignatureStateSchema,
    verifier: trainingSignatureStateSchema.nullable(),
    admitter: trainingSignatureStateSchema.nullable(),
  }),
});

export type TrainingDetail = z.infer<typeof trainingDetailSchema>;

export const trainingResponseSchema = z.object({ training: trainingDetailSchema });

export type TrainingResponse = z.infer<typeof trainingResponseSchema>;

export const trainingSortKeys = ['heldOn', 'duration', 'trainer', 'attendees'] as const;
export type TrainingSortKey = (typeof trainingSortKeys)[number];

export const trainingListFiltersSchema = z.object({
  phase: repeatedQueryValue(trainingPhaseSchema).optional(),
  signatures: repeatedQueryValue(trainingSignatureStateSchema).optional(),
  mode: repeatedQueryValue(trainingSourceSchema).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

export type TrainingListFilters = z.infer<typeof trainingListFiltersSchema>;

export const listTrainingsQuerySchema = listQuerySchema(trainingSortKeys, 'heldOn')
  .extend({
    order: sortOrderSchema.default('desc'),
    domain: repeatedQueryValue(trainingDomainSchema).optional(),
    // Matches attendees' names only, never a CNP.
    q: listSearchSchema.optional(),
    // Without `page`, the page that holds this training, when the filters keep it.
    open: z.uuid().optional(),
  })
  .extend(trainingListFiltersSchema.shape);

export type ListTrainingsQuery = z.infer<typeof listTrainingsQuerySchema>;

export const trainingListResponseSchema = pageSchema(trainingListItemSchema).extend({
  // The count in the domains asked for, with no search and no filter.
  unfilteredTotal: z.int().min(0),
});

export type TrainingListResponse = z.infer<typeof trainingListResponseSchema>;

export const employeeTrainingRecordSchema = z.object({
  id: z.uuid(),
  occupation: z.string(),
  admission: trainingAdmissionSchema.nullable(),
  training: trainingSchema,
  attendeeCount: z.int().min(1),
  signature: trainingSignatureStateSchema,
  // The training's, over every attendee's record, not this record's alone.
  ...trainingSigningSchema,
});

export type EmployeeTrainingRecord = z.infer<typeof employeeTrainingRecordSchema>;

export const listEmployeeTrainingRecordsQuerySchema = z.object({
  domain: trainingDomainSchema.optional(),
});

export type ListEmployeeTrainingRecordsQuery = z.infer<
  typeof listEmployeeTrainingRecordsQuerySchema
>;

export const employeeTrainingRecordListResponseSchema = z.object({
  items: z.array(employeeTrainingRecordSchema),
});

export type EmployeeTrainingRecordListResponse = z.infer<
  typeof employeeTrainingRecordListResponseSchema
>;

export const trainingProposalRequestSchema = z.object({
  domain: trainingDomainSchema,
  phase: trainingPhaseSchema,
  heldOn: z.iso.date(),
  supplementaryReason: supplementaryTrainingReasonSchema.optional(),
  // The position whose session, modules and trainer are proposed; the attendees may hold others.
  jobPositionId: z.uuid().optional(),
  // The attendees so far: nobody is proposed as their own trainer.
  employeeIds: z.array(z.uuid()).max(500).optional(),
});

export type TrainingProposalRequest = z.infer<typeof trainingProposalRequestSchema>;

// A professional title or a role the organization has not filled in is null.
const proposedPersonSchema = z.object({ name: z.string(), jobTitle: z.string().nullable() });

export type ProposedTrainingPerson = z.infer<typeof proposedPersonSchema>;

/**
 * What the plan proposes for a training held (ADR 021), every value one the specialist may
 * change. Null where nothing can be proposed: a material without generated themes, a person the
 * app does not hold.
 */
export const trainingProposalSchema = z.object({
  durationMinutes: z.int().nullable(),
  material: z.string().nullable(),
  trainer: proposedPersonSchema.nullable(),
  verifier: proposedPersonSchema.nullable(),
  admittedBy: proposedPersonSchema.nullable(),
  // The themes revision the material was read from, which the training then records.
  themesRevisionId: z.uuid().nullable(),
});

export type TrainingProposal = z.infer<typeof trainingProposalSchema>;
