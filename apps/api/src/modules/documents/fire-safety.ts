import {
  countOf,
  type FireBuildingClassification,
  type FireEquipmentKind,
  type FireExtinguisherNorm,
  fireExtinguisherNormLabels,
  type FireExtinguishingAgent,
  fireExtinguishingAgentLabels,
  type FireInstallationKind,
  fireInstallationKindsWithRegister,
  fireSafetyMissingDocumentData,
  type FireSafetyTypeKeyFromTenEmployees,
  type FireSmokingPolicy,
  type FireSubstanceDetail,
  fireSubstanceDetails,
  type FireSubstancesState,
  isLegalRepresentative,
  type KnowledgeTest,
  missingSubstanceEssentials,
  printedDate,
  type ResponsiblePersonRole,
  staffCategoriesWithPosts,
  type StaffCategory,
  trainingDayInEvery,
  trainingMonths,
  type TrainingPhase,
  unfilledMark,
  workplaceHasAreaAndNorm,
  type WorkplaceKind,
} from '@ssm-usor/contracts';

import { printedAddress } from '../../lib/address';
import { byRomanianName, collator, listed, runOn, withoutFinalStop } from '../../lib/romanian';
import { filled } from '../../lib/text';
import { type AnnualReportContext, buildAnnualReport } from './annual-report';
import {
  type AnnexContext,
  annexedModules,
  categoryInterval,
  documentApplies,
  type DocumentFacts,
  months,
} from './context';
import {
  extinguisherGroups,
  extinguishersByPlace,
  extinguisherText,
  firmsOf,
  isGasAgent,
  meansByPlace,
  otherEquipmentGroups,
} from './equipment';
import { type ContextParts, type ContextScope, gapRules } from './gaps';
import { installationParts, installationText } from './installations';
import {
  knowledgeTestData,
  type PrintedTest,
  printedTests,
  type TestQuestionFacts,
} from './knowledge-tests';
import {
  asPerson,
  distinctPeople,
  type Identified,
  legalRepresentativeOf,
  type Person as BasePerson,
  samePerson,
  withRole,
} from './people';
import { buildSiteSheet, type SiteSheetContext } from './site-sheet';
import {
  dealChapters,
  fireOwnInstructionsChapters,
  monthNames,
  themeIntervalLabel,
  type TrainingSession,
  workplaceManagersTrainer,
} from './themes';
import { resolveTrainer } from './trainer';

type FireSafetyMissingData = (typeof fireSafetyMissingDocumentData)[number];

export type FireWorkplaceFacts = {
  id: string;
  /** False for a registered office that is only an address, which the set leaves out (ADR 041). */
  officeHasActivity: boolean;
  activity: string | null;
  kind: WorkplaceKind;
  floorAreaM2: number | null;
  extinguisherNorm: FireExtinguisherNorm | null;
  assemblyPoint: string | null;
  combustibleMaterials: string | null;
  ignitionSources: string | null;
  fireRiskEquipment: string | null;
  specificMeasures: string | null;
};

type FireSubstanceFacts = {
  id: string;
  name: string;
  classification: string | null;
  quantity: string | null;
} & Record<FireSubstanceDetail, string | null>;

/** A failed test is not recorded, so only the passes are: a test result is a pass. */
export type FirePeriodRecords = {
  trainings: { phase: TrainingPhase; heldOn: string; employeeIds: string[] }[];
  passes: { employeeId: string; test: KnowledgeTest; takenOn: string }[];
};

export type FireSafetyClientFacts = {
  /** Null while the client has no fire-safety row, which the card or the substances state creates. */
  card: {
    periodicTrainingHours: number | null;
    administrativeTrainingIntervalMonths: number | null;
    workerTrainingIntervalMonths: number | null;
    trainingFirstMonth: number | null;
    trainingDayFrom: number | null;
    trainingDayTo: number | null;
    smokingPolicy: FireSmokingPolicy | null;
    /** Only with the designated-places policy. */
    smokingPlace: string | null;
    wasteKinds: string[];
    wasteContractor: string | null;
    wasteCollectors: string | null;
    hasThirdParties: boolean;
  } | null;
  /** An archived workplace's units too, which no document prints. */
  equipment: {
    workplaceId: string;
    kind: FireEquipmentKind;
    agent: FireExtinguishingAgent | null;
    /** Kilograms or litres. */
    capacity: number | null;
    wheeled: boolean;
    /** The inventory number. */
    label: string | null;
    location: string | null;
    manufacturedYear: number | null;
    lastServiceOn: string | null;
    nextServiceOn: string | null;
    maintainer: string | null;
  }[];
  installations: {
    workplaceId: string;
    kind: FireInstallationKind;
    description: string | null;
    maintainer: string | null;
    lastCheckOn: string | null;
    nextCheckOn: string | null;
  }[];
  /** The free rows of the schedules, in their order on the workplace; an archived workplace's too. */
  maintenanceItems: {
    workplaceId: string;
    subject: string;
    intervalLabel: string;
    checkedBy: string;
  }[];
  /** One per workplace at most; a mobile site's or an archived workplace's too, which no document prints. */
  buildings: {
    workplaceId: string;
    yearBuilt: number | null;
    builtAreaM2: number | null;
    levels: string | null;
    classification: FireBuildingClassification | null;
    structure: string | null;
    heatingFuel: string | null;
    gasUse: string | null;
    electricalMaintainer: string | null;
    electricalLastCheckOn: string | null;
    /** Cubic metres; 0 where the building has no reserve of its own. */
    waterReserveM3: number | null;
    notes: string | null;
  }[];
  /** Those of the documents required from ten employees the client has, whatever its count now. */
  generatedFromTenEmployees: FireSafetyTypeKeyFromTenEmployees[];
  /** The documents of the set that have a revision, each with its current draft and issued one. */
  documents: {
    typeKey: string;
    title: string;
    decisionNumber: number | null;
    period: number | null;
    /** `issueDate` null for an uploaded file. */
    draft: { revision: number; issueDate: string | null } | null;
    issued: { revision: number; issueDate: string | null } | null;
    /** Every revision ever issued, superseded ones included; `issuedOn` the Romanian day of the issue. */
    issuedRevisions: { revision: number; issueDate: string | null; issuedOn: string }[];
  }[];
  /** Only for the half-years the facts were loaded for: a dated document's period (ADR 020). */
  periodRecords: Partial<Record<number, FirePeriodRecords>>;
  /** `undecided` too while the client has no fire-safety row. */
  substances: { state: FireSubstancesState; entries: FireSubstanceFacts[] };
};

type Person = BasePerson & {
  /** "mecanic auto": the job title inside a sentence, where a table cell prints `jobTitle`. */
  jobTitleRunOn: string;
};

type FireWorkplaceContext = {
  name: string;
  activity: string;
  activityRunOn: string;
  /** The printed address, or a dash. */
  address: string;
  /** "450 m²", or a dash for a mobile site. */
  areaLabel: string;
  /** "Clădiri comerciale (1 buc./200 m²)", "fără normă din anexa 6", or a dash for a mobile site. */
  normLabel: string;
  assemblyPoint: string;
  /** The three texts of section I end without a stop: the posted instructions list them as items. */
  combustibleMaterials: string;
  ignitionSources: string;
  fireRiskEquipment: string;
  /** Empty when not set: the posted sheet prints a dash at point I.5. */
  specificMeasures: string;
  specificMeasuresRunOn: string;
  extinguishers: {
    code: string;
    agentLabel: string;
    capacityLabel: string;
    wheeled: boolean;
    count: number;
  }[];
  extinguisherCount: number;
  otherEquipment: { kindLabel: string; count: number }[];
  /** Per location and type, only where some unit has one; the units without one under "—". */
  meansByPlace: { place: string; means: string; count: number }[];
  hasPlaces: boolean;
  installations: { kindLabel: string; description: string }[];
  /** Detection and gas detection, which the posted sheet lists with the means of alarm. */
  alarmInstallations: { kindLabel: string; description: string }[];
  /**
   * Every other installation but the safety lighting and the lightning protection, which neither
   * limits nor puts out a fire, under limiting and extinguishing.
   */
  extinguishingInstallations: { kindLabel: string; description: string }[];
  hasEmergencyLighting: boolean;
  hasInstallations: boolean;
  hasExteriorHydrants: boolean;
  hasInteriorHydrants: boolean;
  /** An installation someone starts or stops: any but the emergency lighting and the lightning rod. */
  hasOperatedInstallations: boolean;
  /**
   * The workplace manager tied to this workplace or to none, first by name; on a mobile site one
   * tied to it before one tied to none.
   */
  manager: Person | null;
  /**
   * The intervention leaders and coordinators tied to this workplace or to none; on a mobile
   * site only those tied to it, since one tied to none works at the client's premises.
   */
  firstIntervention: (Person & { roleLabel: string })[];
  /** "Ion POP și Ana RUS"; the set's leader when nobody answers for this workplace alone. */
  firstInterventionNames: string;
  /**
   * Who cuts the power, works the installations and leads the evacuation here: a leader tied to
   * this workplace or, but on a mobile site, to none, else its manager, else the set's leader.
   */
  interventionLeaderName: string;
  /** The client's smoking place, which names a place of its premises: null on a mobile site. */
  smokingPlace: string | null;
};

/** Who gives one kind of training. The template names the technician from `provider` and `fireSafetyTechnician`. */
type FireTrainers = {
  /** "Ion POP și Ana RUS – conducătorii locurilor de muncă"; null where the technician alone trains. */
  workplaceManagers: string | null;
  technician: boolean;
};

type FireThemesCategoryContext = {
  staffCategory: StaffCategory;
  /** "Personal administrativ", as decision 2 names the category. */
  label: string;
  posts: string[];
  /** "Contabil, Sudor". */
  postsText: string;
  modules: { citation: string }[];
  workplaceTrainers: FireTrainers;
  periodicTrainers: FireTrainers;
  intervalLabel: string;
  sessions: TrainingSession[];
};

/**
 * The fire-safety training themes 3.1, apart from `fire` so that a new IPSU revision dates only
 * them, as the occupational safety themes keep to `themes` (ADR 014).
 */
type FireThemesContext = {
  /** Never printed: what makes the themes out of date when the IPSU changes. */
  ownInstructionsRevision: { id: string; number: number; versionIds: string[] };
  /** "Sediul social, Atelierul mecanic": the active workplaces, the registered office first. */
  workplaceNames: string;
  manyWorkplaces: boolean;
  /** The annexed modules the posts apply, for the one plan every category shares; null for none. */
  modulesText: string | null;
  /** One per staff category with current posts, technical-administrative first. */
  categories: FireThemesCategoryContext[];
};

const monthKeys = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
] as const;

/**
 * The annual training schedule 3.2 (OMAI 712/2005 art. 22 and 25), apart from `fire` and from
 * `fireThemes`: it waits for neither the means of the workplaces nor a generated IPSU.
 */
type FireTrainingScheduleContext = {
  periodicLabel: string;
  workplaceNames: string;
  manyWorkplaces: boolean;
  /**
   * One per staff category with current posts, technical-administrative first. Under each
   * month's key (`jan` … `dec`) the training days, "1–5", in a month the category trains in, and
   * empty in the others: a name inside a loop of the template takes no dot.
   */
  categories: (Record<(typeof monthKeys)[number], string> & {
    label: string;
    postsText: string;
    periodicity: string;
    /**
     * The workplace managers as the themes 3.1 name the periodic trainers, before the technician,
     * who always trains too. A name no outer scope holds: the template's section on a null value
     * reads on in the scopes above it.
     */
    trainingManagers: string | null;
  })[];
};

/**
 * One drill per half-year at every workplace, for every client: OMAI 262/2010 (offices) and
 * 187/2010 (commerce) ask "o dată la 6 luni"; OMAI 163/2007 sets no interval.
 */
type FireDrillsContext = { rows: { workplace: string; period: string }[] };

type FireControlReportContext = {
  workplaces: { name: string; address: string; installations: string }[];
};

/**
 * The record 6.7: the workplaces where decision 2 has outside staff trained and the heads of
 * workplaces it names as their trainers beside the technician, each once.
 */
type FireOutsideStaffTrainingContext = {
  places: { name: string }[];
  managers: Person[];
};

type FireScheduleRow = { what: string; interval: string; who: string; basis: string };

type FireScheduleContext = {
  name: string;
  activity: string;
  /** The activity inside a sentence: "atelier de sudură". */
  activityRunOn: string;
  /** The extinguishers' rows, then one per installation, then the free rows. */
  rows: FireScheduleRow[];
  hasRows: boolean;
  empty: boolean;
};

/**
 * A row per extinguisher, then blank rows: the sheet is printed again for every monthly control,
 * and its producer, checks and remedies are written in by hand.
 */
type ExtinguisherRegisterContext = {
  rows: { type: string; place: string }[];
  blankRows: Record<string, never>[];
};

/** Empty texts on the one `blank` sheet a client without such an installation gets. */
type InstallationSheetContext = {
  /** Every sheet after the first opens a page. */
  first: boolean;
  blank: boolean;
  number: string;
  name: string;
  place: string;
  maintainer: string;
};

/** Every text of the data sheet as typed, or the mark the editor finds when it is empty. */
type FireSubstanceContext = {
  name: string;
  classification: string;
  quantity: string;
} & Record<FireSubstanceDetail, string>;

export type FireContext = {
  schedule: {
    periodicHours: number;
    /** "2 ore". */
    periodicLabel: string;
    /** Absent for a category without posts, whose saved interval no document uses (ADR 039). */
    administrativeIntervalMonths?: number;
    /** "3 luni". */
    administrativeIntervalLabel?: string;
    /** "lunile februarie, mai, august și noiembrie". */
    administrativeMonths?: string;
    workerIntervalMonths?: number;
    workerIntervalLabel?: string;
    workerMonths?: string;
    firstMonth: number;
    /** "februarie". */
    firstMonthLabel: string;
    dayFrom: number;
    dayTo: number;
  };
  /** The names of the current job positions by staff category, and nothing else of them. */
  staff: {
    administrative: string[];
    execution: string[];
    /** "Lucrător comercial, Barman preparator"; null when the category has no position. */
    administrativeText: string | null;
    executionText: string | null;
  };
  /** "administrator": the client's representative's role inside a sentence. */
  representativeRoleRunOn: string;
  coordinator: Person;
  interventionLeader: Person;
  workplaceManagers: (Person & { workplaceName: string | null })[];
  /** More than one workplace manager, which decision 1 names in the plural. */
  manyWorkplaceManagers: boolean;
  /** Each person once, for the acknowledgement tables. */
  designated: Pick<Person, 'name' | 'jobTitle'>[];
  workplaces: FireWorkplaceContext[];
  hasExteriorHydrants: boolean;
  /** Some active workplace has a CO₂ or clean-agent extinguisher, which is weighed. */
  hasGasExtinguishers: boolean;
  /** Other firms work on the client's premises, which decision 9 controls quarterly. */
  hasThirdParties: boolean;
  smoking: {
    policy: FireSmokingPolicy;
    forbiddenEverywhere: boolean;
    designatedPlaces: boolean;
    /** Null where the client names no place, and always where smoking is forbidden. */
    place: string | null;
  };
  /** `collectors` null where decision 7 names the workers on duty. */
  waste: { kinds: string[]; contractor: string | null; collectors: string | null };
  /** The schedules 5.4, a block per active workplace in the order of `workplaces`. */
  schedules: FireScheduleContext[];
  /** The site sheet 7.1 (ADR 020): every row of OMAI 89/2013 annex 4, filled or a gap. */
  siteSheet: SiteSheetContext;
  /**
   * The evaluation report 7.2 for its half-year (ADR 020), built only for a dated document
   * because it reads the set's documents and period records.
   */
  annualReport?: AnnualReportContext;
  /** The list 5.3: the declaration with `none`, a block per entry with `listed`. */
  substances: {
    state: 'none' | 'listed';
    none: boolean;
    listed: boolean;
    entries: FireSubstanceContext[];
  };
};

/**
 * What every fire-safety template is merged with (ADR 016, ADR 018). Kept separate from the
 * occupational safety set's context parts so each set's readiness and gap rules stay isolated.
 */
export type FireSafetyContext = {
  branding: boolean;
  issueDate: string;
  client: { legalName: string; representativeName: string; representativeRole: string };
  provider: { legalName: string; representativeName: string; representativeRole: string };
  fireSafetyTechnician: {
    name: string;
    certificate: string;
    /** The inspectorate's authorization of the provider; null when not set. */
    authorization: string | null;
  };
  fire: FireContext;
  /**
   * Whether the set holds each document required from ten employees (ADR 020): the covers list
   * it, and decision 6 cites decision 9. One that exists stays in the set below ten.
   */
  seasonsDecision: boolean;
  controlDecision: boolean;
  installationRegister: boolean;
  /**
   * The registers 6.4 and 6.3 print the inventory. Top level, not in `fire`, so that their drafts
   * change with the units alone and generate without the facts `fire` waits for, but for an
   * extinguisher at each listed workplace, which 6.4 waits for as the set does.
   */
  extinguisherRegister: ExtinguisherRegisterContext;
  installationSheets: InstallationSheetContext[];
  /**
   * The registered office where no activity takes place (ADR 041), which the list of means names
   * in one line to show why its address has no means; null otherwise. Top level, not in `fire`,
   * so that only the list holds it in its snapshot.
   */
  officeWithoutActivity: { address: string } | null;
  /**
   * Ten or more current employees: the decisions and the IPSU cite OMAI 163/2007 art. 17 and the
   * schedules art. 18 lit. q); below ten, art. 20 alin. (2) and Legea 307/2006 art. 27. Top level, not in `fire`, so that the IPSU, which prints no
   * `fire`, does not wait for its facts nor change with them.
   */
  fromTenEmployees: boolean;
  /**
   * A listed workplace has a detection and alarm or a sprinkler installation, whose failure the
   * administrator reports to the inspectorate within 24 hours (Legea 307/2006 art. 19 alin. (1)
   * lit. r¹)), which decision 1 assigns. Kept top-level for the template placeholders.
   */
  hasDetectionOrSprinklers: boolean;
  /** Any installation Legea 307/2006 art. 19 (1) r^9) has the operator act on when it stops. */
  hasFireSafetyInstallations: boolean;
  /**
   * The set holds the site sheet 7.1, which decision 6 then tells the workplace managers to
   * present.
   */
  siteSheetInSet: boolean;
  /**
   * A listed workplace's building has a water reserve of its own, which decision 8 has checked
   * daily in the hot season (OMAI 163/2007 art. 95 alin. (2) lit. f)).
   */
  hasWaterReserve: boolean;
  /**
   * The legal representative is also the coordinator, whom decision 9 then names once with both
   * roles.
   */
  representativeIsCoordinator: boolean;
  /**
   * The fire-safety modules the positions apply, each once, in group and title order: what the
   * own instructions 2.1 annex (ADR 012, amendment of 2026-10-11). Top level, as in the other
   * set, so only the document that prints them holds them in its snapshot.
   */
  annexes: AnnexContext[];
  noAnnexes: boolean;
  /**
   * Absent without a generated IPSU, whose annexes the themes cite (ADR 012, amendment of
   * 2026-10-11).
   */
  fireThemes?: FireThemesContext;
  fireTrainingSchedule: FireTrainingScheduleContext;
  fireDrills: FireDrillsContext;
  fireControlReport: FireControlReportContext;
  fireOutsideStaffTraining: FireOutsideStaffTrainingContext;
  /** Never merged as a name of its own: `fireSafetyDocumentData` gives each test its questions. */
  knowledgeTests: Record<'fire_test_hiring' | 'fire_test_annual', PrintedTest>;
};

export type FireSafetySetFacts = Pick<
  DocumentFacts,
  | 'issueDate'
  | 'period'
  | 'currentEmployeeCount'
  | 'currentEmployeesByWorkplace'
  | 'hasParticipants'
  | 'branding'
  | 'organization'
  | 'client'
  | 'workplaces'
  | 'responsiblePersons'
  | 'jobPositions'
  | 'fireSafety'
  | 'fireOwnInstructions'
> & { testQuestions: Pick<TestQuestionFacts, 'fire_test_hiring' | 'fire_test_annual'> };

const requiredWorkplaceFacts = [
  'activity',
  'assemblyPoint',
  'combustibleMaterials',
  'ignitionSources',
  'fireRiskEquipment',
] as const satisfies readonly (keyof FireWorkplaceFacts)[];

const workplaceComplete = (workplace: FireWorkplaceFacts) =>
  requiredWorkplaceFacts.every((name) => filled(workplace[name])) &&
  (!workplaceHasAreaAndNorm(workplace.kind) ||
    (workplace.floorAreaM2 !== null && workplace.extinguisherNorm !== null));

const withActivity = <Workplace extends { officeHasActivity: boolean }>(
  workplaces: readonly Workplace[]
) => workplaces.filter((workplace) => workplace.officeHasActivity);

const registeredOfficeFirst = <
  Workplace extends { registeredOffice: boolean; name: string; id: string },
>(
  workplaces: readonly Workplace[]
) =>
  [...workplaces].sort(
    (a, b) => Number(b.registeredOffice) - Number(a.registeredOffice) || byRomanianName(a, b)
  );

// A person tied to an office with no activity heads no listed workplace, so the set names them
// for every workplace rather than for an address it leaves out (ADR 041). Every document lists
// the workplaces in one order, the registered office first, as the site sheet numbers them.
const coordinatorIsRepresentative = (
  facts: Pick<FireSafetySetFacts, 'client' | 'responsiblePersons'>
) =>
  isLegalRepresentative(
    withRole(facts.responsiblePersons, 'fire_safety_coordinator')[0]!,
    legalRepresentativeOf(facts)
  );

function listedFacts(facts: FireSafetySetFacts): FireSafetySetFacts {
  const workplaces = registeredOfficeFirst(withActivity(facts.workplaces));
  const listedIds = new Set(workplaces.map((workplace) => workplace.id));
  const responsiblePersons = facts.responsiblePersons.map((person) =>
    person.workplaceId !== null &&
    !listedIds.has(person.workplaceId) &&
    facts.workplaces.some((workplace) => workplace.id === person.workplaceId)
      ? { ...person, workplaceId: null }
      : person
  );
  return { ...facts, workplaces, responsiblePersons };
}

const namesWorkplacesOnly = new Set<string>([
  'fire_drills',
  'fire_control_report',
  'fire_extinguisher_register',
  'fire_training_schedule',
  'fire_outside_staff_training',
]);

/** With a type, what generating that one document again also needs. */
export function missingFireSafetyData(
  facts: Omit<FireSafetySetFacts, 'issueDate' | 'period' | 'branding'>,
  typeKey?: string
): FireSafetyMissingData[] {
  const { card } = facts.fireSafety;
  const workplaces = withActivity(facts.workplaces);
  const held = new Set(facts.responsiblePersons.flatMap((person) => person.roles));
  const present: Record<FireSafetyMissingData, boolean> = {
    'provider.legalName': filled(facts.organization.legalName),
    'provider.fireSafetyTechnician': filled(facts.organization.fireSafetyTechnicianName),
    'provider.fireSafetyTechnicianCertificate': filled(
      facts.organization.fireSafetyTechnicianCertificate
    ),
    'client.representativeName': filled(facts.client.representativeName),
    'client.representativeRole': filled(facts.client.representativeRole),
    'fire.trainingSchedule':
      card !== null &&
      [
        card.periodicTrainingHours,
        card.trainingFirstMonth,
        card.trainingDayFrom,
        card.trainingDayTo,
      ]
        .concat(
          staffCategoriesWithPosts(facts.jobPositions).map((category) =>
            categoryInterval(card, category)
          )
        )
        .every((value) => value !== null),
    'fire.smokingPolicy': card?.smokingPolicy != null,
    'fire.waste': (card?.wasteKinds ?? []).some(filled),
    'responsible.workplace_manager': held.has('workplace_manager'),
    'responsible.fire_safety_coordinator': held.has('fire_safety_coordinator'),
    'responsible.fire_intervention_leader': held.has('fire_intervention_leader'),
    'positions.any': facts.jobPositions.length > 0,
    'fire.instructions': facts.jobPositions.every(
      (position) => position.needsFireInstructions !== null
    ),
    // The means list and the posted sheet print one block per workplace: none prints nothing.
    // The drills, the control report, the extinguisher register, the schedule 3.2 and the outside
    // staff's record print only names, addresses, installations and units.
    'fire.workplaces':
      workplaces.length > 0 &&
      ((typeKey !== undefined && namesWorkplacesOnly.has(typeKey)) ||
        workplaces.every(workplaceComplete)),
    'fire.equipment': workplacesWithoutExtinguisher(facts).length === 0,
    'fire.substances':
      facts.fireSafety.substances.state === 'none' ||
      (facts.fireSafety.substances.state === 'listed' &&
        facts.fireSafety.substances.entries.length > 0 &&
        incompleteFireSubstances(facts.fireSafety.substances).length === 0),
    'documents.fire_own_instructions':
      typeKey !== 'fire_training_themes' || facts.fireOwnInstructions !== null,
  };
  return fireSafetyMissingDocumentData.filter((code) => !present[code]);
}

export const workplacesWithoutExtinguisher = ({
  workplaces,
  fireSafety,
}: Pick<FireSafetySetFacts, 'workplaces' | 'fireSafety'>) =>
  withActivity(workplaces)
    .filter(
      (workplace) =>
        !fireSafety.equipment.some(
          (unit) => unit.workplaceId === workplace.id && unit.kind === 'extinguisher'
        )
    )
    .map((workplace) => ({ id: workplace.id, name: workplace.name.trim() }));

/** The listed entries the list 5.3 cannot print yet, each with what it lacks (ADR 041). */
export const incompleteFireSubstances = ({
  state,
  entries,
}: FireSafetyClientFacts['substances']) =>
  state === 'listed'
    ? entries.flatMap((entry) => {
        const missing = missingSubstanceEssentials(entry);
        return missing.length > 0 ? [{ id: entry.id, name: entry.name.trim(), missing }] : [];
      })
    : [];

const workplaceMissingPaths = [
  'fire.workplaces',
  'fire.workplaceManagers',
  'fire.hasExteriorHydrants',
  'fire.hasGasExtinguishers',
  'fire.schedules',
  'fire.siteSheet',
  'fire.annualReport',
  'hasDetectionOrSprinklers',
  'hasFireSafetyInstallations',
  'hasWaterReserve',
  'fireDrills',
  'fireControlReport',
  'extinguisherRegister',
  'fireTrainingSchedule',
  'fireOutsideStaffTraining',
  'fireThemes.workplaceNames',
  'fireThemes.manyWorkplaces',
] as const;

const printedAs: Record<FireSafetyMissingData, readonly string[]> = {
  'provider.legalName': ['provider.legalName', 'fire.siteSheet'],
  'provider.fireSafetyTechnician': ['fireSafetyTechnician.name', 'fire.siteSheet'],
  'provider.fireSafetyTechnicianCertificate': [
    'fireSafetyTechnician.certificate',
    'fire.siteSheet',
  ],
  'client.representativeName': [
    'client.representativeName',
    'representativeIsCoordinator',
    'fire.siteSheet',
  ],
  'client.representativeRole': [
    'client.representativeRole',
    'fire.representativeRoleRunOn',
    'fire.siteSheet',
    'fire.annualReport',
  ],
  'fire.trainingSchedule': [
    'fire.schedule',
    'fire.hasThirdParties',
    'fire.siteSheet',
    'fire.annualReport',
    'fireThemes',
    'fireTrainingSchedule',
  ],
  'fire.smokingPolicy': ['fire.smoking', 'fire.workplaces[].smokingPlace'],
  'fire.waste': ['fire.waste'],
  'responsible.workplace_manager': [
    'fire.workplaceManagers',
    'fire.manyWorkplaceManagers',
    'fire.designated',
    'fire.workplaces[].manager',
    'fire.workplaces[].firstIntervention',
    'fire.workplaces[].firstInterventionNames',
    'fire.workplaces[].interventionLeaderName',
    'fire.siteSheet',
    'fire.annualReport',
    'fireThemes',
    'fireTrainingSchedule',
    'fireOutsideStaffTraining',
  ],
  'responsible.fire_safety_coordinator': [
    'fire.coordinator',
    'fire.designated',
    'fire.workplaces[].firstIntervention',
    'fire.workplaces[].firstInterventionNames',
    'fire.schedules',
    'fire.siteSheet',
    'fire.annualReport',
    'representativeIsCoordinator',
  ],
  'responsible.fire_intervention_leader': [
    'fire.interventionLeader',
    'fire.designated',
    'fire.workplaces[].firstIntervention',
    'fire.workplaces[].firstInterventionNames',
    'fire.workplaces[].interventionLeaderName',
    'fire.siteSheet',
    'fire.annualReport',
  ],
  'positions.any': [
    'fire.schedule',
    'fire.staff',
    'fire.siteSheet',
    'fire.annualReport',
    'fireThemes',
    'fireTrainingSchedule',
  ],
  'fire.instructions': ['annexes', 'noAnnexes', 'fireThemes'],
  'fire.workplaces': workplaceMissingPaths,
  'fire.equipment': [
    'fire.workplaces[].extinguishers',
    'fire.workplaces[].extinguisherCount',
    'fire.workplaces[].otherEquipment',
    'fire.workplaces[].meansByPlace',
    'fire.workplaces[].hasPlaces',
    'fire.hasGasExtinguishers',
    'fire.schedules',
    'fire.siteSheet',
    'fire.annualReport',
    'extinguisherRegister',
  ],
  'fire.substances': ['fire.substances', 'fire.siteSheet'],
  'documents.fire_own_instructions': ['fireThemes'],
};

function missingFireSafetyPaths(
  facts: FireSafetySetFacts,
  code: FireSafetyMissingData
): readonly string[] {
  if (code === 'fire.trainingSchedule') {
    const { card } = facts.fireSafety;
    const hasAdmin = facts.jobPositions.some(
      (position) => position.staffCategory === 'technical_administrative'
    );
    const hasExecution = facts.jobPositions.some(
      (position) => position.staffCategory === 'execution'
    );
    const paths: string[] = [];
    if (card === null) paths.push('fire.hasThirdParties');
    if (card === null || card.periodicTrainingHours === null) {
      paths.push(
        'fire.schedule.periodicHours',
        'fire.schedule.periodicLabel',
        'fire.siteSheet',
        'fire.annualReport',
        'fireThemes',
        'fireTrainingSchedule'
      );
    }
    if (card === null || card.trainingFirstMonth === null) {
      paths.push(
        'fire.schedule.firstMonth',
        'fire.schedule.firstMonthLabel',
        ...(hasAdmin ? ['fire.schedule.administrativeMonths'] : []),
        ...(hasExecution ? ['fire.schedule.workerMonths'] : []),
        'fire.annualReport',
        'fireThemes',
        'fireTrainingSchedule'
      );
    }
    if (card === null || card.trainingDayFrom === null) {
      paths.push('fire.schedule.dayFrom', 'fireTrainingSchedule');
    }
    if (card === null || card.trainingDayTo === null) {
      paths.push('fire.schedule.dayTo', 'fireTrainingSchedule');
    }
    if (hasAdmin && (card === null || card.administrativeTrainingIntervalMonths === null)) {
      paths.push(
        'fire.schedule.administrativeIntervalMonths',
        'fire.schedule.administrativeIntervalLabel',
        'fire.schedule.administrativeMonths',
        'fire.siteSheet',
        'fire.annualReport',
        'fireThemes',
        'fireTrainingSchedule'
      );
    }
    if (hasExecution && (card === null || card.workerTrainingIntervalMonths === null)) {
      paths.push(
        'fire.schedule.workerIntervalMonths',
        'fire.schedule.workerIntervalLabel',
        'fire.schedule.workerMonths',
        'fire.siteSheet',
        'fire.annualReport',
        'fireThemes',
        'fireTrainingSchedule'
      );
    }
    return [...new Set(paths)];
  }
  if (code === 'responsible.workplace_manager') {
    const hasExecution = facts.jobPositions.some(
      (position) => position.staffCategory === 'execution'
    );
    return hasExecution
      ? printedAs[code]
      : printedAs[code].filter(
          (path) => path !== 'fire.siteSheet' && path !== 'fireTrainingSchedule'
        );
  }
  if (code === 'fire.substances') {
    const { state, entries } = facts.fireSafety.substances;
    return state === 'listed' && entries.length > 0
      ? ['fire.substances.entries', 'fire.siteSheet']
      : printedAs[code];
  }
  if (code !== 'fire.workplaces') return printedAs[code];
  const workplaces = withActivity(facts.workplaces);
  if (workplaces.length === 0) return workplaceMissingPaths;
  const paths: string[] = [];
  if (!workplaces.every((workplace) => filled(workplace.activity))) {
    paths.push(
      'fire.workplaces[].activity',
      'fire.workplaces[].activityRunOn',
      'fire.schedules',
      'fire.siteSheet'
    );
  }
  if (
    !workplaces.every(
      (workplace) =>
        !workplaceHasAreaAndNorm(workplace.kind) ||
        (workplace.floorAreaM2 !== null && workplace.extinguisherNorm !== null)
    )
  ) {
    paths.push('fire.workplaces[].areaLabel', 'fire.workplaces[].normLabel');
  }
  if (!workplaces.every((workplace) => filled(workplace.assemblyPoint))) {
    paths.push('fire.workplaces[].assemblyPoint');
  }
  if (!workplaces.every((workplace) => filled(workplace.combustibleMaterials))) {
    paths.push('fire.workplaces[].combustibleMaterials');
  }
  if (!workplaces.every((workplace) => filled(workplace.ignitionSources))) {
    paths.push('fire.workplaces[].ignitionSources');
  }
  if (!workplaces.every((workplace) => filled(workplace.fireRiskEquipment))) {
    paths.push('fire.workplaces[].fireRiskEquipment');
    if (
      !workplaces.every(
        (workplace) => workplace.kind === 'mobile_site' || filled(workplace.fireRiskEquipment)
      )
    ) {
      paths.push('fire.siteSheet');
    }
  }
  return paths;
}

const fireSafetyGaps = gapRules<FireSafetySetFacts, FireSafetyMissingData, FireSafetyContext>({
  missing: missingFireSafetyData,
  printedAs,
  missingPaths: missingFireSafetyPaths,
  parts: fireSafetyContextParts,
});

/** Whether a gap is in a path the document printed, which its snapshot keeps. */
export const fireSafetyGapConcerns: (
  code: string,
  printedPaths: readonly string[],
  facts?: FireSafetySetFacts
) => boolean = fireSafetyGaps.concerns;

export const fireSafetyGapRefuses: (
  code: string,
  absentPaths: readonly string[],
  facts?: FireSafetySetFacts
) => boolean = fireSafetyGaps.refuses;

/**
 * Call `missingFireSafetyData` first: this throws when something is missing. The provider's
 * representative is not asked for, since no fire-safety document prints it; the provider keeps
 * the shape the occupational safety set gives it, with an empty name where none is stored.
 */
export const buildFireSafetyContext = fireSafetyGaps.build;

/**
 * The data one fire-safety document is merged with when it is generated again: what the gaps of
 * `missingFireSafetyData` cover is left out rather than left blank, so a template that prints
 * any of it has no value for it.
 */
export const buildPartialFireSafetyContext = fireSafetyGaps.buildPartial;

const roleLabels: Partial<Record<ResponsiblePersonRole, string>> = {
  fire_intervention_leader: 'șef echipă de primă intervenție',
  fire_safety_coordinator: 'coordonator privind apărarea împotriva incendiilor',
};

const alarmKinds = new Set<FireInstallationKind>(['detection_alarm', 'gas_detection']);
const neitherAlarmNorExtinguishing = new Set<FireInstallationKind>([
  'emergency_lighting',
  'lightning_protection',
]);
const kindsWithRegister = new Set<FireInstallationKind>(fireInstallationKindsWithRegister);

// Every non-null assertion below sits behind `scope.include(...)` for the path its gap covers.
function fireSafetyContextParts(
  facts: FireSafetySetFacts,
  scope: ContextScope
): ContextParts<FireSafetyContext> {
  const { organization, client } = facts;
  const listed = listedFacts(facts);
  const registeredOffice = facts.workplaces.find((workplace) => workplace.registeredOffice);
  const inSet = (typeKey: FireSafetyTypeKeyFromTenEmployees) =>
    documentApplies(facts, typeKey) || facts.fireSafety.generatedFromTenEmployees.includes(typeKey);
  return {
    branding: () => facts.branding,
    issueDate: () => printedDate(facts.issueDate),
    client: () =>
      ({
        legalName: client.legalName.trim(),
        ...(scope.include('client.representativeName')
          ? { representativeName: client.representativeName!.trim() }
          : {}),
        ...(scope.include('client.representativeRole')
          ? { representativeRole: client.representativeRole!.trim() }
          : {}),
      }) as FireSafetyContext['client'],
    provider: () => {
      const result: Partial<FireSafetyContext['provider']> = {
        representativeName: organization.representativeName?.trim() ?? '',
        representativeRole: organization.representativeRole?.trim() ?? '',
      };
      if (scope.include('provider.legalName')) result.legalName = organization.legalName!.trim();
      return result as FireSafetyContext['provider'];
    },
    fireSafetyTechnician: () => {
      const result: Partial<FireSafetyContext['fireSafetyTechnician']> = {};
      if (scope.include('fireSafetyTechnician.name')) {
        result.name = organization.fireSafetyTechnicianName!.trim();
      }
      if (scope.include('fireSafetyTechnician.certificate')) {
        result.certificate = organization.fireSafetyTechnicianCertificate!.trim();
      }
      if (scope.include('fireSafetyTechnician.authorization')) {
        result.authorization = organization.fireSafetyAuthorization?.trim() || null;
      }
      return Object.keys(result).length > 0
        ? (result as FireSafetyContext['fireSafetyTechnician'])
        : undefined;
    },
    fire: () => fireContext(listed, scope, inSet, registeredOffice),
    seasonsDecision: () => inSet('fire_decision_seasons'),
    controlDecision: () => inSet('fire_decision_control'),
    installationRegister: () => inSet('fire_installation_register'),
    extinguisherRegister: () => extinguisherRegister(listed),
    installationSheets: () => installationSheets(listed),
    officeWithoutActivity: () =>
      registeredOffice && !registeredOffice.officeHasActivity
        ? { address: printedAddress(registeredOffice) || printedAddress(client) || '—' }
        : null,
    fromTenEmployees: () => facts.currentEmployeeCount >= 10,
    hasDetectionOrSprinklers: () => {
      const listedIds = new Set(listed.workplaces.map((workplace) => workplace.id));
      return facts.fireSafety.installations.some(
        (installation) =>
          listedIds.has(installation.workplaceId) &&
          (installation.kind === 'detection_alarm' || installation.kind === 'sprinklers')
      );
    },
    hasFireSafetyInstallations: () => {
      const listedIds = new Set(listed.workplaces.map((workplace) => workplace.id));
      return facts.fireSafety.installations.some(
        (installation) =>
          listedIds.has(installation.workplaceId) && installation.kind !== 'lightning_protection'
      );
    },
    siteSheetInSet: () => inSet('fire_site_sheet'),
    hasWaterReserve: () => {
      const listedIds = new Set(listed.workplaces.map((workplace) => workplace.id));
      return facts.fireSafety.buildings.some(
        (building) => listedIds.has(building.workplaceId) && (building.waterReserveM3 ?? 0) > 0
      );
    },
    representativeIsCoordinator: () => coordinatorIsRepresentative(listed),
    annexes: () => annexedModules(facts, 'su'),
    noAnnexes: () => annexedModules(facts, 'su').length === 0,
    fireThemes: () => fireThemes(listed, scope),
    fireTrainingSchedule: () => fireTrainingSchedule(listed),
    fireDrills: () => fireDrills(listed),
    fireControlReport: () => fireControlReport(listed),
    fireOutsideStaffTraining: () => fireOutsideStaffTraining(listed),
    knowledgeTests: () =>
      printedTests(facts.testQuestions, ['fire_test_hiring', 'fire_test_annual']),
  };
}

export function fireSafetyDocumentData(
  context: Partial<FireSafetyContext>,
  typeKey: string,
  decisionNumber: number | null
) {
  const data: Record<string, unknown> = {
    ...context,
    ...knowledgeTestData(context.knowledgeTests, typeKey),
  };
  delete data.knowledgeTests;
  return decisionNumber === null ? data : { ...data, decisionNumber };
}

const asRunOnPerson = (person: DocumentFacts['responsiblePersons'][number]): Person => ({
  ...asPerson(person),
  jobTitleRunOn: runOn(person.jobTitle.trim()),
});

export type FireNamedPeople = {
  coordinator: BasePerson;
  interventionLeader: BasePerson;
  /** Each workplace manager once: one person may head several workplaces. */
  managerNames: readonly string[];
};

// The themes are built without `fire`, whose gaps may leave no coordinator or leader to name.
function firePeople(
  facts: Pick<FireSafetySetFacts, 'client' | 'responsiblePersons' | 'workplaces'>
) {
  const { responsiblePersons, workplaces } = facts;
  const legalRepresentative = legalRepresentativeOf(facts);
  const firstHolding = (role: ResponsiblePersonRole) => withRole(responsiblePersons, role)[0];
  const coordinatorRow = firstHolding('fire_safety_coordinator');
  const interventionLeaderRow = firstHolding('fire_intervention_leader');
  const managerRows = withRole(responsiblePersons, 'workplace_manager');
  const workplaceManagers = managerRows.map((person) => ({
    ...asRunOnPerson(person),
    workplaceName:
      workplaces.find((workplace) => workplace.id === person.workplaceId)?.name.trim() ?? null,
  }));
  return {
    coordinator: coordinatorRow && asRunOnPerson(coordinatorRow),
    interventionLeader: interventionLeaderRow && asRunOnPerson(interventionLeaderRow),
    workplaceManagers,
    managerNames: distinctPeople(managerRows, legalRepresentative).map((person) =>
      person.fullName.trim()
    ),
    designated: distinctPeople(
      [coordinatorRow, interventionLeaderRow, ...managerRows].filter(
        (person) => person !== undefined
      ),
      legalRepresentative
    ).map(asPerson),
  };
}

type FirePeople = ReturnType<typeof firePeople>;

const staffCategoryLabels: Record<StaffCategory, string> = {
  technical_administrative: 'Personal administrativ',
  execution: 'Personal de execuție',
};

function fireStaffCategories({
  jobPositions,
  fireSafety,
}: Pick<FireSafetySetFacts, 'jobPositions' | 'fireSafety'>) {
  const card = fireSafety.card!;
  return (['technical_administrative', 'execution'] as const).flatMap((category) => {
    const positions = jobPositions.filter((position) => position.staffCategory === category);
    if (positions.length === 0) return [];
    return [
      {
        category,
        label: staffCategoryLabels[category],
        positions,
        posts: positions.map((position) => position.name.trim()),
        intervalMonths: categoryInterval(card, category)!,
      },
    ];
  });
}

export type FireStaffCategory = ReturnType<typeof fireStaffCategories>[number];

/**
 * `facts` holds the workplaces the set lists; `registeredOffice` is the client's, listed or not.
 * Each concern inside `fire` is built lazily when `scope.include(...)` asks for it and its own
 * inputs are present, so incomplete unrelated facts neither crash regeneration nor run unused
 * builders during draft comparison.
 */
function fireContext(
  facts: FireSafetySetFacts,
  scope: ContextScope,
  inSet: (typeKey: FireSafetyTypeKeyFromTenEmployees) => boolean,
  registeredOffice: FireSafetySetFacts['workplaces'][number] | undefined
): FireContext | undefined {
  const result: Partial<FireContext> = {};
  const card = facts.fireSafety.card;

  const representativeRole = facts.client.representativeRole?.trim() ?? '';
  if (scope.include('fire.representativeRoleRunOn')) {
    result.representativeRoleRunOn = runOn(representativeRole);
  }

  let builtPeople: FirePeople | undefined;
  const people = () => (builtPeople ??= firePeople(facts));
  const namedPeople = (): FireNamedPeople | null => {
    const resolved = people();
    return resolved.coordinator && resolved.interventionLeader
      ? {
          coordinator: resolved.coordinator,
          interventionLeader: resolved.interventionLeader,
          managerNames: resolved.managerNames,
        }
      : null;
  };

  let builtStaffCategories: FireStaffCategory[] | undefined;
  const staffCategories = () => (builtStaffCategories ??= fireStaffCategories(facts));

  const postsByCategory = (category: StaffCategory) =>
    facts.jobPositions
      .filter((position) => position.staffCategory === category)
      .map((position) => position.name.trim());

  const periodicLabel = () =>
    countOf(card!.periodicTrainingHours!, 'oră', 'ore').replace(' ', '\u00a0');

  if (card && scope.wanted('fire.schedule') && !scope.omitted('fire.schedule')) {
    const administrative = postsByCategory('technical_administrative');
    const execution = postsByCategory('execution');
    const schedule: Partial<FireContext['schedule']> = {};
    if (card.periodicTrainingHours !== null) {
      if (scope.include('fire.schedule.periodicHours')) {
        schedule.periodicHours = card.periodicTrainingHours;
      }
      if (scope.include('fire.schedule.periodicLabel')) {
        schedule.periodicLabel = periodicLabel();
      }
    }
    if (administrative.length > 0 && card.administrativeTrainingIntervalMonths !== null) {
      if (scope.include('fire.schedule.administrativeIntervalMonths')) {
        schedule.administrativeIntervalMonths = card.administrativeTrainingIntervalMonths;
      }
      if (scope.include('fire.schedule.administrativeIntervalLabel')) {
        schedule.administrativeIntervalLabel = countOf(
          card.administrativeTrainingIntervalMonths,
          'lună',
          'luni'
        );
      }
      if (card.trainingFirstMonth !== null && scope.include('fire.schedule.administrativeMonths')) {
        schedule.administrativeMonths = months(
          card.trainingFirstMonth,
          card.administrativeTrainingIntervalMonths
        );
      }
    }
    if (execution.length > 0 && card.workerTrainingIntervalMonths !== null) {
      if (scope.include('fire.schedule.workerIntervalMonths')) {
        schedule.workerIntervalMonths = card.workerTrainingIntervalMonths;
      }
      if (scope.include('fire.schedule.workerIntervalLabel')) {
        schedule.workerIntervalLabel = countOf(card.workerTrainingIntervalMonths, 'lună', 'luni');
      }
      if (card.trainingFirstMonth !== null && scope.include('fire.schedule.workerMonths')) {
        schedule.workerMonths = months(card.trainingFirstMonth, card.workerTrainingIntervalMonths);
      }
    }
    if (card.trainingFirstMonth !== null) {
      if (scope.include('fire.schedule.firstMonth')) {
        schedule.firstMonth = card.trainingFirstMonth;
      }
      if (scope.include('fire.schedule.firstMonthLabel')) {
        schedule.firstMonthLabel = monthNames[card.trainingFirstMonth - 1]!;
      }
    }
    if (card.trainingDayFrom !== null && scope.include('fire.schedule.dayFrom')) {
      schedule.dayFrom = firstTrainingDay(facts, card.trainingDayFrom);
    }
    if (card.trainingDayTo !== null && scope.include('fire.schedule.dayTo')) {
      schedule.dayTo = card.trainingDayTo;
    }
    if (Object.keys(schedule).length > 0) {
      result.schedule = schedule as FireContext['schedule'];
    }
  }

  if (scope.include('fire.staff')) {
    const administrative = postsByCategory('technical_administrative');
    const execution = postsByCategory('execution');
    result.staff = {
      administrative,
      execution,
      administrativeText: administrative.length > 0 ? administrative.join(', ') : null,
      executionText: execution.length > 0 ? execution.join(', ') : null,
    };
  }

  if (scope.include('fire.coordinator') && people().coordinator) {
    result.coordinator = people().coordinator!;
  }
  if (scope.include('fire.interventionLeader') && people().interventionLeader) {
    result.interventionLeader = people().interventionLeader!;
  }
  if (scope.include('fire.workplaceManagers')) {
    result.workplaceManagers = people().workplaceManagers;
  }
  if (scope.include('fire.manyWorkplaceManagers')) {
    result.manyWorkplaceManagers = people().managerNames.length > 1;
  }
  if (scope.include('fire.designated')) {
    result.designated = people().designated;
  }

  const activeWorkplaceIds = new Set(facts.workplaces.map((workplace) => workplace.id));
  const hasGasExtinguishers = () =>
    facts.fireSafety.equipment.some(
      (unit) =>
        activeWorkplaceIds.has(unit.workplaceId) &&
        unit.kind === 'extinguisher' &&
        isGasAgent(unit.agent)
    );
  const meansAt = (workplaceId: string) => ({
    units: facts.fireSafety.equipment.filter((unit) => unit.workplaceId === workplaceId),
    installations: facts.fireSafety.installations.filter(
      (installation) => installation.workplaceId === workplaceId
    ),
  });
  const smokingPlace = () =>
    card?.smokingPolicy === 'designated_places' ? card.smokingPlace?.trim() || null : null;

  const allHaveActivity = facts.workplaces.every((workplace) => filled(workplace.activity));
  const allHaveAreaAndNorm = facts.workplaces.every(
    (workplace) =>
      !workplaceHasAreaAndNorm(workplace.kind) ||
      (workplace.floorAreaM2 !== null && workplace.extinguisherNorm !== null)
  );
  const allHaveAssemblyPoint = facts.workplaces.every((workplace) =>
    filled(workplace.assemblyPoint)
  );
  const allHaveCombustible = facts.workplaces.every((workplace) =>
    filled(workplace.combustibleMaterials)
  );
  const allHaveIgnition = facts.workplaces.every((workplace) => filled(workplace.ignitionSources));
  const allHaveRiskEquipment = facts.workplaces.every((workplace) =>
    filled(workplace.fireRiskEquipment)
  );
  const allFixedSpacesHaveRiskEquipment = facts.workplaces.every(
    (workplace) => workplace.kind === 'mobile_site' || filled(workplace.fireRiskEquipment)
  );

  if (scope.include('fire.workplaces') && facts.workplaces.length > 0) {
    const holding = (role: ResponsiblePersonRole) => withRole(facts.responsiblePersons, role);
    const servesAt = (workplaceId: string) => (person: { workplaceId: string | null }) =>
      person.workplaceId === null || person.workplaceId === workplaceId;
    const managers = holding('workplace_manager');
    const leaders = holding('fire_intervention_leader');
    const includeActivity =
      allHaveActivity &&
      (scope.include('fire.workplaces[].activity') ||
        scope.include('fire.workplaces[].activityRunOn'));
    const includeAreaAndNorm =
      allHaveAreaAndNorm &&
      (scope.include('fire.workplaces[].areaLabel') ||
        scope.include('fire.workplaces[].normLabel'));
    const includeAssemblyPoint =
      allHaveAssemblyPoint && scope.include('fire.workplaces[].assemblyPoint');
    const includeCombustible =
      allHaveCombustible && scope.include('fire.workplaces[].combustibleMaterials');
    const includeIgnition = allHaveIgnition && scope.include('fire.workplaces[].ignitionSources');
    const includeRiskEquipment =
      allHaveRiskEquipment && scope.include('fire.workplaces[].fireRiskEquipment');
    const includeEquipment =
      !scope.omitted('fire.workplaces[].extinguishers') &&
      [
        'fire.workplaces[].extinguishers',
        'fire.workplaces[].extinguisherCount',
        'fire.workplaces[].otherEquipment',
        'fire.workplaces[].meansByPlace',
        'fire.workplaces[].hasPlaces',
      ].some((path) => scope.wanted(path));
    const includeManager = scope.include('fire.workplaces[].manager');
    const includeFirstIntervention =
      !scope.omitted('fire.workplaces[].firstIntervention') &&
      Boolean(people().interventionLeader) &&
      ['fire.workplaces[].firstIntervention', 'fire.workplaces[].firstInterventionNames'].some(
        (path) => scope.wanted(path)
      );
    const includeInterventionLeaderName =
      scope.include('fire.workplaces[].interventionLeaderName') &&
      Boolean(people().interventionLeader);
    const includeSmokingPlace =
      card?.smokingPolicy != null && scope.include('fire.workplaces[].smokingPlace');

    result.workplaces = facts.workplaces.map((workplace): FireWorkplaceContext => {
      const { units, installations } = meansAt(workplace.id);
      const mobileSite = workplace.kind === 'mobile_site';
      const answersHere = mobileSite
        ? (person: { workplaceId: string | null }) => person.workplaceId === workplace.id
        : servesAt(workplace.id);
      const manager =
        includeManager || includeFirstIntervention || includeInterventionLeaderName
          ? managers
              .filter(servesAt(workplace.id))
              .sort(
                (a, b) =>
                  (mobileSite ? Number(!answersHere(a)) - Number(!answersHere(b)) : 0) ||
                  collator.compare(asPerson(a).name, asPerson(b).name)
              )
              .map(asRunOnPerson)[0]
          : undefined;
      const entry: Partial<FireWorkplaceContext> = {
        name: workplace.name.trim(),
        address: printedAddress(workplace) || '—',
        specificMeasures: workplace.specificMeasures?.trim() ?? '',
        specificMeasuresRunOn: runOn(workplace.specificMeasures?.trim() ?? ''),
        installations: installations.map((installation) =>
          installationParts(installation.kind, installation.description)
        ),
        alarmInstallations: installations
          .filter((installation) => alarmKinds.has(installation.kind))
          .map((installation) => installationParts(installation.kind, installation.description)),
        extinguishingInstallations: installations
          .filter(
            (installation) =>
              !alarmKinds.has(installation.kind) &&
              !neitherAlarmNorExtinguishing.has(installation.kind)
          )
          .map((installation) => installationParts(installation.kind, installation.description)),
        hasEmergencyLighting: installations.some((each) => each.kind === 'emergency_lighting'),
        hasInstallations: installations.length > 0,
        hasOperatedInstallations: installations.some(
          (each) => !neitherAlarmNorExtinguishing.has(each.kind)
        ),
        hasExteriorHydrants: installations.some((each) => each.kind === 'exterior_hydrants'),
        hasInteriorHydrants: installations.some((each) => each.kind === 'interior_hydrants'),
      };
      if (includeActivity) {
        entry.activity = workplace.activity!.trim();
        entry.activityRunOn = runOn(workplace.activity!.trim());
      }
      if (includeAreaAndNorm) {
        const hasAreaAndNorm = workplaceHasAreaAndNorm(workplace.kind);
        const norm = hasAreaAndNorm
          ? fireExtinguisherNormLabels[workplace.extinguisherNorm!]
          : null;
        entry.areaLabel = hasAreaAndNorm ? `${workplace.floorAreaM2!}\u00a0m²` : '—';
        entry.normLabel = norm?.rate
          ? `${norm.label} (${norm.rate})`
          : workplace.extinguisherNorm === 'none' && hasAreaAndNorm
            ? 'fără normă din anexa 6'
            : '—';
      }
      if (includeAssemblyPoint) entry.assemblyPoint = workplace.assemblyPoint!.trim();
      if (includeCombustible) {
        entry.combustibleMaterials = withoutFinalStop(workplace.combustibleMaterials!.trim());
      }
      if (includeIgnition) {
        entry.ignitionSources = withoutFinalStop(workplace.ignitionSources!.trim());
      }
      if (includeRiskEquipment) {
        entry.fireRiskEquipment = withoutFinalStop(workplace.fireRiskEquipment!.trim());
      }
      if (includeEquipment) {
        const placed = meansByPlace(units);
        const extinguishers = extinguisherGroups(units).map((group) => ({
          code: group.code,
          agentLabel: fireExtinguishingAgentLabels[group.agent],
          capacityLabel: group.capacityLabel,
          wheeled: group.wheeled,
          count: group.units.length,
        }));
        entry.extinguishers = extinguishers;
        entry.extinguisherCount = extinguishers.reduce((total, group) => total + group.count, 0);
        entry.otherEquipment = otherEquipmentGroups(units).map((group) => ({
          kindLabel: group.label,
          count: group.units.length,
        }));
        entry.meansByPlace = placed;
        entry.hasPlaces = placed.length > 0;
      }
      if (includeManager) entry.manager = manager ?? null;
      const leaderHere =
        includeFirstIntervention || includeInterventionLeaderName
          ? (leaders.find((person) => person.workplaceId === workplace.id) ??
            leaders.find((person) => !mobileSite && person.workplaceId === null))
          : undefined;
      const interventionLeaderName =
        includeFirstIntervention || includeInterventionLeaderName
          ? leaderHere
            ? asPerson(leaderHere).name
            : (manager?.name ?? people().interventionLeader!.name)
          : undefined;
      if (includeFirstIntervention) {
        const firstIntervention = facts.responsiblePersons
          .filter(
            (person) =>
              answersHere(person) &&
              (person.roles.includes('fire_intervention_leader') ||
                person.roles.includes('fire_safety_coordinator'))
          )
          .sort(
            (a, b) =>
              Number(!a.roles.includes('fire_intervention_leader')) -
              Number(!b.roles.includes('fire_intervention_leader'))
          )
          .map((person) => ({
            ...asRunOnPerson(person),
            roleLabel: listed(
              (['fire_intervention_leader', 'fire_safety_coordinator'] as const)
                .filter((role) => person.roles.includes(role))
                .map((role) => roleLabels[role]!)
            ),
          }));
        entry.firstIntervention = firstIntervention;
        entry.firstInterventionNames =
          firstIntervention.length > 0
            ? listed(firstIntervention.map((person) => person.name))
            : interventionLeaderName!;
      }
      if (includeInterventionLeaderName) {
        entry.interventionLeaderName = interventionLeaderName!;
      }
      if (includeSmokingPlace) entry.smokingPlace = mobileSite ? null : smokingPlace();
      return entry as FireWorkplaceContext;
    });
  }

  if (scope.include('fire.hasExteriorHydrants') && facts.workplaces.length > 0) {
    result.hasExteriorHydrants = facts.fireSafety.installations.some(
      (installation) =>
        activeWorkplaceIds.has(installation.workplaceId) &&
        installation.kind === 'exterior_hydrants'
    );
  }
  if (scope.include('fire.hasGasExtinguishers') && facts.workplaces.length > 0) {
    result.hasGasExtinguishers = hasGasExtinguishers();
  }
  if (scope.include('fire.hasThirdParties') && card) {
    result.hasThirdParties = card.hasThirdParties;
  }
  if (scope.include('fire.smoking') && card?.smokingPolicy != null) {
    result.smoking = {
      policy: card.smokingPolicy,
      forbiddenEverywhere: card.smokingPolicy === 'forbidden_everywhere',
      designatedPlaces: card.smokingPolicy === 'designated_places',
      place: smokingPlace(),
    };
  }
  if (scope.include('fire.waste') && card) {
    result.waste = {
      kinds: card.wasteKinds.map((kind) => kind.trim()).filter(Boolean),
      contractor: card.wasteContractor?.trim() || null,
      collectors: card.wasteCollectors?.trim() || null,
    };
  }
  if (scope.include('fire.substances')) {
    if (scope.include('fire.substances.entries')) {
      result.substances = fireSubstances(facts.fireSafety.substances);
    } else {
      const listed = facts.fireSafety.substances.state === 'listed';
      result.substances = {
        state: listed ? 'listed' : 'none',
        none: !listed,
        listed,
      } as FireContext['substances'];
    }
  }
  if (
    facts.period !== null &&
    scope.include('fire.annualReport') &&
    card &&
    facts.workplaces.length > 0
  ) {
    const resolvedPeople = namedPeople();
    if (resolvedPeople) {
      result.annualReport = buildAnnualReport({
        facts,
        period: facts.period,
        people: resolvedPeople,
        representativeRole,
        representativeIsCoordinator: coordinatorIsRepresentative(facts),
        staffCategories: staffCategories(),
        periodicLabel: periodicLabel(),
        hasGasExtinguishers: hasGasExtinguishers(),
        inSet,
      });
    }
  }
  if (
    scope.include('fire.siteSheet') &&
    facts.workplaces.length > 0 &&
    allHaveActivity &&
    allFixedSpacesHaveRiskEquipment
  ) {
    const resolvedPeople = namedPeople();
    if (resolvedPeople) {
      result.siteSheet = buildSiteSheet({
        facts,
        workplaces: facts.workplaces,
        registeredOffice,
        people: resolvedPeople,
        representativeIsCoordinator: coordinatorIsRepresentative(facts),
        inSet,
      });
    }
  }
  if (
    scope.include('fire.schedules') &&
    facts.workplaces.length > 0 &&
    allHaveActivity &&
    people().coordinator
  ) {
    const coordinatorName = people().coordinator!.name;
    result.schedules = facts.workplaces.map((workplace) =>
      fireSchedule({
        name: workplace.name.trim(),
        activity: workplace.activity!.trim(),
        ...meansAt(workplace.id),
        items: facts.fireSafety.maintenanceItems.filter(
          (item) => item.workplaceId === workplace.id
        ),
        coordinatorName,
      })
    );
  }

  return Object.keys(result).length > 0 ? (result as FireContext) : undefined;
}

// The nine rows of the form as it was drawn blank, and room for a few units more.
const registerRows = 9;
const spareRegisterRows = 3;

function extinguisherRegister({
  workplaces,
  fireSafety,
}: Pick<FireSafetySetFacts, 'workplaces' | 'fireSafety'>): ExtinguisherRegisterContext {
  const named = workplaces.length > 1;
  const rows = workplaces.flatMap((workplace) =>
    extinguishersByPlace(
      fireSafety.equipment.filter((unit) => unit.workplaceId === workplace.id)
    ).map((unit) => {
      const label = unit.label?.trim();
      const location = unit.location?.trim();
      return {
        type: label ? `${extinguisherText(unit)}, nr. inventar ${label}` : extinguisherText(unit),
        place: [named ? workplace.name.trim() : null, location || null]
          .filter((part) => part !== null)
          .join(' – '),
      };
    })
  );
  return {
    rows,
    blankRows: Array.from(
      { length: Math.max(spareRegisterRows, registerRows - rows.length) },
      () => ({})
    ),
  };
}

function installationSheets({
  workplaces,
  fireSafety,
}: Pick<FireSafetySetFacts, 'workplaces' | 'fireSafety'>): InstallationSheetContext[] {
  const sheets = workplaces.flatMap((workplace) =>
    fireSafety.installations
      .filter(
        (installation) =>
          installation.workplaceId === workplace.id && kindsWithRegister.has(installation.kind)
      )
      .map((installation) => ({
        name: installationText(installation.kind, installation.description),
        place: workplace.name.trim(),
        maintainer: installation.maintainer?.trim() ?? '',
      }))
  );
  if (sheets.length === 0) {
    return [{ first: true, blank: true, number: '', name: '', place: '', maintainer: '' }];
  }
  return sheets.map((sheet, index) => ({
    first: index === 0,
    blank: false,
    number: String(index + 1),
    ...sheet,
  }));
}

const printedOrGap = (text: string | null) => text?.trim() || unfilledMark;

/** Never reached with an incomplete entry, which `fire.substances` leaves `entries` out for. */
export function fireSubstances({
  state,
  entries,
}: FireSafetyClientFacts['substances']): FireContext['substances'] {
  const listed = state === 'listed';
  return {
    state: listed ? 'listed' : 'none',
    none: !listed,
    listed,
    entries: listed
      ? entries.map((entry) => ({
          name: entry.name.trim(),
          classification: printedOrGap(entry.classification),
          quantity: printedOrGap(entry.quantity),
          ...(Object.fromEntries(
            fireSubstanceDetails.map((detail) => [detail, printedOrGap(entry[detail])])
          ) as Record<FireSubstanceDetail, string>),
        }))
      : [],
  };
}

const producerTerms = 'conform instrucțiunilor producătorului';
const attestedFirm = 'firmă atestată';

/** "anual", "la 6 luni", "la 2 ani": the interval between two checks, or null under a month. */
function checkInterval(lastOn: string, nextOn: string) {
  const days = (Date.parse(nextOn) - Date.parse(lastOn)) / 86_400_000;
  const months = Math.round(days / (365.25 / 12));
  if (months < 1) return null;
  if (months === 1) return 'lunar';
  if (months === 12) return 'anual';
  return months % 12 === 0
    ? `la ${countOf(months / 12, 'an', 'ani')}`
    : `la ${countOf(months, 'lună', 'luni')}`;
}

function endsOfLife(groups: ReturnType<typeof extinguisherGroups>) {
  const years = [
    ...new Set(
      groups.flatMap((group) => group.units.flatMap((unit) => unit.manufacturedYear ?? []))
    ),
  ].sort((a, b) => a - b);
  return years.map((year) => {
    const made = groups
      .map((group) => ({
        label: group.label,
        count: group.units.filter((unit) => unit.manufacturedYear === year).length,
      }))
      .filter((group) => group.count > 0)
      .map((group) => `${group.label} – ${group.count}\u00a0buc.`)
      .join(', ');
    const units = groups.flatMap((group) => group.units);
    const alone = units.filter((unit) => unit.manufacturedYear === year).length === 1;
    return `${alone ? 'fabricat' : 'fabricate'} în ${year} (${made}): cel târziu în ${year + 20}`;
  });
}

const maintainedBy = (names: readonly (string | null)[]) => {
  const firms = firmsOf(names);
  return firms.length > 0 ? listed(firms) : attestedFirm;
};

function fireSchedule({
  name,
  activity,
  units,
  installations,
  items,
  coordinatorName,
}: {
  name: string;
  activity: string;
  units: FireSafetyClientFacts['equipment'];
  installations: FireSafetyClientFacts['installations'];
  items: FireSafetyClientFacts['maintenanceItems'];
  coordinatorName: string;
}): FireScheduleContext {
  const groups = extinguisherGroups(units);
  const counted = (list: typeof groups) =>
    list.map((group) => `${group.label} – ${group.units.length}\u00a0buc.`).join(', ');
  // Decision 9 has the coordinator check every extinguisher and weigh the gas ones (OMAI 135/2023 art. 8).
  const checker = `${coordinatorName}, coordonatorul privind apărarea împotriva incendiilor, cu cadrul tehnic, după caz`;
  const gasGroups = groups.filter((group) => group.gas);
  const extinguisherRows: FireScheduleRow[] =
    groups.length === 0
      ? []
      : [
          {
            what: `Controlul fiecărui stingător de incendiu (${counted(groups)})`,
            interval: 'lunar',
            who: checker,
            basis:
              'OMAI 135/2023 – art. 8; rezultatele se înscriu în registrul de evidență a controlului stingătoarelor',
          },
          ...(gasGroups.length > 0
            ? [
                {
                  what: `Verificarea prin cântărire a stingătoarelor cu CO₂ sau agent curat (${counted(gasGroups)})`,
                  interval: 'la cel mult 6 luni, în iunie și decembrie',
                  who: checker,
                  basis: 'OMAI 135/2023 – art. 8 alin. (3)',
                },
              ]
            : []),
          ...groups.map((group) => {
            const datesOf = (date: (unit: (typeof group.units)[number]) => string | null) =>
              [...new Set(group.units.flatMap((unit) => date(unit) ?? []))].sort().map(printedDate);
            const last = datesOf((unit) => unit.lastServiceOn);
            const next = datesOf((unit) => unit.nextServiceOn);
            return {
              what: `Verificarea stingătoarelor de către o firmă atestată (${counted([group])})`,
              interval:
                'la 12 luni, după expirarea termenului de garanție, ori de câte ori controlul lunar constată deficiențe și la testarea hidraulică',
              who: maintainedBy(group.units.map((unit) => unit.maintainer)),
              basis: [
                'OMAI 135/2023 – art. 9 lit. a)–c)',
                ...(last.length > 0 ? [`ultimul service: ${listed(last)}`] : []),
                next.length > 0 ? `următorul service: ${listed(next)}` : producerTerms,
              ].join('; '),
            };
          }),
          {
            what: `Reîncărcarea stingătoarelor (${counted(groups)})`,
            interval: [
              'după fiecare utilizare',
              'la cel mult 3 ani de la ultima reîncărcare sau la expirarea valabilității date de producător, dacă este mai devreme',
              ...(gasGroups.length > 0
                ? [
                    'iar cele cu CO₂ sau agent curat, și ori de câte ori masa încărcăturii scade sub toleranța de umplere',
                  ]
                : []),
            ].join('; '),
            who: maintainedBy(
              groups.flatMap((group) => group.units.map((unit) => unit.maintainer))
            ),
            basis: `OMAI 135/2023 – art. 12 lit. a)–${gasGroups.length > 0 ? 'd' : 'c'})`,
          },
          {
            what: `Scoaterea din uz a stingătoarelor la sfârșitul duratei de viață (${counted(groups)})`,
            interval:
              'la 20 de ani de la data fabricării, marcată pe corpul stingătorului, dacă producătorul nu dispune o perioadă mai scurtă',
            who: maintainedBy(
              groups.flatMap((group) => group.units.map((unit) => unit.maintainer))
            ),
            basis: ['OMAI 135/2023 – art. 19', ...endsOfLife(groups)].join('; '),
          },
        ];
  const installationRows = installations.map((installation): FireScheduleRow => {
    const interval =
      installation.lastCheckOn && installation.nextCheckOn
        ? checkInterval(installation.lastCheckOn, installation.nextCheckOn)
        : null;
    return {
      what: installationText(installation.kind, installation.description),
      interval: interval ?? producerTerms,
      who: maintainedBy([installation.maintainer]),
      basis: installation.nextCheckOn
        ? `următoarea verificare: ${printedDate(installation.nextCheckOn)}`
        : '—',
    };
  });
  const rows = [
    ...extinguisherRows,
    ...installationRows,
    ...items.map((item) => ({
      what: item.subject.trim(),
      interval: item.intervalLabel.trim(),
      who: item.checkedBy.trim(),
      basis: '—',
    })),
  ];
  return {
    name,
    activity,
    activityRunOn: runOn(activity),
    rows,
    hasRows: rows.length > 0,
    empty: rows.length === 0,
  };
}

/**
 * The heads of the workplaces, or whoever trains the execution posts in their stead, as the themes
 * 3.1 and the schedule 3.2 name them; null where the technician alone trains. The line runs on
 * after the title ("… sau, după caz, …"), where glued words only break it early.
 */
function executionTrainersOf(
  facts: Pick<FireSafetySetFacts, 'client' | 'organization' | 'responsiblePersons' | 'workplaces'>
) {
  const legalRepresentative = legalRepresentativeOf(facts);
  // OMAI 712/2005 art. 25 has the schedule set out by workplace, so among several each head is
  // named with theirs; a head of all of them needs none.
  const named = (manager: Identified) => {
    const name = manager.fullName.trim();
    if (facts.workplaces.length < 2) return name;
    const heads = withRole(facts.responsiblePersons, 'workplace_manager').filter((person) =>
      samePerson(manager, person, legalRepresentative)
    );
    if (heads.some((person) => person.workplaceId === null)) return name;
    const places = facts.workplaces.filter((workplace) =>
      heads.some((person) => person.workplaceId === workplace.id)
    );
    return places.length === 0 ? name : `${name} (${workplaceNamesOf(places)})`;
  };
  const managerRows = distinctPeople(
    withRole(facts.responsiblePersons, 'workplace_manager'),
    legalRepresentative
  );
  const representative = facts.client.representativeName?.trim();
  const representativeRow = representative
    ? { employeeId: legalRepresentative.employeeId, fullName: representative }
    : null;
  const technician = facts.organization.fireSafetyTechnicianName?.trim();
  return (trainees: readonly Identified[]) => {
    const resolved = resolveTrainer(
      trainees,
      {
        managers: managerRows,
        legalRepresentative: representativeRow,
        specialist: technician ? { employeeId: null, fullName: technician } : null,
      },
      legalRepresentative
    );
    switch (resolved?.kind) {
      case 'managers':
        return workplaceManagersTrainer(resolved.managers.map(named), ' ');
      case 'legal_representative':
        return `${representative} – ${facts.client.representativeRole?.trim() ?? 'administrator'}`;
      default:
        return null;
    }
  };
}

/** The schedule's first day, on which every month some category trains in has a day (3.2, 1.2). */
function firstTrainingDay(
  facts: Pick<FireSafetySetFacts, 'fireSafety' | 'jobPositions'>,
  day: number
) {
  const card = facts.fireSafety.card!;
  const firstMonth = card.trainingFirstMonth;
  if (firstMonth === null) return day;
  const intervals = {
    technical_administrative: card.administrativeTrainingIntervalMonths,
    execution: card.workerTrainingIntervalMonths,
  } satisfies Record<StaffCategory, number | null>;
  const planned = new Set(facts.jobPositions.map((position) => intervals[position.staffCategory]));
  return trainingDayInEvery(
    day,
    [...planned].flatMap((interval) =>
      interval === null ? [] : trainingMonths(firstMonth, interval)
    )
  );
}

const workplaceNamesOf = (workplaces: FireSafetySetFacts['workplaces']) =>
  workplaces.map((workplace) => workplace.name.trim()).join(', ');

function fireTrainingSchedule(facts: FireSafetySetFacts): FireTrainingScheduleContext {
  const card = facts.fireSafety.card!;
  const executionTrainers = executionTrainersOf(facts);
  const firstDay = firstTrainingDay(facts, card.trainingDayFrom!);
  const daysIn = (month: number) => {
    const lastDay = trainingDayInEvery(card.trainingDayTo!, [month]);
    return firstDay === lastDay ? `${firstDay}` : `${firstDay}–${lastDay}`;
  };
  return {
    periodicLabel: countOf(card.periodicTrainingHours!, 'oră', 'ore').replace(' ', '\u00a0'),
    workplaceNames: workplaceNamesOf(facts.workplaces),
    manyWorkplaces: facts.workplaces.length > 1,
    categories: fireStaffCategories(facts).map(
      ({ category, label, positions, posts, intervalMonths }) => {
        const trained = new Set(trainingMonths(card.trainingFirstMonth!, intervalMonths));
        const managers =
          category === 'execution'
            ? executionTrainers(positions.flatMap((position) => position.currentEmployees))
            : null;
        return {
          ...(Object.fromEntries(
            monthKeys.map((key, index) => [key, trained.has(index + 1) ? daysIn(index + 1) : ''])
          ) as Record<(typeof monthKeys)[number], string>),
          label,
          postsText: posts.join(', '),
          periodicity:
            intervalMonths === 1 ? 'lunar' : `la ${countOf(intervalMonths, 'lună', 'luni')}`,
          trainingManagers: managers,
        };
      }
    ),
  };
}

const drillPeriods = ['Semestrul I', 'Semestrul II'];

function fireDrills(facts: FireSafetySetFacts): FireDrillsContext {
  return {
    rows: drillPeriods.flatMap((period) =>
      facts.workplaces.map((workplace) => ({ workplace: workplace.name.trim(), period }))
    ),
  };
}

function fireControlReport(facts: FireSafetySetFacts): FireControlReportContext {
  return {
    workplaces: facts.workplaces.map((workplace) => {
      const installations = facts.fireSafety.installations
        .filter((installation) => installation.workplaceId === workplace.id)
        .map((installation) => installationText(installation.kind, installation.description));
      return {
        name: workplace.name.trim(),
        address: printedAddress(workplace) || '—',
        installations: installations.length > 0 ? installations.join('; ') : '—',
      };
    }),
  };
}

function fireOutsideStaffTraining(facts: FireSafetySetFacts): FireOutsideStaffTrainingContext {
  return {
    places: facts.workplaces.map((workplace) => ({ name: workplace.name.trim() })),
    managers: distinctPeople(
      withRole(facts.responsiblePersons, 'workplace_manager'),
      legalRepresentativeOf(facts)
    ).map(asRunOnPerson),
  };
}

const articleRange = (from: number, to: number) =>
  from === to ? `art.\u00a0${from}` : `art.\u00a0${from}–${to}`;

// A file without a numbered list counts no articles, and "art. 1–0" would cite nothing.
const fireModuleCitation = ({ title, articleCount }: { title: string; articleCount: number }) =>
  articleCount > 0 ? `I.P.S.U. ${title}, ${articleRange(1, articleCount)}` : `I.P.S.U. ${title}`;

/**
 * A staff category's sessions cite the fire-safety modules its posts apply, each whole, as the
 * newest IPSU revision annexes them, naming the posts that apply a module when others in the
 * category do not; a module the revision does not annex waits for the IPSU to be generated again
 * (ADR 014, ADR 012 amendment of 2026-10-11).
 */
function fireThemes(facts: FireSafetySetFacts, scope: ContextScope): FireThemesContext | undefined {
  const ipsu = facts.fireOwnInstructions;
  if (!ipsu) return undefined;
  const card = facts.fireSafety.card!;
  const firstMonth = card.trainingFirstMonth!;
  const periodicMinutes = card.periodicTrainingHours! * 60;
  const executionTrainers = executionTrainersOf(facts);
  const legalRepresentative = legalRepresentativeOf(facts);
  const managerRows = distinctPeople(
    withRole(facts.responsiblePersons, 'workplace_manager'),
    legalRepresentative
  );
  const representative = facts.client.representativeName?.trim();
  const representativeRow = representative
    ? { employeeId: legalRepresentative.employeeId, fullName: representative }
    : null;
  const leads = (person: Identified) =>
    [...managerRows, ...(representativeRow ? [representativeRow] : [])].some((head) =>
      samePerson(head, person, legalRepresentative)
    );
  const appliedModules = ipsu.annexes
    .filter((annex) =>
      facts.jobPositions.some((position) =>
        position.instructions.some(
          (module) => module.domain === 'su' && module.moduleId === annex.moduleId
        )
      )
    )
    .map((annex) => fireModuleCitation({ ...annex, title: annex.title.trim() }));
  return {
    ownInstructionsRevision: {
      id: ipsu.revisionId,
      number: ipsu.revisionNumber,
      // A draft generated again keeps its id; new module versions still date the themes.
      versionIds: ipsu.annexes.map((annex) => annex.versionId),
    },
    ...(scope.include('fireThemes.workplaceNames')
      ? { workplaceNames: workplaceNamesOf(facts.workplaces) }
      : {}),
    ...(scope.include('fireThemes.manyWorkplaces')
      ? { manyWorkplaces: facts.workplaces.length > 1 }
      : {}),
    modulesText: appliedModules.length > 0 ? appliedModules.join('; ') : null,
    categories: fireStaffCategories(facts).map(
      ({ category, label, positions, posts, intervalMonths }) => {
        const applying = (moduleId: string) =>
          positions.filter((position) =>
            position.instructions.some(
              (module) => module.domain === 'su' && module.moduleId === moduleId
            )
          );
        const modules = ipsu.annexes.flatMap((annex) => {
          const appliedBy = applying(annex.moduleId);
          if (appliedBy.length === 0) return [];
          const citation = fireModuleCitation({ ...annex, title: annex.title.trim() });
          return [
            appliedBy.length === positions.length
              ? citation
              : `${citation} (${appliedBy.map((position) => position.name.trim()).join(', ')})`,
          ];
        });
        const execution = category === 'execution';
        const trainees = positions.flatMap((position) => position.currentEmployees);
        const managers = execution ? executionTrainers(trainees) : null;
        // OMAI 712/2005 art. 16 has the head of the workplace give the workplace training, and
        // decision 2 the technician give it to the heads themselves.
        const staff = trainees.filter((trainee) => !leads(trainee));
        const staffTrainers =
          staff.length > 0 || (execution && trainees.length === 0)
            ? executionTrainers(staff)
            : null;
        const sessionMonths = trainingMonths(firstMonth, intervalMonths);
        const ranges = dealChapters(fireOwnInstructionsChapters, sessionMonths.length);
        return {
          staffCategory: category,
          label,
          posts,
          postsText: posts.join(', '),
          modules: modules.map((citation) => ({ citation })),
          workplaceTrainers: {
            workplaceManagers: staffTrainers,
            technician: staffTrainers === null || staff.length < trainees.length,
          },
          // Decision 2 has the heads of the workplaces give the periodic training "și, după caz",
          // the technician, who alone trains the heads themselves.
          periodicTrainers: { workplaceManagers: managers, technician: true },
          intervalLabel: themeIntervalLabel(intervalMonths).toLocaleLowerCase('ro'),
          sessions: sessionMonths.map((month, index) => {
            const range = ranges[index]!;
            return {
              month: monthNames[month - 1]!.toLocaleUpperCase('ro'),
              content: [
                `IPSU ${articleRange(range.from, range.to)}`,
                ...modules,
                'instrucțiunile de apărare împotriva incendiilor afișate la locul de muncă',
                'organizarea apărării împotriva incendiilor la locul de muncă',
                ...(index === sessionMonths.length - 1 ? ['testare.'] : []),
              ].join('; '),
              duration: `${periodicMinutes} min`,
            };
          }),
        };
      }
    ),
  } as FireThemesContext;
}
