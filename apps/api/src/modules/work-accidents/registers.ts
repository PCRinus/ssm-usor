import {
  addCalendarDays,
  countOf,
  decodeCnp,
  isRomanianWorkingDay,
  printedDate,
  romanianCalendarDay,
  workerFactsPatchSchema,
} from '@ssm-usor/contracts';
import { fiamCodeLists, fiamOptionKey } from '@ssm-usor/contracts/fiam-codes';
import { readWorkAccidentFiamAnswers } from '@ssm-usor/contracts/work-accident-fiam';
import {
  emptyEventRegisters,
  eventRegisterAnnexes,
  type EventRegisterRows,
} from '@ssm-usor/document-engine';
import type { QueryData } from '@supabase/supabase-js';

import type { Json } from '../../database.types';
import { type DataClient, everyRow, fromDatabaseError } from '../../lib/db';
import { stableJson } from '../../lib/json';
import { toWorkerFacts, workerFactColumns } from '../employees/worker-facts';
import { currentRouteEvidence } from './cases';

function registerCases(db: DataClient, clientId: string) {
  return db
    .from('work_accident_cases')
    .select(
      `id, occurred_at, kind, description, exact_place, outside_company_name, outside_address, unit_caen,
      suggested_route, route_override, ending, itm_followup_at, last_closed_at, missing_person_court_ruled,
      client_workplaces!work_accident_cases_workplace_in_client(name),
      route_files:work_accident_evidence_files(id, replaces_id, purpose, ready_at, deleting_at, report_number, report_received_on, created_at),
      work_accident_sendings(id, step, victim_id, sent_on, recipient, answer, created_at),
      work_accident_victims(id, created_at, registering_employer_name, consequence, outside_name, outside_cnp, worker_facts_override, fiam_answers,
        employees(first_name, last_name, cnp, birth_date, job_title, hired_at, client_workplaces(name), ${workerFactColumns}),
        work_accident_incapacity_periods(started_on, ended_on, outcome))`
    )
    .eq('client_id', clientId)
    .is('deleting_at', null)
    .in('ending', ['none', 'registered'])
    .eq('route_files.purpose', 'itm_report')
    .order('occurred_at')
    .order('id');
}

type RegisterCase = QueryData<ReturnType<typeof registerCases>>[number];
type Victim = RegisterCase['work_accident_victims'][number];

const printed = (day: string | null | undefined) => (day ? printedDate(day) : '');
const lines = (...values: (string | null | undefined)[]) => values.filter(Boolean).join('\n');
const joined = (...values: (string | null | undefined)[]) => values.filter(Boolean).join(', ');
const timeInRomania = new Intl.DateTimeFormat('ro-RO', {
  timeZone: 'Europe/Bucharest',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const maritalStatus = {
  married: 'căsătorit(ă)',
  single: 'necăsătorit(ă)',
  divorced: 'divorțat(ă)',
  widowed: 'văduv(ă)',
};

function elapsedMonths(since: string | null | undefined, day: string) {
  if (!since || since > day) return null;
  return (
    (Number(day.slice(0, 4)) - Number(since.slice(0, 4))) * 12 +
    Number(day.slice(5, 7)) -
    Number(since.slice(5, 7)) -
    Number(day.slice(8) < since.slice(8))
  );
}

function seniority(since: string | null | undefined, day: string) {
  const months = elapsedMonths(since, day);
  if (months === null) return '';
  if (months === 0) return 'sub o lună';
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [years && countOf(years, 'an', 'ani'), rest && countOf(rest, 'lună', 'luni')]
    .filter(Boolean)
    .join(' și ');
}

function registerVictim(victim: Victim, day: string) {
  const worker = victim.employees;
  const answers = readWorkAccidentFiamAnswers(victim.fiam_answers);
  const facts = {
    ...toWorkerFacts(worker),
    ...workerFactsPatchSchema.safeParse(victim.worker_facts_override).data,
  };
  const cnp = worker?.cnp ?? victim.outside_cnp;
  const months = elapsedMonths(worker?.birth_date ?? (cnp ? decodeCnp(cnp).birthDate : null), day);
  const name = worker
    ? `${worker.first_name} ${worker.last_name}`
    : answers.outsideGivenName && answers.outsideSurname
      ? `${answers.outsideGivenName} ${answers.outsideSurname}`
      : (victim.outside_name ?? '');
  const occupationSeniority = seniority(facts.occupationStartedOn, day);
  const workplaceSeniority = seniority(answers.workplaceStartedOn ?? worker?.hired_at, day);
  const personal = lines(
    months !== null ? countOf(Math.floor(months / 12), 'an', 'ani') : '',
    facts.maritalStatus ? maritalStatus[facts.maritalStatus] : '',
    worker?.job_title ?? answers.outsideOccupation,
    occupationSeniority && `În ocupație: ${occupationSeniority}`,
    workplaceSeniority && `La locul de muncă: ${workplaceSeniority}`
  );
  const codeLabel = (list: 'injuryType' | 'bodyPart' | 'invalidityGrade') =>
    fiamCodeLists[list].find((option) => fiamOptionKey(option) === answers[list])?.label;
  const causes = (['workerCauses', 'equipmentCauses', 'taskCauses', 'environmentCauses'] as const)
    .flatMap((list) =>
      fiamCodeLists[list].filter((option) => answers[list]?.includes(fiamOptionKey(option)))
    )
    .map(({ label }) => label);
  const incapacity = registerIncapacity(victim.work_accident_incapacity_periods, day);
  const invalidity = lines(
    joined(answers.invalidityDecisionNumber, printed(answers.invalidityDecisionDate)),
    codeLabel('invalidityGrade')
  );
  return {
    identity: [name, personal, worker?.client_workplaces?.name ?? ''],
    injury:
      joined(codeLabel('injuryType'), codeLabel('bodyPart')) ||
      (victim.consequence === 'death' ? 'Deces' : ''),
    causes,
    invalidity,
    incapacity,
  };
}

function registerIncapacity(periods: Victim['work_accident_incapacity_periods'], eventDay: string) {
  const sorted = [...periods].sort((a, b) => a.started_on.localeCompare(b.started_on));
  let coveredThrough = '';
  let calendarDays = 0;
  let workingDays = 0;
  for (const { started_on, ended_on } of sorted) {
    if (!ended_on || ended_on <= coveredThrough) continue;
    let day = started_on <= coveredThrough ? addCalendarDays(coveredThrough, 1) : started_on;
    for (; day <= ended_on; day = addCalendarDays(day, 1)) {
      calendarDays += 1;
      if (day > eventDay && isRomanianWorkingDay(day)) workingDays += 1;
      if (day === ended_on) break;
    }
    coveredThrough = ended_on;
  }
  const last = sorted.find(({ ended_on }) => !ended_on)
    ? undefined
    : sorted.find(({ ended_on }) => ended_on === coveredThrough);
  return {
    calendarDays: last ? String(calendarDays) : '',
    workingDays,
    periods: lines(
      ...sorted.map(({ started_on, ended_on }) =>
        `${printed(started_on)} – ${printed(ended_on)}`.trim()
      )
    ),
    returned: last?.outcome === 'return_to_work' ? printed(last.ended_on) : '',
    invalidity: last?.outcome === 'invalidity' ? printed(last.ended_on) : '',
    died: last?.outcome === 'death' ? printed(last.ended_on) : '',
  };
}

function recentSendings(row: RegisterCase) {
  return [...row.work_accident_sendings].sort(
    (a, b) =>
      b.sent_on.localeCompare(a.sent_on) ||
      b.created_at.localeCompare(a.created_at) ||
      b.id.localeCompare(a.id)
  );
}

function sentToInspectorate(
  sendings: ReturnType<typeof recentSendings>,
  step: 'communication' | 'fiam_annex',
  victimId: string | null = null
) {
  const sending = sendings.find(
    (item) =>
      item.step === step &&
      item.victim_id === victimId &&
      /\bITM\b|inspectoratul teritorial de muncă/iu.test(item.recipient)
  );
  return sending ? `T: ${printed(sending.sent_on)}` : '';
}

function approvedVictims(
  row: RegisterCase,
  victims: Victim[],
  sendings: ReturnType<typeof recentSendings>
) {
  const route = row.route_override ?? row.suggested_route;
  const report = route === 'itm' ? currentRouteEvidence(row).itmReport : undefined;
  if (route === 'itm' && !report) return [];
  const followupAfter = Math.max(
    Date.parse(row.itm_followup_at ?? '') || 0,
    row.itm_followup_at ? Date.parse(row.last_closed_at ?? '') || 0 : 0,
    row.itm_followup_at ? Date.parse(report?.ready_at ?? '') || 0 : 0
  );
  return victims.filter((victim) => {
    if (victim.consequence === 'minor' || victim.consequence === 'unknown') return false;
    const latest = sendings.find(
      ({ step, victim_id, created_at, sent_on }) =>
        step === 'fiam' &&
        victim_id === victim.id &&
        Date.parse(created_at) >= followupAfter &&
        (!report?.report_received_on || sent_on >= report.report_received_on)
    );
    return latest?.answer === 'approved';
  });
}

export function buildEventRegisters(cases: RegisterCase[]) {
  const registers = emptyEventRegisters();
  const ordered = [...cases].sort(
    (a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at) || a.id.localeCompare(b.id)
  );
  for (const row of ordered) {
    if (row.ending !== 'none' && row.ending !== 'registered') continue;
    if (row.kind === 'missing_person' && !row.missing_person_court_ruled) continue;
    const add = (annex: keyof EventRegisterRows, cells: string[]) =>
      registers[annex].push({ caseId: row.id, cells });
    const place = joined(
      row.exact_place,
      row.client_workplaces?.name,
      row.outside_company_name,
      row.outside_address
    );
    const caen = row.unit_caen ?? '';
    const sendings = recentSendings(row);
    const communication = sentToInspectorate(sendings, 'communication');
    if (row.kind === 'dangerous_incident') {
      if (row.ending === 'registered')
        add('annex16', [row.description, place, caen, '', communication, '']);
      continue;
    }
    const victims = row.work_accident_victims
      .filter(({ registering_employer_name }) => !registering_employer_name)
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
    const day = romanianCalendarDay(row.occurred_at);
    const event = `${printed(day)} ${timeInRomania.format(new Date(row.occurred_at))}`;
    if ((row.route_override ?? row.suggested_route) === 'minor') {
      if (row.ending !== 'registered' || victims.length === 0) continue;
      const entries = victims.map((victim) => registerVictim(victim, day));
      const column = (values: string[]) => (values.some(Boolean) ? values.join('\n') : '');
      add('annex17', [
        column(entries.map(({ identity }) => identity[0]!)),
        column(entries.map(({ identity }) => identity[1]!.replaceAll('\n', ', '))),
        column(entries.map(({ identity }) => identity[2]!)),
        place,
        caen,
        row.description,
        column(entries.map(({ injury }) => injury)),
        event,
        column(
          entries.map(({ incapacity }) =>
            ['1', '2'].includes(incapacity.calendarDays) ? incapacity.calendarDays : ''
          )
        ),
        '',
        '',
      ]);
      continue;
    }
    for (const victim of approvedVictims(row, victims, sendings)) {
      const { identity, injury, causes, invalidity, incapacity } = registerVictim(victim, day);
      const common = [...identity, place, caen, lines(row.description, ...causes), injury];
      const followup = sentToInspectorate(sendings, 'fiam_annex', victim.id);
      const fatalAtEvent =
        victim.consequence === 'death' && !incapacity.died && !row.itm_followup_at;
      add('annex15', [
        ...common,
        victim.consequence === 'temporary_incapacity' || incapacity.periods ? event : '',
        fatalAtEvent ? event : '',
        communication,
        invalidity,
        incapacity.invalidity ? followup : '',
        incapacity.returned,
        incapacity.died,
        incapacity.died ? followup : '',
        incapacity.calendarDays,
        victim.consequence === 'obvious_invalidity'
          ? 'Invaliditate evidentă'
          : victim.consequence === 'confirmed_invalidity' && !invalidity
            ? 'Invaliditate confirmată'
            : '',
      ]);
      if (incapacity.workingDays >= 4) {
        add('annex18', [
          ...common,
          event,
          incapacity.returned,
          lines(incapacity.invalidity, invalidity),
          incapacity.died,
          followup,
          incapacity.periods,
          String(incapacity.workingDays),
        ]);
      }
    }
  }
  return registers;
}

export async function loadEventRegisterRows(db: DataClient, clientId: string) {
  return buildEventRegisters(
    await everyRow(
      (from, to) => registerCases(db, clientId).range(from, to),
      'read event register cases'
    )
  );
}

function savedRows(snapshot: Json | null | undefined, caseId: string) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return [];
  const registers = snapshot.eventRegisters;
  if (!registers || typeof registers !== 'object' || Array.isArray(registers)) return [];
  return eventRegisterAnnexes.flatMap((annex) => {
    const rows = registers[annex];
    return Array.isArray(rows)
      ? rows.flatMap((row) => {
          if (!row || typeof row !== 'object' || Array.isArray(row) || row.caseId !== caseId)
            return [];
          return [{ annex, cells: row.cells }];
        })
      : [];
  });
}

export async function eventRegisterState(db: DataClient, clientId: string, caseId: string) {
  const rows = registerCases(db, clientId).eq('id', caseId).maybeSingle();
  const document = db
    .from('client_documents')
    .select('document_revisions(status, data_snapshot)')
    .eq('client_id', clientId)
    .eq('type_key', 'event_registers')
    .is('work_accident_case_id', null)
    .maybeSingle();
  const [current, saved] = await Promise.all([rows, document]);
  if (current.error) throw fromDatabaseError(current.error, 'read registers for case');
  if (saved.error) throw fromDatabaseError(saved.error, 'read event registers revision');
  const registers = buildEventRegisters(current.data ? [current.data] : []);
  const printable = eventRegisterAnnexes.flatMap((annex) =>
    registers[annex].map(({ cells }) => ({ annex, cells }))
  );
  const revisions = saved.data?.document_revisions ?? [];
  const revision =
    revisions.find(({ status }) => status === 'draft') ??
    revisions.find(({ status }) => status === 'issued');
  const previous = savedRows(revision?.data_snapshot, caseId);
  if (previous.length > 0)
    return stableJson(previous) === stableJson(printable) ? 'included' : 'outdated';
  return printable.length > 0 ? 'ready' : 'pending';
}
