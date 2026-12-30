import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type {
  KnowledgeTest,
  MissingSheetData,
  ResponsiblePersonRole,
  SupplementaryTrainingReason,
  TestState,
  TrainingDomain,
  TrainingPhase,
  TrainingState,
} from '@ssm-usor/contracts';

import type { Participation } from '@/features/participation/participation-context';

// The contracts' labels are Romanian strings; the portal keeps its own messages so that each
// can be translated.
export const trainingStateMessages: Record<TrainingState, MessageDescriptor> = {
  untrained: msg`Fără instruire`,
  current: msg`La zi`,
  due: msg`Scadentă`,
  overdue: msg`Depășită`,
};

type PortalTestState = Exclude<TestState, 'unverified'>;

// A hiring test from paper that could not be verified awaits nothing, so the portal shows no
// state for it (ADR 032).
export const portalTestState = (state: TestState | null): PortalTestState | null =>
  state === 'unverified' ? null : state;

export const testStateMessages: Record<PortalTestState, MessageDescriptor> = {
  none: msg`Fără test`,
  pending: msg`Test la angajare de susținut`,
  passed: msg`Test promovat`,
  annual_due: msg`Test anual de susținut`,
};

export const testNameMessages: Record<KnowledgeTest, MessageDescriptor> = {
  hiring: msg`Testul la angajare`,
  annual: msg`Testul anual`,
};

// Whole titles rather than the test and the domain joined, which reads wrong in English.
const testTitleMessages = {
  'ssm.hiring': msg`Testul la angajare SSM`,
  'su.hiring': msg`Testul la angajare SU`,
  'su.annual': msg`Testul anual SU`,
};

const testTodoMessages = {
  'ssm.hiring': msg`Susține testul la angajare SSM`,
  'su.hiring': msg`Susține testul la angajare SU`,
  'su.annual': msg`Susține testul anual SU`,
};

// There is no annual occupational safety test (ADR 024); its key falls back to the hiring one.
const testKeyOf = (domain: TrainingDomain, test: KnowledgeTest) =>
  domain === 'su' && test === 'annual' ? 'su.annual' : (`${domain}.hiring` as const);

export const testTitleMessage = (domain: TrainingDomain, test: KnowledgeTest) =>
  testTitleMessages[testKeyOf(domain, test)];

export const testTodoMessage = (domain: TrainingDomain, test: KnowledgeTest) =>
  testTodoMessages[testKeyOf(domain, test)];

const testSheetTitleMessages = {
  'ssm.hiring': msg`Fișa de test la angajare SSM`,
  'su.hiring': msg`Fișa de test la angajare SU`,
  'su.annual': msg`Fișa de test anual SU`,
};

export const testSheetTitleMessage = (domain: TrainingDomain, test: KnowledgeTest) =>
  testSheetTitleMessages[testKeyOf(domain, test)];

export const trainingDomainMessages: Record<TrainingDomain, MessageDescriptor> = {
  ssm: msg`SSM`,
  su: msg`SU`,
};

export const trainingDomainNames: Record<TrainingDomain, MessageDescriptor> = {
  ssm: msg`Securitatea muncii (SSM)`,
  su: msg`Situații de urgență (SU)`,
};

export const trainingPhaseMessages: Record<TrainingPhase, MessageDescriptor> = {
  introductory_general: msg`Instruire introductiv-generală`,
  workplace: msg`Instruire la locul de muncă`,
  periodic: msg`Instruire periodică`,
  supplementary: msg`Instruire periodică suplimentară`,
};

const supplementaryReasonMessages: Record<SupplementaryTrainingReason, MessageDescriptor> = {
  absence_over_thirty_days: msg`Absență de peste 30 de zile lucrătoare`,
  rules_changed: msg`Modificarea prevederilor de securitate și sănătate în muncă sau a instrucțiunilor proprii`,
  after_accident: msg`Reluarea activității după un accident de muncă`,
  special_works: msg`Executarea unor lucrări speciale`,
  new_equipment: msg`Introducerea unui echipament de muncă sau modificarea celui existent`,
  changed_procedure: msg`Modificarea tehnologiilor existente sau a procedurilor de lucru`,
  new_technology: msg`Introducerea unei noi tehnologii sau proceduri de lucru`,
  after_emergency: msg`Reluarea activității după un incendiu, o explozie sau altă situație de urgență`,
};

const fireSafetyReasonMessages: Partial<Record<SupplementaryTrainingReason, MessageDescriptor>> = {
  absence_over_thirty_days: msg`Absență de peste 30 de zile calendaristice`,
  changed_procedure: msg`Modificarea procesului tehnologic`,
  new_technology: msg`Introducerea unor noi tehnologii`,
  rules_changed: msg`Modificarea regulilor sau a instrucțiunilor proprii de apărare împotriva incendiilor`,
};

export const supplementaryReasonMessage = (
  domain: TrainingDomain,
  reason: SupplementaryTrainingReason
) =>
  (domain === 'su' ? fireSafetyReasonMessages[reason] : undefined) ??
  supplementaryReasonMessages[reason];

export const responsiblePersonRoleMessages: Record<ResponsiblePersonRole, MessageDescriptor> = {
  workplace_manager: msg`Conducător al locului de muncă`,
  first_aid: msg`Prim ajutor`,
  risk_evaluation_team: msg`Echipa de evaluare a riscurilor`,
  imminent_danger: msg`Pericol grav și iminent`,
  workers_representative: msg`Reprezentantul lucrătorilor`,
  fire_safety_coordinator: msg`Coordonator privind apărarea împotriva incendiilor`,
  fire_intervention_leader: msg`Șef echipă de primă intervenție`,
};

export const missingSheetDataMessages: Record<MissingSheetData, MessageDescriptor> = {
  'employee.commute_route': msg`traseul de deplasare`,
  'employee.workplace': msg`punctul de lucru`,
};

export const participationKindMessages: Record<Participation['kind'], MessageDescriptor> = {
  employee: msg`Lucrător`,
  client_administrator: msg`Administrator în portal`,
};
