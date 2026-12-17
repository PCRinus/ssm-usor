import type { RouteHandler } from '@hono/zod-openapi';
import {
  type ParticipantChannel,
  type StatementDeclarantReach,
  type WorkAccidentRoute,
  type WorkAccidentStatementDetail,
  workAccidentStatementErrorReasons,
  type WorkAccidentStatementFileKind,
  type WorkAccidentStatementsResponse,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';

import type { Database } from '../../database.types';
import { createAdminClient, createLastingAdminClient } from '../../lib/admin-db';
import { createDataClient, type DataClient, fromDatabaseError } from '../../lib/db';
import { type ApiEnv, portalOrigin } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { backupProducer } from '../../lib/file-backups';
import { adminFileStore, createFileStore } from '../../lib/files';
import { sha256 } from '../../lib/hash';
import { collator } from '../../lib/romanian';
import { checkedClientFileType } from '../client-files/file-type';
import { requireWritableClient } from '../clients/lookup';
import { inviteEmployee } from '../participants/invitations';
import { portalStandings } from '../participants/standings';
import {
  type AgreementStateRow,
  getStatementAgreement,
  renewalColumns,
  statementAgreementStanding,
} from '../signing/agreement-state';
import { publishPdf } from '../signing/pdf-publication';
import { addressHint } from '../signing/session-signing';
import { contactOf, signerContact } from '../signing/signers';
import { smsRefusalError, smsSenderOf } from '../sms-usage/sender';
import { findWorkAccident } from './cases';
import {
  canFileWorkAccidentStatement,
  effectiveCaseRoute,
  isStatementFormOutdated,
  statementFilerCheck,
} from './commission';
import { workAccidentClosed, workAccidentDatabaseError } from './errors';
import type {
  getWorkAccidentStatementFileRoute,
  listWorkAccidentStatementsRoute,
  recordPaperWorkAccidentStatementRoute,
  requestWorkAccidentStatementsRoute,
  resendWorkAccidentStatementRoute,
  uploadPaperOriginalRoute,
  voidWorkAccidentStatementRoute,
} from './statement-routes';

type StatementRow = Database['public']['Tables']['work_accident_statements']['Row'];
type Employee = {
  id: string;
  first_name: string;
  last_name: string;
  job_title: string;
  email: string | null;
  phone: string | null;
  employee_signing_agreements: AgreementStateRow | AgreementStateRow[] | null;
};
type ListedStatement = StatementRow & { employees: Employee | null };

type CaseAddress = { clientId: string; caseId: string };

const statementNotFound = () =>
  new ApiError('not_found', 'This statement does not exist in the accident case.');

const notAwaiting = () =>
  ApiError.conflict(
    workAccidentStatementErrorReasons.notAwaiting,
    'The statement is not in a state that allows this.'
  );

const declarationRefused = (message: string) =>
  ApiError.conflict(workAccidentStatementErrorReasons.declarationRefused, message);

type OpenCase = Awaited<ReturnType<typeof findWorkAccident>>;

/**
 * Art. 134 (1): the worker who brought the medical certificate declares, once per case; a voided
 * declaration makes room for a new one.
 */
function checkDeclaration(
  accident: OpenCase,
  declarant: { employeeId: string } | { outsideName: string }
) {
  if (accident.start !== 'medical_certificate') {
    throw declarationRefused('Only a case started from a medical certificate asks for one.');
  }
  if (
    accident.work_accident_statements.some(
      ({ role, state }) => role === 'medical_declaration' && state !== 'voided'
    )
  ) {
    throw declarationRefused('The case already holds a declaration.');
  }
  const victim = accident.work_accident_victims.some((victim) =>
    'employeeId' in declarant
      ? victim.employee_id === declarant.employeeId
      : victim.employee_id === null
  );
  if (!victim) {
    throw ApiError.conflict(
      workAccidentStatementErrorReasons.declarationRequiresInjuredWorker,
      'The declaration is given by the injured worker.'
    );
  }
}

const typedTextMissing = () =>
  new ApiError('validation_error', 'Type the statement and count its pages.', [
    { path: 'statementText', message: 'Type the handwritten statement.' },
  ]);

const employeeColumns = `id, first_name, last_name, job_title, email, phone, employee_signing_agreements(state, text_version, storage_path, employee_signed_at, employer_signed_at, ${renewalColumns})`;

const agreementStandingOf = (employee: Pick<Employee, 'employee_signing_agreements'>) => {
  const embedded = employee.employee_signing_agreements;
  return statementAgreementStanding((Array.isArray(embedded) ? embedded[0] : embedded) ?? null);
};

async function statementRows(db: DataClient, { clientId, caseId }: CaseAddress) {
  const { data, error } = await db
    .from('work_accident_statements')
    .select(`*, employees!work_accident_statements_employee(${employeeColumns})`)
    .eq('client_id', clientId)
    .eq('case_id', caseId)
    .order('requested_at')
    .order('id');
  if (error) throw fromDatabaseError(error, 'list accident statements');
  return data as unknown as ListedStatement[];
}

async function findStatement(
  db: DataClient,
  address: CaseAddress & { statementId: string }
): Promise<ListedStatement> {
  const row = (await statementRows(db, address)).find((each) => each.id === address.statementId);
  if (!row) throw statementNotFound();
  return row;
}

function hintOf(row: ListedStatement) {
  if (!row.notified_channel || !row.employees) return null;
  const address = row.notified_channel === 'email' ? row.employees.email : row.employees.phone;
  return address ? addressHint(row.notified_channel as ParticipantChannel, address) : null;
}

function toDetail(
  row: ListedStatement,
  memberNames: Map<string, string>,
  filing: { canFile: boolean; formOutdated: boolean }
): WorkAccidentStatementDetail {
  const files: WorkAccidentStatementFileKind[] = [];
  if (row.signed_pdf_path) files.push('signed');
  if (row.typed_copy_path) files.push('typed_copy');
  if (row.paper_original_path) files.push('paper_original');
  if (row.id_photo_path && filing.canFile) files.push('id_photo');
  return {
    id: row.id,
    role: row.role,
    state: row.state,
    declarantName: row.employees
      ? `${row.employees.first_name} ${row.employees.last_name}`
      : (row.outside_name ?? ''),
    employeeId: row.employee_id,
    agreement:
      row.state === 'requested' && row.employees ? agreementStandingOf(row.employees) : null,
    declarantJobTitle: row.employees?.job_title ?? null,
    outsideEmployerName: row.outside_employer_name,
    victimId: row.victim_id,
    requestedAt: row.requested_at,
    notifiedAt: row.notified_at,
    notifiedChannel: row.notified_channel as ParticipantChannel | null,
    notifiedAddressHint: hintOf(row),
    signedAt: row.signed_at,
    filedAt: row.filed_at,
    filedByName: row.filed_by ? (memberNames.get(row.filed_by) ?? null) : null,
    voidedAt: row.voided_at,
    voidReason: row.void_reason,
    paperReceivedAt: row.paper_received_at,
    pageCount: row.page_count,
    correctionReportedAt: row.correction_reported_at,
    correctionNote: row.correction_note,
    canFile: filing.canFile,
    formOutdated: filing.formOutdated,
    files,
  };
}

async function candidatesOf(
  db: DataClient,
  { clientId, caseId }: CaseAddress
): Promise<WorkAccidentStatementsResponse['candidates']> {
  const [employees, victims, standings] = await Promise.all([
    db
      .from('employees')
      .select(`${employeeColumns}, client_workplaces!employees_workplace_in_client(name)`)
      .eq('client_id', clientId)
      .eq('status', 'active')
      .is('archived_at', null)
      .limit(5000),
    db
      .from('work_accident_victims')
      .select('id, employee_id')
      .eq('case_id', caseId)
      .not('employee_id', 'is', null),
    portalStandings(db, clientId),
  ]);
  if (employees.error) throw fromDatabaseError(employees.error, 'statement candidates');
  if (victims.error) throw fromDatabaseError(victims.error, 'statement candidate victims');
  const victimOf = new Map(victims.data.map((row) => [row.employee_id!, row.id]));
  const rows = employees.data as unknown as (Employee & {
    client_workplaces: { name: string } | null;
  })[];
  return rows
    .map((row) => {
      const agreement = agreementStandingOf(row);
      const reach: StatementDeclarantReach =
        agreement === 'withdrawn'
          ? 'withdrawn'
          : standings.has(row.id)
            ? standings.get(row.id) === 'participant'
              ? 'participant'
              : 'invited'
            : contactOf({ emails: [row.email], phones: [row.phone] })
              ? 'invitable'
              : 'unreachable';
      return {
        employeeId: row.id,
        name: `${row.first_name} ${row.last_name}`,
        jobTitle: row.job_title,
        workplace: row.client_workplaces?.name ?? null,
        victimId: victimOf.get(row.id) ?? null,
        reach,
        agreement,
      };
    })
    .sort(
      (a, b) =>
        Number(b.victimId !== null) - Number(a.victimId !== null) ||
        collator.compare(a.name, b.name)
    );
}

async function statementsResponse(
  c: Context<ApiEnv>,
  db: DataClient,
  address: CaseAddress,
  route: WorkAccidentRoute
): Promise<WorkAccidentStatementsResponse> {
  const [rows, members, canFileRow, candidates] = await Promise.all([
    statementRows(db, address),
    db.rpc('organization_member_list'),
    statementFilerCheck(db, address.caseId, route, c.get('user').id),
    candidatesOf(db, address),
  ]);
  if (members.error) throw fromDatabaseError(members.error, 'statement member names');
  const names = new Map(members.data.map((member) => [member.user_id, member.full_name]));
  return {
    statements: rows.map((row) =>
      toDetail(row, names, {
        canFile: canFileRow(row),
        formOutdated: isStatementFormOutdated(row, route),
      })
    ),
    candidates,
  };
}

async function openCase(c: Context<ApiEnv>, db: DataClient, { clientId, caseId }: CaseAddress) {
  await requireWritableClient(db, clientId, { lead: 'refused' });
  const accident = await findWorkAccident(db, clientId, caseId);
  if (accident.ending !== 'none') throw workAccidentClosed();
  return accident;
}

async function organizationName(db: DataClient, organizationId: string) {
  const { data, error } = await db
    .from('organizations')
    .select('name')
    .eq('id', organizationId)
    .single();
  if (error) throw fromDatabaseError(error, 'statement organization');
  return data.name;
}

type Delivery = { channel: ParticipantChannel } | 'sms_trial' | null;

const withdrawnAgreement = () =>
  ApiError.conflict(
    'agreement_withdrawn',
    'This worker withdrew their agreement. Take the statement on paper.'
  );

async function sendStatementRequest(
  c: Context<ApiEnv>,
  organization: { id: string; name: string },
  contact: { channel: ParticipantChannel; address: string }
): Promise<Delivery> {
  const portalUrl = portalOrigin(c.env);
  try {
    if (contact.channel === 'email') {
      if (!c.env.MAIL) throw new Error('No MAIL binding');
      await c.env.MAIL.sendStatementRequest({
        to: contact.address,
        organizationName: organization.name,
        portalUrl,
      });
      return { channel: 'email' };
    }
    const outcome = await smsSenderOf(c).send({
      organizationId: organization.id,
      kind: 'signature_request',
      to: contact.address,
      deliver: (sms) => sms.sendStatementRequest({ to: contact.address, portalUrl }),
    });
    if (outcome.sent) return { channel: 'sms' };
    return outcome.reason === 'sms_trial' ? outcome.reason : null;
  } catch (error) {
    console.error(
      `Statement request ${contact.channel} failed: ${error instanceof Error ? error.name : 'unknown'}`
    );
    return null;
  }
}

/**
 * A worker in the portal gets the request where their signing code would go; one invited and not
 * yet in gets it at the invitation's address; anyone else is invited the usual way, and the
 * portal's home shows them the request once they are in.
 */
async function reach(
  c: Context<ApiEnv>,
  db: DataClient,
  organization: { id: string; name: string },
  clientId: string,
  employee: Employee
): Promise<Delivery> {
  const admin = createAdminClient(c);
  if ((await getStatementAgreement(db, employee.id)) === 'agreement_withdrawn') {
    return null;
  }
  const [participant, invitation] = await Promise.all([
    db
      .from('client_participants')
      .select('user_id')
      .eq('client_id', clientId)
      .eq('employee_id', employee.id)
      .is('revoked_at', null)
      .order('created_at')
      .limit(1)
      .maybeSingle(),
    db
      .from('participant_invitations')
      .select('channel, address')
      .eq('client_id', clientId)
      .eq('employee_id', employee.id)
      .is('accepted_at', null)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (participant.error) throw fromDatabaseError(participant.error, 'statement participant');
  if (invitation.error) throw fromDatabaseError(invitation.error, 'statement invitation');
  if (participant.data) {
    const contact = await signerContact(admin, {
      accountId: participant.data.user_id,
      clientId,
      place: 'portal',
    });
    return contact ? sendStatementRequest(c, organization, contact) : null;
  }
  if (invitation.data) {
    return sendStatementRequest(c, organization, {
      channel: invitation.data.channel as ParticipantChannel,
      address: invitation.data.address,
    });
  }
  const contact = contactOf({ emails: [employee.email], phones: [employee.phone] });
  if (!contact) return null;
  try {
    await inviteEmployee(c, clientId, employee.id, contact);
    return { channel: contact.channel };
  } catch (error) {
    if (error instanceof ApiError && error.reason === 'sms_trial') return error.reason;
    console.error(
      `Statement invitation failed: ${error instanceof ApiError ? (error.reason ?? error.code) : 'unknown'}`
    );
    return null;
  }
}

async function markNotified(db: DataClient, statementId: string, reached: Delivery) {
  if (!reached || reached === 'sms_trial') return;
  const { error } = await db
    .from('work_accident_statements')
    .update({ notified_at: new Date().toISOString(), notified_channel: reached.channel })
    .eq('id', statementId);
  if (error) throw workAccidentDatabaseError(error, 'mark statement notified');
}

async function insertRequests(
  c: Context<ApiEnv>,
  db: DataClient,
  address: CaseAddress,
  accident: OpenCase,
  requests: { employeeId: string; role: StatementRow['role']; victimId: string | null }[]
) {
  const declarations = requests.filter(({ role }) => role === 'medical_declaration');
  if (declarations.length > 1) throw declarationRefused('Ask for one declaration.');
  for (const { employeeId } of declarations) checkDeclaration(accident, { employeeId });
  const organizationId = c.get('membership').organizationId;
  const { data: employees, error } = await db
    .from('employees')
    .select(employeeColumns)
    .eq('client_id', address.clientId)
    .in(
      'id',
      requests.map((request) => request.employeeId)
    );
  if (error) throw fromDatabaseError(error, 'statement employees');
  const employeeOf = new Map((employees as Employee[]).map((row) => [row.id, row]));
  const open = (await statementRows(db, address)).filter((row) => row.state === 'requested');
  for (const [index, request] of requests.entries()) {
    if (!employeeOf.has(request.employeeId)) {
      throw new ApiError('not_found', 'This worker is not of the client.', [
        { path: `requests.${index}.employeeId`, message: 'Unknown worker.' },
      ]);
    }
    if (open.some((row) => row.employee_id === request.employeeId)) {
      throw ApiError.conflict(
        workAccidentStatementErrorReasons.alreadyRequested,
        'A statement is already asked of this worker in this case.'
      );
    }
  }
  const { data: inserted, error: insertError } = await db
    .from('work_accident_statements')
    .insert(
      requests.map((request) => ({
        organization_id: organizationId,
        client_id: address.clientId,
        case_id: address.caseId,
        employee_id: request.employeeId,
        role: request.role,
        victim_id: request.role === 'victim' ? request.victimId : null,
      }))
    )
    .select('id, employee_id');
  if (insertError) throw workAccidentDatabaseError(insertError, 'request accident statements');

  const organization = { id: organizationId, name: await organizationName(db, organizationId) };
  const unreached: string[] = [];
  const smsTrialRefused: string[] = [];
  for (const row of inserted) {
    const reached = await reach(
      c,
      db,
      organization,
      address.clientId,
      employeeOf.get(row.employee_id!)!
    );
    if (reached === 'sms_trial') smsTrialRefused.push(row.id);
    if (!reached || reached === 'sms_trial') unreached.push(row.id);
    else await markNotified(db, row.id, reached);
  }
  return { unreached, smsTrialRefused };
}

export const listWorkAccidentStatements: RouteHandler<
  typeof listWorkAccidentStatementsRoute,
  ApiEnv
> = async (c) => {
  const address = c.req.valid('param');
  const db = createDataClient(c);
  const accident = await findWorkAccident(db, address.clientId, address.caseId);
  return c.json(await statementsResponse(c, db, address, effectiveCaseRoute(accident)), 200);
};

export const requestWorkAccidentStatements: RouteHandler<
  typeof requestWorkAccidentStatementsRoute,
  ApiEnv
> = async (c) => {
  const address = c.req.valid('param');
  const { requests } = c.req.valid('json');
  const db = createDataClient(c);
  const accident = await openCase(c, db, address);
  const delivery = await insertRequests(c, db, address, accident, requests);
  return c.json(
    { ...(await statementsResponse(c, db, address, effectiveCaseRoute(accident))), ...delivery },
    201
  );
};

export const resendWorkAccidentStatement: RouteHandler<
  typeof resendWorkAccidentStatementRoute,
  ApiEnv
> = async (c) => {
  const address = c.req.valid('param');
  const db = createDataClient(c);
  const accident = await openCase(c, db, address);
  const row = await findStatement(db, address);
  if (row.state !== 'requested' || !row.employees) throw notAwaiting();
  if ((await getStatementAgreement(db, row.employees.id)) === 'agreement_withdrawn') {
    throw withdrawnAgreement();
  }
  const organizationId = c.get('membership').organizationId;
  const reached = await reach(
    c,
    db,
    { id: organizationId, name: await organizationName(db, organizationId) },
    address.clientId,
    row.employees
  );
  if (reached === 'sms_trial') throw smsRefusalError(reached);
  if (!reached) {
    throw ApiError.conflict(
      workAccidentStatementErrorReasons.notReached,
      'The request could not be sent: the worker has no email or phone, or SMS is not available.'
    );
  }
  await markNotified(db, row.id, reached);
  return c.json(await statementsResponse(c, db, address, effectiveCaseRoute(accident)), 200);
};

export const voidWorkAccidentStatement: RouteHandler<
  typeof voidWorkAccidentStatementRoute,
  ApiEnv
> = async (c) => {
  const address = c.req.valid('param');
  const { reason, requestAgain } = c.req.valid('json');
  const db = createDataClient(c);
  const accident = await openCase(c, db, address);
  const row = await findStatement(db, address);
  if (row.state === 'voided') throw notAwaiting();
  if (requestAgain) {
    if (!row.employee_id || !row.employees || row.role === 'medical_declaration')
      throw notAwaiting();
    if ((await getStatementAgreement(db, row.employee_id)) === 'agreement_withdrawn') {
      throw withdrawnAgreement();
    }
  }
  const { data: replacement, error } = await db.rpc('void_work_accident_statement', {
    p_client_id: address.clientId,
    p_case_id: address.caseId,
    p_statement_id: row.id,
    p_expected_state: row.state,
    p_reason: reason,
    p_request_again: requestAgain,
  });
  if (error) throw workAccidentDatabaseError(error, 'void accident statement');
  if (replacement && row.employees) {
    const organizationId = c.get('membership').organizationId;
    const organization = { id: organizationId, name: await organizationName(db, organizationId) };
    const reached = await reach(c, db, organization, address.clientId, row.employees);
    await markNotified(db, replacement, reached);
  }
  return c.json(await statementsResponse(c, db, address, effectiveCaseRoute(accident)), 200);
};

export const recordPaperWorkAccidentStatement: RouteHandler<
  typeof recordPaperWorkAccidentStatementRoute,
  ApiEnv
> = async (c) => {
  const address = c.req.valid('param');
  const input = c.req.valid('json');
  const db = createDataClient(c);
  const accident = await openCase(c, db, address);
  if (input.statementId) {
    const row = await findStatement(db, { ...address, statementId: input.statementId });
    if (row.state !== 'requested') throw notAwaiting();
    if (row.role !== 'medical_declaration' && (!input.statementText || !input.pageCount)) {
      throw typedTextMissing();
    }
    const { data, error } = await db
      .from('work_accident_statements')
      .update({
        state: 'on_paper',
        statement_text: input.statementText,
        page_count: input.pageCount,
      })
      .eq('id', row.id)
      .eq('state', 'requested')
      .select('id')
      .maybeSingle();
    if (error) throw workAccidentDatabaseError(error, 'statement given on paper');
    if (!data) throw notAwaiting();
    return c.json(await statementsResponse(c, db, address, effectiveCaseRoute(accident)), 201);
  }
  if (!input.declarant || !input.role) {
    throw new ApiError('validation_error', 'Name who gave the statement and in what role.');
  }
  const declarant = input.declarant;
  if (input.role === 'medical_declaration') {
    checkDeclaration(
      accident,
      declarant.type === 'employee'
        ? { employeeId: declarant.employeeId }
        : { outsideName: declarant.name }
    );
  } else if (!input.statementText || !input.pageCount) {
    throw typedTextMissing();
  }
  const { error } = await db.from('work_accident_statements').insert({
    organization_id: c.get('membership').organizationId,
    client_id: address.clientId,
    case_id: address.caseId,
    employee_id: declarant.type === 'employee' ? declarant.employeeId : null,
    outside_name: declarant.type === 'outside' ? declarant.name : null,
    outside_employer_name: declarant.type === 'outside' ? declarant.employerName : null,
    role: input.role,
    victim_id: input.role === 'victim' ? input.victimId : null,
    state: 'on_paper',
    statement_text: input.statementText,
    page_count: input.pageCount,
  });
  if (error) throw workAccidentDatabaseError(error, 'record paper statement');
  return c.json(await statementsResponse(c, db, address, effectiveCaseRoute(accident)), 201);
};

export const uploadPaperOriginal: RouteHandler<typeof uploadPaperOriginalRoute, ApiEnv> = async (
  c
) => {
  const address = c.req.valid('param');
  const { fileName } = c.req.valid('query');
  const db = createDataClient(c);
  const accident = await openCase(c, db, address);
  const row = await findStatement(db, address);
  if (row.state !== 'on_paper' || row.paper_original_path) throw notAwaiting();
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  const type = checkedClientFileType(fileName, bytes);
  const { organizationId, userId } = c.get('membership');
  const admin = createLastingAdminClient(c);
  const store = adminFileStore(c.env);
  const path = `${row.storage_prefix}/paper-original-${crypto.randomUUID().replaceAll('-', '')}`;
  const digest = await sha256(bytes);
  const objectId = await store.writeStatementObject(path, bytes, type);
  const args = {
    p_organization_id: organizationId,
    p_client_id: address.clientId,
    p_case_id: address.caseId,
    p_statement_id: row.id,
    p_member_id: userId,
    p_object_id: objectId,
    p_path: path,
    p_sha256: digest,
    p_size_bytes: bytes.byteLength,
    p_mime_type: type,
  };
  const result = await publishPdf(
    (error) => workAccidentDatabaseError(error, 'record paper original'),
    () => admin.rpc('publish_statement_paper_original', args).single(),
    backupProducer(c),
    () => store.removeStatementObjects([path])
  );
  if (!result) throw notAwaiting();
  return c.json(await statementsResponse(c, db, address, effectiveCaseRoute(accident)), 200);
};

const fileNames: Record<WorkAccidentStatementFileKind, string> = {
  signed: 'declaratie-semnata.pdf',
  typed_copy: 'declaratie-copie-tehnoredactata.pdf',
  paper_original: 'declaratie-original',
  id_photo: 'act-de-identitate',
};

const storedTypeExtensions: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-excel': '.xls',
};

const extensionOf = (contentType: string | null) =>
  (contentType && storedTypeExtensions[contentType.split(';')[0]!.trim().toLowerCase()]) ?? '';

export const getWorkAccidentStatementFileLink: RouteHandler<
  typeof getWorkAccidentStatementFileRoute,
  ApiEnv
> = async (c) => {
  const { kind, ...address } = c.req.valid('param');
  const db = createDataClient(c);
  const row = await findStatement(db, address);
  const path = {
    signed: row.signed_pdf_path,
    typed_copy: row.typed_copy_path,
    paper_original: row.paper_original_path,
    id_photo: row.id_photo_path,
  }[kind];
  if (!path) {
    throw new ApiError(
      'not_found',
      'The statement has no such file.',
      undefined,
      workAccidentStatementErrorReasons.fileMissing
    );
  }
  if (kind === 'id_photo') {
    const accident = await findWorkAccident(db, address.clientId, address.caseId);
    if (
      !(await canFileWorkAccidentStatement(db, row, effectiveCaseRoute(accident), c.get('user').id))
    ) {
      throw new ApiError(
        'forbidden',
        'Only the case commission or, on a minor accident, the person who requested the statement reads the ID photo.',
        undefined,
        workAccidentStatementErrorReasons.cannotFile
      );
    }
  }
  const store = createFileStore(c);
  const fileName =
    kind === 'paper_original' || kind === 'id_photo'
      ? fileNames[kind] + extensionOf(await store.statementObjectContentType(path))
      : fileNames[kind];
  const expiresInSeconds = 600;
  const url = await store.statementObjectLink(path, fileName, expiresInSeconds);
  return c.json({ url, expiresInSeconds }, 200);
};
