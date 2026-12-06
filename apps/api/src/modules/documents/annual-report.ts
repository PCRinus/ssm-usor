import {
  countOf,
  type FireDecision,
  fireDecisionTypeKeys,
  fireExtinguishingAgentLabels,
  fireInstallationKindLabels,
  fireInstallationKinds,
  fireSafetyDocumentTitles,
  fireSafetyDocumentTypeKeys,
  type FireSafetyTypeKeyFromTenEmployees,
  isDatedDocumentType,
  type KnowledgeTest,
  knowledgeTestLabels,
  knowledgeTestsByDomain,
  nextPeriod,
  periodDays,
  periodHalf,
  periodYear,
  printedDate,
  trainingMonths,
  type TrainingPhase,
  trainingPhases,
} from '@ssm-usor/contracts';

import { printedAddress } from '../../lib/address';
import { definiteRole, listed, runOn } from '../../lib/romanian';
import { documentApplies } from './context';
import { extinguisherGroups, otherEquipmentGroups } from './equipment';
import type {
  FireNamedPeople,
  FirePeriodRecords,
  FireSafetyClientFacts,
  FireSafetySetFacts,
  FireStaffCategory,
} from './fire-safety';
import { descriptionNamesKind, installationText } from './installations';
import { monthNames } from './themes';

type MeansRow = { what: string; quantity: string; next: string };

/**
 * The evaluation report 7.2, one per half-year (ADR 020, amended 2026-12-06): what the app holds
 * about the time it covers, the rest left to the technician as gaps the template prints itself.
 */
export type AnnualReportContext = {
  year: number;
  /** "semestrul I 2026". */
  periodTitle: string;
  /**
   * The second half's report from ten employees, which also serves as the annual report of
   * OMAI 163/2007 art. 18 lit. c) and so covers the whole year.
   */
  annual: boolean;
  /** "semestrul I al anului 2026", or "anul 2026" for the annual one: what it covers. */
  covered: string;
  /** "semestrul II al anului 2026", "anul 2027": what its measures are proposed for. */
  next: string;
  /** The decisions of the set, in the binder's order: "nr. 4 SU din 19.01.2026". */
  decisions: { title: string; reference: string }[];
  /** Each revision of a decision issued in the time covered, in the binder's order. */
  yearDecisions: { text: string }[];
  hasYearDecisions: boolean;
  noYearDecisions: boolean;
  /** "Ion VLAD, Șef magazin". */
  coordinator: string;
  interventionLeader: string;
  /** "Ion POP și Ana RUS". */
  workplaceManagers: string;
  /** One per staff category with current posts. */
  staff: { label: string; posts: string; headcount: string }[];
  /** "12 angajați", the client's current count. */
  headcount: string;
  /** One per active workplace, in the order of the workplaces. */
  workplaces: { name: string; place: string; rows: MeansRow[] }[];
  /** "2 ore". */
  periodicLabel: string;
  training: { label: string; posts: string; interval: string; months: string }[];
  /** Empty without a training held in the time covered. */
  trainingRecords: { text: string }[];
  noTrainingRecords: boolean;
  /** Decision 9's plan; empty while the set does not hold it. */
  controls: { who: string; interval: string; scope: string }[];
  hasControls: boolean;
  noControls: boolean;
  /** Every document of the set but the covers and the dated ones, in the binder's order. */
  documents: { title: string; state: string }[];
  missingCount: number;
  allGenerated: boolean;
  /** The sentence under the table, true to the states it lists. */
  documentsSummary: string;
};

export type AnnualReportInput = {
  facts: FireSafetySetFacts;
  period: number;
  people: FireNamedPeople;
  representativeRole: string;
  staffCategories: readonly FireStaffCategory[];
  periodicLabel: string;
  hasGasExtinguishers: boolean;
  inSet: (typeKey: FireSafetyTypeKeyFromTenEmployees) => boolean;
};

type Unit = FireSafetyClientFacts['equipment'][number];
type Installation = FireSafetyClientFacts['installations'][number];
type StoredDocument = FireSafetyClientFacts['documents'][number];

const datesOf = (dates: readonly (string | null)[]) => {
  const unique = [...new Set(dates.filter((date): date is string => date !== null))].sort();
  return unique.length > 0 ? unique.map(printedDate).join(', ') : '—';
};

function extinguisherRows(units: readonly Unit[]): MeansRow[] {
  return extinguisherGroups(units).map((group) => ({
    what: `Stingător ${group.label} – ${runOn(fireExtinguishingAgentLabels[group.agent])}, ${group.capacityLabel}`,
    quantity: `${group.units.length}\u00a0buc.`,
    next: datesOf(group.units.map((unit) => unit.nextServiceOn)),
  }));
}

function otherEquipmentRows(units: readonly Unit[]): MeansRow[] {
  return otherEquipmentGroups(units).map((group) => ({
    what: group.label,
    quantity: `${group.units.length}\u00a0buc.`,
    next: datesOf(group.units.map((unit) => unit.nextServiceOn)),
  }));
}

function installationRows(installations: readonly Installation[]): MeansRow[] {
  return fireInstallationKinds.flatMap((kind) => {
    const found = installations.filter((installation) => installation.kind === kind);
    if (found.length === 0) return [];
    const descriptions = found.flatMap((installation) =>
      installation.description?.trim() ? [installation.description.trim()] : []
    );
    const what =
      descriptions.length === 1
        ? installationText(kind, descriptions[0]!)
        : [
            ...(kind === 'other' || descriptions.some((each) => descriptionNamesKind(kind, each))
              ? []
              : [fireInstallationKindLabels[kind]]),
            ...descriptions,
          ].join(' – ');
    return [
      {
        what,
        quantity: countOf(found.length, 'instalație', 'instalații'),
        next: datesOf(found.map((installation) => installation.nextCheckOn)),
      },
    ];
  });
}

function revisionState(
  label: string,
  revision: { revision: number; issueDate: string | null } | null
) {
  if (!revision) return null;
  const date = revision.issueDate ? ` din ${printedDate(revision.issueDate)}` : '';
  return `${label}, rev.\u00a0${revision.revision}${date}`;
}

// Read by the client's management: the app's own words for a draft do not belong in it.
const documentState = (document: StoredDocument | undefined) =>
  document
    ? [
        revisionState('emis', document.issued),
        revisionState(
          document.issued ? 'în curs de actualizare' : 'în curs de întocmire',
          document.draft
        ),
      ]
        .filter(Boolean)
        .join('; ')
    : 'neîntocmit';

const decisionOrder = Object.entries(fireDecisionTypeKeys) as [FireDecision, string][];

type Days = readonly [first: string, last: string];

const within = (day: string, [first, last]: Days) => day >= first && day <= last;

function decisionsIssued(stored: ReadonlyMap<string, StoredDocument>, days: Days) {
  return decisionOrder.flatMap(([, typeKey]) => {
    const document = stored.get(typeKey);
    if (!document) return [];
    return document.issuedRevisions
      .filter((revision) => within(revision.issueDate ?? revision.issuedOn, days))
      .sort((a, b) => a.revision - b.revision)
      .map((revision) => ({
        text: [
          document.title,
          [
            document.decisionNumber !== null && `nr.\u00a0${document.decisionNumber}\u00a0SU`,
            revision.issueDate && `din ${printedDate(revision.issueDate)}`,
          ]
            .filter(Boolean)
            .join(' '),
          revision.revision > 1 && `revizia ${revision.revision}`,
        ]
          .filter(Boolean)
          .join(', '),
      }));
  });
}

const phaseNouns: Record<TrainingPhase, readonly [one: string, many: string]> = {
  introductory_general: ['instructaj introductiv general', 'instructaje introductive generale'],
  workplace: ['instructaj specific locului de muncă', 'instructaje specifice locului de muncă'],
  periodic: ['instructaj periodic', 'instructaje periodice'],
  supplementary: ['instructaj suplimentar', 'instructaje suplimentare'],
};

const employeesCounted = (count: number) => countOf(count, 'angajat', 'angajați');

// Empty without a training held in the time covered: a provider who keeps the trainings on
// paper must not get a report that understates them, so the row stays a gap.
function trainingRecords(
  records: FirePeriodRecords,
  days: Days,
  covered: string
): { text: string }[] {
  const held = records.trainings.filter(
    (training) => training.employeeIds.length > 0 && within(training.heldOn, days)
  );
  if (held.length === 0) return [];

  const phases = trainingPhases.flatMap((phase: TrainingPhase) => {
    const ofPhase = held.filter((training) => training.phase === phase);
    if (ofPhase.length === 0) return [];
    const [one, many] = phaseNouns[phase];
    const participants = new Set(ofPhase.flatMap((training) => training.employeeIds)).size;
    const months = [...new Set(ofPhase.map((training) => Number(training.heldOn.slice(5, 7))))]
      .sort((a, b) => a - b)
      .map((month) => monthNames[month - 1]!);
    return [
      [
        countOf(ofPhase.length, one, many),
        phase === 'periodic' && `în ${months.length === 1 ? 'luna' : 'lunile'} ${listed(months)}`,
        `la care ${participants === 1 ? 'a participat' : 'au participat'} ${employeesCounted(participants)}`,
      ]
        .filter(Boolean)
        .join(', '),
    ];
  });
  const done = held.length === 1 ? 's-a efectuat' : 's-au efectuat';
  const trainingsText = `Potrivit evidenței instruirilor, în ${covered} ${done}: ${phases.join('; ')}.`;

  // Only the passes: a failed test is never recorded, so the takers are not a fact the records hold.
  const passedBy = knowledgeTestsByDomain.su.flatMap((test: KnowledgeTest) => {
    const passed = new Set(
      records.passes
        .filter((pass) => pass.test === test && within(pass.takenOn, days))
        .map((pass) => pass.employeeId)
    ).size;
    return passed > 0 ? [{ test, passed }] : [];
  });
  const testsText = passedBy
    .map(({ test, passed }, index) =>
      index === 0
        ? `${runOn(knowledgeTestLabels[test])} a fost promovat de ${employeesCounted(passed)}`
        : `${runOn(knowledgeTestLabels[test])} de ${employeesCounted(passed)}`
    )
    .join(', iar ');
  return [
    { text: trainingsText },
    ...(passedBy.length > 0
      ? [{ text: `În aceeași perioadă, potrivit rezultatelor consemnate, ${testsText}.` }]
      : []),
  ];
}

const halfNumerals = { 1: 'I', 2: 'II' } as const;

export function buildAnnualReport({
  facts,
  period,
  people,
  representativeRole,
  staffCategories,
  periodicLabel,
  hasGasExtinguishers,
  inSet,
}: AnnualReportInput): AnnualReportContext {
  const card = facts.fireSafety.card!;
  const stored = new Map(
    facts.fireSafety.documents
      .filter((document) => !isDatedDocumentType(document.typeKey))
      .map((document) => [document.typeKey, document])
  );
  const issueDateOf = (document: StoredDocument) =>
    (document.issued ?? document.draft)?.issueDate ?? null;

  const decisions = decisionOrder.flatMap(([, typeKey]) => {
    const document = stored.get(typeKey);
    if (!document) return [];
    const date = issueDateOf(document);
    return [
      {
        title: document.title,
        reference: [
          document.decisionNumber !== null && `nr.\u00a0${document.decisionNumber}\u00a0SU`,
          date && `din ${printedDate(date)}`,
        ]
          .filter(Boolean)
          .join(' '),
      },
    ];
  });

  const year = periodYear(period);
  const half = halfNumerals[periodHalf(period)];
  const annual = facts.currentEmployeeCount >= 10 && periodHalf(period) === 2;
  const days: Days = annual ? [`${year}-01-01`, `${year}-12-31`] : periodDays(period);
  const covered = annual ? `anul ${year}` : `semestrul ${half} al anului ${year}`;
  const following = nextPeriod(period);
  const next = annual
    ? `anul ${year + 1}`
    : `semestrul ${halfNumerals[periodHalf(following)]} al anului ${periodYear(following)}`;

  const issuedInYear = decisionsIssued(stored, days);
  const periodRecords = facts.fireSafety.periodRecords[period];
  if (!periodRecords) throw new Error(`The fire-safety records of ${period} were not loaded.`);
  const records = trainingRecords(periodRecords, days, covered);

  const workplaces = facts.workplaces.map((workplace) => {
    const units = facts.fireSafety.equipment.filter((unit) => unit.workplaceId === workplace.id);
    const installations = facts.fireSafety.installations.filter(
      (installation) => installation.workplaceId === workplace.id
    );
    const address = printedAddress(workplace);
    return {
      name: workplace.name.trim(),
      place: address ? `${workplace.name.trim()}, ${address}` : workplace.name.trim(),
      rows: [
        ...extinguisherRows(units),
        ...otherEquipmentRows(units),
        ...installationRows(installations),
      ],
    };
  });

  const controls = inSet('fire_decision_control')
    ? [
        {
          who: 'Coordonatorul privind apărarea împotriva incendiilor și cadrul tehnic',
          interval: 'trimestrial: martie, iunie, septembrie, decembrie',
          scope: 'pe tot perimetrul',
        },
        ...(card.hasThirdParties
          ? [
              {
                who: 'Coordonatorul privind apărarea împotriva incendiilor și cadrul tehnic',
                interval: 'trimestrial: martie, iunie, septembrie, decembrie',
                scope: 'la persoanele juridice care desfășoară activități în spațiile operatorului',
              },
            ]
          : []),
        {
          who: 'Coordonatorul privind apărarea împotriva incendiilor, cu cadrul tehnic, după caz',
          interval: 'lunar',
          scope: 'fiecare stingător de incendiu',
        },
        ...(hasGasExtinguishers
          ? [
              {
                who: 'Coordonatorul privind apărarea împotriva incendiilor, cu cadrul tehnic, după caz',
                interval: 'la cel mult 6 luni: iunie, decembrie',
                scope: 'stingătoarele cu CO₂ sau agent curat, prin cântărire',
              },
            ]
          : []),
        {
          who: 'Șefii locurilor de muncă',
          interval: 'zilnic sau pe schimb',
          scope: 'locul de muncă condus',
        },
        {
          who: 'Personalul de execuție',
          interval: 'zilnic',
          scope: 'zona de lucru, la terminarea programului',
        },
        {
          who: `${definiteRole(representativeRole) ?? 'Conducerea'}, cu coordonatorul privind apărarea împotriva incendiilor și cadrul tehnic`,
          interval: 'anual: ianuarie',
          scope: 'pe tot perimetrul',
        },
      ]
    : [];

  const listedTypes = fireSafetyDocumentTypeKeys.filter(
    (typeKey) =>
      !typeKey.startsWith('fire_cover_') &&
      !isDatedDocumentType(typeKey) &&
      (stored.has(typeKey) || documentApplies(facts, typeKey))
  );
  const documents = listedTypes.map((typeKey) => {
    const document = stored.get(typeKey);
    return {
      title: document?.title ?? fireSafetyDocumentTitles[typeKey],
      state: documentState(document),
    };
  });
  const missingCount = listedTypes.filter((typeKey) => !stored.has(typeKey)).length;
  const allIssued =
    missingCount === 0 &&
    listedTypes.every((typeKey) => {
      const document = stored.get(typeKey)!;
      return document.issued !== null && document.draft === null;
    });
  const documentsSummary =
    missingCount > 0
      ? `Documente neîntocmite încă: ${missingCount}.`
      : allIssued
        ? 'Toate documentele cerute operatorului sunt emise.'
        : 'Documentele cerute operatorului sunt întocmite; starea fiecăruia este cea din tabel.';

  return {
    year,
    periodTitle: `semestrul ${half} ${year}${annual ? ' (raport anual)' : ''}`,
    annual,
    covered,
    next,
    decisions,
    yearDecisions: issuedInYear,
    hasYearDecisions: issuedInYear.length > 0,
    noYearDecisions: issuedInYear.length === 0,
    coordinator: `${people.coordinator.name}, ${people.coordinator.jobTitle}`,
    interventionLeader: `${people.interventionLeader.name}, ${people.interventionLeader.jobTitle}`,
    workplaceManagers: listed(people.managerNames),
    staff: staffCategories.map(({ label, posts, positions }) => ({
      label,
      posts: posts.join(', '),
      headcount: countOf(
        positions.reduce((total, position) => total + position.currentEmployeeCount, 0),
        'angajat',
        'angajați'
      ),
    })),
    headcount: countOf(facts.currentEmployeeCount, 'angajat', 'angajați'),
    workplaces,
    periodicLabel,
    training: staffCategories.map(({ label, posts, intervalMonths }) => ({
      label,
      posts: posts.join(', '),
      interval: `la ${countOf(intervalMonths, 'lună', 'luni')}`,
      months: trainingMonths(card.trainingFirstMonth!, intervalMonths)
        .map((month) => monthNames[month - 1]!)
        .join(', '),
    })),
    trainingRecords: records,
    noTrainingRecords: records.length === 0,
    controls,
    hasControls: controls.length > 0,
    noControls: controls.length === 0,
    documents,
    missingCount,
    allGenerated: missingCount === 0,
    documentsSummary,
  };
}
