import {
  type BuiltInDocumentTypeKey,
  countOf,
  type CountyCode,
  decisionTypeKeys,
  type EquipmentAllocation,
  fireInstallationKindsWithRegister,
  fireSafetyTypeKeysFromTenEmployees,
  formatTrainingDuration,
  instructionCategories,
  type InstructionDomain,
  type InstructionModuleGroup,
  isLegalRepresentative,
  type JobPositionDecision,
  jobPositionDecisions,
  type MissingDocumentData,
  printedDate,
  requiredWorkersRepresentatives,
  type ResponsiblePersonRole,
  type RiskEvaluationGap,
  type SensitiveGroupsState,
  staffCategoriesWithPosts,
  type StaffCategory,
  trainingDayInEvery,
  trainingIntervalLabel,
  trainingMonths,
} from '@ssm-usor/contracts';
import {
  emptyEventRegisters,
  eventRegisterData,
  type EventRegisterRows,
} from '@ssm-usor/document-engine';
import type { PrintedRiskFactorSheets } from '@ssm-usor/document-engine/risk-factor-sheets';

import { collator, listed, printedDay } from '../../lib/romanian';
import { filled } from '../../lib/text';
import type { FireSafetyClientFacts, FireWorkplaceFacts } from './fire-safety';
import { type ContextParts, type ContextScope, gapRules } from './gaps';
import {
  knowledgeTestData,
  type PrintedTest,
  printedTests,
  type TestQuestionFacts,
} from './knowledge-tests';
import {
  asPerson,
  distinctHolders,
  distinctPeople,
  type Identified,
  legalRepresentativeOf,
  type Person,
  withRole,
} from './people';
import {
  incompleteRiskEvaluations,
  riskAssessment,
  type RiskAssessmentContext,
  type RiskEvaluationFacts,
  unitRisks,
  type WorkplaceFacts,
} from './risk-assessment';
import {
  riskFactorSheetGaps,
  riskFactorSheets,
  riskFactorSheetsTypeKey,
  type RiskSheetsFacts,
} from './risk-factor-sheets';
import {
  type RiskZonesFacts,
  riskZonesGaps,
  riskZonesRecord,
  type RiskZonesRecordContext,
  riskZonesRecordTypeKey,
} from './risk-zones-record';
import {
  type CitedDecision,
  type DutyAnnexContext,
  dutyAnnexes,
  type StoredDecision,
} from './ssm-duties';
import {
  monthNames,
  type OwnInstructionsRevision,
  providerTrainer,
  type ThemesContext,
  trainingThemes,
  workplaceManagersTrainer,
} from './themes';
import { resolveTrainer } from './trainer';

// Pure: reading the database and merging happen elsewhere. Each revision's data snapshot
// projects only the paths its template actually reads (plus retained downstream paths).

export type DocumentFacts = {
  /** ISO date, "2026-01-19". */
  issueDate: string;
  firstDecisionNumber: number;
  /** The half-year a dated document is merged for (ADR 020); null for every other document. */
  period: number | null;
  /** Whether the documents carry the "generated with" footer line. */
  branding: boolean;
  organization: {
    legalName: string | null;
    representativeName: string | null;
    representativeRole: string | null;
    fireSafetyTechnicianName: string | null;
    fireSafetyTechnicianCertificate: string | null;
    fireSafetyAuthorization: string | null;
    /** The coordinator of the risk evaluation; the specialist stands in when the name is null. */
    riskEvaluatorName: string | null;
    riskEvaluatorTitle: string | null;
    riskEvaluatorCertificate: string | null;
    phone: string | null;
  };
  /** The member who prepares the documents, or null when there is none to name. */
  specialist: { fullName: string | null; professionalTitle: string | null } | null;
  client: {
    legalName: string;
    representativeName: string | null;
    representativeRole: string | null;
    /** The employee the representative also is, in a firm whose owner works in it; usually null. */
    representativeEmployeeId: string | null;
    periodicTrainingMinutes: number | null;
    administrativeTrainingIntervalMonths: number | null;
    workerTrainingIntervalMonths: number | null;
    trainingFirstMonth: number | null;
    trainingDayFrom: number | null;
    trainingDayTo: number | null;
    caenCode: string | null;
    cui: string;
    tradeRegisterNumber: string | null;
    /** The registered office as the client's details hold it. */
    countyCode: CountyCode | null;
    locality: string | null;
    addressLine: string | null;
    contactName: string | null;
    contactPhone: string | null;
    contactEmail: string | null;
    sensitiveGroupsState: SensitiveGroupsState;
  };
  /** The active workplaces, by name. */
  workplaces: (WorkplaceFacts & FireWorkplaceFacts)[];
  /** In the order they should be printed. */
  responsiblePersons: {
    /** Null for someone designated by name, who is not on the employee list. */
    employeeId: string | null;
    fullName: string;
    jobTitle: string;
    roles: ResponsiblePersonRole[];
    /** Linked to an employee who has not left. */
    currentEmployee: boolean;
    /** The one workplace the person answers for; null for every workplace (ADR 018). */
    workplaceId: string | null;
  }[];
  /** The current positions in the order of the positions table, each with its equipment. */
  jobPositions: {
    id: string;
    name: string;
    staffCategory: StaffCategory;
    workZone: string | null;
    activities: string | null;
    currentEmployeeCount: number;
    /** The same people, for who may train them (nobody trains themself). */
    currentEmployees: Identified[];
    /** The post's own interval, or null for the client's interval of its category. */
    trainingIntervalMonths: number | null;
    /** Null until decided; false when the post needs none; true while it has entries (ADR 011). */
    needsProtectiveEquipment: boolean | null;
    /** Null until the post applies a module, which every post must; then true (ADR 012). */
    needsInstructions: boolean | null;
    /** The same for the fire-safety modules (ADR 012, amendment of 2026-10-11). */
    needsFireInstructions: boolean | null;
    /** The instruction modules the post applies, of both domains, each with its current version. */
    instructions: {
      moduleId: string;
      domain: InstructionDomain;
      title: string;
      group: InstructionModuleGroup;
      version: { id: string; number: number; createdAt: string };
    }[];
    equipment: {
      risk: string;
      item: string;
      quantity: number;
      durationMonths: number | null;
      allocation: EquipmentAllocation;
    }[];
  }[];
  currentEmployeeCount: number;
  /** The exact count of current employees at each fixed space the set lists, by workplace id. */
  currentEmployeesByWorkplace: Record<string, number>;
  /** A participant not revoked, or an invitation still open: someone who signs in the portal. */
  hasParticipants: boolean;
  /** Whether decision 1.5 was generated for this client, whatever the headcount is now. */
  workersRepresentativeDecisionGenerated: boolean;
  /** What the training themes cite; null until the own instructions are generated (ADR 014). */
  ownInstructions: OwnInstructionsRevision | null;
  /** The same for the fire-safety themes and own instructions (ADR 012, amendment of 2026-10-11). */
  fireOwnInstructions: OwnInstructionsRevision | null;
  /** Every evaluation of the client, archived positions' included (ADR 015). */
  riskEvaluations: RiskEvaluationFacts[];
  riskZones: RiskZonesFacts;
  eventRegisters?: EventRegisterRows;
  riskSheets: RiskSheetsFacts;
  /** The decisions document 13 cites, absent until generated (ADR 046). */
  decisionDocuments: Partial<Record<CitedDecision, StoredDecision>>;
  /** The types a whole-set run generates, whose numbers and date document 13 cites. */
  decisionsInRun?: readonly string[];
  fireSafety: FireSafetyClientFacts;
  /** The organization's question bank, what the three tests print (ADR 024). */
  testQuestions: TestQuestionFacts;
};

export type SsmSetFacts = Omit<
  DocumentFacts,
  'fireSafety' | 'fireOwnInstructions' | 'currentEmployeesByWorkplace' | 'testQuestions'
> & { testQuestions: Pick<TestQuestionFacts, 'test_hiring'> };

type PositionContext = {
  name: string;
  activities: string;
  staffCategory: string;
  workZone: string;
  workZoneLine: boolean;
  /** The zone, or a dash in a table cell. */
  workZoneOrDash: string;
  /** "la 3 luni", the post's own interval or its category's. */
  intervalLabel: string;
  /** "2 ore", the client's periodic training duration. */
  trainingDuration: string;
};

type EquippedPositionContext = PositionContext & {
  equipment: { risk: string; item: string; quantityLabel: string; allocationLabel: string }[];
};

/** One annexed instruction module of either set's own instructions (ADR 012). */
export type AnnexContext = {
  number: number;
  title: string;
  /** The module version the document annexes; what issuing merges into the PDF. */
  versionId: string;
  versionDate: string;
};

export type DocumentContext = {
  eventRegisters?: ReturnType<typeof eventRegisterData>;
  branding: boolean;
  issueDate: string;
  issueYear: string;
  followingYear: string;
  decisionNumbers: Record<(typeof decisionTypeKeys)[number], number>;
  client: { legalName: string; representativeName: string; representativeRole: string };
  provider: { legalName: string; representativeName: string; representativeRole: string };
  specialist: { name: string; professionalTitle: string };
  /** Who coordinates the risk evaluation in 1.2 and 9: the organization's evaluator, else the specialist. */
  riskEvaluator: { name: string; professionalTitle: string; certificate: string | null };
  workplaceManagers: Person[];
  /** "Ion POP, având funcția de Șef atelier, și Ana RUS, având funcția de Șef sală". */
  workplaceManagersText: string;
  /** "Ion POP, Șef atelier; Ana RUS, Șef sală". */
  workplaceManagersList: string;
  firstAiders: Person[];
  firstAiderNames: string;
  evaluationTeam: Person[];
  imminentDanger: Person[];
  imminentDangerText: string;
  /**
   * Decision 1.4's Art. 2, exactly one of the five, so that no manager designates himself. The
   * people designated for imminent danger are exactly the workplace managers, who then take the
   * duties on themselves.
   */
  workplaceManagersAssumeImminentDanger: boolean;
  /** Every manager is designated, beside the people of `imminentDangerOthersText`. */
  workplaceManagersAssumeAndDesignateImminentDanger: boolean;
  /**
   * Some managers are designated, `imminentDangerManagerNames`, and others are not: the managers
   * designate the people of `imminentDangerOthersText` alongside those who take the role on.
   */
  workplaceManagersDesignateAlongsideImminentDanger: boolean;
  /**
   * Only some of the managers are designated, and nobody else: the managers settle that
   * `imminentDangerManagerNames` take the duties on.
   */
  workplaceManagersAssignImminentDanger: boolean;
  /** No manager is designated: the managers designate everyone in `imminentDangerText`. */
  workplaceManagersDesignateImminentDanger: boolean;
  /** The people designated who are not managers; null unless a manager is designated beside them. */
  imminentDangerOthersText: string | null;
  /**
   * "Ion POP și Ana RUS": the managers designated, by name only, since Art. 2 has just described
   * them; null unless only some managers are designated.
   */
  imminentDangerManagerNames: string | null;
  /** Whether decision 1.5 is part of the set, which the cover then lists. */
  workersRepresentativeDecision: boolean;
  workersRepresentatives: Person[];
  /** "următorul angajat" or "următorii angajați". */
  workersRepresentativesLead: string;
  training: {
    periodicDuration: string;
    intervalPhrase: string;
    administrative: boolean;
    worker: boolean;
    administrativeFrequency?: string;
    administrativeMonths?: string;
    workerFrequency?: string;
    workerMonths?: string;
    /** The positions trained at an interval of their own, which the category's line does not state. */
    exceptions: { name: string; frequency: string; months: string }[];
    dayFrom: number;
    dayTo: number;
  };
  unitRisks: { risk: string; measure: string }[];
  hasUnitRisks: boolean;
  noUnitRisks: boolean;
  riskAssessment: RiskAssessmentContext;
  /** Absent while 9.2 waits for its zones, which no other document prints. */
  riskZones?: RiskZonesRecordContext;
  /** Document 14; absent while a question behind its sheets is unanswered (ADR 048). */
  riskFactorSheets?: PrintedRiskFactorSheets;
  /** Every current position, for the table of posts; then only the ones with equipment. */
  positions: PositionContext[];
  equippedPositions: EquippedPositionContext[];
  hasEquippedPositions: boolean;
  dutyAnnexes: DutyAnnexContext[];
  /**
   * The positions without equipment, every one of them when none has any: "postul de lucru
   * Contabil", "posturile de lucru Contabil și Șofer". Null when every position is equipped.
   */
  unequippedPositionsText: string | null;
  /** The occupational safety modules the positions apply, each once, in group and title order. */
  annexes: AnnexContext[];
  noAnnexes: boolean;
  /** Absent without an own instructions revision, which only the training themes need. */
  themes?: ThemesContext;
  /** Never merged as a name of its own: `documentData` gives the test its `test` and `questions`. */
  knowledgeTests: Record<'test_hiring', PrintedTest>;
};

/** A context some gaps left names out of; the decisions' numbers are never among them. */
export type PartialDocumentContext = Partial<DocumentContext> &
  Pick<DocumentContext, 'decisionNumbers'>;

const staffCategoryLabels: Record<StaffCategory, string> = {
  technical_administrative: 'Tehnico-administrativ',
  execution: 'Execuție',
};

const allocationLabels: Record<EquipmentAllocation, string> = {
  personal_inventory: 'Inventar personal',
  section_inventory: 'Inventar de secție',
  consumable: 'Consum',
};

/** "2 buc. / 12 luni"; a consumable has no duration, and its mode says so in its column. */
export function quantityLabel(entry: { quantity: number; durationMonths: number | null }) {
  const pieces = `${entry.quantity} buc.`;
  if (entry.durationMonths === null) return pieces;
  return `${pieces} / ${countOf(entry.durationMonths, 'lună', 'luni')}`;
}

// A line break between a number and its unit ("2 / ore") reads as two values.
const unbroken = (text: string) =>
  text.replace(/(\d+) (de )?/g, (_, number: string, de?: string) =>
    de ? `${number}\u00a0de\u00a0` : `${number}\u00a0`
  );

// Each person ends in an apposition, so "și" takes a comma before it; the comma that closes
// the last one, where the sentence goes on, is the template's ("desemnează pe {{…}}, cu").
const described = (people: readonly Person[]) => {
  const items = people.map((person) => `${person.name}, având funcția de ${person.jobTitle}`);
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')}, și ${items.at(-1)}`;
};

const decidedBy = {
  equipment: 'needsProtectiveEquipment',
  instructions: 'needsInstructions',
  fire_instructions: 'needsFireInstructions',
} as const satisfies Record<JobPositionDecision, keyof DocumentFacts['jobPositions'][number]>;

/**
 * The positions still undecided about their equipment (ADR 011) or their instructions
 * (ADR 012), which block generating the occupational safety set, or about the fire-safety
 * modules, which block the other; each once, with what it has not decided of `about`.
 */
export function undecidedJobPositions(
  facts: Pick<DocumentFacts, 'jobPositions'>,
  about: readonly JobPositionDecision[] = ['equipment', 'instructions']
) {
  return facts.jobPositions
    .map((position) => ({
      id: position.id,
      name: position.name.trim(),
      undecided: jobPositionDecisions.filter(
        (decision) => about.includes(decision) && position[decidedBy[decision]] === null
      ),
    }))
    .filter((position) => position.undecided.length > 0);
}

export const categoryInterval = (
  schedule: {
    administrativeTrainingIntervalMonths: number | null;
    workerTrainingIntervalMonths: number | null;
  },
  category: StaffCategory
) =>
  category === 'execution'
    ? schedule.workerTrainingIntervalMonths
    : schedule.administrativeTrainingIntervalMonths;

/**
 * What is in the way of generating, in the order the form lists it. Empty when ready. With a
 * `typeKey`, what generating that one document again needs.
 */
export function missingDocumentData(facts: SsmSetFacts, typeKey?: string): MissingDocumentData[] {
  const { organization, specialist, client } = facts;
  const sharedSchedule = [
    client.periodicTrainingMinutes,
    client.trainingFirstMonth,
    client.trainingDayFrom,
    client.trainingDayTo,
  ];
  const scheduleReady =
    sharedSchedule.every((value) => value !== null) &&
    staffCategoriesWithPosts(facts.jobPositions).every(
      (category) => categoryInterval(client, category) !== null
    );
  const held = new Set(facts.responsiblePersons.flatMap((person) => person.roles));
  // A 1.5 kept below 10 employees still names someone when it is generated again (ADR 010).
  const representativesNeeded = Math.max(
    requiredWorkersRepresentatives(facts.currentEmployeeCount),
    typeKey === 'decision_workers_representative' ? 1 : 0
  );
  const representatives = currentWorkersRepresentatives(facts);
  const incomplete = incompleteRiskEvaluations(
    facts.riskEvaluations,
    facts.jobPositions,
    client.sensitiveGroupsState
  );
  const lacks = (kind: 'job_position' | 'sensitive_groups' | null, gap: RiskEvaluationGap) =>
    incomplete.some(
      (evaluation) =>
        (kind === null || evaluation.kind === kind) && evaluation.missing.includes(gap)
    );
  const checks: [MissingDocumentData, boolean][] = [
    ['provider.legalName', filled(organization.legalName)],
    ['provider.representativeName', filled(organization.representativeName)],
    ['provider.representativeRole', filled(organization.representativeRole)],
    ['specialist.name', filled(specialist?.fullName)],
    ['specialist.professionalTitle', filled(specialist?.professionalTitle)],
    ['client.representativeName', filled(client.representativeName)],
    ['client.representativeRole', filled(client.representativeRole)],
    ['client.trainingSchedule', scheduleReady],
    ['responsible.workplace_manager', held.has('workplace_manager')],
    ['responsible.first_aid', held.has('first_aid')],
    ['responsible.risk_evaluation_team', held.has('risk_evaluation_team')],
    ['responsible.imminent_danger', held.has('imminent_danger')],
    [
      'responsible.workers_representative',
      representativesNeeded === 0 || representatives.length > 0,
    ],
    [
      'responsible.workers_representatives_count',
      representatives.length === 0 || representatives.length >= representativesNeeded,
    ],
    [
      'responsible.workers_representative_is_legal_representative',
      representativesNeeded === 0 || workersRepresentativeClash(facts) === null,
    ],
    ['positions.any', facts.jobPositions.length > 0],
    ['positions.equipment', undecidedJobPositions(facts, ['equipment']).length === 0],
    ['positions.instructions', undecidedJobPositions(facts, ['instructions']).length === 0],
    ['positions.risk_evaluation', !lacks('job_position', 'factors')],
    ['risk_evaluations.sensitive_groups', !lacks('sensitive_groups', 'factors')],
    ['risk_evaluations.measures', !lacks(null, 'measures')],
    ['risk_evaluations.plan', !lacks(null, 'plan')],
    ['documents.own_instructions', typeKey !== 'training_themes' || facts.ownInstructions !== null],
  ];
  return [
    ...checks.filter(([, present]) => !present).map(([code]) => code),
    ...(typeKey === riskZonesRecordTypeKey ? riskZonesGaps(facts) : []),
    ...(typeKey === riskFactorSheetsTypeKey ? riskFactorSheetGaps(facts) : []),
  ];
}

/**
 * The documents the set is generated without while gaps of their own stand, each with those gaps:
 * 9.2 waits for the client's risk zones (ADR 045) and 14 for the answers behind its sheets
 * (ADR 048), and the rest of the set does not wait for them.
 */
export function waitingDocuments(
  facts: Pick<
    SsmSetFacts,
    'riskZones' | 'riskEvaluations' | 'jobPositions' | 'workplaces' | 'riskSheets' | 'client'
  >
): { typeKey: BuiltInDocumentTypeKey; missing: MissingDocumentData[] }[] {
  return [
    { typeKey: riskZonesRecordTypeKey, missing: riskZonesGaps(facts) },
    { typeKey: riskFactorSheetsTypeKey, missing: riskFactorSheetGaps(facts) },
  ].filter(({ missing }) => missing.length > 0);
}

const imminentDangerWordingNames = [
  'workplaceManagersAssumeImminentDanger',
  'workplaceManagersAssumeAndDesignateImminentDanger',
  'workplaceManagersDesignateAlongsideImminentDanger',
  'workplaceManagersAssignImminentDanger',
  'workplaceManagersDesignateImminentDanger',
  'imminentDangerOthersText',
  'imminentDangerManagerNames',
] as const;
const workersRepresentativeNames = [
  'workersRepresentatives',
  'workersRepresentativesLead',
  'dutyAnnexes',
] as const;
const riskNames = ['unitRisks', 'hasUnitRisks', 'noUnitRisks', 'riskAssessment'] as const;

const periodicDurationPaths = [
  'training.periodicDuration',
  'positions[].trainingDuration',
  'equippedPositions[].trainingDuration',
  'themes',
] as const;
const trainingSchedulePaths = [
  'training.intervalPhrase',
  'training.administrative',
  'training.worker',
  'training.administrativeFrequency',
  'training.administrativeMonths',
  'training.workerFrequency',
  'training.workerMonths',
  'training.exceptions',
  'training.dayFrom',
  'training.dayTo',
  'positions[].intervalLabel',
  'equippedPositions[].intervalLabel',
  'dutyAnnexes',
  'themes',
] as const;

/**
 * The paths of the merge context each gap leaves out, which a template asking for any of them
 * cannot be merged without. `workersRepresentativeDecision` is in none: the cover lists 1.5 by
 * the headcount, whoever represents the workers.
 */
const printedAs = {
  'provider.legalName': ['provider.legalName', 'themes'],
  'provider.representativeName': ['provider.representativeName'],
  'provider.representativeRole': ['provider.representativeRole'],
  'provider.fireSafetyTechnician': [],
  'provider.fireSafetyTechnicianCertificate': [],
  'specialist.name': ['specialist.name', 'themes', 'riskEvaluator'],
  'specialist.professionalTitle': ['specialist.professionalTitle', 'riskEvaluator'],
  'client.representativeName': ['client.representativeName'],
  'client.representativeRole': ['client.representativeRole'],
  'client.trainingSchedule': [...periodicDurationPaths, ...trainingSchedulePaths],
  'responsible.workplace_manager': [
    'workplaceManagers',
    'workplaceManagersText',
    'workplaceManagersList',
    ...imminentDangerWordingNames,
    'dutyAnnexes',
    'themes',
  ],
  'responsible.first_aid': ['firstAiders', 'firstAiderNames', 'dutyAnnexes'],
  'responsible.risk_evaluation_team': ['evaluationTeam'],
  'responsible.imminent_danger': [
    'imminentDanger',
    'imminentDangerText',
    ...imminentDangerWordingNames,
    'dutyAnnexes',
  ],
  'responsible.workers_representative': workersRepresentativeNames,
  'responsible.workers_representatives_count': workersRepresentativeNames,
  'responsible.workers_representative_is_legal_representative': workersRepresentativeNames,
  'positions.any': [
    ...trainingSchedulePaths,
    'positions',
    'equippedPositions',
    'hasEquippedPositions',
    'unequippedPositionsText',
    'dutyAnnexes',
    'annexes',
    'noAnnexes',
    ...riskNames,
    'riskFactorSheets',
    'themes',
  ],
  'positions.equipment': [
    'equippedPositions',
    'hasEquippedPositions',
    'unequippedPositionsText',
    'dutyAnnexes',
    'riskFactorSheets',
  ],
  'positions.instructions': ['annexes', 'noAnnexes', 'dutyAnnexes', 'themes'],
  'positions.risk_evaluation': riskNames,
  'risk_evaluations.sensitive_groups': riskNames,
  'risk_evaluations.measures': riskNames,
  'risk_evaluations.plan': riskNames,
  'documents.own_instructions': ['themes'],
  'risk_zones.decided': ['riskZones'],
  'risk_zones.measures': ['riskZones'],
  'risk_factor_sheets.positions': ['riskFactorSheets'],
  'risk_factor_sheets.workplaces': ['riskFactorSheets'],
  'client.address': ['riskFactorSheets'],
  'client.phone': ['riskFactorSheets'],
  'responsible.fire_safety_coordinator': [],
  'responsible.fire_intervention_leader': [],
  'fire.trainingSchedule': [],
  'fire.smokingPolicy': [],
  'fire.waste': [],
  'fire.workplaces': [],
  'fire.equipment': [],
  'fire.substances': [],
  'fire.instructions': [],
  'documents.fire_own_instructions': [],
} satisfies Record<MissingDocumentData, readonly string[]>;

function missingDocumentPaths(facts: SsmSetFacts, code: MissingDocumentData): readonly string[] {
  if (code === 'client.trainingSchedule') {
    const withPosts = staffCategoriesWithPosts(facts.jobPositions);
    const adminMissing =
      withPosts.includes('technical_administrative') &&
      categoryInterval(facts.client, 'technical_administrative') === null;
    const workerMissing =
      withPosts.includes('execution') && categoryInterval(facts.client, 'execution') === null;
    const paths: string[] = [];
    if (facts.client.periodicTrainingMinutes === null) {
      paths.push(...periodicDurationPaths);
    }
    if (facts.client.trainingDayFrom === null) {
      paths.push('training.dayFrom');
    }
    if (facts.client.trainingDayTo === null) {
      paths.push('training.dayTo');
    }
    if (facts.client.trainingFirstMonth === null) {
      if (withPosts.includes('technical_administrative'))
        paths.push('training.administrativeMonths');
      if (withPosts.includes('execution')) paths.push('training.workerMonths');
      paths.push('training.exceptions', 'themes');
    }
    const inheritsMissingInterval = facts.jobPositions.some(
      (position) =>
        position.trainingIntervalMonths === null &&
        categoryInterval(facts.client, position.staffCategory) === null
    );
    if (adminMissing || workerMissing) {
      paths.push('training.intervalPhrase');
    }
    if (inheritsMissingInterval) {
      paths.push(
        'positions[].intervalLabel',
        'equippedPositions[].intervalLabel',
        'dutyAnnexes',
        'themes'
      );
    }
    if (adminMissing) {
      paths.push(
        'training.administrative',
        'training.administrativeFrequency',
        'training.administrativeMonths'
      );
    }
    if (workerMissing) {
      paths.push('training.worker', 'training.workerFrequency', 'training.workerMonths');
    }
    return [...new Set(paths)];
  }
  if (code === 'specialist.name') {
    return hasRiskEvaluator(facts)
      ? ['specialist.name', 'themes']
      : ['specialist.name', 'themes', 'riskEvaluator'];
  }
  if (code === 'specialist.professionalTitle') {
    return hasRiskEvaluator(facts)
      ? ['specialist.professionalTitle']
      : ['specialist.professionalTitle', 'riskEvaluator'];
  }
  return printedAs[code];
}

/** Whether the organization has named its risk evaluator; otherwise the specialist is printed. */
export const hasRiskEvaluator = (facts: Pick<DocumentFacts, 'organization'>) =>
  filled(facts.organization.riskEvaluatorName) && filled(facts.organization.riskEvaluatorTitle);

// Only a name with a title stands in; a name alone would print beside the specialist's title.
function riskEvaluatorOf(facts: SsmSetFacts): DocumentContext['riskEvaluator'] {
  const { organization, specialist } = facts;
  if (!hasRiskEvaluator(facts)) {
    return {
      name: specialist!.fullName!.trim(),
      professionalTitle: specialist!.professionalTitle!.trim(),
      certificate: null,
    };
  }
  return {
    name: organization.riskEvaluatorName!.trim(),
    professionalTitle: organization.riskEvaluatorTitle!.trim(),
    certificate: organization.riskEvaluatorCertificate?.trim() || null,
  };
}

// A representative whose employee has left no longer speaks for the workers.
const currentWorkersRepresentatives = (facts: Pick<DocumentFacts, 'responsiblePersons'>) =>
  facts.responsiblePersons.filter(
    (person) => person.roles.includes('workers_representative') && person.currentEmployee
  );

export function workersRepresentativeClash(
  facts: Pick<DocumentFacts, 'client' | 'responsiblePersons'>
): { representativeName: string; legalRepresentativeName: string } | null {
  const legalRepresentative = legalRepresentativeOf(facts);
  const legalRepresentativeName = legalRepresentative.fullName?.trim();
  if (!legalRepresentativeName && !legalRepresentative.employeeId) return null;
  const representative = currentWorkersRepresentatives(facts).find((person) =>
    isLegalRepresentative(person, legalRepresentative)
  );
  return representative
    ? {
        representativeName: representative.fullName.trim(),
        legalRepresentativeName: legalRepresentativeName || representative.fullName.trim(),
      }
    : null;
}

// "va fi instruit TRIMESTRIAL, respectiv în lunile …": the provider's decisions print it in
// capitals.
function frequency(intervalMonths: number) {
  const named: Record<number, string> = {
    1: 'LUNAR',
    3: 'TRIMESTRIAL',
    6: 'SEMESTRIAL',
    12: 'ANUAL',
  };
  return named[intervalMonths] ?? `LA ${intervalMonths} LUNI`;
}

export const months = (firstMonth: number, intervalMonths: number) => {
  const names = trainingMonths(firstMonth, intervalMonths).map((month) => monthNames[month - 1]!);
  return `${names.length === 1 ? 'luna' : 'lunile'} ${listed(names)}`;
};

function imminentDangerWordingOf(facts: Pick<DocumentFacts, 'client' | 'responsiblePersons'>) {
  const people = facts.responsiblePersons;
  const legalRepresentative = legalRepresentativeOf(facts);
  const managerRows = withRole(people, 'workplace_manager');
  const managers = distinctPeople(managerRows, legalRepresentative);
  const designatedManagers = distinctHolders(managerRows, 'imminent_danger', legalRepresentative);
  const others = distinctPeople(
    people.filter(
      (person) =>
        person.roles.includes('imminent_danger') && !person.roles.includes('workplace_manager')
    ),
    legalRepresentative
  );
  if (designatedManagers.length === 0) return { wording: 'designate', designatedManagers, others };
  const wording =
    designatedManagers.length === managers.length
      ? others.length === 0
        ? 'assume'
        : 'assume_and_designate'
      : others.length === 0
        ? 'assign'
        : 'designate_alongside';
  return { wording, designatedManagers, others };
}

// Every non-null assertion below sits behind `scope.include(...)` for the path its gap covers.
function contextParts(facts: SsmSetFacts, scope: ContextScope): ContextParts<DocumentContext> {
  const { organization, client } = facts;
  const year = Number(facts.issueDate.slice(0, 4));
  const legalRepresentative = legalRepresentativeOf(facts);
  const holding = (role: ResponsiblePersonRole) =>
    distinctHolders(facts.responsiblePersons, role, legalRepresentative).map(asPerson);
  const workplaceManagers = holding('workplace_manager');
  const managerRows = distinctHolders(
    facts.responsiblePersons,
    'workplace_manager',
    legalRepresentative
  );
  // A missing representative leaves out only the client part, so the themes still reach this.
  const representative = client.representativeName?.trim();
  const trainerOf = (position: DocumentFacts['jobPositions'][number]) => {
    const provider = providerTrainer(organization.legalName!, facts.specialist!.fullName!);
    if (position.staffCategory !== 'execution') return provider;
    const resolved = resolveTrainer(
      position.currentEmployees,
      {
        managers: managerRows,
        legalRepresentative: representative
          ? { employeeId: legalRepresentative.employeeId, fullName: representative }
          : null,
        specialist: { employeeId: null, fullName: facts.specialist!.fullName! },
      },
      legalRepresentative
    );
    switch (resolved?.kind) {
      case 'managers':
        return workplaceManagersTrainer(resolved.managers.map((person) => person.fullName.trim()));
      case 'legal_representative':
        return `${representative} – ${client.representativeRole?.trim() || 'administrator'}`;
      default:
        return provider;
    }
  };
  const firstAiders = holding('first_aid');
  const imminentDanger = holding('imminent_danger');
  const imminentDangerWording = imminentDangerWordingOf(facts);
  const workersRepresentatives = distinctPeople(
    currentWorkersRepresentatives(facts),
    legalRepresentative
  ).map(asPerson);
  const intervalOf = (position: DocumentFacts['jobPositions'][number]) =>
    position.trainingIntervalMonths ?? categoryInterval(client, position.staffCategory);
  const withPosts = staffCategoriesWithPosts(facts.jobPositions);
  // An interval saved for a category without posts stays saved and is not printed.
  const printedInterval = (category: StaffCategory) =>
    withPosts.includes(category) ? categoryInterval(client, category) : null;
  const administrativeInterval = printedInterval('technical_administrative');
  const workerInterval = printedInterval('execution');
  const intervalExceptions = facts.jobPositions.flatMap((position) => {
    const interval = position.trainingIntervalMonths;
    return interval === null || interval === categoryInterval(client, position.staffCategory)
      ? []
      : [{ name: position.name.trim(), interval }];
  });
  const positionContext = (
    position: DocumentFacts['jobPositions'][number],
    rootPath: 'positions' | 'equippedPositions'
  ): PositionContext =>
    ({
      name: position.name.trim(),
      activities: position.activities?.trim() || '—',
      staffCategory: staffCategoryLabels[position.staffCategory],
      workZone: position.workZone?.trim() ?? '',
      workZoneLine: Boolean(position.workZone?.trim()),
      workZoneOrDash: position.workZone?.trim() || '—',
      ...(scope.include(`${rootPath}[].intervalLabel`)
        ? { intervalLabel: intervalLabel(intervalOf(position)) }
        : {}),
      ...(scope.include(`${rootPath}[].trainingDuration`)
        ? { trainingDuration: unbroken(formatTrainingDuration(client.periodicTrainingMinutes!)) }
        : {}),
    }) as PositionContext;
  const unequipped = facts.jobPositions.filter((position) => position.equipment.length === 0);
  let builtRisks: DocumentContext['unitRisks'] | undefined;
  const risks = () => (builtRisks ??= unitRisks(facts.riskEvaluations, facts.jobPositions));
  let builtAnnexes: AnnexContext[] | undefined;
  const annexes = () => (builtAnnexes ??= annexedModules(facts, 'ssm'));
  const decisionNumberOfType = (typeKey: (typeof decisionTypeKeys)[number]) =>
    facts.firstDecisionNumber + decisionTypeKeys.indexOf(typeKey);
  const workersRepresentativeDecision = () =>
    documentApplies(facts, 'decision_workers_representative') ||
    facts.workersRepresentativeDecisionGenerated;
  return {
    branding: () => facts.branding,
    issueDate: () => printedDate(facts.issueDate),
    issueYear: () => String(year),
    followingYear: () => String(year + 1),
    decisionNumbers: () =>
      Object.fromEntries(
        decisionTypeKeys.map((key, index) => [key, facts.firstDecisionNumber + index])
      ) as DocumentContext['decisionNumbers'],
    client: () =>
      ({
        legalName: client.legalName.trim(),
        ...(scope.include('client.representativeName')
          ? { representativeName: client.representativeName!.trim() }
          : {}),
        ...(scope.include('client.representativeRole')
          ? { representativeRole: client.representativeRole!.trim() }
          : {}),
      }) as DocumentContext['client'],
    provider: () => {
      const result: Partial<DocumentContext['provider']> = {};
      if (scope.include('provider.legalName')) result.legalName = organization.legalName!.trim();
      if (scope.include('provider.representativeName')) {
        result.representativeName = organization.representativeName!.trim();
      }
      if (scope.include('provider.representativeRole')) {
        result.representativeRole = organization.representativeRole!.trim();
      }
      return Object.keys(result).length > 0 ? (result as DocumentContext['provider']) : undefined;
    },
    specialist: () => {
      const result: Partial<DocumentContext['specialist']> = {};
      if (scope.include('specialist.name')) result.name = facts.specialist!.fullName!.trim();
      if (scope.include('specialist.professionalTitle')) {
        result.professionalTitle = facts.specialist!.professionalTitle!.trim();
      }
      return Object.keys(result).length > 0 ? (result as DocumentContext['specialist']) : undefined;
    },
    riskEvaluator: () => riskEvaluatorOf(facts),
    workplaceManagers: () => workplaceManagers,
    workplaceManagersText: () => described(workplaceManagers),
    workplaceManagersList: () =>
      workplaceManagers.map((person) => `${person.name}, ${person.jobTitle}`).join('; '),
    firstAiders: () => firstAiders,
    firstAiderNames: () => listed(firstAiders.map((person) => person.name)),
    evaluationTeam: () => holding('risk_evaluation_team'),
    imminentDanger: () => imminentDanger,
    imminentDangerText: () => described(imminentDanger),
    workplaceManagersAssumeImminentDanger: () => imminentDangerWording.wording === 'assume',
    workplaceManagersAssumeAndDesignateImminentDanger: () =>
      imminentDangerWording.wording === 'assume_and_designate',
    workplaceManagersDesignateAlongsideImminentDanger: () =>
      imminentDangerWording.wording === 'designate_alongside',
    workplaceManagersAssignImminentDanger: () => imminentDangerWording.wording === 'assign',
    workplaceManagersDesignateImminentDanger: () => imminentDangerWording.wording === 'designate',
    imminentDangerOthersText: () =>
      imminentDangerWording.wording === 'assume_and_designate' ||
      imminentDangerWording.wording === 'designate_alongside'
        ? described(imminentDangerWording.others.map(asPerson))
        : null,
    imminentDangerManagerNames: () =>
      imminentDangerWording.wording === 'designate_alongside' ||
      imminentDangerWording.wording === 'assign'
        ? listed(imminentDangerWording.designatedManagers.map((person) => person.fullName.trim()))
        : null,
    // A 1.5 that exists stays in the set below 10 employees, so the cover keeps listing it.
    workersRepresentativeDecision,
    workersRepresentatives: () => workersRepresentatives,
    workersRepresentativesLead: () =>
      workersRepresentatives.length === 1 ? 'următorul angajat' : 'următorii angajați',
    training: () => {
      const result: Partial<DocumentContext['training']> = {};
      if (scope.include('training.periodicDuration') && client.periodicTrainingMinutes !== null) {
        result.periodicDuration = unbroken(formatTrainingDuration(client.periodicTrainingMinutes));
      }
      if (scope.include('training.intervalPhrase')) {
        result.intervalPhrase =
          (administrativeInterval !== null && workerInterval !== null) ||
          intervalExceptions.length > 0
            ? 'se stabilesc următoarele intervale de timp'
            : 'se stabilește următorul interval de timp';
      }
      if (scope.include('training.administrative')) {
        result.administrative = administrativeInterval !== null;
      }
      if (scope.include('training.worker')) {
        result.worker = workerInterval !== null;
      }
      if (administrativeInterval !== null) {
        if (scope.include('training.administrativeFrequency')) {
          result.administrativeFrequency = frequency(administrativeInterval);
        }
        if (client.trainingFirstMonth !== null && scope.include('training.administrativeMonths')) {
          result.administrativeMonths = months(client.trainingFirstMonth, administrativeInterval);
        }
      }
      if (workerInterval !== null) {
        if (scope.include('training.workerFrequency')) {
          result.workerFrequency = frequency(workerInterval);
        }
        if (client.trainingFirstMonth !== null && scope.include('training.workerMonths')) {
          result.workerMonths = months(client.trainingFirstMonth, workerInterval);
        }
      }
      const { trainingFirstMonth } = client;
      if (trainingFirstMonth !== null && scope.include('training.exceptions')) {
        result.exceptions = intervalExceptions.map(({ name, interval }) => ({
          name,
          frequency: frequency(interval),
          months: months(trainingFirstMonth, interval),
        }));
      }
      if (client.trainingDayFrom !== null && scope.include('training.dayFrom')) {
        const intervals = [
          administrativeInterval,
          workerInterval,
          ...intervalExceptions.map(({ interval }) => interval),
        ];
        result.dayFrom = trainingDayInEvery(
          client.trainingDayFrom,
          trainingFirstMonth === null
            ? []
            : intervals.flatMap((interval) =>
                interval === null ? [] : trainingMonths(trainingFirstMonth, interval)
              )
        );
      }
      if (client.trainingDayTo !== null && scope.include('training.dayTo')) {
        result.dayTo = client.trainingDayTo;
      }
      return Object.keys(result).length > 0 ? (result as DocumentContext['training']) : undefined;
    },
    unitRisks: risks,
    hasUnitRisks: () => risks().length > 0,
    noUnitRisks: () => risks().length === 0,
    riskAssessment: () =>
      riskAssessment({
        evaluations: facts.riskEvaluations,
        positions: facts.jobPositions,
        sensitiveGroupsState: client.sensitiveGroupsState,
        caenCode: client.caenCode,
        workplaces: facts.workplaces,
        currentEmployeeCount: facts.currentEmployeeCount,
      }),
    riskZones: () => riskZonesRecord(facts) ?? undefined,
    riskFactorSheets: () => riskFactorSheets(facts) ?? undefined,
    positions: () => facts.jobPositions.map((position) => positionContext(position, 'positions')),
    // Separate from `positions` so gap rules can omit equipment without leaving out `positions`.
    equippedPositions: () =>
      facts.jobPositions.flatMap((position) =>
        position.equipment.length === 0
          ? []
          : [
              {
                ...positionContext(position, 'equippedPositions'),
                equipment: position.equipment.map((entry) => ({
                  risk: entry.risk.trim(),
                  item: entry.item.trim(),
                  quantityLabel: quantityLabel(entry),
                  allocationLabel: allocationLabels[entry.allocation],
                })),
              },
            ]
      ),
    hasEquippedPositions: () => unequipped.length < facts.jobPositions.length,
    dutyAnnexes: () =>
      dutyAnnexes(facts, {
        annexes: annexes(),
        intervalMonths: (position) => intervalOf(position)!,
        decisionNumbers: {
          decision_imminent_danger: decisionNumberOfType('decision_imminent_danger'),
          decision_workers_representative: decisionNumberOfType('decision_workers_representative'),
        },
        workersRepresentativeDecision: workersRepresentativeDecision(),
      }),
    unequippedPositionsText: () =>
      unequipped.length === 0
        ? null
        : `${unequipped.length === 1 ? 'postul de lucru' : 'posturile de lucru'} ${listed(unequipped.map((position) => position.name.trim()))}`,
    annexes,
    noAnnexes: () => annexes().length === 0,
    themes: () =>
      facts.ownInstructions
        ? trainingThemes({
            ownInstructions: facts.ownInstructions,
            positions: facts.jobPositions.map((position) => ({
              name: position.name,
              workZone: position.workZone?.trim() || client.legalName.trim(),
              staffCategory: position.staffCategory,
              intervalMonths: intervalOf(position),
              moduleIds: position.instructions
                .filter((module) => module.domain === 'ssm')
                .map((module) => module.moduleId),
              trainer: trainerOf(position),
            })),
            firstMonth: client.trainingFirstMonth!,
            periodicTrainingMinutes: client.periodicTrainingMinutes!,
          })
        : undefined,
    eventRegisters: () => facts.eventRegisters && eventRegisterData(facts.eventRegisters),
    knowledgeTests: () => printedTests(facts.testQuestions, ['test_hiring']),
  };
}

const documentGaps = gapRules<SsmSetFacts, MissingDocumentData, DocumentContext>({
  missing: missingDocumentData,
  printedAs,
  missingPaths: missingDocumentPaths,
  parts: contextParts,
});

/** Whether a gap is in a path a document prints: one its snapshot keeps or its template asks for. */
export const documentGapConcerns: (
  code: string,
  printedPaths: readonly string[],
  facts?: SsmSetFacts
) => boolean = documentGaps.concerns;

export const documentGapRefuses: (
  code: string,
  absentPaths: readonly string[],
  facts?: SsmSetFacts
) => boolean = documentGaps.refuses;

/**
 * The data every template is merged with. Call `missingDocumentData` first: this throws when
 * something is missing, because a data field is never left blank in a document.
 */
export const buildDocumentContext: (facts: SsmSetFacts) => DocumentContext = documentGaps.build;

/**
 * The data one document is merged with when it is generated again: what the gaps of
 * `missingDocumentData(facts, typeKey)` cover is left out rather than left blank, so a template
 * that prints any of it has no value for it.
 */
export const buildPartialDocumentContext = documentGaps.buildPartial as (
  facts: SsmSetFacts,
  typeKey: string,
  only?: readonly string[]
) => PartialDocumentContext;

const groupOrder = (group: InstructionModuleGroup) => instructionCategories.indexOf(group);

/**
 * The modules of one domain the current positions apply, each once, numbered in group and title
 * order: what the own instructions of that domain's set annex.
 */
export function annexedModules(
  facts: Pick<DocumentFacts, 'jobPositions'>,
  domain: InstructionDomain
): AnnexContext[] {
  const modules = new Map<string, DocumentFacts['jobPositions'][number]['instructions'][number]>();
  for (const position of facts.jobPositions) {
    for (const module of position.instructions) {
      if (module.domain === domain) modules.set(module.moduleId, module);
    }
  }
  return [...modules.values()]
    .sort(
      (a, b) =>
        groupOrder(a.group) - groupOrder(b.group) ||
        collator.compare(a.title, b.title) ||
        a.moduleId.localeCompare(b.moduleId)
    )
    .map((module, index) => ({
      number: index + 1,
      title: module.title.trim(),
      versionId: module.version.id,
      versionDate: printedDay(module.version.createdAt),
    }));
}

const intervalLabel = (months: number | null) =>
  months === null ? '—' : trainingIntervalLabel(months);

export type ApplicabilityFacts = Pick<DocumentFacts, 'currentEmployeeCount' | 'hasParticipants'> & {
  workplaces: readonly Pick<FireWorkplaceFacts, 'id' | 'officeHasActivity'>[];
  /** Absent from the occupational safety set's facts, which never ask of a fire-safety type. */
  fireSafety?: Pick<FireSafetyClientFacts, 'installations'>;
};

const kindsWithRegister: ReadonlySet<string> = new Set(fireInstallationKindsWithRegister);

/** On a workplace the set lists, since the register prints a sheet for each of those only. */
function hasInstallationWithRegister({ workplaces, fireSafety }: ApplicabilityFacts) {
  const listed = new Set(
    workplaces.filter((workplace) => workplace.officeHasActivity).map((workplace) => workplace.id)
  );
  return (fireSafety?.installations ?? []).some(
    (installation) =>
      kindsWithRegister.has(installation.kind) && listed.has(installation.workplaceId)
  );
}

/**
 * Whether a document belongs in this client's set. Decision 1.5 only does from 10 current
 * employees (ADR 010), and so do the fire-safety documents of OMAI 163/2007 art. 17 or 18 alone
 * (ADR 020), the installation register also below ten once the client has an installation it
 * keeps (art. 142); the annex on the electronic signature only once the client has participants,
 * who are the ones who sign (ADR 023). A document that already exists is kept regardless.
 */
export function documentApplies(facts: ApplicabilityFacts, typeKey: string): boolean {
  if (typeKey === 'signing_regulation_annex') return facts.hasParticipants;
  if (typeKey === 'decision_workers_representative') {
    return requiredWorkersRepresentatives(facts.currentEmployeeCount) > 0;
  }
  if (typeKey === 'fire_installation_register' && hasInstallationWithRegister(facts)) return true;
  if ((fireSafetyTypeKeysFromTenEmployees as readonly string[]).includes(typeKey)) {
    return facts.currentEmployeeCount >= 10;
  }
  return true;
}

/**
 * What one template is merged with: a decision also gets its number, the one the document
 * already has when it is generated again, and a test its own questions, since the set's other
 * documents must not hold them in their snapshots.
 */
export function documentData(
  context: PartialDocumentContext,
  typeKey: string,
  decisionNumber: number | null = decisionNumberOf(context, typeKey)
) {
  const shared: Record<string, unknown> = {
    ...context,
    ...knowledgeTestData(context.knowledgeTests, typeKey),
  };
  delete shared.decisionNumbers;
  delete shared.knowledgeTests;
  if (typeKey === 'event_registers') {
    if (!shared.eventRegisters) shared.eventRegisters = eventRegisterData(emptyEventRegisters());
  } else delete shared.eventRegisters;
  return decisionNumber === null ? shared : { ...shared, decisionNumber };
}

/** The number a decision gets in this generation; null for any other document. */
export function decisionNumberOf(
  context: Partial<Pick<DocumentContext, 'decisionNumbers'>>,
  typeKey: string
) {
  return context.decisionNumbers && typeKey in context.decisionNumbers
    ? context.decisionNumbers[typeKey as keyof DocumentContext['decisionNumbers']]
    : null;
}
