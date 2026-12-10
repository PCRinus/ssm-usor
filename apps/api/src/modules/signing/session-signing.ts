import type { RouteHandler } from '@hono/zod-openapi';
import {
  type ItmReportSignerSlot,
  itmReportSignerSlotLabels,
  signatureErrorReasons,
  type SignatureRequestSlot,
  type SignerSlot,
  type SigningAgreementParty,
  type SigningAgreementState,
  type SigningItemFailureReason,
  signingItemFailureReasons,
  type SigningSessionItem,
  type SignSessionResponse,
  type StatementSigningParty,
  type TestSheetSignerSlot,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';

import { createLastingAdminClient } from '../../lib/admin-db';
import {
  archivedClientError,
  createDataClient,
  type DataClient,
  fromDatabaseError,
} from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { createPortalReadClient, type Participation, participationOf } from '../../lib/participant';
import { createPdfConverter } from '../../lib/pdf';
import { pdfSigningServices } from '../../lib/pdf-signing';
import { checkToSign } from '../../lib/signed-attributes';
import { createSigner } from '../../lib/signer';
import { applyItmReportSignature } from '../itm-reports/signing';
import { applySignature, placeRecord, signedSheetContext } from '../signed-sheets/signed-sheets';
import { applyTestSheetSignature, testSheetDeps } from '../test-sheets/test-sheets';
import {
  canFileWorkAccidentStatement,
  effectiveCaseRoute,
  isStatementFormOutdated,
  statementFilerParty,
} from '../work-accidents/commission';
import { statementFormOutdated } from '../work-accidents/errors';
import {
  signStatement,
  statementAgreementRefusal,
  statementDigest,
} from '../work-accidents/statement-signing';
import { agreementDigest, signAgreement } from './agreement-signing';
import {
  awaitedFile,
  awaits,
  getStatementAgreement,
  offersRenewal,
  renewalColumns,
} from './agreement-state';
import { sessionEvidence } from './evidence';
import { createSigningIdentities } from './identities';
import {
  printedSlot,
  printedTestSheetSlot,
  type RecordSigners,
  type TestSheetSigners,
} from './printed-signers';
import type {
  createMySigningSessionRoute,
  createPortalSigningSessionRoute,
  signMySigningSessionRoute,
  signPortalSigningSessionRoute,
} from './routes';
import { signerContact, type SigningPlace } from './signers';
import { type SigningSession, signingSessionsOf } from './signing-sessions';

/** `i***@example.ro`, `+40 7** *** *12`: enough to recognise the address, not to learn it. */
export function addressHint(channel: 'email' | 'sms', address: string) {
  if (channel === 'email') {
    const at = address.lastIndexOf('@');
    return `${address.slice(0, Math.min(1, at))}***${address.slice(at)}`;
  }
  const romanian = /^\+40(\d)(\d{6})(\d{2})$/.exec(address);
  if (romanian) return `+40 ${romanian[1]}** *** *${romanian[3]}`;
  return `${address.slice(0, 3)} ${'*'.repeat(Math.max(0, address.length - 5))}${address.slice(-2)}`;
}

const notFound = (path: string, message: string) =>
  new ApiError(
    'not_found',
    message,
    [{ path, message }],
    signatureErrorReasons.signingItemNotFound
  );

const ipv4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const ipv6 = /^[0-9a-f:]+(:(\d{1,3}\.){3}\d{1,3})?$/i;

/**
 * On Cloudflare the client's address is this header; elsewhere there is none to trust. One that
 * is not an address is dropped, since the evidence column would refuse it after the signature.
 */
export function clientIpOf(c: Context<ApiEnv>) {
  const header = c.req.header('cf-connecting-ip')?.trim();
  if (!header) return null;
  if (ipv4.test(header) || (header.includes(':') && ipv6.test(header) && header.length <= 45)) {
    return header;
  }
  return null;
}

type Item =
  | { kind: 'request'; requestId: string }
  | {
      kind: 'agreement';
      employeeId: string;
      party: SigningAgreementParty;
      digest: string;
    }
  | { kind: 'statement'; statementId: string; party: StatementSigningParty; digest: string };

type DeclarantItem = {
  kind: 'statement';
  statementId: string;
  party: 'declarant';
  signerName: string;
};

async function pendingRequests(
  db: DataClient,
  accountId: string,
  requestIds: string[],
  scope: { clientId: string } | { organizationId: string }
) {
  if (requestIds.length === 0) return;
  let query = db
    .from('signature_requests')
    .select('id, slot')
    .in('id', requestIds)
    .eq('signer_account_id', accountId)
    .eq('state', 'pending');
  query =
    'clientId' in scope
      ? query.eq('client_id', scope.clientId)
      : query.eq('organization_id', scope.organizationId).neq('slot', 'trainee');
  const { data, error } = await query;
  if (error) throw fromDatabaseError(error, 'signing session requests');
  const usable = new Set(data.map((row) => row.id));
  const missing = requestIds.findIndex((id) => !usable.has(id));
  if (missing >= 0) {
    throw notFound(
      `requestIds.${missing}`,
      'This request is not pending, or is not addressed to you here.'
    );
  }
}

/**
 * The party is decided per agreement: the participant's own agreement while it awaits the
 * employee is theirs as the employee, even for an administrator who is also that employee; any
 * other, for an administrator, is the employer's.
 */
function partyOf(
  participation: Participation,
  employeeId: string,
  row: Parameters<typeof awaits>[0],
  offerRenewal: boolean
): SigningAgreementParty | null {
  if (employeeId === participation.employeeId && awaits(row, 'employee', offerRenewal)) {
    return 'employee';
  }
  if (participation.kind === 'client_administrator' && awaits(row, 'employer')) return 'employer';
  return null;
}

async function awaitedAgreements(
  c: Context<ApiEnv>,
  db: DataClient,
  participation: Participation,
  employeeIds: string[]
): Promise<Item[]> {
  if (employeeIds.length === 0) return [];
  const { data, error } = await db
    .from('employee_signing_agreements')
    .select(
      `employee_id, organization_id, state, text_version, storage_path, employee_signed_at, employer_signed_at, ${renewalColumns}`
    )
    .eq('client_id', participation.clientId)
    .in('employee_id', employeeIds);
  if (error) throw fromDatabaseError(error, 'signing session agreements');
  const items: Item[] = [];
  for (const [index, employeeId] of employeeIds.entries()) {
    const row = data.find((each) => each.employee_id === employeeId) ?? null;
    const offerRenewal =
      employeeId === participation.employeeId && (await offersRenewal(db, row, employeeId));
    const party = partyOf(participation, employeeId, row, offerRenewal);
    if (!party) {
      throw notFound(
        `agreementEmployeeIds.${index}`,
        'This signing agreement does not await your signature.'
      );
    }
    const digest = await agreementDigest(c, {
      clientId: participation.clientId,
      employeeId,
      party,
      storagePath: awaitedFile(row),
    });
    items.push({ kind: 'agreement', employeeId, party, digest });
  }
  return items;
}

async function filedStatements(c: Context<ApiEnv>, statementIds: string[]): Promise<Item[]> {
  if (statementIds.length === 0) return [];
  const accountId = c.get('user').id;
  const db = createDataClient(c);
  const { data, error } = await db
    .from('work_accident_statements')
    .select(
      'id, case_id, role, state, form, requested_by, paper_original_path, work_accident_cases!work_accident_statements_case(suggested_route, route_override)'
    )
    .in('id', statementIds);
  if (error) throw fromDatabaseError(error, 'signing session statements');
  const signerName = await memberName(c, accountId);
  const items: Item[] = [];
  for (const [index, statementId] of statementIds.entries()) {
    const row = data.find((each) => each.id === statementId);
    const route = row ? effectiveCaseRoute(row.work_accident_cases) : null;
    const awaiting =
      row &&
      route &&
      row.role !== 'medical_declaration' &&
      (row.state === 'signed' || (row.state === 'on_paper' && row.paper_original_path !== null)) &&
      (await canFileWorkAccidentStatement(db, row, route, accountId));
    if (!awaiting) {
      throw notFound(
        `statementIds.${index}`,
        'This statement does not await you, or you cannot file it.'
      );
    }
    if (isStatementFormOutdated(row, route)) {
      throw statementFormOutdated();
    }
    const party = statementFilerParty(route);
    const digest = await statementDigest(c, { statementId, party, signerName });
    items.push({ kind: 'statement', statementId, party, digest });
  }
  return items;
}

async function declaredStatements(
  c: Context<ApiEnv>,
  participation: Participation,
  statementIds: string[]
): Promise<DeclarantItem[]> {
  if (statementIds.length === 0) return [];
  const { data, error } = await createPortalReadClient(c)
    .from('work_accident_statements')
    .select('id')
    .in('id', statementIds)
    .eq('client_id', participation.clientId)
    .eq('employee_id', participation.employeeId ?? '')
    .eq('state', 'requested');
  if (error) throw fromDatabaseError(error, 'signing session statements');
  for (const [index, statementId] of statementIds.entries()) {
    if (!participation.employeeId || !data.some((row) => row.id === statementId)) {
      throw notFound(`statementIds.${index}`, 'This statement does not await your signature.');
    }
  }
  const blocked = await getStatementAgreement(createPortalReadClient(c), participation.employeeId!);
  if (blocked) throw statementAgreementRefusal(blocked);
  return statementIds.map((statementId) => ({
    kind: 'statement',
    statementId,
    party: 'declarant',
    signerName: participation.fullName,
  }));
}

async function createSession(
  c: Context<ApiEnv>,
  items: (Item | DeclarantItem)[],
  signer: {
    clientId: string;
    organizationId: string;
    place: SigningPlace;
    participantId: string | null;
  }
) {
  const accountId = c.get('user').id;
  await createSigningIdentities(c);
  const admin = createLastingAdminClient(c);
  const contact = await signerContact(admin, {
    accountId,
    clientId: signer.clientId,
    place: signer.place,
  });
  if (!contact) {
    throw ApiError.conflict(
      signatureErrorReasons.signerHasNoAddress,
      'There is neither an email nor a phone to send your signing code to.'
    );
  }
  const { sessionId, expiresAt } = await signingSessionsOf(c).create(
    {
      accountId,
      organizationId: signer.organizationId,
      place: signer.place,
      participantId: signer.participantId,
      channel: contact.channel,
      address: contact.address,
      clientIp: clientIpOf(c),
      userAgent: c.req.header('user-agent') ?? null,
    },
    async (id, codeSentAt) => {
      const pinnedItems: Item[] = [];
      for (const item of items) {
        pinnedItems.push(
          'signerName' in item
            ? {
                kind: item.kind,
                statementId: item.statementId,
                party: item.party,
                digest: await statementDigest(
                  c,
                  { statementId: item.statementId, party: item.party, signerName: item.signerName },
                  codeSentAt
                ),
              }
            : item
        );
      }
      const { error } = await admin.from('signing_session_items').insert(
        pinnedItems.map((item, position) => ({
          session_id: id,
          position,
          request_id: item.kind === 'request' ? item.requestId : null,
          agreement_employee_id: item.kind === 'agreement' ? item.employeeId : null,
          agreement_party: item.kind === 'agreement' ? item.party : null,
          agreement_digest: item.kind === 'agreement' ? item.digest : null,
          statement_id: item.kind === 'statement' ? item.statementId : null,
          statement_party: item.kind === 'statement' ? item.party : null,
          statement_digest: item.kind === 'statement' ? item.digest : null,
        }))
      );
      if (error) {
        console.error(`Signing session items failed: ${error.code ?? 'no code'}`);
        throw new ApiError('service_unavailable');
      }
    }
  );
  return {
    sessionId,
    channel: contact.channel,
    addressHint: addressHint(contact.channel, contact.address),
    expiresAt: expiresAt.toISOString(),
    items: items.map((item): SigningSessionItem => {
      if (item.kind === 'request') return item;
      if (item.kind === 'statement') {
        return { kind: 'statement', statementId: item.statementId, party: item.party };
      }
      return { kind: 'agreement', employeeId: item.employeeId, party: item.party };
    }),
  };
}

export const createMySigningSession: RouteHandler<
  typeof createMySigningSessionRoute,
  ApiEnv
> = async (c) => {
  const { requestIds, agreementEmployeeIds, statementIds = [] } = c.req.valid('json');
  if (agreementEmployeeIds?.length) {
    throw new ApiError(
      'unprocessable',
      'A signing agreement is signed in the portal, by the employee and the client administrator.',
      undefined,
      signatureErrorReasons.agreementSignedInPortal
    );
  }
  await pendingRequests(createDataClient(c), c.get('user').id, requestIds, {
    organizationId: c.get('membership').organizationId,
  });
  const statements = await filedStatements(c, statementIds);
  const items: Item[] = [
    ...statements,
    ...requestIds.map((requestId): Item => ({ kind: 'request', requestId })),
  ];
  return c.json(
    await createSession(c, items, {
      clientId: '',
      organizationId: c.get('membership').organizationId,
      place: 'app',
      participantId: null,
    }),
    201
  );
};

export const createPortalSigningSession: RouteHandler<
  typeof createPortalSigningSessionRoute,
  ApiEnv
> = async (c) => {
  const { participantId } = c.req.valid('param');
  const participation = participationOf(c, participantId);
  const { requestIds, agreementEmployeeIds = [], statementIds = [] } = c.req.valid('json');
  await pendingRequests(createDataClient(c), c.get('user').id, requestIds, {
    clientId: participation.clientId,
  });
  const statements = await declaredStatements(c, participation, statementIds);
  const agreements = await awaitedAgreements(
    c,
    createPortalReadClient(c),
    participation,
    agreementEmployeeIds
  );
  const items = [
    ...agreements,
    ...statements,
    ...requestIds.map((requestId): Item => ({ kind: 'request', requestId })),
  ];
  return c.json(
    await createSession(c, items, {
      clientId: participation.clientId,
      organizationId: participation.organizationId,
      place: 'portal',
      participantId,
    }),
    201
  );
};

const databaseReasons: Record<string, SigningItemFailureReason> = {
  request_not_pending: 'request_not_pending',
  signer_not_addressed: 'request_not_pending',
  signer_not_of_client: 'signer_not_of_client',
  signer_not_of_organization: 'signer_not_of_client',
  agreement_not_awaiting: 'agreement_not_awaiting',
  agreement_signer_not_party: 'agreement_not_awaiting',
  client_archived: 'client_archived',
};

const failureReasonOf = (error: unknown): SigningItemFailureReason => {
  // The document engine's refusal to draw an agreement up without the representative.
  if (error instanceof Error && error.name === 'SigningAgreementDataError') {
    return 'missing_document_data';
  }
  const reason = error instanceof ApiError ? error.reason : undefined;
  const known =
    (reason && databaseReasons[reason]) ??
    signingItemFailureReasons.find((each) => each === reason);
  if (known) return known;
  console.error(
    `A signing session item failed: ${error instanceof Error ? `${error.name} ${error.message}` : 'unknown'}`
  );
  return 'signing_failed';
};

const requestNotPending = () =>
  new ApiError('conflict', undefined, undefined, 'request_not_pending');

type RecordForSigning = RecordSigners & {
  employee_id: string;
  clients: { archived_at: string | null };
};

type Signing = {
  session: SigningSession;
  identities: Awaited<ReturnType<typeof createSigningIdentities>>;
  /** The account's own name, the one its certificate carries. */
  accountName: string;
  clientIp: string | null;
  userAgent: string | null;
};

const signedWith =
  (signing: Signing, identity: Awaited<ReturnType<Signing['identities']['identityFor']>>) =>
  async (toSign: ArrayBuffer, prepared: ArrayBuffer) => {
    await checkToSign(prepared, toSign, identity.certificatePem);
    return signing.identities.signWithIdentity(identity, toSign);
  };

const evidenceOf = (
  signing: Signing,
  identity: { certificateSerial: string },
  name: string,
  result: { signedAt: Date; digestBefore: string; digestAfter: string }
) =>
  sessionEvidence({
    session: signing.session,
    signer: { accountId: signing.session.accountId, name },
    certificateSerial: identity.certificateSerial,
    signedAt: result.signedAt,
    digestBefore: result.digestBefore,
    digestAfter: result.digestAfter,
    clientIp: signing.clientIp,
    userAgent: signing.userAgent,
  });

type RequestForSigning = {
  id: string;
  organization_id: string;
  client_id: string | null;
  training_record_id: string | null;
  test_sheet_id: string | null;
  itm_report_signing_id: string | null;
  slot: SignatureRequestSlot | ItmReportSignerSlot;
  state: string;
  signer_account_id: string | null;
};

// The request was checked as the signer's when the code was asked for; from here everything is
// the secret key's, as no policy lets a signer write a signature, and the database's checks on
// the evidence decide whether it stands.
async function signRequest(c: Context<ApiEnv>, requestId: string, signing: Signing) {
  const admin = createLastingAdminClient(c);
  const { session } = signing;
  const request = await admin
    .from('signature_requests')
    .select(
      'id, organization_id, client_id, training_record_id, test_sheet_id, itm_report_signing_id, slot, state, signer_account_id'
    )
    .eq('id', requestId)
    .maybeSingle();
  if (request.error) throw new ApiError('service_unavailable');
  if (request.data?.state !== 'pending' || request.data.signer_account_id !== session.accountId) {
    throw requestNotPending();
  }
  if (request.data.itm_report_signing_id) return signItmReportRequest(c, request.data, signing);
  if (request.data.test_sheet_id) return signTestSheetRequest(c, request.data, signing);
  return signRecordRequest(c, request.data, signing);
}

async function signItmReportRequest(
  c: Context<ApiEnv>,
  request: RequestForSigning,
  signing: Signing
): Promise<{ employeeId: null }> {
  const admin = createLastingAdminClient(c);
  const { session } = signing;
  const slot = request.slot as ItmReportSignerSlot;
  const signingId = request.itm_report_signing_id!;
  const identity = await signing.identities.identityFor(session.accountId, signing.accountName);
  const result = await applyItmReportSignature(
    { admin, sheets: pdfSigningServices(c) },
    signingId,
    slot,
    {
      certificatePem: identity.certificatePem,
      chainPem: signing.identities.chainPem,
      name: signing.accountName,
    },
    signedWith(signing, identity)
  );

  const evidence = await admin.from('itm_report_signatures').insert({
    organization_id: request.organization_id,
    itm_report_signing_id: signingId,
    slot,
    request_id: request.id,
    signer_job_title: itmReportSignerSlotLabels[slot],
    ...evidenceOf(signing, identity, signing.accountName, result),
  });
  if (evidence.error) {
    // As on a sheet row: the field is spent, and the request stays as the database left it.
    console.error(
      `ITM report signature evidence failed for ${signingId} v${result.version}: ${evidence.error.code ?? 'no code'} ${evidence.error.message ?? ''}`
    );
    throw fromDatabaseError(evidence.error, 'itm report signature evidence');
  }
  return { employeeId: null };
}

async function signRecordRequest(c: Context<ApiEnv>, request: RequestForSigning, signing: Signing) {
  const admin = createLastingAdminClient(c);
  const { session } = signing;
  const requestId = request.id;
  const recordId = request.training_record_id!;
  const slot = request.slot as SignerSlot;
  const record = await admin
    .from('training_records')
    .select(
      'employee_id, occupation, admitted_by_name, admitted_by_job_title, employees(last_name, first_name), trainings(trainer_name, trainer_job_title, verifier_name, verifier_job_title), clients!training_records_client_id_fkey(archived_at)'
    )
    .eq('id', recordId)
    .maybeSingle();
  if (record.error || !record.data) throw new ApiError('service_unavailable');
  const row = record.data as unknown as RecordForSigning;
  if (row.clients.archived_at) throw archivedClientError();
  const printed = printedSlot(slot, row);

  const ctx = signedSheetContext(c);
  const identity = await signing.identities.identityFor(session.accountId, signing.accountName);
  await placeRecord(ctx, recordId);
  const result = await applySignature(
    ctx,
    recordId,
    slot,
    { certificatePem: identity.certificatePem, chainPem: signing.identities.chainPem, ...printed },
    signedWith(signing, identity)
  );

  const evidence = await admin.from('training_signatures').insert({
    organization_id: request.organization_id,
    client_id: request.client_id!,
    training_record_id: recordId,
    slot,
    request_id: requestId,
    method: 'electronic',
    signer_job_title: printed.jobTitle || null,
    ...evidenceOf(signing, identity, printed.name, result),
  });
  if (evidence.error) {
    // The sheet carries a signature without evidence and its field is spent: the request stays
    // as the database left it, and only a void moves the record to a fresh row.
    console.error(
      `Training signature evidence failed for sheet ${result.sheetId} v${result.version}: ${evidence.error.code ?? 'no code'} ${evidence.error.message ?? ''}`
    );
    throw fromDatabaseError(evidence.error, 'training signature evidence');
  }
  return { employeeId: row.employee_id };
}

type SheetForSigning = TestSheetSigners & {
  employee_id: string;
  clients: { archived_at: string | null };
};

async function signTestSheetRequest(
  c: Context<ApiEnv>,
  request: RequestForSigning,
  signing: Signing
) {
  const admin = createLastingAdminClient(c);
  const { session } = signing;
  const slot = request.slot as TestSheetSignerSlot;
  const read = await admin
    .from('test_sheets')
    .select(
      'employee_id, employees!test_sheets_employee_of_client(last_name, first_name, job_title, job_positions(name)), test_results!test_sheets_result_of_client(examiner_name, examiner_job_title), clients!test_sheets_client_id_fkey(archived_at)'
    )
    .eq('id', request.test_sheet_id!)
    .maybeSingle();
  if (read.error || !read.data) throw new ApiError('service_unavailable');
  const sheet = read.data as unknown as SheetForSigning;
  if (sheet.clients.archived_at) throw archivedClientError();
  const printed = printedTestSheetSlot(slot, sheet);
  if (!printed.name) throw requestNotPending();

  const identity = await signing.identities.identityFor(session.accountId, signing.accountName);
  const result = await applyTestSheetSignature(
    testSheetDeps(c),
    request.test_sheet_id!,
    slot,
    {
      certificatePem: identity.certificatePem,
      chainPem: signing.identities.chainPem,
      name: printed.name,
    },
    signedWith(signing, identity)
  );

  const evidence = await admin.from('test_sheet_signatures').insert({
    organization_id: request.organization_id,
    client_id: request.client_id!,
    test_sheet_id: request.test_sheet_id!,
    slot,
    request_id: request.id,
    method: 'electronic',
    signer_job_title: printed.jobTitle || null,
    ...evidenceOf(signing, identity, printed.name, result),
  });
  if (evidence.error) {
    // As on a sheet row: the field is spent, and the request stays as the database left it.
    console.error(
      `Test sheet signature evidence failed for ${request.test_sheet_id} v${result.version}: ${evidence.error.code ?? 'no code'} ${evidence.error.message ?? ''}`
    );
    throw fromDatabaseError(evidence.error, 'test sheet signature evidence');
  }
  return { employeeId: sheet.employee_id };
}

async function agreementStates(c: Context<ApiEnv>, employeeIds: string[]) {
  const states = new Map<string, SigningAgreementState>();
  if (employeeIds.length === 0) return states;
  const { data, error } = await createLastingAdminClient(c)
    .from('employee_signing_agreements')
    .select('employee_id, state')
    .in('employee_id', [...new Set(employeeIds)]);
  if (error) throw fromDatabaseError(error, 'signing agreement states');
  for (const row of data) states.set(row.employee_id, row.state as SigningAgreementState);
  return states;
}

async function memberName(c: Context<ApiEnv>, accountId: string) {
  const { data, error } = await createLastingAdminClient(c)
    .from('profiles')
    .select('full_name')
    .eq('user_id', accountId)
    .maybeSingle();
  if (error) throw new ApiError('service_unavailable');
  return data?.full_name?.trim() || c.get('user').email || accountId;
}

const signingUnavailable = (reason: 'signer_unavailable' | 'pdf_unavailable') =>
  new ApiError(
    'service_unavailable',
    'Signing is not available right now. Nothing was signed and the code is not spent.',
    undefined,
    reason
  );

async function signSession(
  c: Context<ApiEnv>,
  sessionId: string,
  code: string,
  participation: Participation | null
): Promise<SignSessionResponse> {
  // Before the code is spent: without the authority's secrets, the signer or the converter
  // nothing can be signed.
  const identities = await createSigningIdentities(c);
  if (!createSigner(c)) throw signingUnavailable('signer_unavailable');
  if (!createPdfConverter(c)) throw signingUnavailable('pdf_unavailable');
  const session = await signingSessionsOf(c).verify({
    sessionId,
    accountId: c.get('user').id,
    code,
    place: participation ? 'portal' : 'app',
    participantId: participation?.participantId ?? null,
  });
  const { data: items, error } = await createLastingAdminClient(c)
    .from('signing_session_items')
    .select(
      'request_id, agreement_employee_id, agreement_party, agreement_digest, statement_id, statement_party, statement_digest'
    )
    .eq('session_id', session.id)
    .order('position');
  if (error) throw fromDatabaseError(error, 'signing session items');

  const signing: Signing = {
    session,
    identities,
    accountName: participation?.fullName ?? (await memberName(c, session.accountId)),
    clientIp: clientIpOf(c),
    userAgent: c.req.header('user-agent') ?? null,
  };
  const answer: SignSessionResponse = { signed: [], failed: [], agreements: [], statements: [] };
  const signedEmployees: (string | null)[] = [];
  const agreementResults: {
    employeeId: string;
    party: SigningAgreementParty;
    reason: SigningItemFailureReason | null;
  }[] = [];

  for (const item of items) {
    if (item.statement_id && item.statement_party) {
      const statementId = item.statement_id;
      try {
        const party = item.statement_party as StatementSigningParty;
        if ((party === 'declarant') !== (participation !== null)) throw new ApiError('forbidden');
        await signStatement(c, signing.identities, {
          statementId,
          party,
          signerName: participation?.fullName ?? signing.accountName,
          accountName: signing.accountName,
          digest: item.statement_digest,
          session,
          clientIp: signing.clientIp,
          userAgent: signing.userAgent,
        });
        answer.statements.push({ statementId, signed: true, reason: null });
      } catch (failure) {
        answer.statements.push({ statementId, signed: false, reason: failureReasonOf(failure) });
      }
      continue;
    }
    if (item.agreement_employee_id && item.agreement_party) {
      const party = item.agreement_party as SigningAgreementParty;
      const employeeId = item.agreement_employee_id;
      try {
        if (!participation) throw new ApiError('forbidden');
        await signAgreement(c, signing.identities, {
          clientId: participation.clientId,
          employeeId,
          party,
          signer: { accountId: session.accountId, name: participation.fullName },
          accountName: signing.accountName,
          digest: item.agreement_digest,
          session,
          clientIp: signing.clientIp,
          userAgent: signing.userAgent,
        });
        agreementResults.push({ employeeId, party, reason: null });
      } catch (failure) {
        agreementResults.push({ employeeId, party, reason: failureReasonOf(failure) });
      }
      continue;
    }
    const requestId = item.request_id!;
    try {
      const { employeeId } = await signRequest(c, requestId, signing);
      signedEmployees.push(employeeId);
      answer.signed.push({ requestId, agreementState: null });
    } catch (failure) {
      answer.failed.push({ requestId, reason: failureReasonOf(failure) });
    }
  }

  const states = await agreementStates(c, [
    ...signedEmployees.filter((employeeId) => employeeId !== null),
    ...agreementResults.map((result) => result.employeeId),
  ]);
  answer.signed = answer.signed.map((each, index) => ({
    ...each,
    agreementState: states.get(signedEmployees[index] ?? '') ?? null,
  }));
  answer.agreements = agreementResults.map(({ employeeId, party, reason }) => ({
    employeeId,
    party,
    signed: reason === null,
    reason,
    agreementState: states.get(employeeId) ?? null,
  }));
  return answer;
}

export const signMySigningSession: RouteHandler<typeof signMySigningSessionRoute, ApiEnv> = async (
  c
) => {
  const { sessionId } = c.req.valid('param');
  const { code } = c.req.valid('json');
  return c.json(await signSession(c, sessionId, code, null), 200);
};

export const signPortalSigningSession: RouteHandler<
  typeof signPortalSigningSessionRoute,
  ApiEnv
> = async (c) => {
  const { participantId, sessionId } = c.req.valid('param');
  const participation = participationOf(c, participantId);
  const { code } = c.req.valid('json');
  return c.json(await signSession(c, sessionId, code, participation), 200);
};
