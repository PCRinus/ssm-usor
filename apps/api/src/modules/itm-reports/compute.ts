import {
  art15PointsByActivity,
  art15PointsByDocumentType,
  countOf,
  type CountyCode,
  countyCodeSchema,
  countyItmReportFormat,
  defaultItmReportFormat,
  formatArt15Points,
  formatCount,
  isDerivedItmReportColumn,
  isValidItmReportValue,
  type ItmReport,
  type ItmReportCells,
  type ItmReportColumnKey,
  itmReportColumnKeys,
  itmReportDeadline,
  type ItmReportDocument,
  type ItmReportFormat,
  itmReportFormatRules,
  type ItmReportHeader,
  itmReportHeaderSchema,
  type ItmReportOverrides,
  type ItmReportRow,
  type ItmReportSemester,
  type ItmReportTotals,
  type ItmReportValues,
  missingItmReportHeaderFields,
  offeredItmReportFormats,
  personNameKey,
  printedDate,
  romanianCalendarDay,
  samePerson,
  semesterDays,
  semesterInstants,
  withLegalFormLast,
} from '@ssm-usor/contracts';
import { fiamCodeLists, fiamOptionKey } from '@ssm-usor/contracts/fiam-codes';
import { readWorkAccidentFiamAnswers } from '@ssm-usor/contracts/work-accident-fiam';

import type { Database } from '../../database.types';
import { collator } from '../../lib/romanian';
import { endDateOf } from '../service-contracts/facts';

type Enums = Database['public']['Enums'];

export type ReportOrganization = {
  name: string;
  legalName: string | null;
  countyCode: string | null;
  locality: string | null;
  addressLine: string | null;
  postalCode: string | null;
  phone: string | null;
  email: string | null;
  cui: string | null;
  tradeRegisterNumber: string | null;
  tradeRegisterDate: string | null;
  authorizationCertificateNumber: string | null;
  authorizationCertificateDate: string | null;
  legalRepresentativeName: string | null;
  legalRepresentativeRole: string | null;
  headOfServiceName: string | null;
};

export type ReportClient = {
  id: string;
  legalName: string;
  caenCode: string | null;
  archivedAt: string | null;
  contract: { startDate: string; durationMonths: number; renewsAutomatically: boolean } | null;
  // The Romanian day of its earliest occupational safety work on or before the semester's last
  // day; null for none. Read only for a client without a contract.
  firstWorkOn: string | null;
};

export type ReportEmployee = {
  id: string;
  clientId: string;
  hiredAt: string;
  terminatedAt: string | null;
  archivedAt: string | null;
};

export type ReportTraining = {
  clientId: string;
  heldOn: string;
  durationMinutes: number | null;
  trainerName: string | null;
  // Who signed the trainer's slot of its records; voided signatures aside.
  trainerAccountIds: string[];
  attendeeIds: string[];
};

export type ReportTestResult = { clientId: string; employeeId: string; takenOn: string };

export type ReportIssue = {
  clientId: string;
  typeKey: string;
  issuedAt: string;
  issuedBy: string | null;
  workAccidentCaseId: string | null;
};

export type ReportAccidentCase = {
  id: string;
  clientId: string;
  occurredAt: string;
  kind: Enums['work_accident_kind'];
  ending: Enums['work_accident_ending'];
  victims: {
    consequence: Enums['work_accident_consequence'];
    registeringEmployerName: string | null;
    fiamAnswers: unknown;
  }[];
};

export type ReportMember = { userId: string; fullName: string };

export type ItmReportSources = {
  semester: ItmReportSemester;
  organization: ReportOrganization;
  members: ReportMember[];
  clients: ReportClient[];
  employees: ReportEmployee[];
  trainings: ReportTraining[];
  testResults: ReportTestResult[];
  issues: ReportIssue[];
  dutiesAcknowledgedAt: { clientId: string; signedAt: string }[];
  accidentStepsDone: { clientId: string; completedAt: string }[];
  accidentCases: ReportAccidentCase[];
};

export type StoredItmReport = {
  format: ItmReportFormat | null;
  reportNumber: string | null;
  reportDate: string | null;
  overrides: ItmReportOverrides;
  sentOn: string | null;
  registrationNumber: string | null;
  frozenAt: string | null;
};

export const emptyOverrides = (): ItmReportOverrides => ({ cells: {}, rows: {} });

class Semester {
  readonly firstDay: string;
  readonly lastDay: string;
  readonly from: number;
  readonly to: number;

  constructor(readonly semester: ItmReportSemester) {
    ({ firstDay: this.firstDay, lastDay: this.lastDay } = semesterDays(semester));
    const { from, to } = semesterInstants(semester);
    this.from = Date.parse(from);
    this.to = Date.parse(to);
  }

  hasDay(day: string) {
    return day >= this.firstDay && day <= this.lastDay;
  }

  hasMoment(moment: string) {
    const at = Date.parse(moment);
    return at >= this.from && at < this.to;
  }
}

type Inclusion = { listed: boolean; included: boolean; source: string };

/** ADR 051 "Which clients": by the contract, else by the first recorded work, until archived. */
export function clientInclusion(client: ReportClient, semester: ItmReportSemester): Inclusion {
  const { firstDay, lastDay } = semesterDays(semester);
  const archivedOn = client.archivedAt ? romanianCalendarDay(client.archivedAt) : null;
  const archived = archivedOn ? `, arhivat la ${printedDate(archivedOn)}` : '';
  if (archivedOn && archivedOn < firstDay) {
    return { listed: false, included: false, source: `arhivat la ${printedDate(archivedOn)}` };
  }
  const { contract } = client;
  if (contract) {
    const endsOn = contract.renewsAutomatically
      ? null
      : endDateOf(contract.startDate, contract.durationMonths);
    const term = endsOn
      ? `contract ${printedDate(contract.startDate)} – ${printedDate(endsOn)}`
      : `contract din ${printedDate(contract.startDate)}`;
    const included =
      contract.startDate <= lastDay &&
      (endsOn === null || endsOn >= firstDay) &&
      (archivedOn === null || archivedOn >= contract.startDate);
    return { listed: true, included, source: term + archived };
  }
  if (client.firstWorkOn === null || client.firstWorkOn > lastDay) {
    return {
      listed: true,
      included: false,
      source: 'fără contract, nicio activitate înregistrată',
    };
  }
  return {
    listed: true,
    included: archivedOn === null || archivedOn >= client.firstWorkOn,
    source: `fără contract, activitate din ${printedDate(client.firstWorkOn)}${archived}`,
  };
}

type EventPlace =
  | 'minorAccidents'
  | 'workAccidents'
  | 'commuteAccidents'
  | 'dangerousIncidents'
  | 'noVictim'
  | 'unknownConsequence'
  | 'missingPerson';

const seriousConsequences: ReadonlySet<Enums['work_accident_consequence']> = new Set([
  'temporary_incapacity',
  'obvious_invalidity',
  'confirmed_invalidity',
  'death',
]);

/** Where a case counts, or null for nowhere; cases count, not victims (ADR 051, cols. 6–12). */
export function eventPlace(accident: ReportAccidentCase): EventPlace | null {
  if (accident.ending !== 'none' && accident.ending !== 'registered') return null;
  if (accident.kind === 'dangerous_incident') return 'dangerousIncidents';
  const own = accident.victims.filter((victim) => !victim.registeringEmployerName);
  // Every victim registered by another employer: that employer's event.
  if (accident.victims.length > 0 && own.length === 0) return null;
  if (accident.kind === 'missing_person') return 'missingPerson';
  if (own.length === 0) return 'noVictim';
  if (accident.kind === 'commute' || accident.kind === 'road') return 'commuteAccidents';
  if (own.some((victim) => seriousConsequences.has(victim.consequence))) return 'workAccidents';
  if (own.some((victim) => victim.consequence === 'minor')) return 'minorAccidents';
  return 'unknownConsequence';
}

// The FIAM's boxes 23a–23d: a code repeats across them, so the code carries its box.
const causeLists = {
  workerCauses: '23a',
  equipmentCauses: '23b',
  taskCauses: '23c',
  environmentCauses: '23d',
} as const;

function fiamCauses(accident: ReportAccidentCase, as: 'text' | 'code') {
  const chosen = accident.victims
    .filter((victim) => !victim.registeringEmployerName)
    .map((victim) => readWorkAccidentFiamAnswers(victim.fiamAnswers));
  return (Object.entries(causeLists) as [keyof typeof causeLists, string][]).flatMap(
    ([list, box]) =>
      fiamCodeLists[list]
        .filter((option) =>
          chosen.some((answers) => answers[list]?.includes(fiamOptionKey(option)))
        )
        .map((option) => (as === 'code' ? `${box}.${option.code}` : option.label))
  );
}

const noteOf: Partial<Record<EventPlace, [string, string]>> = {
  noVictim: ['eveniment fără victimă înregistrată', 'evenimente fără victimă înregistrată'],
  unknownConsequence: [
    'accident cu urmări încă necunoscute',
    'accidente cu urmări încă necunoscute',
  ],
  missingPerson: ['persoană dispărută', 'persoane dispărute'],
};

const eventSource = (count: number) =>
  count === 0 ? 'niciun eveniment în semestru' : `${countOf(count, 'dosar', 'dosare')} în semestru`;

type Computed = {
  [Key in ItmReportColumnKey]: { value: ItmReportValues[Key]; source: string | null };
};

const monthOfLastDay = { 1: '30 iunie', 2: '31 decembrie' } as const;

const toHours = (minutes: number) => Math.round(minutes / 6) / 10;

function computeClient(
  client: ReportClient,
  sources: ItmReportSources,
  semester: Semester,
  format: ItmReportFormat
): Computed {
  const { lastDay } = semester;
  const archived = new Set(
    sources.employees.filter((employee) => employee.archivedAt).map((employee) => employee.id)
  );
  const employees = sources.employees.filter(
    (employee) =>
      employee.clientId === client.id &&
      !employee.archivedAt &&
      employee.hiredAt <= lastDay &&
      (employee.terminatedAt === null || employee.terminatedAt > lastDay)
  ).length;

  const trainings = sources.trainings.filter(
    (training) => training.clientId === client.id && semester.hasDay(training.heldOn)
  );
  const tests = sources.testResults.filter(
    (result) => result.clientId === client.id && semester.hasDay(result.takenOn)
  );
  const participants = new Set(
    [
      ...trainings.flatMap((training) => training.attendeeIds),
      ...tests.map((result) => result.employeeId),
    ].filter((id) => !archived.has(id))
  ).size;

  const issues = sources.issues.filter(
    (issue) =>
      issue.clientId === client.id &&
      semester.hasMoment(issue.issuedAt) &&
      (issue.workAccidentCaseId !== null || (art15PointsByDocumentType[issue.typeKey] ?? []).length)
  );
  const acknowledgements = sources.dutiesAcknowledgedAt.filter(
    (row) => row.clientId === client.id && semester.hasMoment(row.signedAt)
  );
  const stepsDone = sources.accidentStepsDone.filter(
    (row) => row.clientId === client.id && semester.hasMoment(row.completedAt)
  );
  const points = [
    ...issues.flatMap((issue) =>
      issue.workAccidentCaseId === null
        ? (art15PointsByDocumentType[issue.typeKey] ?? [])
        : [
            ...art15PointsByActivity.accidentCaseActivity,
            ...(issue.typeKey === 'work_accident_fiam' ? art15PointsByActivity.fiamIssued : []),
          ]
    ),
    ...(trainings.length ? art15PointsByActivity.trainingHeld : []),
    ...(tests.length ? art15PointsByActivity.testTaken : []),
    ...(acknowledgements.length ? art15PointsByActivity.dutiesAcknowledged : []),
    ...(stepsDone.length ? art15PointsByActivity.accidentCaseActivity : []),
  ];
  const seen = [
    issues.length && countOf(issues.length, 'document emis', 'documente emise'),
    trainings.length && countOf(trainings.length, 'instruire', 'instruiri'),
    tests.length && countOf(tests.length, 'test', 'teste'),
    acknowledgements.length &&
      countOf(acknowledgements.length, 'fișă de atribuții semnată', 'fișe de atribuții semnate'),
    stepsDone.length &&
      countOf(stepsDone.length, 'etapă de accident încheiată', 'etape de accident încheiate'),
  ].filter(Boolean);

  const cases = sources.accidentCases.filter(
    (accident) => accident.clientId === client.id && semester.hasMoment(accident.occurredAt)
  );
  const placed = cases.flatMap((accident) => {
    const place = eventPlace(accident);
    return place ? [{ accident, place }] : [];
  });
  const counted = (place: EventPlace) => placed.filter((item) => item.place === place).length;
  const causes = [
    ...new Set(
      placed
        .filter(({ place }) =>
          ['minorAccidents', 'workAccidents', 'commuteAccidents'].includes(place)
        )
        .flatMap(({ accident }) => fiamCauses(accident, itmReportFormatRules[format].cause))
    ),
  ];
  const victimCases = placed.filter(({ place }) =>
    ['minorAccidents', 'workAccidents', 'commuteAccidents'].includes(place)
  ).length;
  const notes = (Object.entries(noteOf) as [EventPlace, [string, string]][]).flatMap(
    ([place, [one, many]]) => {
      const count = counted(place);
      return count ? [countOf(count, one, many)] : [];
    }
  );

  const people = workers(client.id, trainings, issues, sources.members);
  const minutes = trainings.reduce((sum, training) => sum + (training.durationMinutes ?? 0), 0);
  const withoutDuration = trainings.filter((training) => training.durationMinutes === null).length;
  const hours = toHours(minutes);

  const events = (place: EventPlace) => {
    const count = counted(place);
    return { value: count, source: eventSource(count) };
  };
  return {
    activities: {
      value: formatArt15Points(points, format) || null,
      source: seen.length ? seen.join(', ') : 'nicio activitate înregistrată în semestru',
    },
    beneficiary: { value: withLegalFormLast(client.legalName), source: 'denumirea clientului' },
    caen: {
      value: client.caenCode,
      source: client.caenCode ? 'codul CAEN al clientului' : 'clientul nu are cod CAEN',
    },
    employees: {
      value: employees,
      source: `lucrători la ${monthOfLastDay[semester.semester.half]}`,
    },
    participants: {
      value: participants,
      source: 'lucrători instruiți sau testați SSM în semestru',
    },
    // Recomputed from the shown cols. 8–12 once overrides apply.
    eventsYes: { value: 0, source: 'suma coloanelor 8–12' },
    eventsNo: {
      value: 0,
      source:
        itmReportFormatRules[format].eventsAnswer === 'mark' ? 'X când coloana 6 e 0' : 'mereu 0',
    },
    minorAccidents: events('minorAccidents'),
    workAccidents: events('workAccidents'),
    commuteAccidents: events('commuteAccidents'),
    dangerousIncidents: events('dangerousIncidents'),
    occupationalDiseases: { value: null, source: null },
    cause: {
      value: causes.length ? causes.join('; ') : null,
      source: causes.length
        ? 'cauzele alese în FIAM'
        : victimCases
          ? 'nicio cauză aleasă în FIAM'
          : 'niciun accident al clientului în semestru',
    },
    people: {
      value: people.length ? people.join(', ') : null,
      source: people.length
        ? 'membrii care au instruit sau au emis documente'
        : 'niciun membru nu a instruit sau emis documente',
    },
    hours: {
      value: hours,
      source: trainings.length
        ? `${countOf(trainings.length, 'instruire', 'instruiri')}, ${formatCount(hours)} h` +
          (withoutDuration
            ? `; ${countOf(withoutDuration, 'instruire', 'instruiri')} fără durată, la 0 h`
            : '')
        : 'nicio instruire SSM în semestru',
    },
    controls: { value: null, source: null },
    remarks: notes.length
      ? { value: notes.join('; '), source: 'din dosarele de accident' }
      : { value: null, source: null },
  };
}

function workers(
  clientId: string,
  trainings: ReportTraining[],
  issues: ReportIssue[],
  members: ReportMember[]
) {
  const byAccount = new Map(members.map((member) => [member.userId, member]));
  const found = new Map<string, ReportMember>();
  const add = (member: ReportMember | undefined) => {
    if (member) found.set(member.userId, member);
  };
  for (const training of trainings) {
    if (training.clientId !== clientId) continue;
    training.trainerAccountIds.forEach((id) => add(byAccount.get(id)));
    const { trainerName } = training;
    if (trainerName) add(members.find((member) => samePerson(member.fullName, trainerName)));
  }
  for (const issue of issues) {
    // Null, or a platform admin's account while impersonating: no member issued it.
    if (issue.issuedBy) add(byAccount.get(issue.issuedBy));
  }
  return [...found.values()].map((member) => member.fullName).sort(collator.compare);
}

function cellsOf(
  computed: Computed,
  overridden: Partial<Record<ItmReportColumnKey, unknown>>,
  format: ItmReportFormat
) {
  const cell = (column: ItmReportColumnKey) => {
    const stored = overridden[column];
    // One typed while another format was chosen stays stored for when that format is chosen again.
    const own =
      column in overridden &&
      !isDerivedItmReportColumn(format, column) &&
      isValidItmReportValue(column, stored);
    return {
      value: own ? stored : computed[column].value,
      computed: computed[column].value,
      source: computed[column].source,
      overridden: own,
    };
  };
  const cells = Object.fromEntries(
    itmReportColumnKeys.map((key) => [key, cell(key)])
  ) as ItmReportCells;
  const sum = (
    [
      'minorAccidents',
      'workAccidents',
      'commuteAccidents',
      'dangerousIncidents',
      'occupationalDiseases',
    ] as const
  ).reduce((total, key) => total + (cells[key].value ?? 0), 0);
  cells.eventsYes = {
    ...cells.eventsYes,
    computed: sum,
    value: cells.eventsYes.overridden ? cells.eventsYes.value : sum,
  };
  return cells;
}

/** Sums over the included rows, hours in tenths so that they add up as a spreadsheet's SUM. */
export function itmReportTotals(rows: ItmReportRow[], format: ItmReportFormat): ItmReportTotals {
  const included = rows.filter((row) => row.included);
  const sum = (
    key:
      | 'eventsYes'
      | 'eventsNo'
      | 'minorAccidents'
      | 'workAccidents'
      | 'commuteAccidents'
      | 'dangerousIncidents'
      | 'occupationalDiseases'
  ) => included.reduce((total, row) => total + (row.cells[key].value ?? 0), 0);
  const counts = itmReportFormatRules[format].eventsAnswer === 'count';
  const people = new Set(
    included.flatMap((row) =>
      (row.cells.people.value ?? '').split(',').map(personNameKey).filter(Boolean)
    )
  );
  return {
    eventsYes: counts ? sum('eventsYes') : null,
    eventsNo: counts ? sum('eventsNo') : null,
    minorAccidents: sum('minorAccidents'),
    workAccidents: sum('workAccidents'),
    commuteAccidents: sum('commuteAccidents'),
    dangerousIncidents: sum('dangerousIncidents'),
    occupationalDiseases: sum('occupationalDiseases'),
    people: people.size,
    hours:
      included.reduce((total, row) => total + Math.round((row.cells.hours.value ?? 0) * 10), 0) /
      10,
  };
}

const countyOf = (code: string | null): CountyCode | null =>
  countyCodeSchema.safeParse(code).data ?? null;

export function itmReportHeader(organization: ReportOrganization) {
  const header: ItmReportHeader = {
    organizationName: organization.legalName ?? organization.name,
    countyCode: countyOf(organization.countyCode),
    locality: organization.locality,
    addressLine: organization.addressLine,
    postalCode: organization.postalCode,
    phone: organization.phone,
    email: organization.email,
    cui: organization.cui,
    tradeRegisterNumber: organization.tradeRegisterNumber,
    tradeRegisterDate: organization.tradeRegisterDate,
    authorizationCertificateNumber: organization.authorizationCertificateNumber,
    authorizationCertificateDate: organization.authorizationCertificateDate,
    legalRepresentativeName: organization.legalRepresentativeName,
    legalRepresentativeRole: organization.legalRepresentativeRole,
    headOfServiceName: organization.headOfServiceName,
  };
  return { ...header, missing: missingItmReportHeaderFields(header) };
}

export function computeItmReport(
  sources: ItmReportSources,
  stored: StoredItmReport | null
): ItmReport {
  const semester = new Semester(sources.semester);
  const countyCode = countyOf(sources.organization.countyCode);
  const defaultFormat = defaultItmReportFormat(countyCode);
  const format = stored?.format ?? defaultFormat;
  const overrides = stored?.overrides ?? emptyOverrides();

  const rows = sources.clients
    .flatMap((client) => {
      const inclusion = clientInclusion(client, sources.semester);
      if (!inclusion.listed) return [];
      const byHand = overrides.rows[client.id];
      const row: ItmReportRow = {
        clientId: client.id,
        included: byHand ?? inclusion.included,
        includedComputed: inclusion.included,
        inclusionSource: inclusion.source,
        cells: cellsOf(
          computeClient(client, sources, semester, format),
          overrides.cells[client.id] ?? {},
          format
        ),
      };
      return [row];
    })
    .sort(
      (a, b) =>
        collator.compare(a.cells.beneficiary.computed ?? '', b.cells.beneficiary.computed ?? '') ||
        a.clientId.localeCompare(b.clientId)
    );

  return {
    semester: sources.semester,
    format,
    defaultFormat,
    countyFormat: countyItmReportFormat(countyCode),
    offeredFormats: offeredItmReportFormats(countyCode),
    deadline: itmReportDeadline(sources.semester),
    state: stored?.sentOn ? 'sent' : 'draft',
    sentOn: stored?.sentOn ?? null,
    registrationNumber: stored?.registrationNumber ?? null,
    frozenAt: stored?.frozenAt ?? null,
    reportNumber: stored?.reportNumber ?? null,
    reportDate: stored?.reportDate ?? null,
    header: itmReportHeader(sources.organization),
    rows,
    totals: itmReportTotals(rows, format),
  };
}

export function toItmReportDocument(report: ItmReport): ItmReportDocument {
  const header = itmReportHeaderSchema.parse(report.header);
  return {
    semester: report.semester,
    format: report.format,
    reportNumber: report.reportNumber,
    reportDate: report.reportDate,
    header,
    rows: report.rows
      .filter((row) => row.included)
      .map((row) => ({
        clientId: row.clientId,
        values: Object.fromEntries(
          itmReportColumnKeys.map((key) => [key, row.cells[key].value])
        ) as ItmReportValues,
      })),
    totals: report.totals,
  };
}
