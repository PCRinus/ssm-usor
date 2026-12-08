import {
  addCalendarDays,
  countOf,
  countyCodes,
  countyCodeSchema,
  countyNames,
  decodeCnp,
  foldText,
  isRomanianWorkingDay,
  itmDirectory,
  printedDate,
  romanianCalendarDay,
  workAccidentIncapacityOutcomes,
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
import { z } from 'zod';

import type { Json } from '../../database.types';
import { type DataClient, everyRow, fromDatabaseError } from '../../lib/db';
import { stableJson } from '../../lib/json';
import { toWorkerFacts, workerFactColumns } from '../employees/worker-facts';
import { currentRouteEvidence } from './cases';

function registerCases(db: DataClient, clientId: string) {
  return db
    .from('work_accident_cases')
    .select(
      `id, occurred_at, kind, description, exact_place, outside_company_name, outside_address, outside_county_code, unit_caen,
      suggested_route, route_override, ending, itm_followup_at, missing_person_court_ruled,
      clients!work_accident_cases_client_in_organization(county_code),
      client_workplaces!work_accident_cases_workplace_in_client(name, county_code),
      route_files:work_accident_evidence_files(id, replaces_id, purpose, ready_at, deleting_at, report_number, report_received_on, created_at),
      work_accident_sendings(id, step, victim_id, sent_on, recipient, registration_number, answer, created_at),
      work_accident_victims(id, created_at, registering_employer_name, consequence, outside_name, outside_cnp, worker_facts_override, fiam_answers,
        employees(first_name, last_name, cnp, birth_date, job_title, hired_at, client_workplaces(name), ${workerFactColumns}),
        work_accident_incapacity_periods(started_on, ended_on, outcome),
        work_accident_register_followups(started_at, previous_consequence, previous_fiam_answers, previous_worker_facts_override, previous_periods))`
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
type Sending = RegisterCase['work_accident_sendings'][number];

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
  married: 'căsătorit',
  single: 'necăsătorit',
  divorced: 'divorțat',
  widowed: 'văduv',
};
const previousPeriodsSchema = z.array(
  z.object({
    started_on: z.iso.date(),
    ended_on: z.iso.date().nullable(),
    outcome: z.enum(workAccidentIncapacityOutcomes).nullable(),
  })
);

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

function registerVictim(victim: Victim, day: string, today: string) {
  const worker = victim.employees;
  const answers = readWorkAccidentFiamAnswers(victim.fiam_answers);
  const facts = {
    ...toWorkerFacts(worker),
    ...workerFactsPatchSchema.safeParse(victim.worker_facts_override).data,
  };
  const cnp = worker?.cnp ?? victim.outside_cnp;
  const cnpFacts = cnp ? decodeCnp(cnp) : null;
  const months = elapsedMonths(worker?.birth_date ?? cnpFacts?.birthDate, day);
  const name = worker
    ? `${worker.first_name} ${worker.last_name}`
    : answers.outsideGivenName && answers.outsideSurname
      ? `${answers.outsideGivenName} ${answers.outsideSurname}`
      : (victim.outside_name ?? '');
  const occupationSeniority = seniority(facts.occupationStartedOn, day);
  const workplaceSeniority = seniority(answers.workplaceStartedOn ?? worker?.hired_at, day);
  const statusEnding = cnpFacts?.sex === 'female' ? 'ă' : cnpFacts?.sex === 'male' ? '' : '(ă)';
  const personal = lines(
    months !== null ? countOf(Math.floor(months / 12), 'an', 'ani') : '',
    facts.maritalStatus ? maritalStatus[facts.maritalStatus] + statusEnding : '',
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
  const incapacity = registerIncapacity(victim.work_accident_incapacity_periods, day, today);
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

function registerIncapacity(
  periods: Victim['work_accident_incapacity_periods'],
  eventDay: string,
  today: string
) {
  const sorted = [...periods].sort((a, b) => a.started_on.localeCompare(b.started_on));
  let coveredThrough = '';
  let calendarDays = 0;
  let workingDays = 0;
  for (const { started_on, ended_on } of sorted) {
    const end = ended_on ?? today;
    if (end < started_on || end <= coveredThrough) continue;
    let day = started_on <= coveredThrough ? addCalendarDays(coveredThrough, 1) : started_on;
    for (; day <= end; day = addCalendarDays(day, 1)) {
      calendarDays += 1;
      if (day > eventDay && isRomanianWorkingDay(day)) workingDays += 1;
      if (day === end) break;
    }
    coveredThrough = end;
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

function inspectorateSendings(row: RegisterCase) {
  const counties = [
    row.client_workplaces?.county_code ?? row.outside_county_code,
    row.clients?.county_code,
  ].flatMap((value) => {
    const { data } = countyCodeSchema.safeParse(value);
    return data ? [data] : [];
  });
  const fullName = 'inspectoratul teritorial de munca';
  const names = new Set(['itm', fullName]);
  for (const county of counties.length ? counties : countyCodes) {
    const name = foldText(itmDirectory[county].name.value);
    const countyName = foldText(countyNames[county]);
    names.add(name);
    names.add(name.replace(fullName, 'itm'));
    names.add(`${fullName} ${countyName}`);
    names.add(`itm ${countyName}`);
    names.add(`itm ${county.toLowerCase()}`);
  }
  return row.work_accident_sendings
    .filter(({ recipient }) => names.has(foldText(recipient).replace(/^i t m\b/, 'itm')))
    .sort(
      (a, b) =>
        b.sent_on.localeCompare(a.sent_on) ||
        b.created_at.localeCompare(a.created_at) ||
        b.id.localeCompare(a.id)
    );
}

function sentToInspectorate(sending: Sending | undefined) {
  return sending ? `T: ${joined(printed(sending.sent_on), sending.registration_number)}` : '';
}

function approvedVictim(row: RegisterCase, victim: Victim, sendings: Sending[]) {
  const followups = [...victim.work_accident_register_followups].sort(
    (a, b) => Date.parse(a.started_at) - Date.parse(b.started_at)
  );
  const itmRoute = (row.route_override ?? row.suggested_route) === 'itm';
  const initialReport =
    itmRoute && !row.itm_followup_at ? currentRouteEvidence(row).itmReport : undefined;

  for (const sending of sendings) {
    if (sending.step !== 'fiam' || sending.victim_id !== victim.id || sending.answer !== 'approved')
      continue;
    const sentAt = Date.parse(sending.created_at);
    const next = followups.findIndex(({ started_at }) => Date.parse(started_at) > sentAt);
    const previous = followups[next === -1 ? followups.length - 1 : next - 1];
    if (previous) {
      const startedAt = Date.parse(previous.started_at);
      if (
        !row.route_files.some(
          (report) =>
            report.purpose === 'itm_report' &&
            report.ready_at &&
            !report.deleting_at &&
            Date.parse(report.created_at) >= startedAt &&
            Date.parse(report.ready_at) <= sentAt &&
            report.report_received_on &&
            report.report_received_on <= sending.sent_on
        )
      )
        continue;
    } else if (
      itmRoute &&
      !row.itm_followup_at &&
      (!initialReport ||
        (initialReport.report_received_on && sending.sent_on < initialReport.report_received_on))
    )
      continue;

    const pending = followups[next];
    const approved = pending
      ? {
          ...victim,
          consequence: pending.previous_consequence,
          fiam_answers: pending.previous_fiam_answers,
          worker_facts_override: pending.previous_worker_facts_override,
          work_accident_incapacity_periods: previousPeriodsSchema.parse(pending.previous_periods),
        }
      : victim;
    if (approved.consequence !== 'minor' && approved.consequence !== 'unknown')
      return { approved, previous, pending };
  }
}

export function buildEventRegisters(cases: RegisterCase[], now = new Date()) {
  const registers = emptyEventRegisters();
  const today = romanianCalendarDay(now.toISOString());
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
    const sendings = inspectorateSendings(row);
    const communications = sendings.filter(({ step }) => step === 'communication');
    if (row.kind === 'dangerous_incident') {
      if (row.ending === 'registered')
        add('annex16', [
          row.description,
          place,
          caen,
          '',
          sentToInspectorate(communications[0]),
          '',
        ]);
      continue;
    }
    const communication = sentToInspectorate(communications.at(-1));
    const victims = row.work_accident_victims
      .filter(({ registering_employer_name }) => !registering_employer_name)
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
    const day = romanianCalendarDay(row.occurred_at);
    const event = `${printed(day)} ${timeInRomania.format(new Date(row.occurred_at))}`;
    const minorVictims = victims.filter(({ consequence }) => consequence === 'minor');
    if (row.ending === 'registered' && minorVictims.length > 0) {
      const entries = minorVictims.map((victim) => registerVictim(victim, day, today));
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
    }
    for (const victim of victims) {
      const state = approvedVictim(row, victim, sendings);
      if (!state) continue;
      const { approved, previous, pending } = state;
      const { identity, injury, causes, invalidity, incapacity } = registerVictim(
        approved,
        day,
        pending ? romanianCalendarDay(pending.started_at) : today
      );
      const common = [...identity, place, caen, lines(row.description, ...causes), injury];
      const followup = sentToInspectorate(
        sendings.find(
          (item) =>
            item.step === 'fiam_annex' &&
            item.victim_id === victim.id &&
            (!pending || Date.parse(item.created_at) < Date.parse(pending.started_at)) &&
            (!previous || Date.parse(item.created_at) >= Date.parse(previous.started_at))
        )
      );
      const fatalAtEvent = approved.consequence === 'death' && !incapacity.died && !previous;
      add('annex15', [
        ...common,
        approved.consequence === 'temporary_incapacity' || incapacity.periods ? event : '',
        fatalAtEvent ? event : '',
        communication,
        invalidity,
        incapacity.invalidity ? followup : '',
        incapacity.returned,
        incapacity.died,
        incapacity.died ? followup : '',
        incapacity.calendarDays,
        approved.consequence === 'obvious_invalidity'
          ? 'Invaliditate evidentă'
          : approved.consequence === 'confirmed_invalidity' && !invalidity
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
