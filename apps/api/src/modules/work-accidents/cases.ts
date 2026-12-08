import {
  availableWorkAccidentEndings,
  type CountyCode,
  type DashboardSummary,
  minimumWorkAccidentCommissionSize,
  nearestWorkAccidentDeadline,
  nextWorkAccidentStep,
  romanianCalendarDay,
  type WorkAccidentCase,
  type WorkAccidentCaseSummary,
  type WorkAccidentCommissionMember,
  workAccidentDossierEvidenceSectionSchema,
  type WorkAccidentEvidence,
  workAccidentEvidencePurposeSchema,
  type WorkAccidentOverview,
  type WorkAccidentPlace,
  type WorkAccidentSending,
  type WorkAccidentStatementSummary,
  type WorkAccidentStepKey,
  workAccidentStepStates,
  type WorkAccidentVictim,
  workerFactsPatchSchema,
} from '@ssm-usor/contracts';
import type { QueryData } from '@supabase/supabase-js';

import type { Database } from '../../database.types';
import { type DataClient, everyRow, fromDatabaseError } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import { toWorkerFacts, workerFactColumns } from '../employees/worker-facts';

const steps = 'work_accident_steps(step, victim_id, completed_at, note, extended_due_on)';
const victimState =
  'id, consequence, registering_employer_name, work_accident_incapacity_periods(started_on, ended_on, outcome)';
export const sendingColumns =
  'id, step, victim_id, sent_on, recipient, channel, registration_number, answer, answer_note, created_at, work_accident_sending_files(evidence_file_id), work_accident_sending_documents(revision_id)';
const caseStateRelations = `${steps},
  route_files:work_accident_evidence_files(id, replaces_id, purpose, ready_at, deleting_at, report_number, report_received_on, created_at),
  declarations:work_accident_statements(role, state, signed_at, requested_at, signed_pdf_path, paper_original_path, paper_original_uploaded_at)` as const;
const caseStateColumns = `id, kind, occurred_at, suggested_route, route_override,
  start, ending, deleting_at, scene_changed, minor_statements_taken, minor_dossier_requested, missing_person_court_ruled,
  investigation_ended_on, dossier_returned_on, itm_approval_received_on, itm_report_received_on, itm_followup_at, ${caseStateRelations}` as const;

function caseListQuery(db: DataClient) {
  return db
    .from('work_accident_cases')
    .select(
      `${caseStateColumns}, description, work_accident_victims(${victimState}, outside_name, employees(first_name, last_name))`
    )
    .not('route_files.purpose', 'is', null)
    .eq('declarations.role', 'medical_declaration');
}

function caseDetailQuery(db: DataClient) {
  return db
    .from('work_accident_cases')
    .select(
      `*, ${caseStateRelations},
    client_workplaces!work_accident_cases_workplace_in_client(name, county_code, archived_at),
    work_accident_victims(${victimState}, employee_id, outside_name, outside_cnp, outside_employer_name, worker_facts_override, employees(first_name, last_name, ${workerFactColumns})),
    work_accident_sendings(${sendingColumns}), work_accident_evidence_files(*),
    work_accident_commission_members(id, user_id, name, job_title, role, sort_order),
    work_accident_statements(id, employee_id, outside_name, outside_employer_name, victim_id, role, state,
      requested_at, signed_at, filed_at, voided_at, employees(first_name, last_name))`
    )
    .not('route_files.purpose', 'is', null)
    .eq('declarations.role', 'medical_declaration');
}

type CaseListRow = QueryData<ReturnType<typeof caseListQuery>>[number];
export type CaseDetailRow = QueryData<ReturnType<typeof caseDetailQuery>>[number];
type VictimNameRow = CaseListRow['work_accident_victims'][number];
type VictimRow = CaseDetailRow['work_accident_victims'][number];
type SendingRow = CaseDetailRow['work_accident_sendings'][number];
export type EvidenceRow = Database['public']['Tables']['work_accident_evidence_files']['Row'];

export const workAccidentNotFound = () =>
  new ApiError('not_found', 'This accident case does not exist under this client.');

export async function findWorkAccident(db: DataClient, clientId: string, caseId: string) {
  const { data, error } = await caseDetailQuery(db)
    .eq('id', caseId)
    .eq('client_id', clientId)
    .is('deleting_at', null)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'read accident case');
  if (!data) throw workAccidentNotFound();
  return data;
}

export async function listWorkAccidentRows(
  db: DataClient,
  clientId: string,
  { openOnly = false, includeDeleting = false } = {}
) {
  return everyRow((from, to) => {
    const query = caseListQuery(db).eq('client_id', clientId);
    if (!includeDeleting) query.is('deleting_at', null);
    if (openOnly) query.eq('ending', 'none');
    return query.order('occurred_at', { ascending: false }).order('id').range(from, to);
  }, 'list accident cases');
}

export async function loadWorkAccidentTodos(db: DataClient, organizationId: string, now: Date) {
  const rows = await everyRow(
    (from, to) =>
      db
        .from('work_accident_cases')
        .select(
          `${caseStateColumns}, client_id,
          clients!work_accident_cases_client_in_organization!inner(legal_name),
          work_accident_victims(${victimState})`
        )
        .eq('organization_id', organizationId)
        .eq('ending', 'none')
        .is('deleting_at', null)
        .is('clients.archived_at', null)
        .not('route_files.purpose', 'is', null)
        .eq('declarations.role', 'medical_declaration')
        .order('id')
        .range(from, to),
    'list dashboard accident cases'
  );
  const today = romanianCalendarDay(now);
  return rows
    .flatMap((row): DashboardSummary['todo']['workAccidents'] => {
      const nearest = nearestWorkAccidentDeadline(caseState(row, now).steps);
      if (!nearest?.dueOn || nearest.dueOn > today) return [];
      return [
        {
          clientId: row.client_id,
          clientName: row.clients.legal_name,
          caseId: row.id,
          step: nearest.step,
          victimId: nearest.victimId,
          dueOn: nearest.dueOn,
          dueAt: nearest.dueAt,
          overdue: nearest.state === 'overdue',
        },
      ];
    })
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || (a.dueAt ?? '').localeCompare(b.dueAt ?? ''));
}

function victimRegistration(
  row: Pick<VictimNameRow, 'registering_employer_name'>
): WorkAccidentVictim['registration'] {
  return row.registering_employer_name
    ? { type: 'other_employer', employerName: row.registering_employer_name }
    : { type: 'client' };
}

function victimDisplayName(row: VictimNameRow) {
  return (
    row.outside_name ??
    (row.employees ? `${row.employees.first_name} ${row.employees.last_name}` : '')
  );
}

function victimPeriods(row: Pick<VictimNameRow, 'work_accident_incapacity_periods'>) {
  return row.work_accident_incapacity_periods
    .map((period) => ({
      startedOn: period.started_on,
      endedOn: period.ended_on,
      outcome: period.outcome,
    }))
    .sort((a, b) => a.startedOn.localeCompare(b.startedOn));
}

function toVictim(row: VictimRow): WorkAccidentVictim {
  return {
    id: row.id,
    displayName: victimDisplayName(row),
    person: row.employee_id
      ? { type: 'employee', employeeId: row.employee_id }
      : {
          type: 'outside',
          name: row.outside_name!,
          cnp: row.outside_cnp,
          employerName: row.outside_employer_name!,
        },
    consequence: row.consequence,
    registration: victimRegistration(row),
    workerFacts: toWorkerFacts(row.employees),
    workerFactsOverride: workerFactsPatchSchema.safeParse(row.worker_facts_override).data ?? {},
    incapacityPeriods: victimPeriods(row),
  };
}

const fileBackedSteps = ['itm_report', 'minor_report', 'medical_declaration'] as const;
type FileBackedStep = (typeof fileBackedSteps)[number];

// These steps are done when their file is, so a stored completion would outlive a deleted file.
export const isFileBackedStep = (step: WorkAccidentStepKey): step is FileBackedStep =>
  (fileBackedSteps as readonly WorkAccidentStepKey[]).includes(step);

type CaseStateRow = Omit<CaseListRow, 'description' | 'work_accident_victims'> & {
  work_accident_victims: Pick<
    VictimNameRow,
    'id' | 'consequence' | 'registering_employer_name' | 'work_accident_incapacity_periods'
  >[];
};

export function currentRouteEvidence(row: Pick<CaseStateRow, 'route_files' | 'itm_followup_at'>) {
  const readyFiles = (row.route_files ?? []).filter((file) => file.ready_at && !file.deleting_at);
  const replacedIds = new Set(readyFiles.map(({ replaces_id }) => replaces_id));
  const currentFiles = readyFiles.filter(({ id }) => !replacedIds.has(id));
  const followupAt = row.itm_followup_at ? Date.parse(row.itm_followup_at) : null;
  const itmReport = currentFiles
    .filter(
      ({ purpose, created_at }) =>
        purpose === 'itm_report' && (followupAt === null || Date.parse(created_at) >= followupAt)
    )
    .sort((a, b) => b.ready_at!.localeCompare(a.ready_at!) || b.id.localeCompare(a.id))[0];
  const minorReport = currentFiles.find(({ purpose }) => purpose === 'minor_report');
  return { currentFiles, itmReport, minorReport };
}

function caseState(row: CaseStateRow, now: Date) {
  const { currentFiles, itmReport, minorReport } = currentRouteEvidence(row);
  const declaration = (row.declarations ?? []).find(
    ({ role, state, signed_pdf_path, paper_original_path }) =>
      role === 'medical_declaration' &&
      (((state === 'signed' || state === 'in_dossier') && signed_pdf_path) ||
        ((state === 'on_paper' || state === 'in_dossier') && paper_original_path))
  );
  const facts = {
    kind: row.kind,
    start: row.start,
    occurredAt: row.occurred_at,
    route: row.route_override ?? row.suggested_route,
    ending: row.ending,
    triggers: {
      investigationEndedOn: row.investigation_ended_on,
      dossierReturnedOn: row.dossier_returned_on,
      itmApprovalReceivedOn: row.itm_approval_received_on,
      itmReportReceivedOn:
        itmReport?.report_received_on ?? (row.itm_followup_at ? null : row.itm_report_received_on),
    },
    sceneChanged: row.scene_changed,
    minorStatementsTaken: row.minor_statements_taken,
    minorDossierRequested: row.minor_dossier_requested,
    missingPersonCourtRuled: row.missing_person_court_ruled,
    victims: row.work_accident_victims.map((victim) => ({
      id: victim.id,
      consequence: victim.consequence,
      registration: victimRegistration(victim),
      incapacityPeriods: victimPeriods(victim),
    })),
  };
  const signedDeclaration =
    declaration &&
    (declaration.state === 'signed' || declaration.state === 'in_dossier') &&
    declaration.signed_pdf_path;
  const fileBacked: Record<FileBackedStep, string | null> = {
    itm_report: itmReport?.ready_at ?? null,
    minor_report: minorReport?.ready_at ?? null,
    medical_declaration: declaration
      ? ((signedDeclaration ? declaration.signed_at : declaration.paper_original_uploaded_at) ??
        declaration.requested_at)
      : null,
  };
  const records: Pick<
    WorkAccidentCase['steps'][number],
    'step' | 'victimId' | 'completedAt' | 'note' | 'extendedDueOn'
  >[] = row.work_accident_steps.map((record) => ({
    step: record.step,
    victimId: record.victim_id,
    completedAt: isFileBackedStep(record.step) ? fileBacked[record.step] : record.completed_at,
    note: record.note,
    extendedDueOn: record.extended_due_on,
  }));
  for (const step of fileBackedSteps) {
    const completedAt = fileBacked[step];
    if (completedAt && !records.some((record) => record.step === step))
      records.push({ step, completedAt, victimId: null, note: null, extendedDueOn: null });
  }
  const canArchiveDeclaration =
    Boolean(declaration) && currentFiles.some(({ purpose }) => purpose === 'medical_certificate');
  return { facts, steps: workAccidentStepStates(facts, records, now), canArchiveDeclaration };
}

function caseSummary(
  row: CaseListRow,
  stepList: WorkAccidentCase['steps']
): WorkAccidentCaseSummary {
  const open = row.ending === 'none' && row.deleting_at === null;
  return {
    id: row.id,
    kind: row.kind,
    occurredAt: row.occurred_at,
    description: row.description,
    suggestedRoute: row.suggested_route,
    route: row.route_override ?? row.suggested_route,
    routeOverride: row.route_override === 'itm' ? row.route_override : null,
    ending: row.ending,
    deletingAt: row.deleting_at,
    nextStep: open ? nextWorkAccidentStep(stepList) : null,
    nearestDeadline: open ? nearestWorkAccidentDeadline(stepList) : null,
    victims: row.work_accident_victims.map((victim) => ({
      id: victim.id,
      displayName: victimDisplayName(victim),
      consequence: victim.consequence,
    })),
  };
}

export function toWorkAccidentSummary(row: CaseListRow, now: Date) {
  return caseSummary(row, caseState(row, now).steps);
}

export async function loadWorkAccidentOverview(
  db: DataClient,
  clientId: string,
  now: Date
): Promise<WorkAccidentOverview> {
  const rows = await listWorkAccidentRows(db, clientId, { openOnly: true });
  if (rows.length === 0) return null;
  const nearest = nearestWorkAccidentDeadline(rows.flatMap((row) => caseState(row, now).steps));
  return {
    openCount: rows.length,
    nearest: nearest?.dueOn
      ? {
          step: nearest.step,
          dueOn: nearest.dueOn,
          dueAt: nearest.dueAt,
          overdue: nearest.state === 'overdue',
        }
      : null,
  };
}

function toPlace(row: CaseDetailRow): WorkAccidentPlace {
  const workplace = row.client_workplaces;
  if (row.workplace_id) {
    return {
      type: 'client_workplace',
      workplaceId: row.workplace_id,
      name: workplace?.name ?? '',
      countyCode: (workplace?.county_code ?? null) as CountyCode | null,
      archived: workplace?.archived_at != null,
    };
  }
  return {
    type: 'other',
    companyName: row.outside_company_name!,
    address: row.outside_address!,
    countyCode: row.outside_county_code as CountyCode | null,
  };
}

export function toEvidence(row: EvidenceRow): WorkAccidentEvidence {
  return {
    id: row.id,
    replacesId: row.replaces_id,
    fileName: row.original_file_name,
    explanation: row.explanation,
    dossierSection: workAccidentDossierEvidenceSectionSchema
      .nullable()
      .parse(row.dossier_section ?? null),
    purpose: workAccidentEvidencePurposeSchema.nullable().parse(row.purpose ?? null),
    reportNumber: row.report_number ?? null,
    reportReceivedOn: row.report_received_on ?? null,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    uploadedBy: row.uploaded_by,
    state: row.deleting_at ? 'deleting' : row.ready_at ? 'ready' : 'pending',
    lockedAt: row.locked_at,
    createdAt: row.created_at,
  };
}

export function toSending(row: SendingRow): WorkAccidentSending {
  return {
    id: row.id,
    step: row.step,
    victimId: row.victim_id,
    sentOn: row.sent_on,
    recipient: row.recipient,
    channel: row.channel,
    registrationNumber: row.registration_number,
    answer: row.answer,
    answerNote: row.answer_note,
    evidenceFileIds: row.work_accident_sending_files.map((link) => link.evidence_file_id),
    documentRevisionIds: row.work_accident_sending_documents.map((link) => link.revision_id),
    createdAt: row.created_at,
  };
}

function toCommissionMember(
  row: CaseDetailRow['work_accident_commission_members'][number]
): WorkAccidentCommissionMember {
  return {
    id: row.id,
    role: row.role,
    sortOrder: row.sort_order,
    person: row.user_id
      ? { type: 'organization_member', userId: row.user_id }
      : { type: 'named', name: row.name!, jobTitle: row.job_title! },
  };
}

function toStatementSummary(
  row: CaseDetailRow['work_accident_statements'][number]
): WorkAccidentStatementSummary {
  return {
    id: row.id,
    declarant: row.employee_id
      ? {
          type: 'employee',
          employeeId: row.employee_id,
          displayName: row.employees
            ? `${row.employees.first_name} ${row.employees.last_name}`
            : '',
        }
      : {
          type: 'outside',
          displayName: row.outside_name!,
          employerName: row.outside_employer_name!,
        },
    victimId: row.victim_id,
    role: row.role,
    state: row.state,
    requestedAt: row.requested_at,
    signedAt: row.signed_at,
    filedAt: row.filed_at,
    voidedAt: row.voided_at,
  };
}

export function toWorkAccident(row: CaseDetailRow, now: Date): WorkAccidentCase {
  const { facts, steps: stepList, canArchiveDeclaration } = caseState(row, now);
  const sendings = row.work_accident_sendings
    .map(toSending)
    .sort((a, b) => b.sentOn.localeCompare(a.sentOn) || b.createdAt.localeCompare(a.createdAt));
  const communicationSent =
    row.communication_completed_at !== null ||
    sendings.some((sending) => sending.step === 'communication');
  return {
    ...caseSummary(row, stepList),
    ...facts,
    clientId: row.client_id,
    place: toPlace(row),
    exactPlace: row.exact_place,
    hoursWorked: row.hours_worked,
    shiftsWorked: row.shifts_worked,
    unitCaen: row.unit_caen,
    ownershipForm: row.ownership_form,
    closedAt: row.closed_at,
    availableEndings: availableWorkAccidentEndings(facts, stepList, communicationSent).filter(
      (ending) => ending !== 'declaration_archived' || canArchiveDeclaration
    ),
    victims: row.work_accident_victims.map(toVictim),
    steps: stepList,
    commission: row.work_accident_commission_members
      .map(toCommissionMember)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    commissionWarnings:
      facts.route === 'commission' &&
      row.work_accident_commission_members.length < minimumWorkAccidentCommissionSize
        ? ['commission_too_small']
        : [],
    statements: row.work_accident_statements
      .map(toStatementSummary)
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt) || a.id.localeCompare(b.id)),
    sendings,
    files: row.work_accident_evidence_files
      .map(toEvidence)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findSending(db: DataClient, caseId: string, sendingId: string) {
  const { data, error } = await db
    .from('work_accident_sendings')
    .select(sendingColumns)
    .eq('case_id', caseId)
    .eq('id', sendingId)
    .single();
  if (error) throw fromDatabaseError(error, 'read accident sending');
  return toSending(data);
}
