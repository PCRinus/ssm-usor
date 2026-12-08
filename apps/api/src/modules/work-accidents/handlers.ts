import type { RouteHandler } from '@hono/zod-openapi';
import {
  suggestWorkAccidentRoute,
  type UpdateWorkAccidentRequest,
  type WorkAccidentCase,
  workAccidentErrorReasons,
  type WorkAccidentStepKey,
  type WorkAccidentVictimInput,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';

import type { Database, Json } from '../../database.types';
import { createAdminClient } from '../../lib/admin-db';
import { createDataClient, type DataClient, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { sentColumns } from '../../lib/partial-update';
import { requireClient, requireWritableClient } from '../clients/lookup';
import {
  type CaseDetailRow,
  findSending,
  findWorkAccident,
  isFileBackedStep,
  listWorkAccidentRows,
  sendingColumns,
  toSending,
  toWorkAccident,
  toWorkAccidentSummary,
} from './cases';
import {
  evidenceUnavailable,
  invalidStep,
  workAccidentChanged,
  workAccidentClosed,
  workAccidentDatabaseError,
} from './errors';
import { eventRegisterState } from './registers';
import type {
  closeWorkAccidentRoute,
  createWorkAccidentRoute,
  createWorkAccidentSendingRoute,
  getWorkAccidentRoute,
  listWorkAccidentsRoute,
  reopenWorkAccidentRoute,
  replaceWorkAccidentCommissionRoute,
  updateWorkAccidentRoute,
  updateWorkAccidentSendingRoute,
  updateWorkAccidentStepRoute,
} from './routes';

function caseChanges(body: Omit<UpdateWorkAccidentRequest, 'expectedUpdatedAt'>) {
  const place = body.place;
  return sentColumns({
    kind: body.kind,
    occurred_at: body.occurredAt,
    workplace_id: place && (place.type === 'client_workplace' ? place.workplaceId : null),
    outside_company_name: place && (place.type === 'other' ? place.companyName : null),
    outside_address: place && (place.type === 'other' ? place.address : null),
    outside_county_code: place && (place.type === 'other' ? place.countyCode : null),
    exact_place: body.exactPlace,
    description: body.description,
    route_override: body.routeOverride,
    hours_worked: body.hoursWorked,
    shifts_worked: body.shiftsWorked,
    unit_caen: body.unitCaen,
    ownership_form: body.ownershipForm,
    scene_changed: body.sceneChanged,
    minor_statements_taken: body.minorStatementsTaken,
    minor_dossier_requested: body.minorDossierRequested,
    missing_person_court_ruled: body.missingPersonCourtRuled,
    investigation_ended_on: body.investigationEndedOn,
    dossier_returned_on: body.dossierReturnedOn,
    itm_approval_received_on: body.itmApprovalReceivedOn,
    itm_report_received_on: body.itmReportReceivedOn,
  });
}

function victimChanges(
  input: WorkAccidentVictimInput,
  current?: CaseDetailRow['work_accident_victims'][number]
) {
  const { person, registration } = input;
  const defaultEmployer = person.type === 'outside' ? person.employerName : null;
  const registeringEmployer = registration
    ? registration.type === 'other_employer'
      ? registration.employerName
      : null
    : current
      ? current.registering_employer_name
      : defaultEmployer;
  return sentColumns({
    id: input.id,
    employee_id: person.type === 'employee' ? person.employeeId : null,
    outside_name: person.type === 'outside' ? person.name : null,
    outside_cnp:
      person.type === 'outside'
        ? person.cnp === undefined
          ? (current?.outside_cnp ?? null)
          : person.cnp
        : null,
    outside_employer_name: defaultEmployer,
    consequence: input.consequence,
    registering_employer_name: registeringEmployer,
    worker_facts_override: input.workerFactsOverride,
    periods: input.incapacityPeriods?.map(({ startedOn, endedOn, outcome }) => ({
      started_on: startedOn,
      ended_on: endedOn,
      outcome,
    })),
  });
}

async function requireOpenCase(db: DataClient, clientId: string, caseId: string) {
  await requireWritableClient(db, clientId, { lead: 'refused' });
  const current = await findWorkAccident(db, clientId, caseId);
  if (current.ending !== 'none') throw workAccidentClosed();
  return current;
}

async function readCase(c: Context<ApiEnv>, db: DataClient, clientId: string, caseId: string) {
  const row = await findWorkAccident(db, clientId, caseId);
  const accident = toWorkAccident(row, new Date());
  if (accident.steps.some(({ step }) => step === 'registers')) {
    accident.registerState =
      row.ending === 'registered' ||
      row.last_closed_at ||
      accident.sendings.some(({ step }) => step === 'fiam')
        ? await eventRegisterState(db, clientId, caseId)
        : 'pending';
  }
  const teamIds = accident.commission.flatMap(({ person }) =>
    person.type === 'organization_member' ? [person.userId] : []
  );
  if (teamIds.length === 0) return { case: accident };
  // Former team members' profiles are outside the roster's RLS scope. Only look up names for
  // seats of the case already read under the caller's RLS.
  const { data, error } = await createAdminClient(c)
    .from('profiles')
    .select('user_id, full_name')
    .in('user_id', teamIds);
  if (error) throw fromDatabaseError(error, 'read accident commission names');
  const names = new Map(data.map(({ user_id, full_name }) => [user_id, full_name]));
  const commission = accident.commission.map((member) => ({
    ...member,
    displayName:
      member.person.type === 'organization_member' ? names.get(member.person.userId) : undefined,
  }));
  return { case: { ...accident, commission } };
}

async function saveCase(
  c: Context<ApiEnv>,
  db: DataClient,
  clientId: string,
  current: CaseDetailRow | null,
  changes: Json,
  victims: Json,
  expectedUpdatedAt = current?.updated_at ?? null
) {
  // Supabase's generated RPC types omit nullability even when the SQL deliberately accepts nulls.
  const args = {
    p_client_id: clientId,
    p_case_id: current?.id ?? null,
    p_expected_updated_at: expectedUpdatedAt,
    p_changes: changes,
    p_victims: victims,
  } as Database['public']['Functions']['save_work_accident']['Args'];
  const { data, error } = await db.rpc('save_work_accident', args);
  if (error) throw workAccidentDatabaseError(error, 'save accident case');
  return readCase(c, db, clientId, data);
}

function requireStep(
  accident: WorkAccidentCase,
  key: WorkAccidentStepKey,
  victimId?: string | null
) {
  const found = accident.steps.find(
    (step) => step.step === key && step.victimId === (victimId ?? null)
  );
  if (!found) throw invalidStep();
  return found;
}

export const listWorkAccidents: RouteHandler<typeof listWorkAccidentsRoute, ApiEnv> = async (c) => {
  const { clientId } = c.req.valid('param');
  const db = createDataClient(c);
  await requireClient(db, clientId);
  const rows = await listWorkAccidentRows(db, clientId, {
    includeDeleting: c.get('membership').role === 'owner',
  });
  const now = new Date();
  return c.json({ items: rows.map((row) => toWorkAccidentSummary(row, now)) }, 200);
};

export const getWorkAccident: RouteHandler<typeof getWorkAccidentRoute, ApiEnv> = async (c) => {
  const { clientId, caseId } = c.req.valid('param');
  return c.json(await readCase(c, createDataClient(c), clientId, caseId), 200);
};

export const createWorkAccident: RouteHandler<typeof createWorkAccidentRoute, ApiEnv> = async (
  c
) => {
  const { clientId } = c.req.valid('param');
  const body = c.req.valid('json');
  const db = createDataClient(c);
  await requireWritableClient(db, clientId, { lead: 'refused' });
  const result = await saveCase(
    c,
    db,
    clientId,
    null,
    {
      ...caseChanges(body),
      start: body.start,
      suggested_route: suggestWorkAccidentRoute(body.kind, body.victims),
    },
    body.victims.map((victim) => victimChanges(victim))
  );
  return c.json(result, 201);
};

export const updateWorkAccident: RouteHandler<typeof updateWorkAccidentRoute, ApiEnv> = async (
  c
) => {
  const { clientId, caseId } = c.req.valid('param');
  const body = c.req.valid('json');
  const db = createDataClient(c);
  const current = await requireOpenCase(db, clientId, caseId);
  if (
    body.itmReportReceivedOn !== undefined &&
    (current.itm_followup_at ||
      current.work_accident_evidence_files.some(({ purpose }) => purpose === 'itm_report'))
  )
    throw invalidStep();
  const victimsById = new Map(current.work_accident_victims.map((victim) => [victim.id, victim]));
  const result = await saveCase(
    c,
    db,
    clientId,
    current,
    {
      ...caseChanges(body),
      suggested_route: suggestWorkAccidentRoute(
        body.kind ?? current.kind,
        body.victims ?? current.work_accident_victims
      ),
    },
    body.victims?.map((victim) =>
      victimChanges(victim, victim.id ? victimsById.get(victim.id) : undefined)
    ) ?? null,
    body.expectedUpdatedAt
  );
  return c.json(result, 200);
};

export const replaceWorkAccidentCommission: RouteHandler<
  typeof replaceWorkAccidentCommissionRoute,
  ApiEnv
> = async (c) => {
  const { clientId, caseId } = c.req.valid('param');
  const { members, expectedUpdatedAt } = c.req.valid('json');
  const db = createDataClient(c);
  await requireWritableClient(db, clientId, { lead: 'refused' });
  const { error } = await db.rpc('replace_work_accident_commission', {
    p_client_id: clientId,
    p_case_id: caseId,
    p_expected_updated_at: expectedUpdatedAt,
    p_members: members.map(({ person, role }) =>
      person.type === 'organization_member'
        ? { role, user_id: person.userId }
        : { role, name: person.name, job_title: person.jobTitle }
    ),
  });
  if (error) throw workAccidentDatabaseError(error, 'replace accident commission');
  return c.json(await readCase(c, db, clientId, caseId), 200);
};

export const updateWorkAccidentStep: RouteHandler<
  typeof updateWorkAccidentStepRoute,
  ApiEnv
> = async (c) => {
  const { clientId, caseId, step } = c.req.valid('param');
  const body = c.req.valid('json');
  const db = createDataClient(c);
  const now = new Date();
  const current = await requireOpenCase(db, clientId, caseId);
  const currentStep = requireStep(toWorkAccident(current, now), step, body.victimId);
  if (
    body.completed !== undefined &&
    (step === 'itm_report' || step === 'minor_report' || step === 'medical_declaration')
  )
    throw invalidStep();
  const note = body.note === undefined ? currentStep.note : body.note;
  const extendedDueOn =
    body.extendedDueOn === undefined ? currentStep.extendedDueOn : body.extendedDueOn;
  if (body.extendedDueOn !== undefined && step !== 'investigation') throw invalidStep();
  if (extendedDueOn && !note) {
    throw new ApiError('validation_error', 'An investigation extension needs a note.', [
      { path: 'note', message: 'Enter the reason or approval for the extension.' },
    ]);
  }
  const completedAt = isFileBackedStep(step)
    ? null
    : body.completed === undefined
      ? currentStep.completedAt
      : body.completed
        ? (currentStep.completedAt ?? now.toISOString())
        : null;
  const { error } = await db.rpc('save_work_accident_step', {
    p_client_id: clientId,
    p_case_id: caseId,
    p_expected_updated_at: current.updated_at,
    p_step: step,
    p_victim_id: currentStep.victimId,
    p_note: note,
    p_completed_at: completedAt,
    p_extended_due_on: extendedDueOn,
  } as Database['public']['Functions']['save_work_accident_step']['Args']);
  if (error) throw workAccidentDatabaseError(error, 'save accident step');
  return c.json(await readCase(c, db, clientId, caseId), 200);
};

export const createWorkAccidentSending: RouteHandler<
  typeof createWorkAccidentSendingRoute,
  ApiEnv
> = async (c) => {
  const { clientId, caseId } = c.req.valid('param');
  const body = c.req.valid('json');
  const db = createDataClient(c);
  const current = await requireOpenCase(db, clientId, caseId);
  requireStep(toWorkAccident(current, new Date()), body.step, body.victimId);
  const { data, error } = await db.rpc('add_work_accident_sending', {
    p_client_id: clientId,
    p_case_id: caseId,
    p_expected_updated_at: current.updated_at,
    p_evidence_file_ids: body.evidenceFileIds ?? [],
    p_document_revision_ids: body.documentRevisionIds ?? [],
    p_sending: {
      step: body.step,
      victim_id: body.victimId,
      sent_on: body.sentOn,
      recipient: body.recipient,
      channel: body.channel,
      registration_number: body.registrationNumber,
      answer: body.answer,
      answer_note: body.answerNote,
    },
  });
  if (error) throw workAccidentDatabaseError(error, 'record accident sending');
  return c.json({ sending: await findSending(db, caseId, data) }, 201);
};

export const updateWorkAccidentSending: RouteHandler<
  typeof updateWorkAccidentSendingRoute,
  ApiEnv
> = async (c) => {
  const { clientId, caseId, sendingId } = c.req.valid('param');
  const { registrationNumber, answer, answerNote } = c.req.valid('json');
  const db = createDataClient(c);
  await requireOpenCase(db, clientId, caseId);
  const { data, error } = await db
    .from('work_accident_sendings')
    .update(
      sentColumns({ registration_number: registrationNumber, answer, answer_note: answerNote })
    )
    .eq('client_id', clientId)
    .eq('case_id', caseId)
    .eq('id', sendingId)
    .select(sendingColumns)
    .maybeSingle();
  if (error) throw workAccidentDatabaseError(error, 'update accident sending');
  if (!data) throw new ApiError('not_found', 'This sending does not exist in the accident case.');
  return c.json({ sending: toSending(data) }, 200);
};

function requireVersion(row: CaseDetailRow, expectedUpdatedAt: string) {
  if (Date.parse(row.updated_at) !== Date.parse(expectedUpdatedAt)) throw workAccidentChanged();
}

async function saveEnding(
  c: Context<ApiEnv>,
  db: DataClient,
  clientId: string,
  row: CaseDetailRow,
  ending: WorkAccidentCase['ending'],
  expectedUpdatedAt: string,
  now: Date
) {
  const { data, error } = await db
    .from('work_accident_cases')
    .update({ ending, closed_at: ending === 'none' ? null : now.toISOString() })
    .eq('client_id', clientId)
    .eq('id', row.id)
    .eq('updated_at', expectedUpdatedAt)
    .is('deleting_at', null)
    .select('id')
    .maybeSingle();
  if (error) throw workAccidentDatabaseError(error, 'set accident ending');
  if (!data) throw workAccidentChanged();
  return readCase(c, db, clientId, row.id);
}

export const closeWorkAccident: RouteHandler<typeof closeWorkAccidentRoute, ApiEnv> = async (c) => {
  const { clientId, caseId } = c.req.valid('param');
  const { ending, expectedUpdatedAt } = c.req.valid('json');
  const db = createDataClient(c);
  const current = await requireOpenCase(db, clientId, caseId);
  requireVersion(current, expectedUpdatedAt);
  const now = new Date();
  if (!toWorkAccident(current, now).availableEndings.includes(ending)) {
    throw ApiError.conflict(
      workAccidentErrorReasons.endingUnavailable,
      'This ending does not apply to the current case state.'
    );
  }
  const pendingUploadCutoff = now.getTime() - 10 * 60 * 1000;
  if (
    current.work_accident_evidence_files.some(
      (file) =>
        file.deleting_at || (!file.ready_at && Date.parse(file.created_at) >= pendingUploadCutoff)
    )
  )
    throw evidenceUnavailable();
  return c.json(await saveEnding(c, db, clientId, current, ending, expectedUpdatedAt, now), 200);
};

export const reopenWorkAccident: RouteHandler<typeof reopenWorkAccidentRoute, ApiEnv> = async (
  c
) => {
  const { clientId, caseId } = c.req.valid('param');
  const { expectedUpdatedAt } = c.req.valid('query');
  const db = createDataClient(c);
  await requireWritableClient(db, clientId, { lead: 'refused' });
  const current = await findWorkAccident(db, clientId, caseId);
  if (current.ending === 'none') return c.json(await readCase(c, db, clientId, caseId), 200);
  requireVersion(current, expectedUpdatedAt);
  return c.json(
    await saveEnding(c, db, clientId, current, 'none', expectedUpdatedAt, new Date()),
    200
  );
};
