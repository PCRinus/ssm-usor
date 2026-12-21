import { z } from 'zod';

import type { ResponsiblePersonRole } from './document-data';
import { fireSubstanceEssentials } from './fire-safety';
import { riskEvaluationKindSchema } from './risk-evaluations';

/**
 * The built-in documents of the occupational safety set, in the order of the provider's pack.
 * Mirrors the manifest of `packages/document-engine/templates`. Documents 9.2 (ADR 045), 13
 * (ADR 046) and 15 (ADR 023) are ours, not the provider's.
 */
export const documentTypeKeys = [
  'cover_decisions',
  'decision_training',
  'decision_risk_evaluation_team',
  'decision_first_aid',
  'decision_imminent_danger',
  'decision_workers_representative',
  'cover_general_training_material',
  'general_training_material',
  'cover_own_instructions',
  'own_instructions',
  'cover_training_themes',
  'training_themes',
  'cover_tests',
  'test_hiring',
  'protective_equipment_list',
  'cover_event_registers',
  'event_registers',
  'control_report',
  'risk_assessment',
  'risk_zones_record',
  'prevention_plan',
  'cover_employer_briefing',
  'employer_briefing',
  'control_regulation',
  'ssm_duties',
  'risk_factor_sheets',
  'signing_regulation_annex',
] as const;

export const documentTypeKeySchema = z.enum(documentTypeKeys);

export type DocumentTypeKey = z.infer<typeof documentTypeKeySchema>;

/**
 * The built-in documents of the fire-safety set, in the order of the provider's binder: the
 * decisions (section 1), the means and the posted sheets (section 5), the registers (section 6),
 * the documents for the inspectorate (section 7).
 */
export const fireSafetyDocumentTypeKeys = [
  'fire_cover_decisions',
  'fire_decision_organization',
  'fire_decision_training',
  'fire_decision_open_fire',
  'fire_decision_smoking',
  'fire_decision_technician',
  'fire_decision_instructions',
  'fire_decision_waste',
  'fire_decision_seasons',
  'fire_decision_control',
  'fire_cover_own_instructions',
  'fire_own_instructions',
  'fire_cover_training_themes',
  'fire_training_themes',
  'fire_training_schedule',
  'fire_cover_tests',
  'fire_test_hiring',
  'fire_test_annual',
  'fire_means_list',
  'fire_workplace_organization',
  'fire_substances_list',
  'fire_maintenance_schedules',
  'fire_cover_registers',
  'fire_registers',
  'fire_work_permit',
  'fire_installation_register',
  'fire_extinguisher_register',
  'fire_drills',
  'fire_control_report',
  'fire_outside_staff_training',
  'fire_site_sheet',
  'fire_annual_report',
] as const;

export const fireSafetyDocumentTypeKeySchema = z.enum(fireSafetyDocumentTypeKeys);

export type FireSafetyDocumentTypeKey = z.infer<typeof fireSafetyDocumentTypeKeySchema>;

export const builtInDocumentTypeKeySchema = z.enum([
  ...documentTypeKeys,
  ...fireSafetyDocumentTypeKeys,
]);

export type BuiltInDocumentTypeKey = z.infer<typeof builtInDocumentTypeKeySchema>;

export const documentSets = ['occupational_safety', 'fire_safety'] as const;

export const documentSetSchema = z.enum(documentSets);

export type DocumentSet = z.infer<typeof documentSetSchema>;

export const documentSetTypeKeys = {
  occupational_safety: documentTypeKeys,
  fire_safety: fireSafetyDocumentTypeKeys,
} as const satisfies Record<DocumentSet, readonly BuiltInDocumentTypeKey[]>;

/** Fire-safety type keys start with `fire_` (ADR 016), so a type no list names has a set too. */
export function documentSetOf(typeKey: string): DocumentSet {
  return typeKey.startsWith('fire_') ? 'fire_safety' : 'occupational_safety';
}

/** Left out, the set is the occupational safety one, which was the only one before ADR 016. */
export const documentSetQuerySchema = z.object({
  set: documentSetSchema.default('occupational_safety'),
});

/** The decisions, in the order they are numbered from the first decision number. */
export const decisionTypeKeys = [
  'decision_training',
  'decision_risk_evaluation_team',
  'decision_first_aid',
  'decision_imminent_danger',
  'decision_workers_representative',
] as const satisfies readonly DocumentTypeKey[];

/**
 * Each fire-safety decision's place in the binder (ADR 018). It prints the first decision number
 * plus its ordinal minus one, so a decision built later takes its place without renumbering the
 * others. The two required only from ten employees come last (ADR 020), so a smaller client's
 * decisions are 1 to 7 with no gap.
 */
export const fireDecisionOrdinals = {
  organization: 1,
  training: 2,
  openFire: 3,
  smoking: 4,
  technician: 5,
  instructions: 6,
  waste: 7,
  seasons: 8,
  control: 9,
} as const;

export type FireDecision = keyof typeof fireDecisionOrdinals;

export const fireDecisionTypeKeys = {
  organization: 'fire_decision_organization',
  training: 'fire_decision_training',
  openFire: 'fire_decision_open_fire',
  smoking: 'fire_decision_smoking',
  technician: 'fire_decision_technician',
  instructions: 'fire_decision_instructions',
  waste: 'fire_decision_waste',
  seasons: 'fire_decision_seasons',
  control: 'fire_decision_control',
} as const satisfies Record<FireDecision, FireSafetyDocumentTypeKey>;

/**
 * The fire-safety documents that rest on OMAI 163/2007 art. 17 or 18 alone, which art. 20 does
 * not ask of an operator under ten employees (ADR 020). The installation register is also asked
 * below ten, of a client with an installation it keeps (`fireInstallationKindsWithRegister`).
 */
export const fireSafetyTypeKeysFromTenEmployees = [
  'fire_decision_seasons',
  'fire_decision_control',
  'fire_installation_register',
  'fire_site_sheet',
] as const satisfies readonly FireSafetyDocumentTypeKey[];

export type FireSafetyTypeKeyFromTenEmployees = (typeof fireSafetyTypeKeysFromTenEmployees)[number];

/**
 * The template titles of the occupational safety set, which name a document before it exists.
 * Held to the manifest by a test.
 */
export const occupationalSafetyDocumentTitles = {
  cover_decisions: 'Copertă – Deciziile interne',
  decision_training: 'Decizia privind responsabilii cu instruirea',
  decision_risk_evaluation_team: 'Decizia privind echipa de evaluare a riscurilor',
  decision_first_aid: 'Decizia privind responsabilii cu primul ajutor',
  decision_imminent_danger: 'Decizia privind pericolul grav și iminent',
  decision_workers_representative: 'Decizia privind reprezentanții lucrătorilor',
  cover_general_training_material: 'Copertă – Material de instruire introductiv-generală',
  general_training_material: 'Material de instruire introductiv-generală',
  cover_own_instructions: 'Copertă – Instrucțiuni proprii',
  own_instructions: 'Instrucțiuni proprii de securitate și sănătate în muncă',
  cover_training_themes: 'Copertă – Tematica de instruire',
  training_themes: 'Tematica și programul de instruire',
  cover_tests: 'Copertă – Test de verificare a cunoștințelor',
  test_hiring: 'Test de verificare a cunoștințelor la angajare',
  protective_equipment_list: 'Lista internă de dotare cu echipament individual de protecție',
  cover_event_registers: 'Copertă – Registrele de evidență a evenimentelor',
  event_registers: 'Registrele de evidență a evenimentelor',
  control_report: 'Referat de control',
  risk_assessment: 'Evaluarea riscurilor de accidentare și îmbolnăvire profesională',
  risk_zones_record: 'Evidența zonelor cu risc ridicat și specific',
  prevention_plan: 'Planul de prevenire și protecție',
  cover_employer_briefing: 'Copertă – Material de informare a angajatorului',
  employer_briefing: 'Material de informare a angajatorului',
  control_regulation: 'Regulament intern privind controlul propriu',
  ssm_duties:
    'Atribuții și răspunderi în domeniul securității și sănătății în muncă – anexe la fișele posturilor',
  risk_factor_sheets:
    'Lista locurilor de muncă cu riscuri profesionale și fișele de identificare a factorilor de risc profesional',
  signing_regulation_annex:
    'Anexă la Regulamentul intern privind semnarea electronică a fișelor de instruire și a declarațiilor din cercetarea evenimentelor',
} as const satisfies Record<DocumentTypeKey, string>;

/**
 * The template titles of the fire-safety set, which the documents name each other by before
 * they exist. Held to the fire-safety manifest by a test.
 */
export const fireSafetyDocumentTitles = {
  fire_cover_decisions: 'Copertă – Deciziile interne în domeniul situațiilor de urgență',
  fire_decision_organization: 'Decizia privind organizarea apărării împotriva incendiilor',
  fire_decision_training: 'Decizia privind instruirea în domeniul situațiilor de urgență',
  fire_decision_open_fire: 'Decizia privind lucrul cu foc deschis',
  fire_decision_smoking: 'Decizia privind fumatul',
  fire_decision_technician: 'Decizia privind cadrul tehnic PSI',
  fire_decision_instructions: 'Decizia privind instrucțiunile de apărare împotriva incendiilor',
  fire_decision_waste: 'Decizia privind colectarea deșeurilor',
  fire_decision_seasons: 'Decizia privind perioadele caniculare și sezonul rece',
  fire_decision_control: 'Decizia privind controlul propriu',
  fire_cover_own_instructions:
    'Copertă – Instrucțiunile proprii în domeniul situațiilor de urgență',
  fire_own_instructions: 'Instrucțiuni proprii în domeniul situațiilor de urgență',
  fire_cover_training_themes: 'Copertă – Tematica de instruire în domeniul situațiilor de urgență',
  fire_training_themes: 'Tematica de instruire în domeniul situațiilor de urgență',
  fire_training_schedule: 'Graficul anual de instruire în domeniul situațiilor de urgență',
  fire_cover_tests: 'Copertă – Testele de verificare a cunoștințelor',
  fire_test_hiring: 'Test la angajare',
  fire_test_annual: 'Test anual',
  fire_means_list: 'Lista mijloacelor de apărare împotriva incendiilor',
  fire_workplace_organization: 'Organizarea apărării împotriva incendiilor la locul de muncă',
  fire_substances_list: 'Lista substanțelor periculoase',
  fire_maintenance_schedules: 'Graficele de întreținere și verificare',
  fire_cover_registers: 'Copertă – Registrele de evidență în domeniul situațiilor de urgență',
  fire_registers:
    'Evidența exercițiilor de intervenție, a controalelor și a permiselor de lucru cu foc',
  fire_work_permit: 'Permis de lucru cu foc',
  fire_installation_register:
    'Registru de control pentru instalațiile de apărare împotriva incendiilor',
  fire_extinguisher_register: 'Registru de evidență a controlului stingătoarelor de incendiu',
  fire_drills: 'Graficul și raportul exercițiilor de intervenție și evacuare',
  fire_control_report: 'Raport de control propriu',
  fire_outside_staff_training:
    'Proces-verbal de instructaj pentru personalul din afara operatorului economic',
  fire_site_sheet: 'Fișa obiectivului',
  fire_annual_report: 'Raportul de evaluare a capacității de apărare împotriva incendiilor',
} as const satisfies Record<FireSafetyDocumentTypeKey, string>;

/** A cover is X.0 and the documents after it X.1, X.2, …. Held to the manifest by a test. */
export const occupationalSafetyDocumentNumbers = {
  cover_decisions: '1.0',
  decision_training: '1.1',
  decision_risk_evaluation_team: '1.2',
  decision_first_aid: '1.3',
  decision_imminent_danger: '1.4',
  decision_workers_representative: '1.5',
  cover_general_training_material: '2.0',
  general_training_material: '2.1',
  cover_own_instructions: '3.0',
  own_instructions: '3.1',
  cover_training_themes: '4.0',
  training_themes: '4.1',
  cover_tests: '5.0',
  test_hiring: '5.1',
  protective_equipment_list: '6',
  cover_event_registers: '7.0',
  event_registers: '7.1',
  control_report: '8',
  risk_assessment: '9.1',
  risk_zones_record: '9.2',
  prevention_plan: '10',
  cover_employer_briefing: '11.0',
  employer_briefing: '11.1',
  control_regulation: '12',
  ssm_duties: '13',
  risk_factor_sheets: '14',
  signing_regulation_annex: '15',
} as const satisfies Record<DocumentTypeKey, string>;

/** Held to the fire-safety manifest by a test. */
export const fireSafetyDocumentNumbers = {
  fire_cover_decisions: '1.0',
  fire_decision_organization: '1.1',
  fire_decision_training: '1.2',
  fire_decision_open_fire: '1.3',
  fire_decision_smoking: '1.4',
  fire_decision_technician: '1.5',
  fire_decision_instructions: '1.6',
  fire_decision_waste: '1.7',
  fire_decision_seasons: '1.8',
  fire_decision_control: '1.9',
  fire_cover_own_instructions: '2.0',
  fire_own_instructions: '2.1',
  fire_cover_training_themes: '3.0',
  fire_training_themes: '3.1',
  fire_training_schedule: '3.2',
  fire_cover_tests: '4.0',
  fire_test_hiring: '4.1',
  fire_test_annual: '4.2',
  fire_means_list: '5.1',
  fire_workplace_organization: '5.2',
  fire_substances_list: '5.3',
  fire_maintenance_schedules: '5.4',
  fire_cover_registers: '6.0',
  fire_registers: '6.1',
  fire_work_permit: '6.2',
  fire_installation_register: '6.3',
  fire_extinguisher_register: '6.4',
  fire_drills: '6.5',
  fire_control_report: '6.6',
  fire_outside_staff_training: '6.7',
  fire_site_sheet: '7.1',
  fire_annual_report: '7.2',
} as const satisfies Record<FireSafetyDocumentTypeKey, string>;

const documentNumbers: ReadonlyMap<string, string> = new Map(
  Object.entries({ ...occupationalSafetyDocumentNumbers, ...fireSafetyDocumentNumbers })
);

/** Null for a type outside the binder: a per-employee sheet, a provider's own form. */
export function documentNumberOf(typeKey: string): string | null {
  return documentNumbers.get(typeKey) ?? null;
}

export function numberedTitle(typeKey: string, title: string) {
  const number = documentNumberOf(typeKey);
  return number ? `${number} ${title}` : title;
}

/**
 * The types a client holds once per period rather than once (ADR 020), each period a document
 * with revisions of its own. Mirrors the check `client_documents_period_only_dated`.
 */
export const datedDocumentTypeKeys = [
  'fire_annual_report',
] as const satisfies readonly BuiltInDocumentTypeKey[];

export type DatedDocumentTypeKey = (typeof datedDocumentTypeKeys)[number];

export function isDatedDocumentType(typeKey: string): typeKey is DatedDocumentTypeKey {
  return (datedDocumentTypeKeys as readonly string[]).includes(typeKey);
}

/**
 * A period is a half-year, written as its year followed by its half: 20261 for January to June
 * 2026, 20262 for July to December (ADR 020, amended 2026-12-06). Written so, it sorts as the
 * half-years do; the database holds it to the same form.
 */
export const documentPeriodSchema = z
  .int()
  .min(20001)
  .max(21002)
  .refine(
    (period) => period % 10 === 1 || period % 10 === 2,
    'The last digit is the half, 1 or 2.'
  );

export type HalfYear = 1 | 2;

export function halfYearPeriod(year: number, half: HalfYear) {
  return year * 10 + half;
}

export function periodYear(period: number) {
  return Math.floor(period / 10);
}

export function periodHalf(period: number): HalfYear {
  return period % 10 === 1 ? 1 : 2;
}

export function periodOfDay(day: string) {
  return halfYearPeriod(Number(day.slice(0, 4)), Number(day.slice(5, 7)) <= 6 ? 1 : 2);
}

export function periodDays(period: number): readonly [first: string, last: string] {
  const year = periodYear(period);
  return periodHalf(period) === 1
    ? [`${year}-01-01`, `${year}-06-30`]
    : [`${year}-07-01`, `${year}-12-31`];
}

export function nextPeriod(period: number) {
  return periodHalf(period) === 1
    ? halfYearPeriod(periodYear(period), 2)
    : halfYearPeriod(periodYear(period) + 1, 1);
}

export function previousPeriod(period: number) {
  return periodHalf(period) === 2
    ? halfYearPeriod(periodYear(period), 1)
    : halfYearPeriod(periodYear(period) - 1, 2);
}

/** "semestrul I 2026". */
export function periodLabel(period: number) {
  return `semestrul ${periodHalf(period) === 1 ? 'I' : 'II'} ${periodYear(period)}`;
}

// The binder holds nine fire-safety decisions, and the ninth's number must fit in four digits.
export const maxFirstFireDecisionNumber = 9991;

/** The number a fire-safety decision prints, or null for any other document. */
export function fireDecisionNumber(typeKey: string, firstDecisionNumber: number) {
  const decision = (
    Object.keys(fireDecisionTypeKeys) as (keyof typeof fireDecisionTypeKeys)[]
  ).find((key) => fireDecisionTypeKeys[key] === typeKey);
  return decision === undefined ? null : firstDecisionNumber + fireDecisionOrdinals[decision] - 1;
}

export const maxFirstDecisionNumber: Record<DocumentSet, number> = {
  occupational_safety: 9995,
  fire_safety: maxFirstFireDecisionNumber,
};

export function decisionOrdinal(set: DocumentSet, typeKey: string) {
  if (set === 'fire_safety') return fireDecisionNumber(typeKey, 1);
  const index = decisionTypeKeys.findIndex((key) => key === typeKey);
  return index < 0 ? null : index + 1;
}

export function existingFirstDecisionNumber(
  set: DocumentSet,
  complete: readonly { typeKey: string; decisionNumber: number | null }[]
) {
  let first: number | null = null;
  for (const { typeKey, decisionNumber } of complete) {
    const ordinal = decisionOrdinal(set, typeKey);
    if (ordinal === null || decisionNumber === null) continue;
    const candidate = decisionNumber - ordinal + 1;
    if (
      candidate < 1 ||
      candidate > maxFirstDecisionNumber[set] ||
      (first !== null && first !== candidate)
    )
      return null;
    first = candidate;
  }
  return first;
}

/**
 * What a client's documentation cannot be generated without, by where it is filled in: the
 * organization's legal details, the specialist's profile, the client's document details, and
 * the client's responsible persons, one entry per role nobody holds. Each set asks its own part
 * of the list.
 */
export const missingDocumentData = [
  'provider.legalName',
  'provider.representativeName',
  'provider.representativeRole',
  // The same code as a service contract's: the name, kept with the organization's authorizations.
  'provider.fireSafetyTechnician',
  'provider.fireSafetyTechnicianCertificate',
  'specialist.name',
  'specialist.professionalTitle',
  'client.representativeName',
  'client.representativeRole',
  'client.trainingSchedule',
  'responsible.workplace_manager',
  'responsible.first_aid',
  'responsible.risk_evaluation_team',
  'responsible.imminent_danger',
  'responsible.workers_representative',
  'responsible.workers_representatives_count',
  'responsible.workers_representative_is_legal_representative',
  'responsible.fire_safety_coordinator',
  'responsible.fire_intervention_leader',
  'positions.any',
  'positions.equipment',
  'positions.instructions',
  // A current position without an evaluation, or with one that has no factor (ADR 015).
  'positions.risk_evaluation',
  // The sensitive groups neither evaluated with a factor nor declared absent by the client.
  'risk_evaluations.sensitive_groups',
  // An unacceptable factor without a prevention measure.
  'risk_evaluations.measures',
  // A factor with prevention measures but without a deadline or a person responsible.
  'risk_evaluations.plan',
  // Only for generating the training themes again: they cite the own instructions (ADR 014).
  'documents.own_instructions',
  // Only for 9.2 (ADR 045): the client neither lists a risk zone nor declares it has none.
  'risk_zones.decided',
  // Only for 9.2: a zone that would print no measures, from its current linked factors or its own.
  'risk_zones.measures',
  // Only for document 14 (ADR 048): a current position with a question of its sheet unanswered.
  'risk_factor_sheets.positions',
  // Only for document 14: a workplace its sheets describe with a question unanswered, or none.
  'risk_factor_sheets.workplaces',
  // Only for document 14, whose header prints them: a registered office without its county,
  // locality or street, and the contact's phone.
  'client.address',
  'client.phone',
  'fire.trainingSchedule',
  'fire.smokingPolicy',
  'fire.waste',
  // A required fact missing on an active workplace.
  'fire.workplaces',
  // An active workplace without an extinguisher.
  'fire.equipment',
  // The substances state undecided, or listed without an entry.
  'fire.substances',
  // A current position undecided about the fire-safety modules (ADR 012, amendment of 2026-10-11).
  'fire.instructions',
  // Only for generating the fire-safety training themes again: they cite the modules the
  // fire-safety own instructions annex (ADR 012, amendment of 2026-10-11).
  'documents.fire_own_instructions',
] as const;

export const missingDocumentDataSchema = z.enum(missingDocumentData);

export type MissingDocumentData = z.infer<typeof missingDocumentDataSchema>;

/** What the fire-safety set can be missing: what its documents print. */
export const fireSafetyMissingDocumentData = [
  'provider.legalName',
  'provider.fireSafetyTechnician',
  'provider.fireSafetyTechnicianCertificate',
  'client.representativeName',
  'client.representativeRole',
  'fire.trainingSchedule',
  'fire.smokingPolicy',
  'fire.waste',
  'responsible.workplace_manager',
  'responsible.fire_safety_coordinator',
  'responsible.fire_intervention_leader',
  'positions.any',
  'fire.instructions',
  'fire.workplaces',
  'fire.equipment',
  'fire.substances',
  'documents.fire_own_instructions',
] as const satisfies readonly MissingDocumentData[];

export const jobPositionDecisions = ['equipment', 'instructions', 'fire_instructions'] as const;

export const jobPositionDecisionSchema = z.enum(jobPositionDecisions);

export type JobPositionDecision = z.infer<typeof jobPositionDecisionSchema>;

export const riskEvaluationGaps = ['factors', 'measures', 'plan'] as const;

export const riskEvaluationGapSchema = z.enum(riskEvaluationGaps);

export type RiskEvaluationGap = z.infer<typeof riskEvaluationGapSchema>;

/**
 * What generating would do better with but does not wait for: the documents fall back on
 * something else when it is missing.
 */
export const documentDataHints = [
  // Without the organization's risk evaluator, decision 1.2 and the risk assessment name the
  // member who generates as the coordinator of the evaluation (ADR 015, amendment of 2026-10-22).
  'provider.riskEvaluator',
  // A post exposed to ionizing radiation prints the special part of document 14 blank: it is
  // filled in by hand from the worker's dosimetry record before signing (ADR 048).
  'risk_factor_sheets.ionizing_radiation',
] as const;

export const documentDataHintSchema = z.enum(documentDataHints);

export type DocumentDataHint = z.infer<typeof documentDataHintSchema>;

// For the fire-safety set, the lists about evaluations and the workers' representative are empty,
// and the positions are those undecided about the fire-safety modules.
export const documentReadinessResponseSchema = z.object({
  ready: z.boolean(),
  missing: z.array(missingDocumentDataSchema),
  hints: z.array(documentDataHintSchema),
  // What decides whether decision 1.5 (ADR 010) and the fire-safety documents required from ten
  // employees (ADR 020) are part of their sets.
  currentEmployeeCount: z.int().min(0),
  // The two names behind `responsible.workers_representative_is_legal_representative`.
  workersRepresentativeClash: z
    .object({ representativeName: z.string(), legalRepresentativeName: z.string() })
    .nullable(),
  // The positions behind `positions.equipment`, `positions.instructions` and
  // `fire.instructions`, each with what it has not decided yet, so the form can send someone to
  // each section of each position.
  undecidedJobPositions: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      undecided: z.array(jobPositionDecisionSchema).min(1),
    })
  ),
  // The evaluations behind `positions.risk_evaluation` and `risk_evaluations.*`, each with
  // what it lacks. `evaluationId` is null for a position or the sensitive groups not evaluated
  // yet; `jobPositionId` is null for an evaluation that is not a position's.
  incompleteRiskEvaluations: z.array(
    z.object({
      evaluationId: z.uuid().nullable(),
      kind: riskEvaluationKindSchema,
      jobPositionId: z.uuid().nullable(),
      name: z.string(),
      missing: z.array(riskEvaluationGapSchema).min(1),
    })
  ),
  // The documents the set is generated without while gaps of their own stand (ADR 045), each with
  // those gaps; the next generation adds them once the gaps are filled. Empty for the fire-safety
  // set.
  waitingDocuments: z.array(
    z.object({
      typeKey: builtInDocumentTypeKeySchema,
      missing: z.array(missingDocumentDataSchema).min(1),
    })
  ),
  // What stands behind `risk_factor_sheets.*`: the positions and the workplaces with questions of
  // the risk-factor sheets unanswered (ADR 048). Empty for the fire-safety set.
  unansweredRiskSheets: z.object({
    positions: z.array(z.object({ id: z.uuid(), name: z.string() })),
    workplaces: z.array(z.object({ id: z.uuid(), name: z.string() })),
  }),
  // The listed substances behind `fire.substances`, each with what the list 5.3 still needs;
  // empty for the occupational safety set.
  incompleteFireSubstances: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      missing: z.array(z.enum(fireSubstanceEssentials)).min(1),
    })
  ),
  // The listed workplaces behind `fire.equipment`, which have no extinguisher yet; empty for the
  // occupational safety set.
  workplacesWithoutExtinguisher: z.array(z.object({ id: z.uuid(), name: z.string() })),
});

export type DocumentReadinessResponse = z.infer<typeof documentReadinessResponseSchema>;

/** Mirrors the `document_revision_status` enum in the database. */
export const documentRevisionStatuses = ['draft', 'issued', 'superseded'] as const;

export const documentRevisionStatusSchema = z.enum(documentRevisionStatuses);

export type DocumentRevisionStatus = z.infer<typeof documentRevisionStatusSchema>;

/**
 * An instruction module either set's own instructions annex (ADR 012), as the revision printed
 * it: the version it cites, not the library's current one.
 */
export const documentAnnexSchema = z.object({
  number: z.int().min(1),
  title: z.string(),
  moduleId: z.uuid(),
  version: z.object({
    id: z.uuid(),
    number: z.int().min(1),
    createdAt: z.iso.datetime({ offset: true }),
  }),
  // The library's current version when it is not the annexed one; regenerating would take it.
  newerVersion: z
    .object({ number: z.int().min(1), createdAt: z.iso.datetime({ offset: true }) })
    .nullable(),
});

export type DocumentAnnex = z.infer<typeof documentAnnexSchema>;

/** Mirrors the check on `document_template_versions.kind` (ADR 017). */
export const templateVersionKinds = ['legal', 'correction', 'layout'] as const;

export const templateVersionKindSchema = z.enum(templateVersionKinds);

export type TemplateVersionKind = z.infer<typeof templateVersionKindSchema>;

export const templateVersionSchema = z.object({
  version: z.int().min(1),
  kind: templateVersionKindSchema,
  // Null for the versions registered before notes existed.
  note: z.string().nullable(),
});

export type TemplateVersion = z.infer<typeof templateVersionSchema>;

export const documentRevisionSchema = z
  .object({
    id: z.uuid(),
    revision: z.int().min(1),
    status: documentRevisionStatusSchema,
    // The date the document carries; null for a file that was uploaded instead of generated.
    issueDate: z.iso.date().nullable(),
    // Whether the stored facts differ from what a draft was generated from. Always false for
    // an issued revision, which records what it was built from and does not follow the data.
    dataChanged: z.boolean(),
    // When the file was last saved from the editor or uploaded; null while it is as generated.
    editedAt: z.iso.datetime({ offset: true }).nullable(),
    issuedAt: z.iso.datetime({ offset: true }).nullable(),
    // Whether a PDF was made when the revision was issued. Never for a draft.
    hasPdf: z.boolean(),
    // Whether the copy that came back signed was attached and confirmed by an owner (ADR 007).
    // The app knows that a file was attached, not that it is signed. Never for a draft.
    hasSignedCopy: z.boolean(),
    // A copy that came through the return link and that no owner has confirmed yet; the
    // contract is not signed by it. Null once confirmed, when `hasSignedCopy` takes over.
    receivedCopy: z.object({ uploadedAt: z.iso.datetime({ offset: true }) }).nullable(),
    // The template version it was generated from; null for a file that was uploaded instead.
    templateVersion: templateVersionSchema.nullable(),
    // Empty for every document but the own instructions.
    annexes: z.array(documentAnnexSchema),
    createdAt: z.iso.datetime({ offset: true }),
  })
  .meta({ id: 'DocumentRevision' });

export type DocumentRevision = z.infer<typeof documentRevisionSchema>;

/** Mirrors the `document_group` enum in the database. */
export const documentGroups = ['documentation_set', 'fire_safety_set', 'other'] as const;

export type DocumentGroup = (typeof documentGroups)[number];

export const documentSetGroups = {
  occupational_safety: 'documentation_set',
  fire_safety: 'fire_safety_set',
} as const satisfies Record<DocumentSet, DocumentGroup>;

export const clientDocumentSchema = z.object({
  id: z.uuid(),
  clientId: z.uuid(),
  // A provider's own templates may add types later, so this is not limited to the built-in list.
  typeKey: z.string(),
  title: z.string(),
  // Set for decisions.
  decisionNumber: z.int().nullable(),
  // The half-year a dated document reports on (ADR 020); null for every other type.
  period: documentPeriodSchema.nullable(),
  draft: z.union([documentRevisionSchema, z.null()]),
  issued: z.union([documentRevisionSchema, z.null()]),
  // False for a document built from the data alone: no Word file is uploaded for it, its draft
  // is not edited in the app, and no draft is started from its issued revision; it is
  // regenerated instead.
  editable: z.boolean(),
});

export type ClientDocument = z.infer<typeof clientDocumentSchema>;

/** One set's documents, in its order. A client has a few dozen at most: not paginated. */
export const clientDocumentListResponseSchema = z.object({
  items: z.array(clientDocumentSchema),
  // What the set's last generation asked, to fill the form in again. A fire-safety generation
  // made before its decisions existed has no first number.
  lastGeneration: z
    .object({ issueDate: z.iso.date(), firstDecisionNumber: z.int().min(1).max(9999).nullable() })
    .nullable(),
  // Documents of the set this client does not need, such as decision 1.5 under 10 employees.
  notApplicable: z.array(builtInDocumentTypeKeySchema),
  currentEmployeeCount: z.int().min(0),
});

export type ClientDocumentListResponse = z.infer<typeof clientDocumentListResponseSchema>;

export const generateDocumentsRequestSchema = z.object({
  // The date the documents carry, usually the start of the contract.
  issueDate: z.iso.date(),
  firstDecisionNumber: z.int().min(1).max(9995).optional(),
  // The half-year the set's dated documents report on (ADR 020); left out, the current one.
  // Another half-year makes another document of each dated type, the documents of other types
  // being left as they are.
  period: documentPeriodSchema.optional(),
});

export type GenerateDocumentsRequest = z.infer<typeof generateDocumentsRequestSchema>;

/** Types the client already has are left as they are. */
export const generateDocumentsResponseSchema = z.object({
  created: z.array(clientDocumentSchema),
  skipped: z.array(z.string()),
});

export type GenerateDocumentsResponse = z.infer<typeof generateDocumentsResponseSchema>;

// `signed` is the signed copy, a PDF that was attached, not made.
export const documentFileFormats = ['docx', 'pdf', 'signed'] as const;

export type DocumentFileFormat = (typeof documentFileFormats)[number];

export const documentDownloadQuerySchema = z.object({
  format: z.enum(documentFileFormats).default('docx'),
});

export const documentDownloadResponseSchema = z.object({
  url: z.url(),
  fileName: z.string(),
  expiresInSeconds: z.int(),
});

export type DocumentDownloadResponse = z.infer<typeof documentDownloadResponseSchema>;

export const documentArchiveFormats = ['docx', 'pdf'] as const;

export type DocumentArchiveFormat = (typeof documentArchiveFormats)[number];

export const documentArchiveQuerySchema = documentSetQuerySchema.extend({
  format: z.enum(documentArchiveFormats).default('docx'),
});

export const clientDocumentResponseSchema = z.object({ document: clientDocumentSchema });

export type ClientDocumentResponse = z.infer<typeof clientDocumentResponseSchema>;

export const regenerateDocumentRequestSchema = z.object({
  // Left out, the document keeps the date it carries now.
  issueDate: z.iso.date().optional(),
});

export type RegenerateDocumentRequest = z.infer<typeof regenerateDocumentRequestSchema>;

/**
 * What a generated file says where the app has nothing to print yet, and what a person is
 * meant to replace before the document is issued.
 */
export const unfilledMark = 'DE COMPLETAT';

export const issueDocumentRequestSchema = z.object({
  // Issue the draft although its file still reads `unfilledMark` somewhere.
  acceptUnfilled: z.boolean().optional(),
});

export type IssueDocumentRequest = z.infer<typeof issueDocumentRequestSchema>;

/**
 * What moved in the instruction library, or in the positions' applied modules, since a document
 * that cites modules (ADR 012, ADR 014) was built: the library holds a newer version of a module
 * the document cites, a current position applies a module it does not cite, or no current
 * position applies a module it cites.
 */
export const instructionChangeCodes = ['module_version', 'module_added', 'module_removed'] as const;

export const instructionChangeCodeSchema = z.enum(instructionChangeCodes);

export type InstructionChangeCode = z.infer<typeof instructionChangeCodeSchema>;

export const instructionChangeSchema = z.object({
  code: instructionChangeCodeSchema,
  title: z.string(),
  // When the library's newest version of the module was saved; only for `module_version`.
  newestVersionAt: z.iso.datetime({ offset: true }).nullable(),
});

export type InstructionChange = z.infer<typeof instructionChangeSchema>;

export const documentsBehindClientSchema = z.object({
  documentId: z.uuid(),
  clientId: z.uuid(),
  clientName: z.string(),
  // The template version the document's newest revision was generated from.
  version: z.int().min(1),
  // That revision is a draft edited by hand, which regenerating for every client skips.
  editedDraft: z.boolean(),
  // A legal or correction version of the template is newer than `version`.
  behindTemplate: z.boolean(),
  // Empty for a document behind its template alone; at least one entry otherwise.
  instructionChanges: z.array(instructionChangeSchema),
  status: z.enum(['draft', 'issued']),
  // The date printed on the newest revision, from its generation; not when it was issued.
  issueDate: z.iso.date().nullable(),
});

export type DocumentsBehindClient = z.infer<typeof documentsBehindClientSchema>;

export const behindLegalChangeSchema = z.object({ id: z.uuid(), actName: z.string() });

export type BehindLegalChange = z.infer<typeof behindLegalChangeSchema>;

export const behindTemplateVersionSchema = templateVersionSchema.extend({
  // The legal changes this version answers; empty for a correction or a layout version.
  legalChanges: z.array(behindLegalChangeSchema),
});

export type BehindTemplateVersion = z.infer<typeof behindTemplateVersionSchema>;

export const documentsBehindTypeSchema = z.object({
  typeKey: z.string(),
  title: z.string(),
  set: documentSetSchema,
  newestVersion: templateVersionSchema,
  // Every version of the template newer than the oldest `version` among the clients, newest
  // first: each client is behind on those newer than its own.
  pendingVersions: z.array(behindTemplateVersionSchema),
  // Null unless a regeneration of this type is under way.
  runningJobId: z.uuid().nullable(),
  clients: z.array(documentsBehindClientSchema),
});

export type DocumentsBehindType = z.infer<typeof documentsBehindTypeSchema>;

export const documentsBehindResponseSchema = z.object({
  items: z.array(documentsBehindTypeSchema),
});

export type DocumentsBehindResponse = z.infer<typeof documentsBehindResponseSchema>;

export const startRegenerationRequestSchema = z.object({ typeKey: builtInDocumentTypeKeySchema });

export type StartRegenerationRequest = z.infer<typeof startRegenerationRequestSchema>;

export const startSetRegenerationRequestSchema = z.object({ set: documentSetSchema });

export type StartSetRegenerationRequest = z.infer<typeof startSetRegenerationRequestSchema>;

export const runningRegenerationSchema = z.object({
  id: z.uuid(),
  typeKey: z.string(),
  set: documentSetSchema,
  // The member who started it; null once their account is gone.
  requestedBy: z.uuid().nullable(),
  // Clients, as `GET /documents/regeneration-jobs/{jobId}` counts them.
  total: z.int().min(0),
  done: z.int().min(0),
  skipped: z.int().min(0),
  failed: z.int().min(0),
});

export type RunningRegeneration = z.infer<typeof runningRegenerationSchema>;

export const documentsBehindSummarySchema = z.object({
  // Documents behind, one per client and document type, as `GET /documents/behind` lists them.
  counts: z.object({ occupational_safety: z.int().min(0), fire_safety: z.int().min(0) }),
  running: z.array(runningRegenerationSchema),
});

export type DocumentsBehindSummary = z.infer<typeof documentsBehindSummarySchema>;

export const setRegenerationResponseSchema = z.object({
  // Every job of the set under way after the request, those it started and those already running.
  jobs: z.array(runningRegenerationSchema),
  // The types with clients to regenerate that did not start because the queue failed.
  notStarted: z.array(z.string()),
});

export type SetRegenerationResponse = z.infer<typeof setRegenerationResponseSchema>;

export const regenerationItemStatuses = ['queued', 'done', 'skipped', 'failed'] as const;

export const regenerationItemStatusSchema = z.enum(regenerationItemStatuses);

export type RegenerationItemStatus = z.infer<typeof regenerationItemStatusSchema>;

export const regenerationJobItemSchema = z.object({
  clientId: z.uuid(),
  clientName: z.string(),
  status: regenerationItemStatusSchema,
  // Why the client was skipped or failed, in Romanian; null otherwise.
  detail: z.string().nullable(),
  // What its document prints that was missing when it failed for that; empty otherwise, and
  // for a failure recorded before the codes were kept, which only `detail` explains.
  missing: z.array(missingDocumentDataSchema),
});

export type RegenerationJobItem = z.infer<typeof regenerationJobItemSchema>;

export const regenerationJobSchema = z.object({
  id: z.uuid(),
  typeKey: z.string(),
  requestedAt: z.iso.datetime({ offset: true }),
  // Null while a client is still queued.
  finishedAt: z.iso.datetime({ offset: true }).nullable(),
  total: z.int().min(1),
  done: z.int().min(0),
  skipped: z.int().min(0),
  failed: z.int().min(0),
  items: z.array(regenerationJobItemSchema),
});

export type RegenerationJob = z.infer<typeof regenerationJobSchema>;

export const regenerationJobResponseSchema = z.object({ job: regenerationJobSchema });

export type RegenerationJobResponse = z.infer<typeof regenerationJobResponseSchema>;

export const clientDocumentJobActions = ['update', 'issue'] as const;

export const clientDocumentJobActionSchema = z.enum(clientDocumentJobActions);

export type ClientDocumentJobAction = z.infer<typeof clientDocumentJobActionSchema>;

export const clientDocumentJobItemReasons = [
  'unfilled_text',
  'edited_draft',
  'missing_data',
  'not_applicable',
  'stale_draft',
  'no_draft',
  'client_archived',
  'pdf_unavailable',
  'failed',
] as const;

export const clientDocumentJobItemReasonSchema = z.enum(clientDocumentJobItemReasons);

export type ClientDocumentJobItemReason = z.infer<typeof clientDocumentJobItemReasonSchema>;

export const clientDocumentJobItemSchema = z.object({
  documentId: z.uuid(),
  typeKey: z.string(),
  title: z.string(),
  status: regenerationItemStatusSchema,
  reason: clientDocumentJobItemReasonSchema.nullable(),
  detail: z.string().nullable(),
  missing: z.array(missingDocumentDataSchema),
});

export type ClientDocumentJobItem = z.infer<typeof clientDocumentJobItemSchema>;

export const clientDocumentJobSchema = z.object({
  id: z.uuid(),
  clientId: z.uuid(),
  set: documentSetSchema,
  action: clientDocumentJobActionSchema,
  sectionId: z.string().nullable(),
  requestedBy: z.uuid().nullable(),
  requestedAt: z.iso.datetime({ offset: true }),
  finishedAt: z.iso.datetime({ offset: true }).nullable(),
  total: z.int().min(1),
  done: z.int().min(0),
  skipped: z.int().min(0),
  failed: z.int().min(0),
  items: z.array(clientDocumentJobItemSchema),
});

export type ClientDocumentJob = z.infer<typeof clientDocumentJobSchema>;

export const startClientDocumentJobRequestSchema = z.object({
  set: documentSetSchema.default('occupational_safety'),
  action: clientDocumentJobActionSchema,
  documentIds: z.array(z.uuid()).min(1).max(100).optional(),
  sectionId: z
    .string()
    .regex(/^[a-z][a-z0-9-]{0,59}$/)
    .optional(),
});

export type StartClientDocumentJobRequest = z.infer<typeof startClientDocumentJobRequestSchema>;

export const clientDocumentJobResponseSchema = z.object({ job: clientDocumentJobSchema });

export type ClientDocumentJobResponse = z.infer<typeof clientDocumentJobResponseSchema>;

export const currentClientDocumentJobResponseSchema = z.object({
  job: clientDocumentJobSchema.nullable(),
});

export type CurrentClientDocumentJobResponse = z.infer<
  typeof currentClientDocumentJobResponseSchema
>;

export const ssmDutyRoles = [
  'workplace_manager',
  'first_aid',
  'imminent_danger',
  'workers_representative',
] as const satisfies readonly ResponsiblePersonRole[];

export type SsmDutyRole = (typeof ssmDutyRoles)[number];

// Documents 13 and 14 are read back from the data they printed, by the acknowledgement sheets
// (ADR 046) and by each worker's copy of their post's sheet (ADR 048); a hand edit or an uploaded
// file would reach neither them nor a regeneration.
export const nonEditableDocumentTypeKeys: readonly string[] = [
  'ssm_duties',
  'risk_factor_sheets',
  'accident_dossier',
];

export const isDocumentEditable = (typeKey: string) =>
  !nonEditableDocumentTypeKeys.includes(typeKey);

/**
 * What a generated revision of document 13 records (ADR 046): a fingerprint of each post's annex
 * without its names, dates and role blocks, and one of each role's block without its holders'
 * names or its decision's number and date. A worker's acknowledgement goes out of date when the
 * fingerprint of their post, or of a role they hold, differs from the one they signed.
 */
export const ssmDutiesFingerprintsSchema = z.object({
  annexes: z.array(z.object({ positionId: z.uuid(), fingerprint: z.string().min(1) })),
  roles: z.array(z.object({ role: z.enum(ssmDutyRoles), fingerprint: z.string().min(1) })),
});

export type SsmDutiesFingerprints = z.infer<typeof ssmDutiesFingerprintsSchema>;
