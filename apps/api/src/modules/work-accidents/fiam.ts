import {
  type CountyCode,
  countyCodeSchema,
  countyNames,
  decodeCnp,
  printedDate,
  type WorkAccidentRoute,
  type WorkerFacts,
  workerFactsPatchSchema,
} from '@ssm-usor/contracts';
import { fiamCodeLists } from '@ssm-usor/contracts/fiam-codes';
import {
  fiamCitizenship,
  fiamCounty,
  fiamLegalForm,
  fiamOwnership,
  fiamShiftLength,
  readWorkAccidentFiamAnswers,
  readWorkAccidentFiamCaseAnswers,
  type SaveWorkAccidentFiamRequest,
  type WorkAccidentFiamCaseAnswers,
  type WorkAccidentFiamGap,
  type WorkAccidentFiamResponse,
} from '@ssm-usor/contracts/work-accident-fiam';
import {
  buildFiamAnnexData,
  buildFiamData,
  type FiamAnnexContext,
  type FiamContext,
  monthsBetween,
} from '@ssm-usor/document-engine';

import type { Json } from '../../database.types';
import { printsBranding } from '../../lib/branding';
import { type DataClient, fromDatabaseError } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import { romanianDay, romanianTime } from '../../lib/romanian';
import { builtInTemplates, merge } from '../../lib/templates';
import { toWorkerFacts, workerFactColumns } from '../employees/worker-facts';
import { type CaseDetailRow, currentRouteEvidence, toWorkAccident } from './cases';
import {
  assertCaseDocumentsWritable,
  type CaseDocumentScope,
  saveGeneratedCaseRevision,
} from './documents';
import { invalidStep, workAccidentChanged, workAccidentDatabaseError } from './errors';

export type FiamType = 'work_accident_fiam' | 'work_accident_fiam_annex';

type Victim = CaseDetailRow['work_accident_victims'][number];
type Period = Victim['work_accident_incapacity_periods'][number];

const clientColumns =
  'legal_name, cui, caen_code, address_line, locality, county_code, contact_phone, contact_email, legal_representative_name, legal_representative_role, declared_employee_count, current_employee_count';
const workerColumns = `first_name, last_name, cnp, birth_date, home_address, phone, job_title, hired_at, ${workerFactColumns}`;

async function readFiamSources(db: DataClient, accident: CaseDetailRow, victim: Victim) {
  const [client, organization, workplace, worker, victims, victimAnswers] = await Promise.all([
    db.from('clients').select(clientColumns).eq('id', accident.client_id).single(),
    db
      .from('organizations')
      .select('name, legal_name, phone, prints_branding')
      .eq('id', accident.organization_id)
      .single(),
    accident.workplace_id
      ? db
          .from('client_workplaces')
          .select('name, address_line, locality, county_code')
          .eq('id', accident.workplace_id)
          .eq('client_id', accident.client_id)
          .maybeSingle()
      : null,
    victim.employee_id
      ? db
          .from('employees')
          .select(workerColumns)
          .eq('id', victim.employee_id)
          .eq('client_id', accident.client_id)
          .maybeSingle()
      : null,
    db
      .from('work_accident_victims')
      .select('id')
      .eq('case_id', accident.id)
      .eq('client_id', accident.client_id)
      .order('created_at')
      .order('id'),
    db
      .from('work_accident_victims')
      .select('fiam_answers')
      .eq('case_id', accident.id)
      .eq('id', victim.id)
      .single(),
  ]);
  for (const result of [client, organization, workplace, worker, victims, victimAnswers]) {
    if (result?.error) throw fromDatabaseError(result.error, 'read FIAM facts');
  }
  if (!client.data || !organization.data) throw new Error('Missing FIAM owner');
  return {
    accident,
    victim,
    client: client.data,
    organization: organization.data,
    workplace: workplace?.data ?? null,
    worker: worker?.data ?? null,
    victimOrder: (victims.data ?? []).map((row) => row.id),
    answers: readWorkAccidentFiamAnswers(victimAnswers.data?.fiam_answers),
  };
}

export type FiamSources = Awaited<ReturnType<typeof readFiamSources>> & { preparerName: string };

const upper = (value: string | null | undefined) => (value ?? '').trim().toLocaleUpperCase('ro');
const pad = (value: number) => String(value).padStart(2, '0');
const noDate = { d: '', m: '', y: '' };
const dateParts = (day: string | null | undefined) =>
  day ? { d: day.slice(8, 10), m: day.slice(5, 7), y: day.slice(0, 4) } : noDate;
const printed = (day: string | null | undefined) => (day ? printedDate(day) : '');

function countyOf(code: string | null | undefined) {
  const parsed = countyCodeSchema.safeParse(code);
  if (!parsed.success) return null;
  const fiam = fiamCounty(parsed.data);
  return { app: parsed.data as CountyCode, fiam, name: upper(countyNames[parsed.data]) };
}

const countyLine = (county: ReturnType<typeof countyOf>) =>
  county ? `${county.fiam.code} – ${county.name}` : '';

function caen(code: string | null | undefined) {
  return code && /^\d{4}$/.test(code)
    ? { division: code.slice(0, 2), group: code.slice(0, 3), class: code }
    : { division: '', group: '', class: '' };
}

function enterpriseSize(headcount: number | null) {
  if (headcount === null) return undefined;
  if (headcount === 0) return '0';
  if (headcount < 10) return '1';
  if (headcount < 50) return '2';
  if (headcount < 250) return '3';
  if (headcount < 500) return '4';
  return '5';
}

const maritalKeys: Record<NonNullable<WorkerFacts['maritalStatus']>, string> = {
  married: 'casatorit',
  single: 'necasatorit',
  divorced: 'divortat',
  widowed: 'vaduv',
};
const outcomeCodes = { return_to_work: 'R', death: 'D', invalidity: 'I' } as const;

function eventTime(occurredAt: string) {
  const [hour, minute] = romanianTime(occurredAt).split(':').map(Number);
  return { hour: hour!, minute: minute! };
}

function weekdayOf(day: string) {
  const sundayFirst = new Date(`${day}T12:00:00Z`).getUTCDay();
  const code = String(sundayFirst === 0 ? 7 : sundayFirst);
  const label = fiamCodeLists.weekday.find((option) => option.code === code)!.label;
  return `${code} – ${upper(label)}`;
}

// H4 counts the shift's hours from 01, the hour it started in.
function shiftHour(occurredAt: string, startedAt: string | undefined) {
  if (!startedAt) return '';
  const { hour, minute } = eventTime(occurredAt);
  const [startHour, startMinute] = startedAt.split(':').map(Number);
  const elapsed = (hour * 60 + minute - (startHour! * 60 + startMinute!) + 1440) % 1440;
  return pad(Math.floor(elapsed / 60) + 1);
}

function ageAt(birthDate: string | null, day: string) {
  return birthDate ? String(Math.floor(monthsBetween(birthDate, day) / 12)) : '';
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

// I5 counts the calendar days of every recorded period, both ends included, once all have ended.
export function incapacityOf(periods: readonly Period[]) {
  const sorted = [...periods].sort((a, b) => a.started_on.localeCompare(b.started_on));
  const ended = sorted.length > 0 && sorted.every((period) => period.ended_on && period.outcome);
  const last = ended
    ? sorted.reduce((latest, period) => (period.ended_on! > latest.ended_on! ? period : latest))
    : null;
  return {
    startedOn: sorted[0]?.started_on ?? null,
    endedOn: last?.ended_on ?? null,
    days: ended
      ? sorted.reduce(
          (total, period) => total + daysBetween(period.started_on, period.ended_on!) + 1,
          0
        )
      : null,
    outcome: last?.outcome ?? null,
  };
}

function isDeceased(victim: Victim) {
  return (
    victim.consequence === 'death' ||
    incapacityOf(victim.work_accident_incapacity_periods).outcome === 'death'
  );
}

export function buildFiamFacts(sources: FiamSources) {
  const { accident, victim, client, organization, workplace, worker, answers } = sources;
  const caseAnswers = readWorkAccidentFiamCaseAnswers(accident.fiam_answers);
  const route: WorkAccidentRoute = accident.route_override ?? accident.suggested_route;
  const report = route === 'itm' ? currentRouteEvidence(accident).itmReport : undefined;
  const itmReport =
    report?.report_number && report.report_received_on
      ? { number: report.report_number, receivedOn: report.report_received_on }
      : null;
  const day = romanianDay(accident.occurred_at);
  const time = eventTime(accident.occurred_at);
  const override = workerFactsPatchSchema.safeParse(victim.worker_facts_override).data ?? {};
  const facts = { ...toWorkerFacts(worker), ...override };
  const cnp = worker?.cnp ?? victim.outside_cnp ?? null;
  const decoded = cnp ? decodeCnp(cnp) : null;
  const birthDate = worker?.birth_date ?? decoded?.birthDate ?? null;
  const incapacity = incapacityOf(victim.work_accident_incapacity_periods);
  const victims = accident.work_accident_victims;
  const headcount = client.declared_employee_count ?? client.current_employee_count ?? null;
  const seat = countyOf(client.county_code);
  const placeCounty = countyOf(workplace?.county_code ?? accident.outside_county_code);
  const hostCounty = workplace ? (placeCounty ?? seat) : placeCounty;
  const derived = {
    legalForm: fiamLegalForm(client.legal_name),
    ownership: fiamOwnership(accident.ownership_form),
    citizenship: fiamCitizenship(facts.citizenship),
    citizenshipSource: override.citizenship !== undefined ? ('case' as const) : ('worker' as const),
    shifts: accident.shifts_worked,
    workplaceStartedOn: worker?.hired_at ?? null,
    shiftLength: fiamShiftLength(
      accident.hours_worked === null ? null : Number(accident.hours_worked)
    ),
  };
  const choice = {
    legalForm: derived.legalForm ?? caseAnswers.legalForm,
    ownership: derived.ownership ?? caseAnswers.ownership,
    citizenship: derived.citizenship ?? answers.citizenship,
    shiftLength: answers.shiftLength ?? derived.shiftLength,
    shifts: answers.shifts ?? derived.shifts,
    workplaceStartedOn: answers.workplaceStartedOn ?? derived.workplaceStartedOn,
  };
  const position = sources.victimOrder.indexOf(victim.id) + 1;
  const accidentType = isDeceased(victim) ? 'mortal' : 'incapacitate_temporara';
  const employer = {
    name: upper(client.legal_name),
    county: countyLine(seat),
    id: client.cui ?? '',
    geo: seat?.fiam.geographicCode ?? '',
    city: upper(client.locality),
    postCode: '',
    street: upper(client.address_line),
    no: '',
    block: '',
    stairs: '',
    floor: '',
    flat: '',
    sector: '',
    fax: '',
    intercom: '',
    phone: client.contact_phone ?? '',
    extension: '',
    email: client.contact_email ?? '',
    parent: { name: '', id: '', county: '' },
    headcount: headcount === null ? '' : String(headcount),
    primaryCaen: caen(client.caen_code),
    assignmentCaen: caen(accident.unit_caen),
    otherCaen: [],
    signedDate: '',
  };
  const common = {
    C1: caseAnswers.employerType,
    C2: choice.legalForm,
    C3: choice.ownership,
    D5: enterpriseSize(headcount),
    I2: accidentType,
    I7: incapacity.outcome ? outcomeCodes[incapacity.outcome] : undefined,
    I8: incapacity.outcome === 'invalidity' ? answers.invalidityGrade : undefined,
  };
  const invalidity = incapacity.outcome === 'invalidity';
  const incapacityFacts = {
    incapacityDays: incapacity.days === null ? '' : String(incapacity.days),
    hospitalDays: answers.hospitalDays === undefined ? '' : String(answers.hospitalDays),
    invalidityDecision: invalidity ? (answers.invalidityDecisionNumber ?? '') : '',
    invalidityDate: invalidity ? printed(answers.invalidityDecisionDate) : '',
  };
  const identity = {
    surname: upper(worker ? worker.last_name : answers.outsideSurname),
    givenName: upper(worker ? worker.first_name : answers.outsideGivenName),
    cnp: cnp ?? '',
  };
  const fiam = { number: answers.fiamNumber ?? '', year: day.slice(0, 4) };
  const employerSeatItm = { code: seat?.fiam.code ?? '', name: seat?.name ?? '' };
  const incapacityDates = {
    itmStart: dateParts(incapacity.startedOn),
    itmEnd: dateParts(incapacity.endedOn),
  };
  const head = client.legal_representative_name
    ? upper(
        client.legal_representative_role
          ? `${client.legal_representative_name} (${client.legal_representative_role})`
          : client.legal_representative_name
      )
    : '';
  const itmInvestigates = route === 'itm';
  const placeText = workplace
    ? [workplace.name, workplace.address_line, workplace.locality]
    : [accident.outside_address];

  const form: FiamContext = {
    branding: printsBranding(organization),
    fiam: { ...fiam, number: '' },
    employer: { ...employer, head },
    choices: {
      ...common,
      D6: caseAnswers.safetyOrganization,
      F8: answers.employmentStatus,
      F9: facts.maritalStatus ? maritalKeys[facts.maritalStatus] : undefined,
      F11: choice.citizenship,
      F12: decoded?.sex ? (decoded.sex === 'male' ? 'M' : 'F') : undefined,
      G3: choice.shiftLength ?? undefined,
      I1: victims.length >= 3 ? 'colectiv' : 'individual',
      J1: answers.injuryType,
      J2: answers.bodyPart,
      K1: answers.activityFrequency,
      K2: answers.activityParticipation,
      K3: answers.activityTraining,
      K5: answers.rescue,
      K14: answers.workstation,
      K15: answers.workEnvironment,
      K16: answers.workingProcess,
      K17: answers.physicalActivity,
      K19: answers.deviation,
      K21: answers.contact,
      K23a: answers.workerCauses,
      K23b: answers.equipmentCauses,
      K23c: answers.taskCauses,
      K23d: answers.environmentCauses,
    },
    dates: {
      ...incapacityDates,
      hire: dateParts(facts.firstEmploymentOn),
      role: dateParts(facts.occupationStartedOn),
      post: dateParts(choice.workplaceStartedOn),
      event: dateParts(day),
    },
    case: {
      ...incapacityFacts,
      registerNumber: caseAnswers.registerSequence
        ? `${pad(caseAnswers.registerSequence)}/${pad(victims.length)}/${pad(position)}`
        : '',
      employerSeatItm,
      investigatorItmCode: itmInvestigates ? ((placeCounty ?? seat)?.fiam.code ?? '') : '',
      investigatorItmName: itmInvestigates ? ((placeCounty ?? seat)?.name ?? '') : '',
      reportNumber: itmReport?.number ?? '',
      reportDate: printed(itmReport?.receivedOn),
      investigatingEmployer: route === 'commission' ? upper(client.legal_name) : '',
      labourInspection: false,
      place: upper([accident.exact_place, ...placeText].filter(Boolean).join(', ')),
      weekday: weekdayOf(day),
      hour: pad(time.hour),
      shiftHour: shiftHour(accident.occurred_at, answers.shiftStartedAt),
      injured: String(victims.length),
      deceased: String(victims.filter(isDeceased).length),
      ppeRequired: answers.ppeRequired ?? false,
      ppeUsed: (answers.ppeRequired && answers.ppeUsed) ?? false,
      preventedDanger: answers.preventedDanger ?? false,
      workAbroad: answers.workAbroad ?? false,
      sports: answers.sports ?? false,
      organisedVisit: answers.organisedVisit ?? false,
      employmentTest: answers.employmentTest ?? false,
      commuteAccident: accident.kind === 'commute',
      roadAccident: accident.kind === 'road',
      assault: answers.assault ?? false,
      physicalAgent: answers.physicalAgent ?? '',
      deviationAgent: answers.deviationAgent ?? '',
      contactAgent: answers.contactAgent ?? '',
      description: upper(accident.description),
    },
    host: workplace
      ? { name: upper(client.legal_name), county: countyLine(hostCounty), id: client.cui ?? '' }
      : { name: upper(accident.outside_company_name), county: countyLine(hostCounty), id: '' },
    victim: {
      ...identity,
      age: ageAt(birthDate, day),
      city: '',
      street: upper(worker ? worker.home_address : answers.outsideDomicile),
      no: '',
      block: '',
      stairs: '',
      floor: '',
      flat: '',
      phone: worker?.phone ?? '',
      county: '',
      workBookSeries: '',
      workBookNumber: '',
      insurance: '',
      children: facts.minorChildrenInCare === null ? '' : String(facts.minorChildrenInCare),
      otherDependents: facts.otherDependants === null ? '' : String(facts.otherDependants),
      disability: answers.disability ?? false,
      occupation: upper(worker ? worker.job_title : answers.outsideOccupation),
      cor: facts.corCode ?? '',
      shifts: choice.shifts === null ? '' : String(choice.shifts),
      workDays: answers.workDaysPerWeek === undefined ? '' : String(answers.workDaysPerWeek),
    },
    preparer: {
      name: sources.preparerName.trim()
        ? upper(`${sources.preparerName.trim()} (${organization.legal_name ?? organization.name})`)
        : '',
      phone: organization.phone ?? '',
    },
    inspection: { inspector: '', verificationDate: '', approvalDate: '', approvingItm: '' },
  };

  const annex: FiamAnnexContext = {
    branding: printsBranding(organization),
    fiam,
    employer,
    choices: common,
    dates: { ...incapacityDates, event: dateParts(day) },
    case: { ...incapacityFacts, employerSeatItm },
    victim: identity,
    inspection: { verificationDate: '' },
  };

  const gaps = fiamGaps({
    sources,
    missingItmReport: route === 'itm' && !itmReport,
    facts,
    seat,
    hostCounty,
    head,
    headcount,
    cnp,
    choice,
    caseAnswers,
    incapacity,
  });
  return {
    answers,
    caseAnswers,
    updatedAt: accident.updated_at,
    hasWorkerRecord: Boolean(worker),
    itmReport,
    form,
    annex,
    derived,
    route,
    incapacityOutcome: incapacity.outcome,
    gaps,
  };
}

function fiamGaps({
  sources,
  missingItmReport,
  facts,
  seat,
  hostCounty,
  head,
  headcount,
  cnp,
  choice,
  caseAnswers,
  incapacity,
}: {
  sources: FiamSources;
  missingItmReport: boolean;
  facts: WorkerFacts;
  seat: ReturnType<typeof countyOf>;
  hostCounty: ReturnType<typeof countyOf>;
  head: string;
  headcount: number | null;
  cnp: string | null;
  choice: {
    legalForm: string | undefined;
    ownership: string | undefined;
    citizenship: string | undefined;
    shiftLength: string | null;
    shifts: number | null;
    workplaceStartedOn: string | null;
  };
  caseAnswers: WorkAccidentFiamCaseAnswers;
  incapacity: ReturnType<typeof incapacityOf>;
}) {
  const { accident, victim, client, organization, worker, answers } = sources;
  const person = worker ? 'worker' : 'case';
  const employer: WorkAccidentFiamGap[] = [];
  const form: WorkAccidentFiamGap[] = [];
  const annex: WorkAccidentFiamGap[] = [];
  const lack = (
    list: WorkAccidentFiamGap[],
    missing: unknown,
    field: string,
    label: string,
    source: WorkAccidentFiamGap['source']
  ) => {
    if (missing) list.push({ field, label, source });
  };
  const fiam = (missing: unknown, field: string, label: string) =>
    lack(form, missing, field, label, 'fiam');
  const ended = incapacity.outcome !== null;
  const invalidity = incapacity.outcome === 'invalidity';

  lack(employer, !seat, 'B2', 'județul sediului clientului', 'client');
  lack(employer, !client.cui, 'B3', 'CUI-ul clientului', 'client');
  lack(employer, !client.locality, 'B5', 'localitatea sediului clientului', 'client');
  lack(employer, !client.address_line, 'B7', 'adresa sediului clientului', 'client');
  lack(employer, !caseAnswers.employerType, 'C1', 'tipul angajatorului', 'fiam_case');
  lack(employer, !choice.legalForm, 'C2', 'forma juridică', 'fiam_case');
  lack(employer, !choice.ownership, 'C3', 'forma de proprietate', 'fiam_case');
  lack(employer, !client.caen_code, 'D1', 'codul CAEN al clientului', 'client');
  lack(employer, headcount === null, 'D2', 'numărul de angajați al clientului', 'client');
  lack(employer, !accident.unit_caen, 'D3', 'codul CAEN al unității', 'case');

  lack(
    form,
    !caseAnswers.registerSequence,
    'A1',
    'numărul accidentului în registrul angajatorului',
    'fiam_case'
  );
  lack(
    form,
    missingItmReport,
    'A3',
    'numărul și data primirii procesului-verbal ITM',
    'itm_report'
  );
  lack(form, !client.contact_phone, 'B16', 'telefonul clientului', 'client');
  lack(
    form,
    !caseAnswers.safetyOrganization?.length,
    'D6',
    'organizarea activității de prevenire',
    'fiam_case'
  );
  lack(form, !hostCounty, 'E2', 'județul locului accidentului', 'case');
  lack(form, !cnp, 'F3', 'CNP-ul', person);
  fiam(!worker && !answers.outsideSurname, 'F1', 'numele de familie');
  fiam(!worker && !answers.outsideGivenName, 'F2', 'prenumele');
  lack(
    form,
    !(worker ? worker.home_address : answers.outsideDomicile),
    'F5',
    'domiciliul',
    worker ? 'worker' : 'fiam'
  );
  fiam(!answers.employmentStatus, 'F8', 'statutul profesional');
  lack(form, !facts.maritalStatus, 'F9', 'starea civilă', person);
  lack(
    form,
    facts.minorChildrenInCare === null || facts.otherDependants === null,
    'F10',
    'persoanele în întreținere',
    person
  );
  lack(form, !choice.citizenship, 'F11', 'cetățenia', facts.citizenship ? 'fiam' : person);
  lack(
    form,
    !(worker ? worker.job_title : answers.outsideOccupation),
    'G1',
    'ocupația',
    worker ? 'worker' : 'fiam'
  );
  lack(form, !facts.corCode, 'G1', 'codul COR', person);
  fiam(choice.shifts === null, 'G2', 'numărul de schimburi');
  fiam(!choice.shiftLength, 'G3', 'durata schimbului');
  fiam(!answers.workDaysPerWeek, 'G4', 'zilele lucrătoare pe săptămână');
  lack(form, !facts.firstEmploymentOn, 'G5', 'data primei încadrări în muncă', person);
  lack(form, !facts.occupationStartedOn, 'G6', 'data încadrării în ocupație', person);
  fiam(!choice.workplaceStartedOn, 'G7', 'data încadrării la locul de muncă');
  fiam(!answers.shiftStartedAt, 'H4', 'ora începerii schimbului');
  lack(form, !incapacity.startedOn && !isDeceased(victim), 'I3', 'începutul incapacității', 'case');
  fiam(invalidity && !answers.invalidityGrade, 'I8', 'gradul de invaliditate');
  fiam(
    invalidity && (!answers.invalidityDecisionNumber || !answers.invalidityDecisionDate),
    'I9',
    'decizia de invaliditate'
  );
  fiam(!answers.injuryType, 'J1', 'tipul leziunii');
  fiam(!answers.bodyPart, 'J2', 'partea de corp rănită');
  fiam(!answers.activityFrequency, 'K1', 'cât de des făcea activitatea');
  fiam(!answers.activityParticipation, 'K2', 'singur sau cu alții');
  fiam(!answers.activityTraining, 'K3', 'instruirea pentru activitate');
  fiam(!answers.workstation, 'K14', 'punctul de lucru');
  fiam(!answers.workEnvironment, 'K15', 'mediul de muncă');
  fiam(!answers.workingProcess, 'K16', 'activitatea desfășurată');
  fiam(!answers.physicalActivity, 'K17', 'acțiunea fizică efectivă');
  fiam(!answers.physicalAgent, 'K18', 'agentul material al acțiunii fizice');
  fiam(!answers.deviation, 'K19', 'abaterea');
  fiam(!answers.deviationAgent, 'K20', 'agentul material al abaterii');
  fiam(!answers.contact, 'K21', 'contactul');
  fiam(!answers.contactAgent, 'K22', 'agentul material al contactului');
  fiam(
    !answers.workerCauses?.length &&
      !answers.equipmentCauses?.length &&
      !answers.taskCauses?.length &&
      !answers.environmentCauses?.length,
    'K23',
    'cauzele'
  );
  lack(
    form,
    !sources.preparerName.trim(),
    'L1',
    'numele persoanei care a întocmit FIAM',
    'profile'
  );
  lack(form, !head, 'L4', 'conducătorul unității', 'client');
  lack(form, !organization.phone, 'L2', 'telefonul firmei tale', 'organization');

  lack(annex, !answers.fiamNumber, 'FIAM', 'numărul FIAM dat de ITM', 'fiam');
  lack(annex, !ended, 'G3', 'încheierea incapacității', 'case');
  lack(annex, ended && answers.hospitalDays === undefined, 'G5', 'zilele de spitalizare', 'fiam');
  lack(annex, invalidity && !answers.invalidityGrade, 'G7', 'gradul de invaliditate', 'fiam');
  lack(
    annex,
    invalidity && (!answers.invalidityDecisionNumber || !answers.invalidityDecisionDate),
    'G8',
    'decizia de invaliditate',
    'fiam'
  );

  lack(annex, missingItmReport, 'itm_report', 'procesul-verbal ITM', 'itm_report');
  return { form: [...employer, ...form], annex: [...employer, ...annex] };
}

function requireFiamVictim(accident: CaseDetailRow, victimId: string, type: FiamType | null) {
  const victim = accident.work_accident_victims.find((each) => each.id === victimId);
  if (!victim) {
    throw new ApiError('not_found', 'This victim does not belong to this accident case.');
  }
  const steps = toWorkAccident(accident, new Date()).steps;
  const wanted = type === 'work_accident_fiam_annex' ? ['fiam_annex'] : ['fiam', 'fiam_annex'];
  if (!steps.some((step) => step.victimId === victimId && wanted.includes(step.step))) {
    throw invalidStep();
  }
  return victim;
}

async function preparerName(db: DataClient, userId: string) {
  const { data, error } = await db
    .from('profiles')
    .select('full_name')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'read FIAM preparer');
  return data?.full_name ?? '';
}

export async function loadFiamFacts(
  db: DataClient,
  accident: CaseDetailRow,
  victimId: string,
  userId: string,
  type: FiamType | null = null
) {
  const victim = requireFiamVictim(accident, victimId, type);
  const [sources, name] = await Promise.all([
    readFiamSources(db, accident, victim),
    preparerName(db, userId),
  ]);
  return buildFiamFacts({ ...sources, preparerName: name });
}

export function presentFiam(facts: ReturnType<typeof buildFiamFacts>): WorkAccidentFiamResponse {
  return {
    answers: facts.answers,
    caseAnswers: facts.caseAnswers,
    updatedAt: facts.updatedAt,
    hasWorkerRecord: facts.hasWorkerRecord,
    itmReport: facts.itmReport,
    derived: facts.derived,
    route: facts.route,
    incapacityOutcome: facts.incapacityOutcome,
    gaps: facts.gaps,
  };
}

export async function saveFiamAnswers(
  db: DataClient,
  accident: CaseDetailRow,
  victimId: string,
  request: SaveWorkAccidentFiamRequest
) {
  await assertCaseDocumentsWritable(db, accident);
  if (accident.updated_at !== request.expectedUpdatedAt) throw workAccidentChanged();
  requireFiamVictim(accident, victimId, null);
  const { error } = await db.rpc('save_work_accident_fiam', {
    p_client_id: accident.client_id,
    p_case_id: accident.id,
    p_victim_id: victimId,
    p_expected_updated_at: request.expectedUpdatedAt,
    p_case_answers: request.caseAnswers,
    p_answers: request.answers,
  });
  if (error) throw workAccidentDatabaseError(error, 'save FIAM answers');
}

export function fiamGapsOf(snapshot: Json | null | undefined) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return [];
  const gaps = snapshot.fiamGaps;
  return Array.isArray(gaps) ? gaps : [];
}

export async function generateFiamDocument(
  scope: CaseDocumentScope,
  type: FiamType,
  victimId: string | undefined
) {
  const { db, files, accident, actor } = scope;
  await assertCaseDocumentsWritable(db, accident);
  if (!victimId) {
    throw new ApiError('validation_error', 'Choose the person this form is for.');
  }
  const facts = await loadFiamFacts(db, accident, victimId, actor.userId, type);
  const [template] = await builtInTemplates(db, [type]);
  if (!template)
    throw new ApiError(
      'service_unavailable',
      'The FIAM template is unavailable.',
      undefined,
      'template_missing'
    );
  const data =
    type === 'work_accident_fiam' ? buildFiamData(facts.form) : buildFiamAnnexData(facts.annex);
  const merged = merge(await files.readTemplate(template.storagePath), data, type);
  const gaps = type === 'work_accident_fiam' ? facts.gaps.form : facts.gaps.annex;
  return saveGeneratedCaseRevision(
    scope,
    type,
    { victimId },
    {
      title: template.title,
      bytes: merged.bytes,
      templateVersionId: template.versionId,
      snapshot: {
        ...merged.snapshot,
        ...(facts.itmReport && { itmReport: facts.itmReport }),
        fiamGaps: gaps.map(({ field }) => field),
      } as Json,
    }
  );
}
