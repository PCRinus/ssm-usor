import { z } from 'zod';

import { clientTrainingSchema, documentationStates, serviceContractStates } from './clients';
import type { JobPositionDecision, MissingDocumentData, RiskEvaluationGap } from './documents';
import type { RiskEvaluationKind } from './risk-evaluations';
import { workAccidentOverviewSchema } from './work-accidents';

/**
 * Where each piece of missing document data is filled in. The client's details are split in two:
 * the company and its people, and its workplaces.
 */
export const missingDataPlaces = [
  'organization',
  'profile',
  'company',
  'workplaces',
  'fireSafetyMeans',
  'training',
  'jobPositions',
  'riskEvaluations',
  'documents',
  'fireSafetyDocuments',
] as const;

export type MissingDataPlace = (typeof missingDataPlaces)[number];

// The app's documentMissingData says the same per code, with its words; a test in the app keeps
// the two in step.
export const missingDocumentDataPlaces: Record<MissingDocumentData, MissingDataPlace> = {
  'provider.legalName': 'organization',
  'provider.representativeName': 'organization',
  'provider.representativeRole': 'organization',
  'provider.fireSafetyTechnician': 'organization',
  'provider.fireSafetyTechnicianCertificate': 'organization',
  'specialist.name': 'profile',
  'specialist.professionalTitle': 'profile',
  'client.representativeName': 'company',
  'client.representativeRole': 'company',
  'client.trainingSchedule': 'training',
  'responsible.workplace_manager': 'training',
  'responsible.first_aid': 'training',
  'responsible.risk_evaluation_team': 'training',
  'responsible.imminent_danger': 'training',
  'responsible.workers_representative': 'training',
  'responsible.workers_representatives_count': 'training',
  'responsible.workers_representative_is_legal_representative': 'training',
  'responsible.fire_safety_coordinator': 'training',
  'responsible.fire_intervention_leader': 'training',
  'positions.any': 'jobPositions',
  'positions.equipment': 'jobPositions',
  'positions.instructions': 'jobPositions',
  'positions.risk_evaluation': 'riskEvaluations',
  'risk_evaluations.sensitive_groups': 'riskEvaluations',
  'risk_evaluations.measures': 'riskEvaluations',
  'risk_evaluations.plan': 'riskEvaluations',
  'risk_zones.decided': 'riskEvaluations',
  'risk_zones.measures': 'riskEvaluations',
  'risk_factor_sheets.positions': 'jobPositions',
  'risk_factor_sheets.workplaces': 'workplaces',
  'client.address': 'company',
  'client.phone': 'company',
  'documents.own_instructions': 'documents',
  'fire.trainingSchedule': 'training',
  'fire.smokingPolicy': 'training',
  'fire.waste': 'training',
  'fire.workplaces': 'workplaces',
  'fire.equipment': 'fireSafetyMeans',
  'fire.substances': 'fireSafetyMeans',
  'fire.instructions': 'jobPositions',
  'documents.fire_own_instructions': 'fireSafetyDocuments',
};

const decisionCodes: Record<JobPositionDecision, MissingDocumentData> = {
  equipment: 'positions.equipment',
  instructions: 'positions.instructions',
  fire_instructions: 'fire.instructions',
};

const gapCode = (kind: RiskEvaluationKind, gap: RiskEvaluationGap): MissingDocumentData =>
  gap === 'measures'
    ? 'risk_evaluations.measures'
    : gap === 'plan'
      ? 'risk_evaluations.plan'
      : kind === 'sensitive_groups'
        ? 'risk_evaluations.sensitive_groups'
        : 'positions.risk_evaluation';

type ReadinessRows = {
  missing: readonly MissingDocumentData[];
  undecidedJobPositions: readonly { id: string; undecided: readonly JobPositionDecision[] }[];
  incompleteRiskEvaluations: readonly {
    evaluationId: string | null;
    kind: RiskEvaluationKind;
    jobPositionId: string | null;
    missing: readonly RiskEvaluationGap[];
  }[];
  unansweredRiskSheets?: { positions: readonly { id: string }[] };
  waitingDocuments?: readonly {
    typeKey: string;
    missing: readonly MissingDocumentData[];
  }[];
};

/**
 * The rows the missing-data list shows for one readiness answer, each with the key the app gives
 * it: a code the readiness names positions or evaluations for becomes one row per position and
 * decision, per evaluation and gap, or per position whose risk-factor sheet has questions.
 */
export function missingDataRows({
  missing,
  undecidedJobPositions,
  incompleteRiskEvaluations,
  unansweredRiskSheets,
}: ReadinessRows): { key: string; place: MissingDataPlace }[] {
  const sheetPositions = missing.includes('risk_factor_sheets.positions')
    ? (unansweredRiskSheets?.positions ?? [])
    : [];
  const listed = new Set<MissingDocumentData>([
    ...(sheetPositions.length > 0 ? (['risk_factor_sheets.positions'] as const) : []),
    ...undecidedJobPositions.flatMap((position) =>
      position.undecided.map((decision) => decisionCodes[decision])
    ),
    ...incompleteRiskEvaluations.flatMap((evaluation) =>
      evaluation.missing.map((gap) => gapCode(evaluation.kind, gap))
    ),
  ]);
  return [
    ...missing
      .filter((code) => !listed.has(code))
      .map((code) => ({ key: code, place: missingDocumentDataPlaces[code] })),
    ...undecidedJobPositions.flatMap((position) =>
      position.undecided
        .filter((decision) => missing.includes(decisionCodes[decision]))
        .map((decision) => ({ key: `${position.id}:${decision}`, place: 'jobPositions' as const }))
    ),
    ...sheetPositions.map(({ id }) => ({
      key: `${id}:risk_factor_sheet`,
      place: 'jobPositions' as const,
    })),
    ...incompleteRiskEvaluations.flatMap((evaluation) =>
      evaluation.missing
        .filter((gap) => missing.includes(gapCode(evaluation.kind, gap)))
        .map((gap) => ({
          key: `${evaluation.evaluationId ?? evaluation.jobPositionId ?? evaluation.kind}:${gap}`,
          place: 'riskEvaluations' as const,
        }))
    ),
  ];
}

/**
 * The rows of documents that wait on data of their own (9.2 and 14) and are not generated yet,
 * excluding any row already counted as a blocker of the set.
 */
export function waitingDataRows(
  readiness: ReadinessRows,
  generatedTypeKeys: ReadonlySet<string> = new Set()
): { key: string; place: MissingDataPlace }[] {
  const blockingKeys = new Set(missingDataRows(readiness).map((row) => row.key));
  const rows = new Map<string, MissingDataPlace>();
  for (const doc of readiness.waitingDocuments ?? []) {
    if (generatedTypeKeys.has(doc.typeKey)) continue;
    for (const row of missingDataRows({ ...readiness, missing: doc.missing })) {
      if (!blockingKeys.has(row.key) && !rows.has(row.key)) {
        rows.set(row.key, row.place);
      }
    }
  }
  return [...rows.entries()].map(([key, place]) => ({ key, place }));
}

const countSchema = z.int().min(0);

const overviewDocumentationSchema = z.object({
  state: z.enum(documentationStates),
  issuedCount: countSchema,
  totalCount: countSchema,
  // The blocking rows of the set's missing-data list.
  missingDataCount: countSchema,
  // The rows of applicable waiting documents (9.2 and 14) that are not generated yet.
  waitingDataCount: countSchema,
  // The documents of the set made from an older template or older instructions.
  behindCount: countSchema,
});

export const clientOverviewSchema = z.object({
  currentEmployeeCount: countSchema,
  // As the list of clients counts it.
  training: clientTrainingSchema,
  lastTrainingHeldOn: z.iso.date().nullable(),
  workAccidents: workAccidentOverviewSchema,
  // Every slot still to sign, as the client's Portal tab lists them.
  pendingSignatureCount: countSchema,
  documentation: z.object({
    occupationalSafety: overviewDocumentationSchema,
    fireSafety: overviewDocumentationSchema,
  }),
  // The rows of both sets' missing-data lists by where they are filled in, a row both sets ask
  // for counted once.
  missingData: z.record(z.enum(missingDataPlaces), countSchema),
  // Extinguishing equipment and installations of the workplaces with activity.
  fireChecks: z.object({
    overdue: z
      .object({
        equipmentCount: countSchema,
        installationCount: countSchema,
        // The earliest passed check date, and the workplace it is at.
        since: z.iso.date(),
        workplaceName: z.string(),
      })
      .nullable(),
    // The nearest check date from today on.
    nextOn: z.iso.date().nullable(),
  }),
  riskZoneSuggestionCount: countSchema,
  // Files about the client itself, not one of its employees, that the caller may see.
  fileCount: countSchema,
  // Null for a member who is not an owner, from whom the contract is hidden.
  contract: z
    .object({ state: z.enum(serviceContractStates), endingWithin60Days: z.boolean() })
    .nullable(),
  // The newest of the client's imports waiting for someone: one ready for review until
  // `expiresAt`, or one confirmed with library parts still open until then.
  import: z
    .object({
      id: z.uuid(),
      status: z.enum(['ready', 'confirmed']),
      openPartCount: countSchema,
      expiresAt: z.iso.datetime({ offset: true }),
    })
    .nullable(),
});

export type ClientOverview = z.infer<typeof clientOverviewSchema>;

export const clientOverviewResponseSchema = z.object({ overview: clientOverviewSchema });

export type ClientOverviewResponse = z.infer<typeof clientOverviewResponseSchema>;
