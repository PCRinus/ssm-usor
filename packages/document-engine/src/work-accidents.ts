import type {
  WorkAccidentConsequence,
  WorkAccidentIdDocumentType,
  WorkAccidentKind,
  WorkAccidentRoute,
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
  medicalDeclaration: 'accident_medical_declaration',
  investigationReport: 'accident_investigation_report',
  dossierIndex: 'accident_dossier_index',
  coverLetter: 'accident_cover_letter',
} as const;

export type WorkAccidentTypeKey = (typeof workAccidentTypeKeys)[keyof typeof workAccidentTypeKeys];

export type { WorkAccidentKind } from '@ssm-usor/contracts';
export type VictimConsequence = WorkAccidentConsequence;
export type MaritalStatus = NonNullable<WorkerFacts['maritalStatus']>;
export type IdentityDocumentType = WorkAccidentIdDocumentType;

/** ISO date, `yyyy-mm-dd`. */
type Day = string;

/** What a box prints when the declarant left it empty as „nu e cazul”, a date box included. */
export const notApplicableMark = '–';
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
  lastTrainingOn: Day | null;
  /** The authorisation an activity needs (art. 129 (5)), where it needs one. */
  authorization: string | null;
  consequence: VictimConsequence;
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
  /** Drawn as a PDF form to be signed in the app: the signing spaces become signature fields. */
  form?: boolean;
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
    members: CommissionMember[];
  };
  communication?: {
    date: Day | null;
  };
  statement?: {
    declarant: DeclarantFacts;
    takenOn: Day | null;
    /** The commission member, or inspector, the statement was given before. */
    takenBy: string | null;
    pageCount: number | null;
    text: string | null;
    /** The member who certifies the typed copy (art. 123 h)). */
    certifiedBy: string | null;
  };
  report?: {
    to: Day | null;
    place: string | null;
    howItHappened: string | null;
    workAccident: boolean | null;
  };
  dossier?: {
    documents: { title: string; annex: string | null; pages: number | null }[];
  };
  letter?: {
    date: Day | null;
    recipient: string;
    items: { title: string }[];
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

// The form prints „posesor al BI/CI seria … nr. …”, so only another document names its kind.
const otherIdentityDocumentLabels: Record<Exclude<IdentityDocumentType, 'ci'>, string> = {
  passport: 'pașaport',
  residence_permit: 'permis de ședere',
};

const text = (value: string | null | undefined) => value?.trim() ?? '';
const day = (value: Day | null | undefined) =>
  value === notApplicableMark ? value : value ? printedDate(value) : '';
const count = (value: number | null | undefined) =>
  value === null || value === undefined ? '' : String(value);
const joined = (parts: (string | null | undefined)[], separator = ', ') =>
  parts.map(text).filter(Boolean).join(separator);

const personName = (person: { lastName: string; firstName: string }) =>
  `${text(person.lastName).toLocaleUpperCase('ro')} ${text(person.firstName)}`;

export function monthsBetween(from: Day, to: Day) {
  const [fromYear, fromMonth, fromDay] = from.split('-').map(Number) as [number, number, number];
  const [toYear, toMonth, toDay] = to.split('-').map(Number) as [number, number, number];
  return (toYear - fromYear) * 12 + (toMonth - fromMonth) - (toDay < fromDay ? 1 : 0);
}

export function age(birthDate: Day | null, on: Day) {
  if (!birthDate) return '';
  return countOf(Math.floor(monthsBetween(birthDate, on) / 12), 'an', 'ani');
}

export function seniority(since: Day | null, on: Day) {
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
  age: '',
  maritalStatus: '',
  childrenInCare: '',
  otherDependants: '',
});

const victimSlot = (victim: WorkAccidentVictim, number: number, on: Day) => ({
  number,
  lastName: text(victim.lastName).toLocaleUpperCase('ro'),
  firstName: text(victim.firstName),
  occupation: text(victim.occupation),
  occupationSeniority: seniority(victim.occupationSince, on),
  age: age(victim.birthDate, on),
  maritalStatus: victim.maritalStatus ? communicationMaritalStatus[victim.maritalStatus] : '',
  childrenInCare: count(victim.childrenInCare),
  otherDependants: count(victim.otherDependants),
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
  };
}

function consequences(victims: WorkAccidentVictim[]) {
  return victims
    .map((victim) => `${personName(victim)}: ${consequenceLabels[victim.consequence]}`)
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
    const range = pages === 0 ? '' : pages === 1 ? String(next) : `${next}–${next + pages - 1}`;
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
  const minor = context.route === 'minor';
  // The scene note follows the place with its owner („aparținând …”), so only a statement takes the
  // owner as the place's name.
  const placeName = event.place.name ?? (statement ? event.placeOwner?.legalName : null);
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

  return {
    branding: context.branding,
    form: { on: context.form ?? false },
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
      place: joined([event.place.exactPlace, placeName, event.place.address]),
      victimNames,
      description: text(event.description),
      consequences: consequences(victims),
      ...eventMarks(context),
    },
    communication: {
      date: day(context.communication?.date),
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
      authorization: text(victim.authorization),
    })),
    commission: {
      members,
      blankRows: members.length ? [] : [{}, {}, {}],
      memberNames: members
        .map((member) =>
          member.role === 'președinte' ? `${member.name} (președinte)` : member.name
        )
        .join('; '),
    },
    statement: {
      commissionForm: !minor,
      takenByLabel: minor
        ? 'Persoana care a luat declarația'
        : 'Membru comisie de cercetare/inspector de muncă',
      certifiedRole: minor ? 'persoana care a luat declarația' : 'membru al comisiei de cercetare',
      pageCount: count(statement?.pageCount),
      takenOn: day(statement?.takenOn),
      takenBy: text(statement?.takenBy),
      workplace: text(placeName),
      workplaceAddress: text(event.place.address),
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
          series: identity ? text(identity.series) || notApplicableMark : '',
          number:
            identity && identity.type !== 'ci'
              ? joined([identity.number, `(${otherIdentityDocumentLabels[identity.type]})`], ' ')
              : text(identity?.number),
          issuedOn:
            issuedOn === notApplicableMark && issuedBy === notApplicableMark
              ? notApplicableMark
              : joined([issuedOn, issuedBy]),
        },
        cnp: text(declarant?.cnp),
        profession: text(declarant?.profession),
        employer: text(declarant?.employer),
        employedSince: day(declarant?.employedSince),
        jobTitle: text(declarant?.jobTitle),
      },
    },
    report: {
      to: day(report?.to),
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
            }),
          })),
      ],
      place: text(report?.place),
      howItHappened: text(report?.howItHappened),
      character: outsideWork ? outsideWorkFinding : '',
      registration: outsideWork ? outsideWorkFinding : registration(victims),
      copies: outsideWork ? '' : copies(context.route, victims),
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
      date: day(letter?.date),
      recipient: text(letter?.recipient),
      items: (letter?.items ?? []).map((entry) => ({
        title: text(entry.title),
      })),
    },
  };
}

export type WorkAccidentDocumentData = ReturnType<typeof buildWorkAccidentDocumentData>;
