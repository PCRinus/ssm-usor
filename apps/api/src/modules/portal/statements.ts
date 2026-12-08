import type { RouteHandler } from '@hono/zod-openapi';
import {
  type PortalStatement,
  type PortalStatementSigningBlock,
  type PortalStatementSummary,
  type StatementDraft,
  statementFieldCanBeOmitted,
  workAccidentStatementErrorReasons,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';

import type { Database, Json } from '../../database.types';
import { createAdminClient } from '../../lib/admin-db';
import { createDataClient, fromDatabaseError } from '../../lib/db';
import { type ApiEnv, appOrigin } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { createAdminFileStore } from '../../lib/files';
import {
  createPortalReadClient,
  employeeOfParticipation,
  type Participation,
  participationOf,
} from '../../lib/participant';
import { getStatementAgreement } from '../signing/agreement-state';
import { addressHint } from '../signing/session-signing';
import { signerContact } from '../signing/signers';
import { smsSenderOf } from '../sms-usage/sender';
import { workAccidentDatabaseError } from '../work-accidents/errors';
import { declaredDetailsOf } from '../work-accidents/statement-document';
import type {
  getPortalStatementRoute,
  listPortalStatementsRoute,
  reportPortalStatementCorrectionRoute,
  savePortalStatementDraftRoute,
  uploadPortalStatementIdPhotoRoute,
} from './statement-routes';

type StatementRow = Database['public']['Tables']['work_accident_statements']['Row'];

const caseColumns = `work_accident_cases!work_accident_statements_case(occurred_at, ending, deleting_at,
  outside_company_name, client_workplaces!work_accident_cases_workplace_in_client(name),
  work_accident_victims(outside_name, employees(first_name, last_name)))`;

type CaseOfStatement = {
  occurred_at: string;
  ending: string;
  deleting_at: string | null;
  outside_company_name: string | null;
  client_workplaces: { name: string } | null;
  work_accident_victims: {
    outside_name: string | null;
    employees: { first_name: string; last_name: string } | null;
  }[];
};
type OwnStatement = StatementRow & { work_accident_cases: CaseOfStatement };

const shownStates: StatementRow['state'][] = ['requested', 'signed', 'in_dossier'];

const notFound = () => new ApiError('not_found', 'This statement is not asked of you.');
const notAwaiting = () =>
  ApiError.conflict(
    workAccidentStatementErrorReasons.notAwaiting,
    'The statement is signed, voided, or its case is closed.'
  );

async function ownStatements(c: Context<ApiEnv>, participation: Participation, id?: string) {
  const { clientId, employeeId } = employeeOfParticipation(participation);
  let query = createPortalReadClient(c)
    .from('work_accident_statements')
    .select(`*, ${caseColumns}`)
    .eq('client_id', clientId)
    .eq('organization_id', participation.organizationId)
    .eq('employee_id', employeeId)
    .in('state', shownStates);
  if (id) query = query.eq('id', id);
  const { data, error } = await query.order('requested_at', { ascending: false });
  if (error) throw fromDatabaseError(error, 'portal statements');
  return (data as unknown as OwnStatement[]).filter(
    (row) => row.work_accident_cases.deleting_at === null
  );
}

async function ownStatement(c: Context<ApiEnv>, participantId: string, statementId: string) {
  const participation = participationOf(c, participantId);
  const [row] = await ownStatements(c, participation, statementId);
  if (!row) throw notFound();
  return { participation, row };
}

const editable = (row: OwnStatement) =>
  row.state === 'requested' && row.work_accident_cases.ending === 'none';

async function requesterNames(c: Context<ApiEnv>, rows: OwnStatement[]) {
  const ids = [...new Set(rows.map((row) => row.requested_by).filter((id) => id !== null))];
  if (ids.length === 0) return new Map<string, string>();
  const { data, error } = await createPortalReadClient(c)
    .from('profiles')
    .select('user_id, full_name')
    .in('user_id', ids);
  if (error) throw fromDatabaseError(error, 'portal statement requesters');
  return new Map(data.map((row) => [row.user_id, row.full_name?.trim() ?? '']));
}

function toSummary(row: OwnStatement, names: Map<string, string>): PortalStatementSummary {
  return {
    id: row.id,
    role: row.role,
    state: row.state,
    occurredAt: row.work_accident_cases.occurred_at,
    requestedAt: row.requested_at,
    requestedByName: (row.requested_by && names.get(row.requested_by)) || null,
    signedAt: row.signed_at,
  };
}

export const listPortalStatements: RouteHandler<typeof listPortalStatementsRoute, ApiEnv> = async (
  c
) => {
  const { participantId } = c.req.valid('param');
  const participation = participationOf(c, participantId);
  if (!participation.employeeId) return c.json({ items: [] }, 200);
  const rows = (await ownStatements(c, participation)).sort(
    (a, b) =>
      Number(b.state === 'requested') - Number(a.state === 'requested') ||
      b.requested_at.localeCompare(a.requested_at)
  );
  const names = await requesterNames(c, rows);
  return c.json({ items: rows.map((row) => toSummary(row, names)) }, 200);
};

type Missing = StatementDraft['missingWorkerFields'];

async function signingOf(
  c: Context<ApiEnv>,
  participation: Participation
): Promise<PortalStatement['signing']> {
  const contact = await signerContact(createAdminClient(c), {
    accountId: c.get('user').id,
    clientId: participation.clientId,
    place: 'portal',
  });
  const { employeeId } = employeeOfParticipation(participation);
  const agreement = await getStatementAgreement(createPortalReadClient(c), employeeId);
  if (!contact)
    return {
      channel: null,
      addressHint: null,
      blocked: agreement === 'agreement_withdrawn' ? agreement : 'no_address',
    };
  let blocked: PortalStatementSigningBlock | null = null;
  if (contact.channel === 'sms') {
    const refusal = await smsSenderOf(c).gate(participation.organizationId, contact.address);
    if (refusal === 'sms_trial') blocked = 'sms_on_trial';
    else if (refusal) blocked = 'no_address';
  }
  return {
    channel: contact.channel,
    addressHint: addressHint(contact.channel, contact.address),
    blocked: agreement === 'agreement_withdrawn' ? agreement : (blocked ?? agreement),
  };
}

async function workerOf(c: Context<ApiEnv>, participation: Participation) {
  const { clientId, employeeId } = employeeOfParticipation(participation);
  const { data, error } = await createPortalReadClient(c)
    .from('employees')
    .select(
      'last_name, first_name, cnp, birth_date, birth_place, home_address, qualification, job_title, hired_at, client_workplaces!employees_workplace_in_client(name)'
    )
    .eq('id', employeeId)
    .eq('client_id', clientId)
    .single();
  if (error) throw fromDatabaseError(error, 'portal statement worker');
  return data as typeof data & { client_workplaces: { name: string } | null };
}

async function toStatement(
  c: Context<ApiEnv>,
  participation: Participation,
  row: OwnStatement
): Promise<PortalStatement> {
  const [names, worker, signing] = await Promise.all([
    requesterNames(c, [row]),
    workerOf(c, participation),
    signingOf(c, participation),
  ]);
  const accident = row.work_accident_cases;
  const missing = (row.missing_worker_fields ?? {}) as Missing;
  return {
    ...toSummary(row, names),
    clientName: participation.clientName,
    event: {
      occurredAt: accident.occurred_at,
      place: accident.client_workplaces?.name ?? accident.outside_company_name,
      involved: accident.work_accident_victims.map((victim) =>
        victim.employees
          ? `${victim.employees.first_name} ${victim.employees.last_name}`
          : (victim.outside_name ?? '')
      ),
    },
    declarant: {
      lastName: worker.last_name,
      firstName: worker.first_name,
      cnp: worker.cnp,
      birthDate: worker.birth_date,
      birthPlace: worker.birth_place,
      homeAddress: worker.home_address,
      profession: worker.qualification,
      employer: participation.clientName,
      employedSince: worker.hired_at,
      jobTitle: worker.job_title,
      workplace: worker.client_workplaces?.name ?? null,
    },
    draft: {
      parentOneFirstName: row.parent_one_first_name,
      parentTwoFirstName: row.parent_two_first_name,
      idDocumentType: row.id_document_type,
      idDocumentSeries: row.id_document_series,
      idDocumentNumber: row.id_document_number,
      idDocumentIssuer: row.id_document_issuer,
      idDocumentIssuedOn: row.id_document_issued_on,
      missingWorkerFields: missing,
      declaredDetails: declaredDetailsOf(row.declared_details),
      statementText: row.statement_text,
    },
    idPhotoUploaded: row.id_photo_path !== null,
    correctionReportedAt: row.correction_reported_at,
    signing,
  };
}

export const getPortalStatement: RouteHandler<typeof getPortalStatementRoute, ApiEnv> = async (
  c
) => {
  const { participantId, statementId } = c.req.valid('param');
  const { participation, row } = await ownStatement(c, participantId, statementId);
  return c.json({ statement: await toStatement(c, participation, row) }, 200);
};

/** Only what the worker record leaves blank is the declarant's to give. */
async function blanksOnly(c: Context<ApiEnv>, participation: Participation, given: Missing) {
  const worker = await workerOf(c, participation);
  const held = {
    cnp: worker.cnp,
    birthDate: worker.birth_date,
    birthPlace: worker.birth_place,
    homeAddress: worker.home_address,
    profession: worker.qualification,
  };
  return Object.fromEntries(
    Object.entries(given).filter(([key]) => !held[key as keyof typeof held])
  ) as Missing;
}

export const savePortalStatementDraft: RouteHandler<
  typeof savePortalStatementDraftRoute,
  ApiEnv
> = async (c) => {
  const { participantId, statementId } = c.req.valid('param');
  const draft = c.req.valid('json');
  const { participation, row } = await ownStatement(c, participantId, statementId);
  if (!editable(row)) throw notAwaiting();
  const missing = await blanksOnly(c, participation, draft.missingWorkerFields);
  // As the participant: the row's policy and trigger let them change only the draft's columns.
  const { error } = await createDataClient(c)
    .from('work_accident_statements')
    .update({
      parent_one_first_name: draft.parentOneFirstName,
      parent_two_first_name: draft.parentTwoFirstName,
      id_document_type: draft.idDocumentType,
      id_document_series: draft.idDocumentSeries,
      id_document_number: draft.idDocumentNumber,
      id_document_issuer: draft.idDocumentIssuer,
      id_document_issued_on: draft.idDocumentIssuedOn,
      missing_worker_fields: missing as Json,
      declared_details: {
        ...draft.declaredDetails,
        notApplicable: [...new Set(draft.declaredDetails.notApplicable)].filter((field) =>
          statementFieldCanBeOmitted(field, draft.idDocumentType)
        ),
      } as { [key: string]: Json },
      statement_text: draft.statementText,
    })
    .eq('id', row.id)
    .eq('state', 'requested');
  if (error) throw workAccidentDatabaseError(error, 'save statement draft');
  const [saved] = await ownStatements(c, participation, row.id);
  return c.json({ statement: await toStatement(c, participation, saved!) }, 200);
};

export const reportPortalStatementCorrection: RouteHandler<
  typeof reportPortalStatementCorrectionRoute,
  ApiEnv
> = async (c) => {
  const { participantId, statementId } = c.req.valid('param');
  const { note } = c.req.valid('json');
  const { participation, row } = await ownStatement(c, participantId, statementId);
  if (!editable(row)) throw notAwaiting();
  const admin = createAdminClient(c);
  const { error } = await admin
    .from('work_accident_statements')
    .update({ correction_reported_at: new Date().toISOString(), correction_note: note })
    .eq('id', row.id)
    .eq('state', 'requested');
  if (error) throw workAccidentDatabaseError(error, 'report statement correction');

  if (row.requested_by && c.env.MAIL) {
    const account = await admin.auth.admin.getUserById(row.requested_by);
    const to = account.data.user?.email;
    if (to) {
      const worker = await workerOf(c, participation);
      // The note stays in the app: the email names who wrote and where, not what.
      await c.env.MAIL.sendStatementCorrection({
        to,
        declarantName: `${worker.first_name} ${worker.last_name}`,
        clientName: participation.clientName,
        caseUrl: new URL(
          `/clienti/${row.client_id}/accidente-de-munca/${row.case_id}`,
          appOrigin(c.env)
        ).href,
      }).catch((failure: unknown) => {
        console.error(
          `Statement correction email failed: ${failure instanceof Error ? failure.name : 'unknown'}`
        );
      });
    }
  }
  const [saved] = await ownStatements(c, participation, row.id);
  return c.json({ statement: await toStatement(c, participation, saved!) }, 200);
};

function photoTypeOf(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if ([0x89, 0x50, 0x4e, 0x47].every((byte, index) => bytes[index] === byte)) return 'image/png';
  const box = new TextDecoder().decode(bytes.slice(4, 12));
  if (box.startsWith('ftyp')) {
    const brand = box.slice(4);
    if (['heic', 'heix', 'heim', 'heis'].includes(brand)) return 'image/heic';
    if (['mif1', 'msf1', 'heif'].includes(brand)) return 'image/heif';
  }
  return null;
}

export const uploadPortalStatementIdPhoto: RouteHandler<
  typeof uploadPortalStatementIdPhotoRoute,
  ApiEnv
> = async (c) => {
  const { participantId, statementId } = c.req.valid('param');
  const { row } = await ownStatement(c, participantId, statementId);
  if (!editable(row) || row.id_photo_deleted_at) throw notAwaiting();
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  const type = photoTypeOf(bytes);
  if (!type) {
    throw new ApiError(
      'validation_error',
      'The photo must be a JPEG, PNG or HEIC image.',
      undefined,
      workAccidentStatementErrorReasons.photoInvalid
    );
  }
  const path = `${row.storage_prefix}/id-photo`;
  // A new photo replaces the last; the participant's token may add the object but not remove it.
  const files = createAdminFileStore(c);
  if (row.id_photo_path) await files.removeStatementObjects([path]);
  await files.writeStatementObject(path, bytes, type);
  if (!row.id_photo_path) {
    const { error } = await createDataClient(c)
      .from('work_accident_statements')
      .update({ id_photo_path: path })
      .eq('id', row.id)
      .eq('state', 'requested');
    if (error) {
      await files.removeStatementObjects([path]).catch(() => undefined);
      throw workAccidentDatabaseError(error, 'keep statement ID photo');
    }
  }
  return c.json({ idPhotoUploaded: true as const }, 200);
};
