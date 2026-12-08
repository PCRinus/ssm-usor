import type {
  WorkAccidentConsequence,
  WorkAccidentKind,
  WorkAccidentRoute,
  WorkAccidentStatement,
  WorkerFacts,
} from '@ssm-usor/contracts';
import { countOf, printedDate } from '@ssm-usor/contracts/romanian';

export const workAccidentTypeKeys = {
  communication: 'accident_communication',
  commissionAppointment: 'accident_commission_appointment',
  sceneNote: 'accident_scene_note',
  sceneChanges: 'accident_scene_changes',
  statement: 'accident_statement',
  statementCopy: 'accident_statement_copy',
  investigationReport: 'accident_investigation_report',
  dossierIndex: 'accident_dossier_index',
  coverLetter: 'accident_cover_letter',
} as const;

export type WorkAccidentTypeKey = (typeof workAccidentTypeKeys)[keyof typeof workAccidentTypeKeys];

export type { WorkAccidentKind } from '@ssm-usor/contracts';
export type VictimConsequence = WorkAccidentConsequence;
export type MaritalStatus = NonNullable<WorkerFacts['maritalStatus']>;
export type IdentityDocumentType = NonNullable<WorkAccidentStatement['idDocumentType']>;

/** ISO date, `yyyy-mm-dd`. */
type Day = string;
/** `HH:MM`. */
type Hour = string;

export interface WorkAccidentEmployer {
  legalName: string;
  /** The seat, as one line. */
  address: string | null;
  phone: string | null;
  cui: string | null;
  registrationNumber: string | null;
  caen: string | null;
  representativeName: string | null;
  representativeRole: string | null;
  /** Art. 129 (4) of the Norme: the document that authorised its operation for SSM, where one exists. */
  ssmAuthorization: string | null;
}

export interface WorkAccidentVictim {
  lastName: string;
  firstName: string;
  /** The victim's own employer, the client's name for the client's workers. */
  employerName: string;
  /** Who registers the accident (art. 136): the client's name or the other employer's. */
  registeredBy: string;
  citizenship: string | null;
  birthDate: Day | null;
  maritalStatus: MaritalStatus | null;
  childrenInCare: number | null;
  minorChildren: number | null;
  otherDependants: number | null;
  domicile: string | null;
  /** The workplace the victim is employed at, as the report names it. */
  workplace: string | null;
  baseProfession: string | null;
  /** The occupation at the time of the accident. */
  occupation: string | null;
  corCode: string | null;
  firstEmployedOn: Day | null;
  occupationSince: Day | null;
  workplaceSince: Day | null;
  lastTrainingOn: Day | null;
  /** The authorisation an activity needs (art. 129 (5)), where it needs one. */
  authorization: string | null;
  consequence: VictimConsequence;
  /** The injuries as known, in words. */
  injury: string | null;
  hospital: string | null;
  diedAt: { date: Day; time: Hour | null } | null;
  invalidityDecision: { number: string | null; date: Day | null; grade: string | null } | null;
}

export interface CommissionMember {
  name: string;
  jobTitle: string | null;
  /** The employer or the external service the member comes from. */
  employer: string;
  chair: boolean;
}

export interface DeclarantFacts {
  lastName: string;
  firstName: string;
  fatherFirstName: string | null;
  motherFirstName: string | null;
  birthLocality: string | null;
  birthCounty: string | null;
  birthDate: Day | null;
  domicile: {
    county: string | null;
    locality: string | null;
    sector: string | null;
    street: string | null;
    number: string | null;
    block: string | null;
    entrance: string | null;
    floor: string | null;
    apartment: string | null;
  } | null;
  identityDocument: {
    type: IdentityDocumentType;
    series: string | null;
    number: string | null;
    issuedBy: string | null;
    issuedOn: Day | null;
  } | null;
  cnp: string | null;
  profession: string | null;
  employer: string | null;
  employedSince: Day | null;
  jobTitle: string | null;
}

/**
 * What the documents of an accident case print (ADR 050), independent of the database. Every
 * fact the case may not have yet is nullable: it prints as an empty box or ruled rows, to fill
 * in by hand, and never stops a document. Free texts may hold line breaks.
 */
export interface WorkAccidentDocumentContext {
  branding: boolean;
  /** The external service that drafts the documents. */
  organization: { legalName: string };
  /** The employer whose case it is. */
  client: WorkAccidentEmployer;
  route: WorkAccidentRoute;
  appointingEmployer?: WorkAccidentEmployer | null;
  event: {
    kind: WorkAccidentKind;
    date: Day;
    time: Hour;
    county: string | null;
    locality: string | null;
    place: { name: string | null; address: string | null; exactPlace: string | null };
    /** The firm the place belongs to, when it is not the client. */
    placeOwner: WorkAccidentEmployer | null;
    description: string | null;
  };
  victims: WorkAccidentVictim[];
  commission: {
    decisionNumber: string | null;
    decisionDate: Day | null;
    members: CommissionMember[];
  };
  communication?: {
    number: string | null;
    date: Day | null;
    communicatorName: string | null;
    communicatorRole: string | null;
  };
  sceneNote?: {
    date: Day | null;
    time: Hour | null;
    authorName: string | null;
    authorRole: string | null;
    victimPosition: string | null;
    protectiveEquipment: string | null;
    workEquipment: string | null;
    trainingSheets: string | null;
    findings: string | null;
    documentsAndSamples: string | null;
    otherClues: string | null;
    witnesses: string | null;
  };
  sceneChanges?: {
    date: Day | null;
    reasons: string | null;
    changes: { description: string; when: string | null; by: string | null }[];
    sketchesAndPhotos: string | null;
    objects: string | null;
  };
  statement?: {
    declarant: DeclarantFacts;
    takenOn: Day | null;
    /** The commission member, or inspector, the statement was given before. */
    takenBy: string | null;
    badge: string | null;
    pageCount: number | null;
    workplace: string | null;
    workplaceAddress: string | null;
    /** „și în care au fost implicați numiții”; the victims' names when null. */
    involved: string | null;
    text: string | null;
    /** The member who certifies the typed copy (art. 123 h)). */
    certifiedBy: string | null;
  };
  report?: {
    number: string | null;
    date: Day | null;
    firstInvestigators: string | null;
    from: Day | null;
    to: Day | null;
    where: string | null;
    extensionReasons: string | null;
    place: string | null;
    equipment: string | null;
    circumstances: string | null;
    howItHappened: string | null;
    consequences: string | null;
    cause: string | null;
    otherCauses: string | null;
    otherFindings: string | null;
    responsible: string | null;
    sanctionProposals: string | null;
    criminalProposals: string | null;
    workAccident: boolean | null;
    character: string | null;
    /** Chapter r); null uses the default wording for the outcome. */
    registration: string | null;
    measures: { measure: string; deadline: string | null; responsible: string | null }[];
    reportingDeadline: string | null;
    /** Chapter u); null uses the distribution in art. 132 (1) a) and b) where applicable. */
    copies: string | null;
  };
  dossier?: {
    documents: { title: string; annex: string | null; pages: number | null }[];
  };
  letter?: {
    number: string | null;
    date: Day | null;
    recipient: string;
    recipientAddress: string | null;
    attention: string | null;
    subject: string | null;
    items: { title: string; pages: number | null }[];
    purpose: string | null;
    preparedBy: string | null;
  };
}

const consequenceLabels: Record<VictimConsequence, string> = {
  unknown: 'încă necunoscute',
  minor: 'accident ușor',
  temporary_incapacity: 'incapacitate temporară de muncă',
  obvious_invalidity: 'invaliditate evidentă',
  confirmed_invalidity: 'invaliditate confirmată',
  death: 'deces',
};

const maritalStatusLabels: Record<MaritalStatus, string> = {
  married: 'căsătorit(ă)',
  single: 'necăsătorit(ă)',
  divorced: 'divorțat(ă)',
  widowed: 'văduv(ă)',
};

const communicationMaritalStatus: Record<MaritalStatus, string> = {
  married: 'C',
  divorced: 'D',
  single: 'N',
  widowed: 'N',
};

const identityDocumentLabels: Record<IdentityDocumentType, string> = {
  ci: 'CI',
  passport: 'pașaport',
  residence_permit: 'permis de ședere',
};

const text = (value: string | null | undefined) => value?.trim() ?? '';
const day = (value: Day | null | undefined) => (value ? printedDate(value) : '');
const count = (value: number | null | undefined) =>
  value === null || value === undefined ? '' : String(value);
const joined = (parts: (string | null | undefined)[], separator = ', ') =>
  parts.map(text).filter(Boolean).join(separator);

const personName = (person: { lastName: string; firstName: string }) =>
  `${text(person.lastName).toLocaleUpperCase('ro')} ${text(person.firstName)}`;

function monthsBetween(from: Day, to: Day) {
  const [fromYear, fromMonth, fromDay] = from.split('-').map(Number) as [number, number, number];
  const [toYear, toMonth, toDay] = to.split('-').map(Number) as [number, number, number];
  return (toYear - fromYear) * 12 + (toMonth - fromMonth) - (toDay < fromDay ? 1 : 0);
}

function age(birthDate: Day | null, on: Day) {
  if (!birthDate) return '';
  return countOf(Math.floor(monthsBetween(birthDate, on) / 12), 'an', 'ani');
}

function seniority(since: Day | null, on: Day) {
  if (!since) return '';
  const months = monthsBetween(since, on);
  if (months < 1) return 'sub o lună';
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return joined(
    [years ? countOf(years, 'an', 'ani') : null, rest ? countOf(rest, 'lună', 'luni') : null],
    ' și '
  );
}

const emptySlot = (number: number) => ({
  number,
  lastName: '',
  firstName: '',
  occupation: '',
  occupationSeniority: '',
  workplaceSeniority: '',
  age: '',
  maritalStatus: '',
  childrenInCare: '',
  otherDependants: '',
  hospital: '',
});

const victimSlot = (victim: WorkAccidentVictim, number: number, on: Day) => ({
  number,
  lastName: text(victim.lastName).toLocaleUpperCase('ro'),
  firstName: text(victim.firstName),
  occupation: text(victim.occupation),
  occupationSeniority: seniority(victim.occupationSince, on),
  workplaceSeniority: seniority(victim.workplaceSince, on),
  age: age(victim.birthDate, on),
  maritalStatus: victim.maritalStatus ? communicationMaritalStatus[victim.maritalStatus] : '',
  childrenInCare: count(victim.childrenInCare),
  otherDependants: count(victim.otherDependants),
  hospital: text(victim.hospital),
});

// Annex 13 prints three victims side by side; a fourth opens another block of three, so no
// victim is ever left off the communication.
function victimGroups(victims: WorkAccidentVictim[], on: Day) {
  const groups = [];
  for (let start = 0; start === 0 || start < victims.length; start += 3) {
    const [first, second, third] = [0, 1, 2].map((offset) => {
      const victim = victims[start + offset];
      return victim ? victimSlot(victim, start + offset + 1, on) : emptySlot(start + offset + 1);
    });
    groups.push({ first, second, third, firstGroup: start === 0 });
  }
  return groups;
}

function employerData(employer: WorkAccidentEmployer) {
  return {
    legalName: text(employer.legalName),
    address: text(employer.address),
    phone: text(employer.phone),
    cui: text(employer.cui),
    registrationNumber: text(employer.registrationNumber),
    caen: text(employer.caen),
    representative: joined([employer.representativeName, employer.representativeRole]),
    ssmAuthorization: text(employer.ssmAuthorization),
  };
}

function letterheadData(employer: WorkAccidentEmployer) {
  return {
    legalName: text(employer.legalName),
    identification: joined(
      [
        employer.address && `Sediul: ${text(employer.address)}`,
        employer.cui && `CUI ${text(employer.cui)}`,
        employer.registrationNumber && `Nr. Reg. Com. ${text(employer.registrationNumber)}`,
      ],
      ' · '
    ),
    representativeName: text(employer.representativeName),
    representativeRole: text(employer.representativeRole),
  };
}

function eventMarks(context: WorkAccidentDocumentContext) {
  const { victims } = context;
  const incident = context.event.kind === 'dangerous_incident';
  const collective = !incident && victims.length >= 3;
  const individual = !incident && !collective && victims.length > 0;
  const has = (consequence: VictimConsequence) =>
    individual && victims.some((victim) => victim.consequence === consequence) ? 'X' : '';
  const decision = victims.find((victim) => victim.invalidityDecision)?.invalidityDecision;
  return {
    collectiveMark: collective ? '☒' : '☐',
    individualMark: individual ? '☒' : '☐',
    victimCount: collective ? String(victims.length) : '',
    deaths: collective
      ? String(victims.filter((victim) => victim.consequence === 'death').length)
      : '',
    obviousInvalidity: has('obvious_invalidity'),
    invalidity: has('confirmed_invalidity'),
    death: has('death'),
    dangerousIncident: incident ? 'X' : '',
    invalidityDecision: decision ? joined([decision.number, day(decision.date)], ' / ') : '',
    invalidityGrade: text(decision?.grade),
  };
}

function consequences(victims: WorkAccidentVictim[]) {
  return victims
    .map((victim) => {
      const death = victim.diedAt
        ? `, ${victim.consequence === 'death' ? '' : 'decedat '}la data de ${day(victim.diedAt.date)}${victim.diedAt.time ? `, ora ${victim.diedAt.time}` : ''}`
        : '';
      const injury = text(victim.injury);
      return `${personName(victim)}: ${consequenceLabels[victim.consequence]}${injury ? ` – ${injury}` : ''}${death}`;
    })
    .join('\n');
}

function registration(victims: WorkAccidentVictim[]) {
  return victims
    .map((victim) => {
      const employer = text(victim.registeredBy);
      return `Accidentul suferit de ${personName(victim)} se înregistrează de ${employer}${employer.endsWith('.') ? '' : '.'}`;
    })
    .join('\n');
}

// Art. 132 (1) a) and b) set the distribution for temporary incapacity.
function copies(route: WorkAccidentRoute, victims: WorkAccidentVictim[]) {
  if (route !== 'commission' || victims.length === 0) return '';
  const registeringEmployers = new Set(victims.map((victim) => text(victim.registeredBy)));
  const employers = new Set([
    ...registeringEmployers,
    ...victims.map((victim) => text(victim.employerName)),
  ]);
  const total = employers.size + 2 + victims.length;
  return [
    `Procesul-verbal de cercetare s-a încheiat în ${countOf(total, 'exemplar', 'exemplare')}, repartizate astfel:`,
    ...[...employers].map(
      (employer) =>
        `– un exemplar pentru ${employer}, ${registeringEmployers.has(employer) ? 'angajatorul care înregistrează accidentul' : 'angajatorul victimei'};`
    ),
    '– un exemplar pentru inspectoratul teritorial de muncă care avizează dosarul;',
    '– un exemplar pentru asigurător;',
    `– ${victims.length === 1 ? 'un exemplar pentru victimă' : 'câte un exemplar pentru fiecare victimă'}.`,
  ].join('\n');
}

function pageRanges(documents: { pages: number | null }[]) {
  let next = 1;
  let known = true;
  return documents.map(({ pages }) => {
    if (pages === null || !known) {
      known = false;
      return '';
    }
    const range = pages === 1 ? String(next) : `${next}–${next + pages - 1}`;
    next += pages;
    return range;
  });
}

export function buildWorkAccidentDocumentData(context: WorkAccidentDocumentContext) {
  const { client, event, victims, commission } = context;
  const on = event.date;
  const victimNames = victims.map(personName).join(', ');
  const sceneEmployer = event.placeOwner ?? client;
  const employers = [...new Set(victims.map((victim) => text(victim.employerName)))];
  const appointingEmployer =
    context.appointingEmployer ?? (employers.length > 1 ? sceneEmployer : client);
  const knownEmployers = new Map(
    [client, sceneEmployer].map((employer) => [text(employer.legalName), employer])
  );
  const members = commission.members.map((member) => ({
    name: text(member.name),
    jobTitle: text(member.jobTitle),
    employer: text(member.employer),
    role: member.chair ? 'președinte' : 'membru',
  }));
  const statement = context.statement;
  const declarant = statement?.declarant;
  const identity = declarant?.identityDocument;
  const issuedBy = text(identity?.issuedBy);
  const issuedOn = identity?.issuedOn == null && issuedBy ? '__________' : day(identity?.issuedOn);
  const report = context.report;
  const outsideWork = report?.workAccident === false;
  const outsideWorkFinding =
    'Accidentul nu întrunește condițiile pentru a fi încadrat ca accident de muncă.';
  const documents = context.dossier?.documents ?? [];
  const ranges = pageRanges(documents);
  const letter = context.letter;
  const deaths = victims.filter((victim) => victim.diedAt);

  return {
    branding: context.branding,
    organization: { legalName: text(context.organization.legalName) },
    client: letterheadData(client),
    appointingEmployer: letterheadData(appointingEmployer),
    sceneEmployer: {
      legalName: text(sceneEmployer.legalName),
      address: text(sceneEmployer.address),
      phone: text(sceneEmployer.phone),
      caen: text(sceneEmployer.caen),
    },
    victimEmployers: (employers.length ? employers : ['']).map((name) => {
      const employer = knownEmployers.get(name);
      return { legalName: name, address: text(employer?.address), phone: text(employer?.phone) };
    }),
    event: {
      date: day(event.date),
      time: text(event.time),
      dateTime: `${day(event.date)}, ora ${text(event.time)}`,
      county: text(event.county),
      locality: text(event.locality),
      place: joined([event.place.exactPlace, event.place.name, event.place.address]),
      victimNames,
      description: text(event.description),
      consequences: consequences(victims),
      ...eventMarks(context),
    },
    communication: {
      number: text(context.communication?.number),
      date: day(context.communication?.date),
      communicator: joined([
        context.communication?.communicatorName,
        context.communication?.communicatorRole,
      ]),
    },
    victimGroups: victimGroups(victims, on),
    victims: victims.map((victim, index) => ({
      number: index + 1,
      name: personName(victim),
      occupation: text(victim.occupation),
      citizenship: text(victim.citizenship),
      age: age(victim.birthDate, on),
      maritalStatus: victim.maritalStatus ? maritalStatusLabels[victim.maritalStatus] : '',
      minorChildren: count(victim.minorChildren),
      lastTraining: day(victim.lastTrainingOn),
      domicile: text(victim.domicile),
      workplace: text(victim.workplace),
      baseProfession: text(victim.baseProfession),
      corCode: text(victim.corCode),
      workSeniority: seniority(victim.firstEmployedOn, on),
      occupationSeniority: seniority(victim.occupationSince, on),
      workplaceSeniority: seniority(victim.workplaceSince, on),
      authorization: text(victim.authorization),
    })),
    commission: {
      decisionNumber: text(commission.decisionNumber),
      decisionDate: day(commission.decisionDate),
      members,
      blankRows: members.length ? [] : [{}, {}, {}],
      memberNames: members
        .map((member) =>
          member.role === 'președinte' ? `${member.name} (președinte)` : member.name
        )
        .join('; '),
    },
    sceneNote: {
      date: day(context.sceneNote?.date),
      time: text(context.sceneNote?.time),
      author: joined([context.sceneNote?.authorName, context.sceneNote?.authorRole]),
      authorName: text(context.sceneNote?.authorName),
      authorRole: text(context.sceneNote?.authorRole),
      victimPosition: text(context.sceneNote?.victimPosition),
      protectiveEquipment: text(context.sceneNote?.protectiveEquipment),
      workEquipment: text(context.sceneNote?.workEquipment),
      trainingSheets: text(context.sceneNote?.trainingSheets),
      findings: text(context.sceneNote?.findings),
      documentsAndSamples: text(context.sceneNote?.documentsAndSamples),
      otherClues: text(context.sceneNote?.otherClues),
      witnesses: text(context.sceneNote?.witnesses),
    },
    sceneChanges: {
      date: day(context.sceneChanges?.date),
      reasons: text(context.sceneChanges?.reasons),
      changes: (context.sceneChanges?.changes ?? []).map((change) => ({
        description: text(change.description),
        when: text(change.when),
        by: text(change.by),
      })),
      blankRows: context.sceneChanges?.changes.length ? [] : [{}, {}, {}],
      sketchesAndPhotos: text(context.sceneChanges?.sketchesAndPhotos),
      objects: text(context.sceneChanges?.objects),
    },
    statement: {
      pageCount: count(statement?.pageCount),
      takenOn: day(statement?.takenOn),
      takenBy: text(statement?.takenBy),
      badge: text(statement?.badge),
      workplace: text(statement?.workplace ?? event.place.name),
      workplaceAddress: text(statement?.workplaceAddress ?? event.place.address),
      involved: text(statement?.involved ?? victimNames),
      text: text(statement?.text),
      certifiedBy: text(statement?.certifiedBy),
      declarant: {
        name: declarant ? personName(declarant) : '',
        father: text(declarant?.fatherFirstName),
        mother: text(declarant?.motherFirstName),
        birthLocality: text(declarant?.birthLocality),
        birthCounty: text(declarant?.birthCounty),
        birthDate: day(declarant?.birthDate),
        domicile: {
          county: text(declarant?.domicile?.county),
          locality: text(declarant?.domicile?.locality),
          sector: text(declarant?.domicile?.sector),
          street: text(declarant?.domicile?.street),
          number: text(declarant?.domicile?.number),
          block: text(declarant?.domicile?.block),
          entrance: text(declarant?.domicile?.entrance),
          floor: text(declarant?.domicile?.floor),
          apartment: text(declarant?.domicile?.apartment),
        },
        identity: {
          series: identity
            ? joined([identityDocumentLabels[identity.type], identity.series], ' ')
            : '',
          number: text(identity?.number),
          issuedOn: joined([issuedOn, issuedBy]),
        },
        cnp: text(declarant?.cnp),
        profession: text(declarant?.profession),
        employer: text(declarant?.employer),
        employedSince: day(declarant?.employedSince),
        jobTitle: text(declarant?.jobTitle),
      },
    },
    report: {
      number: text(report?.number),
      date: day(report?.date),
      firstInvestigators: text(report?.firstInvestigators),
      from: day(report?.from),
      to: day(report?.to),
      where: text(report?.where),
      extension: text(report?.extensionReasons),
      deaths: deaths.map((victim) => ({
        name: personName(victim),
        date: day(victim.diedAt!.date),
        time: text(victim.diedAt!.time),
      })),
      employers: [
        ...(event.placeOwner
          ? [
              {
                role: 'Angajatorul pe teritoriul căruia s-a produs evenimentul',
                workplaceAddress: text(event.place.address),
                ...employerData(event.placeOwner),
              },
              {
                role: 'Angajatorul persoanelor accidentate',
                workplaceAddress: '',
                ...employerData(client),
              },
            ]
          : [
              {
                role: 'Angajatorul pe teritoriul căruia s-a produs evenimentul și angajatorul persoanelor accidentate',
                workplaceAddress: text(event.place.address),
                ...employerData(client),
              },
            ]),
        ...employers
          .filter(
            (name) =>
              name && name !== text(client.legalName) && name !== text(event.placeOwner?.legalName)
          )
          .map((name) => ({
            role: 'Angajatorul persoanelor accidentate',
            workplaceAddress: '',
            ...employerData({
              legalName: name,
              address: null,
              phone: null,
              cui: null,
              registrationNumber: null,
              caen: null,
              representativeName: null,
              representativeRole: null,
              ssmAuthorization: null,
            }),
          })),
      ],
      place: text(report?.place),
      equipment: text(report?.equipment),
      circumstances: text(report?.circumstances),
      howItHappened: text(report?.howItHappened),
      consequences: text(report?.consequences),
      cause: text(report?.cause),
      otherCauses: text(report?.otherCauses),
      otherFindings: text(report?.otherFindings),
      responsible: text(report?.responsible),
      sanctionProposals: text(report?.sanctionProposals),
      criminalProposals: text(report?.criminalProposals),
      character: outsideWork ? outsideWorkFinding : text(report?.character),
      registration: outsideWork
        ? outsideWorkFinding
        : text(report?.registration ?? registration(victims)),
      measures: (report?.measures ?? []).map((measure) => ({
        measure: text(measure.measure),
        deadline: text(measure.deadline),
        responsible: text(measure.responsible),
      })),
      blankMeasures: report?.measures.length ? [] : [{}, {}, {}],
      reportingDeadline: text(report?.reportingDeadline),
      copies: text(report?.copies ?? (outsideWork ? '' : copies(context.route, victims))),
    },
    dossier: {
      documents: documents.map((document, index) => ({
        title: text(document.title),
        annex: text(document.annex),
        pages: count(document.pages),
        range: ranges[index]!,
      })),
      blankRows: documents.length ? [] : Array.from({ length: 8 }, () => ({})),
      totalPages:
        documents.length && documents.every((document) => document.pages !== null)
          ? String(documents.reduce((sum, document) => sum + document.pages!, 0))
          : '',
    },
    letter: {
      number: text(letter?.number),
      date: day(letter?.date),
      recipient: text(letter?.recipient),
      recipientAddress: text(letter?.recipientAddress),
      attention: text(letter?.attention),
      subject: text(letter?.subject ?? `evenimentul din ${day(event.date)}`),
      items: (letter?.items ?? []).map((entry) => ({
        title: text(entry.title),
        pages: count(entry.pages),
      })),
      purpose: text(letter?.purpose),
      preparedBy: text(letter?.preparedBy),
    },
  };
}

export type WorkAccidentDocumentData = ReturnType<typeof buildWorkAccidentDocumentData>;
