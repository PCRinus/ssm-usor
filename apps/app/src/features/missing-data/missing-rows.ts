import {
  capitalized,
  countOf,
  type DocumentSet,
  type JobPositionDecision,
  type MissingDocumentData,
  type MissingServiceContractData,
  type MissingSheetData,
  requiredWorkersRepresentatives,
  type ResponsiblePersonRole,
  type RiskEvaluationGap,
  type RiskEvaluationKind,
  workersRepresentativesCount,
} from '@ssm-usor/contracts';
import { linkOptions } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { maskPeople } from '@/components/mask-people';
import type {
  DocumentSectionId,
  FireSafetyDocumentSectionId,
} from '@/features/documents/document-sections';
import { joinNames } from '@/features/imports/library/library-model';
import { type PositionSection, positionSections } from '@/features/job-positions/position-sections';
import {
  clientEvaluationsSection,
  evaluationSections,
  riskZonesSection,
} from '@/features/risk-evaluations/risk-evaluation-schema';
import { settingsLink } from '@/features/settings/settings-search';
import { responsibleRoleLabels } from '@/features/training/responsible-person-schema';

import type {
  AuthorizationsFocus,
  ClientDetailsFocus,
  CompanyFocus,
  ContractFocus,
  EmployeeFocus,
  FireSafetyMeansFocus,
  OrganizationCompanyFocus,
  ProfileFocus,
  TrainingFocus,
} from './focus';

const to = {
  clientDetails: (clientId: string, focus: ClientDetailsFocus) =>
    linkOptions({ to: '/clienti/$clientId/detalii', params: { clientId }, search: { focus } }),
  training: (clientId: string, focus: TrainingFocus) =>
    linkOptions({ to: '/clienti/$clientId/instruire', params: { clientId }, search: { focus } }),
  fireSafetyMeans: (clientId: string, focus: FireSafetyMeansFocus) =>
    linkOptions({
      to: '/clienti/$clientId/mijloace-de-aparare',
      params: { clientId },
      search: { focus },
    }),
  clientEvaluations: (clientId: string) =>
    linkOptions({
      to: '/clienti/$clientId/posturi',
      params: { clientId },
      hash: clientEvaluationsSection,
    }),
  clientEvaluation: (clientId: string, evaluationId: string) =>
    linkOptions({
      to: '/clienti/$clientId/posturi/fise-de-evaluare/$evaluationId',
      params: { clientId, evaluationId },
      hash: evaluationSections.factors,
    }),
  addPosition: (clientId: string) =>
    linkOptions({
      to: '/clienti/$clientId/posturi',
      params: { clientId },
      search: { focus: 'add-position' as const },
    }),
  positions: (clientId: string) =>
    linkOptions({ to: '/clienti/$clientId/posturi', params: { clientId } }),
  riskZones: (clientId: string) =>
    linkOptions({ to: '/clienti/$clientId/posturi', params: { clientId }, hash: riskZonesSection }),
  documentSection: (clientId: string, section: DocumentSectionId) =>
    linkOptions({
      to: '/clienti/$clientId/documente-ssm',
      params: { clientId },
      search: { section },
    }),
  fireSafetyDocumentSection: (clientId: string, section: FireSafetyDocumentSectionId) =>
    linkOptions({
      to: '/clienti/$clientId/documente-su',
      params: { clientId },
      search: { section },
    }),
  position: (clientId: string, jobPositionId: string, section: PositionSection) =>
    linkOptions({
      to: '/clienti/$clientId/posturi/$jobPositionId',
      params: { clientId, jobPositionId },
      hash: section,
    }),
  // Before the position is evaluated, the page offers to start.
  positionEvaluation: (clientId: string, jobPositionId: string) =>
    linkOptions({
      to: '/clienti/$clientId/posturi/$jobPositionId/fisa-de-evaluare',
      params: { clientId, jobPositionId },
      hash: evaluationSections.factors,
    }),
  clientContract: (clientId: string) =>
    linkOptions({
      to: '/clienti/$clientId/contract',
      params: { clientId },
      search: { focus: 'contract-details' as const },
      replace: true,
      resetScroll: false,
    }),
  // Only the contract card on the same page links here, so it stays one entry of the history.
  lead: (leadId: string, focus: CompanyFocus | ContractFocus) =>
    linkOptions({
      to: '/oferte/$leadId',
      params: { leadId },
      search: { focus },
      replace: true,
      resetScroll: false,
    }),
  organizationCompany: (focus: OrganizationCompanyFocus) =>
    linkOptions({ to: '/organizatie/date-firma', search: { focus } }),
  authorizations: (focus: AuthorizationsFocus) =>
    linkOptions({ to: '/organizatie/abilitari', search: { focus } }),
  profile: (focus: ProfileFocus) => settingsLink('profil', focus),
  employeeEdit: (clientId: string, employeeId: string, focus: EmployeeFocus) =>
    linkOptions({
      to: '/clienti/$clientId/angajati/$employeeId/editare',
      params: { clientId, employeeId },
      search: { focus },
    }),
};

export type MissingTarget = ReturnType<(typeof to)[keyof typeof to]>;

export type MissingAction =
  'declare_no_sensitive_groups' | 'declare_no_risk_zones' | 'declare_no_fire_substances';

export type MissingRow = {
  key: string;
  label: string;
  detail?: ReactNode;
  // Null when the person looking cannot fix it, such as a specialist and the organization's data.
  target: MissingTarget | null;
  action?: MissingAction;
};

export type MissingGroup = {
  place: string;
  heading: string;
  hint?: string;
  copyText?: string;
  rows: MissingRow[];
};

export const missingCountLabel = (count: number) =>
  countOf(count, 'dată de completat', 'date de completat');

export const countRows = (groups: readonly MissingGroup[]) =>
  groups.reduce((total, group) => total + group.rows.length, 0);

// The order of the keys is the order of the groups in the form.
export const documentPlaces = {
  organization: 'Datele organizației',
  profile: 'Profilul tău',
  clientDetails: 'Firmă și puncte de lucru',
  fireSafetyMeans: 'Mijloacele de apărare',
  training: 'Program de instruire și responsabili',
  jobPositions: 'Posturile de lucru',
  riskEvaluations: 'Evaluarea riscurilor',
  documents: 'Documentația SSM',
  fireSafetyDocuments: 'Documentația SU',
} as const;

type DocumentPlace = keyof typeof documentPlaces;

type Clash = { representativeName: string; legalRepresentativeName: string } | null;

type IncompleteFireSubstance = {
  id: string;
  name: string;
  missing: readonly ('classification' | 'quantity')[];
};

const substanceGaps = [
  { label: 'clasificarea și cantitatea', lacks: ['classification', 'quantity'] },
  { label: 'clasificarea', lacks: ['classification'] },
  { label: 'cantitatea', lacks: ['quantity'] },
] as const;

function incompleteSubstancesDetail(substances: readonly IncompleteFireSubstance[]) {
  const phrases = substanceGaps.flatMap(({ label, lacks }) => {
    const names = substances
      .filter(
        (substance) =>
          substance.missing.length === lacks.length &&
          lacks.every((field) => substance.missing.includes(field))
      )
      .map((substance) => `„${substance.name}”`);
    if (names.length === 0) return [];
    return [`${label} ${names.length === 1 ? 'substanței' : 'substanțelor'} ${joinNames(names)}`];
  });
  const text = phrases.join('; ');
  return `${capitalized(text)}.`;
}

type UnansweredRiskSheets = {
  positions: readonly { id: string; name: string }[];
  workplaces: readonly { id: string; name: string }[];
};

type DocumentContext = {
  clientId: string;
  clash: Clash;
  currentEmployeeCount?: number;
  set: DocumentSet;
  incompleteFireSubstances: readonly IncompleteFireSubstance[];
  workplacesWithoutExtinguisher: readonly { name: string }[];
  unansweredRiskSheets: UnansweredRiskSheets;
};

const responsible = (role: ResponsiblePersonRole, focus: TrainingFocus) => ({
  place: 'training' as const,
  label: responsibleRoleLabels[role].label,
  detail: 'Nicio persoană responsabilă nu are încă acest rol.',
  target: ({ clientId }: DocumentContext) => to.training(clientId, focus),
});

const representativesNeeded = (currentEmployeeCount: number) =>
  `Cu ${countOf(currentEmployeeCount, 'lucrător', 'lucrători')}, clientul are nevoie de cel puțin ${workersRepresentativesCount(requiredWorkersRepresentatives(currentEmployeeCount))}.`;

export const documentMissingData: Record<
  MissingDocumentData,
  {
    place: DocumentPlace;
    label: string;
    detail?: ReactNode | ((context: DocumentContext) => ReactNode);
    target: (context: DocumentContext) => MissingTarget;
  }
> = {
  'provider.legalName': {
    place: 'organization',
    label: 'Denumirea legală',
    target: () => to.organizationCompany('legal-name'),
  },
  'provider.representativeName': {
    place: 'organization',
    label: 'Numele reprezentantului legal',
    target: () => to.organizationCompany('representative-name'),
  },
  'provider.representativeRole': {
    place: 'organization',
    label: 'Funcția reprezentantului legal',
    target: () => to.organizationCompany('representative-role'),
  },
  'provider.fireSafetyTechnician': {
    place: 'organization',
    label: 'Cadrul tehnic PSI',
    detail: 'Numele lui apare pe documentele SU.',
    target: () => to.authorizations('fire-safety-technician'),
  },
  // The technician's own key opens the certificate field once the name is saved.
  'provider.fireSafetyTechnicianCertificate': {
    place: 'organization',
    label: 'Certificatul cadrului tehnic PSI',
    detail: 'Decizia de numire a cadrului tehnic PSI îl tipărește.',
    target: () => to.authorizations('fire-safety-technician'),
  },
  'specialist.name': {
    place: 'profile',
    label: 'Numele tău',
    target: () => to.profile('full-name'),
  },
  'specialist.professionalTitle': {
    place: 'profile',
    label: 'Titlul profesional',
    detail: 'Apare lângă numele tău în documente.',
    target: () => to.profile('professional-title'),
  },
  'client.representativeName': {
    place: 'clientDetails',
    label: 'Numele reprezentantului legal',
    target: ({ clientId }) => to.clientDetails(clientId, 'legal-representative-name'),
  },
  'client.representativeRole': {
    place: 'clientDetails',
    label: 'Funcția reprezentantului legal',
    target: ({ clientId }) => to.clientDetails(clientId, 'legal-representative-role'),
  },
  'client.address': {
    place: 'clientDetails',
    label: 'Adresa sediului',
    detail:
      'Județul, localitatea și strada, pe care le tipărește antetul fișelor din documentul 14.',
    target: ({ clientId }) => to.clientDetails(clientId, 'company-address'),
  },
  'client.phone': {
    place: 'clientDetails',
    label: 'Telefonul persoanei de contact',
    detail: 'Antetul fișelor din documentul 14 îl tipărește.',
    target: ({ clientId }) => to.clientDetails(clientId, 'contact-phone'),
  },
  'client.trainingSchedule': {
    place: 'training',
    label: 'Programul instruirii periodice',
    detail: 'Intervalele pe categorii, prima lună, durata și zilele.',
    target: ({ clientId }) => to.training(clientId, 'training-schedule'),
  },
  'responsible.workplace_manager': responsible('workplace_manager', 'workplace-manager'),
  'responsible.first_aid': responsible('first_aid', 'first-aid'),
  'responsible.risk_evaluation_team': responsible('risk_evaluation_team', 'risk-evaluation-team'),
  'responsible.imminent_danger': responsible('imminent_danger', 'imminent-danger'),
  'responsible.workers_representative': {
    place: 'training',
    label: 'Reprezentantul lucrătorilor',
    // Below 10 employees only a decision 1.5 generated earlier asks for one (ADR 010).
    detail: ({ currentEmployeeCount }) => {
      if (currentEmployeeCount === undefined) {
        return 'Ales dintre lucrători. Clientul are cel puțin 10 lucrători.';
      }
      const needed = requiredWorkersRepresentatives(currentEmployeeCount);
      if (needed === 0) {
        return 'Ales dintre lucrătorii actuali. Decizia îl numește și când clientul are sub 10 lucrători.';
      }
      if (needed === 1) return 'Ales dintre lucrători. Clientul are cel puțin 10 lucrători.';
      return `Aleși dintre lucrători. ${representativesNeeded(currentEmployeeCount)}`;
    },
    target: ({ clientId }) => to.training(clientId, 'workers-representative'),
  },
  'responsible.workers_representatives_count': {
    place: 'training',
    label: 'Mai mulți reprezentanți ai lucrătorilor',
    detail: ({ currentEmployeeCount }) =>
      currentEmployeeCount === undefined
        ? 'Clientul are cel puțin 50 de lucrători.'
        : representativesNeeded(currentEmployeeCount),
    target: ({ clientId }) => to.training(clientId, 'workers-representative'),
  },
  'responsible.workers_representative_is_legal_representative': {
    place: 'training',
    label: 'Alt reprezentant al lucrătorilor',
    detail: ({ clash }) =>
      clash
        ? maskPeople`„${clash.representativeName}” are același nume ca reprezentantul legal al clientului, „${clash.legalRepresentativeName}”.`
        : 'Reprezentantul legal al clientului nu îi poate reprezenta și pe lucrători.',
    target: ({ clientId }) => to.training(clientId, 'workers-representative-clash'),
  },
  'positions.any': {
    place: 'jobPositions',
    label: 'Cel puțin un post de lucru',
    detail: ({ set }) =>
      set === 'fire_safety'
        ? 'Decizia privind instruirea în domeniul situațiilor de urgență enumeră posturile de lucru ale clientului.'
        : 'Echipamentul de protecție și instrucțiunile se stabilesc pe posturi.',
    target: ({ clientId }) => to.addPosition(clientId),
  },
  // One row per position replaces these two whenever readiness names the positions.
  'positions.equipment': {
    place: 'jobPositions',
    label: 'Echipamentul de protecție al posturilor',
    target: ({ clientId }) => to.positions(clientId),
  },
  'positions.instructions': {
    place: 'jobPositions',
    label: 'Instrucțiunile specifice ale posturilor',
    target: ({ clientId }) => to.positions(clientId),
  },
  // One row per evaluation replaces these whenever readiness names the evaluations.
  'positions.risk_evaluation': {
    place: 'riskEvaluations',
    label: 'Evaluarea riscurilor pe posturi',
    detail:
      'Fiecare post are nevoie de o fișă de evaluare a riscurilor cu cel puțin un factor de risc.',
    target: ({ clientId }) => to.positions(clientId),
  },
  'risk_evaluations.sensitive_groups': {
    place: 'riskEvaluations',
    label: 'Evaluarea grupurilor sensibile',
    detail: 'Evaluează-le sau declară că clientul nu are lucrători din grupurile sensibile.',
    target: ({ clientId }) => to.clientEvaluations(clientId),
  },
  'risk_evaluations.measures': {
    place: 'riskEvaluations',
    label: 'Măsurile pentru riscurile inacceptabile',
    detail: 'Fiecare factor peste nivelul 3 are nevoie de cel puțin o măsură de prevenire.',
    target: ({ clientId }) => to.positions(clientId),
  },
  'risk_evaluations.plan': {
    place: 'riskEvaluations',
    label: 'Termenele și responsabilii din planul de prevenire',
    detail: 'Fiecare factor cu măsuri are nevoie de un termen și de o persoană care răspunde.',
    target: ({ clientId }) => to.positions(clientId),
  },
  'risk_zones.decided': {
    place: 'riskEvaluations',
    label: 'Zonele cu risc ridicat și specific',
    detail:
      'Adaugă zonele clientului sau declară că nu are, pentru evidența zonelor, documentul 9.2.',
    target: ({ clientId }) => to.riskZones(clientId),
  },
  'risk_zones.measures': {
    place: 'riskEvaluations',
    label: 'Măsurile zonelor cu risc ridicat și specific',
    detail:
      'O zonă nu are măsuri de tipărit: factorii legați nu au măsuri sau nu mai sunt în evaluări. Leagă-i un factor cu măsuri sau scrie-i măsurile.',
    target: ({ clientId }) => to.riskZones(clientId),
  },
  // One row per position replaces this whenever readiness names the positions.
  'risk_factor_sheets.positions': {
    place: 'jobPositions',
    label: 'Fișele pentru medicina muncii ale posturilor',
    detail: 'Documentul 14 are câte o fișă pentru fiecare post, completată din răspunsurile lui.',
    target: ({ clientId }) => to.positions(clientId),
  },
  'risk_factor_sheets.workplaces': {
    place: 'clientDetails',
    label: 'Condițiile de la locurile de muncă',
    detail: ({ unansweredRiskSheets: { workplaces } }) =>
      workplaces.length > 0
        ? `Dotările sanitare, iluminatul și dimensiunile încăperii la ${joinNames(workplaces.map(({ name }) => `„${name}”`))}, pentru fișele din documentul 14.`
        : 'Cel puțin un loc de muncă, cu dotările sanitare, iluminatul și dimensiunile încăperii, pentru fișele din documentul 14.',
    target: ({ clientId }) => to.clientDetails(clientId, 'workplace-risk-sheet'),
  },
  'documents.own_instructions': {
    place: 'documents',
    label: 'Instrucțiunile proprii, generate înaintea tematicii',
    detail: 'Tematica citează modulele pe care le anexează instrucțiunile proprii.',
    target: ({ clientId }) => to.documentSection(clientId, 'own-instructions'),
  },
  'responsible.fire_safety_coordinator': responsible(
    'fire_safety_coordinator',
    'fire-safety-coordinator'
  ),
  'responsible.fire_intervention_leader': responsible(
    'fire_intervention_leader',
    'fire-intervention-leader'
  ),
  'fire.trainingSchedule': {
    place: 'training',
    label: 'Programul instruirii SU',
    detail: 'Durata, intervalele pe categorii, prima lună și zilele.',
    target: ({ clientId }) => to.training(clientId, 'fire-training-schedule'),
  },
  'fire.smokingPolicy': {
    place: 'training',
    label: 'Regula privind fumatul',
    detail:
      'Interzis în toată unitatea sau permis numai în locuri amenajate, pentru decizia privind fumatul.',
    target: ({ clientId }) => to.training(clientId, 'fire-smoking'),
  },
  'fire.waste': {
    place: 'training',
    label: 'Deșeurile colectate',
    detail: 'Cel puțin un tip de deșeu, pentru decizia privind colectarea deșeurilor.',
    target: ({ clientId }) => to.training(clientId, 'fire-waste'),
  },
  'fire.workplaces': {
    place: 'clientDetails',
    label: 'Datele SU ale locurilor de muncă',
    detail:
      'Activitatea, punctul de adunare și textele fișei de la locul de muncă, iar la un spațiu fix și suprafața și norma de dotare.',
    target: ({ clientId }) => to.clientDetails(clientId, 'workplace-fire-data'),
  },
  'fire.equipment': {
    place: 'fireSafetyMeans',
    label: 'Stingătoarele locurilor de muncă',
    detail: ({ workplacesWithoutExtinguisher }) => {
      const names = workplacesWithoutExtinguisher.map((workplace) => `„${workplace.name}”`);
      if (names.length === 0) {
        return 'Fiecare loc de muncă activ are nevoie de cel puțin un stingător, în afară de sediul social la care nu se desfășoară activitate.';
      }
      return `${names.length === 1 ? 'Locul de muncă' : 'Locurile de muncă'} ${joinNames(names)} ${names.length === 1 ? 'nu are' : 'nu au'} încă niciun stingător.`;
    },
    target: ({ clientId }) => to.fireSafetyMeans(clientId, 'fire-equipment'),
  },
  'fire.instructions': {
    place: 'jobPositions',
    label: 'Instrucțiunile specifice SU ale posturilor',
    detail: 'Fiecare post are nevoie de cel puțin o instrucțiune specifică SU.',
    target: ({ clientId }) => to.positions(clientId),
  },
  'documents.fire_own_instructions': {
    place: 'fireSafetyDocuments',
    label: 'Instrucțiunile proprii SU, generate înaintea tematicii',
    detail:
      'Tematica SU citează instrucțiunile specifice pe care le anexează instrucțiunile proprii SU.',
    target: ({ clientId }) => to.fireSafetyDocumentSection(clientId, 'own-instructions'),
  },
  'fire.substances': {
    place: 'fireSafetyMeans',
    label: 'Substanțele periculoase',
    detail: ({ incompleteFireSubstances }) => {
      if (incompleteFireSubstances.length === 0) {
        return 'Dacă clientul utilizează substanțe periculoase, cu cel puțin una în listă, sau că nu utilizează niciuna.';
      }
      return incompleteSubstancesDetail(incompleteFireSubstances);
    },
    target: ({ clientId }) => to.fireSafetyMeans(clientId, 'fire-substances'),
  },
};

const decisionRows: Record<
  JobPositionDecision,
  { code: MissingDocumentData; section: string; detail: string; hash: PositionSection }
> = {
  equipment: {
    code: 'positions.equipment',
    section: 'echipament de protecție',
    detail: 'Articolele postului, sau că nu are nevoie de echipament.',
    hash: positionSections.equipment,
  },
  instructions: {
    code: 'positions.instructions',
    section: 'instrucțiuni',
    detail: 'Cel puțin o instrucțiune specifică SSM.',
    hash: positionSections.instructions,
  },
  fire_instructions: {
    code: 'fire.instructions',
    section: 'instrucțiuni SU',
    detail: 'Cel puțin o instrucțiune specifică SU.',
    hash: positionSections.fireInstructions,
  },
};

type UndecidedJobPosition = { id: string; name: string; undecided: JobPositionDecision[] };

type IncompleteRiskEvaluation = {
  evaluationId: string | null;
  kind: RiskEvaluationKind;
  jobPositionId: string | null;
  name: string;
  missing: RiskEvaluationGap[];
};

const evaluationGaps: Record<RiskEvaluationGap, { section: string; detail: string }> = {
  factors: {
    section: 'evaluarea riscurilor',
    detail: 'Cel puțin un factor de risc, cu clasele lui.',
  },
  measures: {
    section: 'măsuri de prevenire',
    detail: 'Fiecare factor peste nivelul 3 are nevoie de cel puțin o măsură.',
  },
  plan: {
    section: 'termene și responsabili',
    detail: 'Fiecare factor cu măsuri are nevoie de un termen și de o persoană care răspunde.',
  },
};

const gapCode = (kind: RiskEvaluationKind, gap: RiskEvaluationGap): MissingDocumentData =>
  gap === 'measures'
    ? 'risk_evaluations.measures'
    : gap === 'plan'
      ? 'risk_evaluations.plan'
      : kind === 'sensitive_groups'
        ? 'risk_evaluations.sensitive_groups'
        : 'positions.risk_evaluation';

const noUnansweredRiskSheets: UnansweredRiskSheets = { positions: [], workplaces: [] };

function organizationCopySummary(rows: readonly MissingRow[], set: DocumentSet) {
  const name = set === 'fire_safety' ? 'SU' : 'SSM';
  return [
    `Pentru generarea documentației ${name} lipsesc următoarele date ale organizației:`,
    ...rows.map((row) => `- ${row.label}`),
  ].join('\n');
}

export function documentMissingGroups({
  missing,
  clientId,
  clash,
  undecidedJobPositions,
  incompleteRiskEvaluations = [],
  incompleteFireSubstances = [],
  workplacesWithoutExtinguisher = [],
  unansweredRiskSheets = noUnansweredRiskSheets,
  currentEmployeeCount,
  canEditOrganization,
  canDeclareNoRiskZones = false,
  set = 'occupational_safety',
}: {
  missing: readonly MissingDocumentData[];
  clientId: string;
  clash: Clash;
  currentEmployeeCount?: number;
  undecidedJobPositions: readonly UndecidedJobPosition[];
  incompleteRiskEvaluations?: readonly IncompleteRiskEvaluation[];
  incompleteFireSubstances?: readonly IncompleteFireSubstance[];
  workplacesWithoutExtinguisher?: readonly { name: string }[];
  unansweredRiskSheets?: UnansweredRiskSheets;
  canEditOrganization: boolean;
  canDeclareNoRiskZones?: boolean;
  set?: DocumentSet;
}): MissingGroup[] {
  const context = {
    clientId,
    clash,
    currentEmployeeCount,
    set,
    incompleteFireSubstances,
    workplacesWithoutExtinguisher,
    unansweredRiskSheets,
  };
  const rowOf = (code: MissingDocumentData): MissingRow => {
    const entry = documentMissingData[code];
    const action: MissingAction | undefined =
      code === 'risk_zones.decided' && canDeclareNoRiskZones
        ? 'declare_no_risk_zones'
        : code === 'fire.substances' && incompleteFireSubstances.length === 0
          ? 'declare_no_fire_substances'
          : undefined;
    return {
      key: code,
      label: entry.label,
      detail: typeof entry.detail === 'function' ? entry.detail(context) : entry.detail,
      target: entry.place === 'organization' && !canEditOrganization ? null : entry.target(context),
      ...(action && { action }),
    };
  };
  const positionRows = undecidedJobPositions.flatMap((position) =>
    position.undecided
      .filter((decision) => missing.includes(decisionRows[decision].code))
      .map((decision): MissingRow => ({
        key: `${position.id}:${decision}`,
        label: `${position.name} · ${decisionRows[decision].section}`,
        detail: decisionRows[decision].detail,
        target: to.position(clientId, position.id, decisionRows[decision].hash),
      }))
  );
  const sheetRows = missing.includes('risk_factor_sheets.positions')
    ? unansweredRiskSheets.positions.map(({ id, name }): MissingRow => ({
        key: `${id}:risk_factor_sheet`,
        label: `${name} · fișa pentru medicina muncii`,
        detail: 'Răspunsurile din care se completează fișa postului din documentul 14.',
        target: to.position(clientId, id, positionSections.riskFactorSheet),
      }))
    : [];
  const evaluationRows = incompleteRiskEvaluations.flatMap((evaluation) =>
    evaluation.missing
      .filter((gap) => missing.includes(gapCode(evaluation.kind, gap)))
      .map((gap): MissingRow => {
        const code = gapCode(evaluation.kind, gap);
        const target = evaluation.jobPositionId
          ? to.positionEvaluation(clientId, evaluation.jobPositionId)
          : evaluation.evaluationId
            ? to.clientEvaluation(clientId, evaluation.evaluationId)
            : to.clientEvaluations(clientId);
        const key = `${evaluation.evaluationId ?? evaluation.jobPositionId ?? evaluation.kind}:${gap}`;
        if (code === 'risk_evaluations.sensitive_groups') {
          return {
            ...rowOf(code),
            key,
            target,
            ...(evaluation.evaluationId === null && { action: 'declare_no_sensitive_groups' }),
          };
        }
        return {
          key,
          label: `${evaluation.name} · ${evaluationGaps[gap].section}`,
          detail: evaluationGaps[gap].detail,
          target,
        };
      })
  );
  const listed = new Set<MissingDocumentData>([
    ...(sheetRows.length > 0 ? (['risk_factor_sheets.positions'] as const) : []),
    ...undecidedJobPositions.flatMap((position) =>
      position.undecided.map((decision) => decisionRows[decision].code)
    ),
    ...incompleteRiskEvaluations.flatMap((evaluation) =>
      evaluation.missing.map((gap) => gapCode(evaluation.kind, gap))
    ),
  ]);
  return (Object.keys(documentPlaces) as DocumentPlace[])
    .map((place) => {
      const rows = [
        ...missing
          .filter((code) => documentMissingData[code].place === place && !listed.has(code))
          .map(rowOf),
        ...(place === 'jobPositions' ? [...positionRows, ...sheetRows] : []),
        ...(place === 'riskEvaluations' ? evaluationRows : []),
      ];
      const orgReadOnly = place === 'organization' && !canEditOrganization;
      return {
        place,
        heading: documentPlaces[place],
        hint: orgReadOnly ? 'Le completează un admin al organizației.' : undefined,
        copyText: orgReadOnly && rows.length > 0 ? organizationCopySummary(rows, set) : undefined,
        rows,
      };
    })
    .filter((group) => group.rows.length > 0);
}

type ContractPlace = 'organization' | 'authorizations' | 'company' | 'contract';

export const contractMissingData: Record<
  MissingServiceContractData,
  {
    label: string;
    detail?: string;
    place: ContractPlace;
    target: (company: { id: string; stage: 'lead' | 'client' }) => MissingTarget;
  }
> = {
  'provider.legalName': {
    place: 'organization',
    label: 'Denumirea juridică',
    target: () => to.organizationCompany('legal-name'),
  },
  'provider.cui': {
    place: 'organization',
    label: 'CUI',
    target: () => to.organizationCompany('cui'),
  },
  'provider.tradeRegisterNumber': {
    place: 'organization',
    label: 'Numărul din Registrul Comerțului',
    target: () => to.organizationCompany('trade-register'),
  },
  'provider.address': {
    place: 'organization',
    label: 'Adresa sediului',
    detail: 'Județ, localitate și adresă.',
    target: () => to.organizationCompany('address'),
  },
  'provider.representativeName': {
    place: 'organization',
    label: 'Reprezentantul legal',
    target: () => to.organizationCompany('representative-name'),
  },
  'provider.representativeRole': {
    place: 'organization',
    label: 'Funcția reprezentantului legal',
    target: () => to.organizationCompany('representative-role'),
  },
  'provider.phone': {
    place: 'organization',
    label: 'Telefonul',
    target: () => to.organizationCompany('phone'),
  },
  'provider.bankAccount': {
    place: 'organization',
    label: 'Contul bancar și banca',
    target: () => to.organizationCompany('bank-account'),
  },
  'provider.authorizationCertificate': {
    place: 'authorizations',
    label: 'Certificatul de abilitare SSM',
    detail: 'Număr, dată și emitent.',
    target: () => to.authorizations('certificate'),
  },
  'provider.fireSafetyTechnician': {
    place: 'authorizations',
    label: 'Cadrul tehnic PSI',
    detail: 'Numele și certificatul lui. Contractul cuprinde și servicii SU.',
    target: () => to.authorizations('fire-safety-technician'),
  },
  'client.tradeRegisterNumber': {
    place: 'company',
    label: 'Numărul din Registrul Comerțului',
    target: ({ id, stage }) =>
      stage === 'lead'
        ? to.lead(id, 'company-trade-register')
        : to.clientDetails(id, 'company-trade-register'),
  },
  'client.address': {
    place: 'company',
    label: 'Adresa sediului',
    detail: 'Județ, localitate și adresă.',
    target: ({ id, stage }) =>
      stage === 'lead' ? to.lead(id, 'company-address') : to.clientDetails(id, 'company-address'),
  },
  'client.representativeName': {
    place: 'company',
    label: 'Reprezentantul legal',
    target: ({ id, stage }) =>
      stage === 'lead'
        ? to.lead(id, 'contract-representative-name')
        : to.clientDetails(id, 'legal-representative-name'),
  },
  'client.representativeRole': {
    place: 'company',
    label: 'Funcția reprezentantului legal',
    target: ({ id, stage }) =>
      stage === 'lead'
        ? to.lead(id, 'contract-representative-role')
        : to.clientDetails(id, 'legal-representative-role'),
  },
  'contract.details': {
    place: 'contract',
    label: 'Numărul și datele contractului',
    target: ({ id, stage }) =>
      stage === 'lead' ? to.lead(id, 'contract-details') : to.clientContract(id),
  },
};

export function contractMissingGroups(
  missing: readonly MissingServiceContractData[],
  company: { id: string; stage: 'lead' | 'client'; legalName: string }
): MissingGroup[] {
  const headings: Record<ContractPlace, string> = {
    organization: 'Datele organizației tale',
    authorizations: 'Abilitările organizației',
    company: company.legalName,
    contract: 'Detaliile contractului',
  };
  return (Object.keys(headings) as ContractPlace[])
    .map((place) => ({
      place,
      heading: headings[place],
      rows: missing
        .filter((code) => contractMissingData[code].place === place)
        .map((code) => ({
          key: code,
          label: contractMissingData[code].label,
          detail: contractMissingData[code].detail,
          target: contractMissingData[code].target(company),
        })),
    }))
    .filter((group) => group.rows.length > 0);
}

export const trainingSheetMissingData: Record<
  MissingSheetData,
  { label: string; detail: string; focus: EmployeeFocus }
> = {
  'employee.commute_route': {
    label: 'Traseul de deplasare',
    detail: 'Drumul lucrătorului între domiciliu și locul de muncă, cerut de fișa SSM.',
    focus: 'commute-route',
  },
  'employee.workplace': {
    label: 'Punctul de lucru',
    detail: 'Clientul are mai multe puncte de lucru active; alege-l pe cel al lucrătorului.',
    focus: 'workplace',
  },
};

export function trainingSheetMissingGroups({
  missing,
  clientId,
  employeeId,
}: {
  missing: readonly MissingSheetData[];
  clientId: string;
  employeeId: string;
}): MissingGroup[] {
  if (missing.length === 0) return [];
  return [
    {
      place: 'employee',
      heading: 'Datele lucrătorului',
      rows: missing.map((code) => ({
        key: code,
        label: trainingSheetMissingData[code].label,
        detail: trainingSheetMissingData[code].detail,
        target: to.employeeEdit(clientId, employeeId, trainingSheetMissingData[code].focus),
      })),
    },
  ];
}
