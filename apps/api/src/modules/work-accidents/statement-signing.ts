import { type StatementSigningParty, workAccidentStatementFieldNames } from '@ssm-usor/contracts';
import { type WorkAccidentDocumentContext, workAccidentTypeKeys } from '@ssm-usor/document-engine';
import type { Context } from 'hono';

import type { Json } from '../../database.types';
import { type AdminClient, createLastingAdminClient } from '../../lib/admin-db';
import { archivedClientError, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { adminFileStore } from '../../lib/files';
import { sha256 } from '../../lib/hash';
import { arrayBufferOf, pdfSigningServices, signField } from '../../lib/pdf-signing';
import { romanianDay } from '../../lib/romanian';
import { checkToSign } from '../../lib/signed-attributes';
import { sessionEvidence } from '../signing/evidence';
import type { createSigningIdentities } from '../signing/identities';
import type { SigningSession } from '../signing/signing-sessions';
import {
  copyContext,
  drawStatement,
  type LoadedStatement,
  loadStatement,
  statementContext,
} from './statement-document';

export const statementNotAwaiting = () =>
  ApiError.conflict('statement_not_awaiting', 'The statement does not await this signature.');

const statementChanged = () =>
  ApiError.conflict(
    'statement_changed',
    'The statement changed since the code was asked for; ask for a new code.'
  );

const unavailable = (reason: 'pdf_unavailable' | 'signer_unavailable') =>
  new ApiError('service_unavailable', undefined, undefined, reason);

const fieldOf: Record<StatementSigningParty, string> = {
  declarant: workAccidentStatementFieldNames.declarant,
  commission_member: workAccidentStatementFieldNames.member,
};

async function clientArchived(admin: AdminClient, clientId: string) {
  const { data, error } = await admin
    .from('clients')
    .select('archived_at')
    .eq('id', clientId)
    .single();
  if (error) throw fromDatabaseError(error, 'statement client');
  return data.archived_at !== null;
}

/**
 * What the typed copy is drawn from: the declarant's signed statement as it was printed, or, for
 * one given on paper, the statement as the specialist transcribed it.
 */
async function copySource(admin: AdminClient, row: LoadedStatement) {
  if (row.state === 'on_paper') return { printed: statementContext(row), takenOn: null };
  const { data, error } = await admin
    .from('work_accident_statement_signatures')
    .select('printed_data, signed_at')
    .eq('statement_id', row.id)
    .eq('document', 'statement')
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'statement printed data');
  if (!data) throw statementNotAwaiting();
  return {
    printed: data.printed_data as unknown as WorkAccidentDocumentContext,
    takenOn: romanianDay(data.signed_at),
  };
}

const awaits = (row: LoadedStatement, party: StatementSigningParty) =>
  party === 'declarant'
    ? row.state === 'requested' && row.employee_id !== null
    : row.state === 'signed' || (row.state === 'on_paper' && row.paper_original_path !== null);

async function drawn(
  c: Context<ApiEnv>,
  admin: AdminClient,
  row: LoadedStatement,
  party: StatementSigningParty,
  signerName: string
) {
  const readTemplate = pdfSigningServices(c).files.readTemplate;
  if (party === 'declarant') {
    if (!row.statement_text) {
      throw new ApiError(
        'unprocessable',
        'Write the statement before signing it.',
        undefined,
        'statement_text_missing'
      );
    }
    const printed = statementContext(row);
    return {
      printed,
      ...(await drawStatement(
        admin,
        readTemplate,
        { ...printed, form: true },
        workAccidentTypeKeys.statement
      )),
    };
  }
  const source = await copySource(admin, row);
  const printed = copyContext(source.printed, { certifiedBy: signerName, takenOn: source.takenOn });
  return {
    printed,
    ...(await drawStatement(
      admin,
      readTemplate,
      { ...printed, form: true },
      workAccidentTypeKeys.statementCopy
    )),
  };
}

/** What the signer is shown when they ask for the code; checked again when the code is typed. */
export async function statementDigest(
  c: Context<ApiEnv>,
  input: { statementId: string; party: StatementSigningParty; signerName: string }
) {
  const admin = createLastingAdminClient(c);
  const row = await loadStatement(admin, input.statementId);
  if (!awaits(row, input.party)) throw statementNotAwaiting();
  return (await drawn(c, admin, row, input.party, input.signerName)).digest;
}

export type StatementSigning = {
  statementId: string;
  party: StatementSigningParty;
  /** The name the signature's appearance prints and the copy names as certifying it. */
  signerName: string;
  /** The account's own name, the one a new certificate carries. */
  accountName: string;
  digest: string | null;
  session: SigningSession;
  clientIp: string | null;
  userAgent: string | null;
};

/**
 * The declarant signs the statement; a commission member signs its typed copy, whose top line
 * „Dată în fața mea/noastră” and „Conform cu originalul” (art. 123 g) and h)) one signature
 * covers. The evidence row, which the database checks, moves the statement on.
 */
export async function signStatement(
  c: Context<ApiEnv>,
  identities: Awaited<ReturnType<typeof createSigningIdentities>>,
  input: StatementSigning
) {
  const { party, session } = input;
  const admin = createLastingAdminClient(c);
  const row = await loadStatement(admin, input.statementId);
  if (!awaits(row, party)) throw statementNotAwaiting();
  if (await clientArchived(admin, row.client_id)) throw archivedClientError();

  const services = pdfSigningServices(c);
  if (!services.signer) throw unavailable('signer_unavailable');
  if (!services.pdf) throw unavailable('pdf_unavailable');
  const document = await drawn(c, admin, row, party, input.signerName);
  if (document.digest !== input.digest) throw statementChanged();

  const form = await services.pdf.convertForm(document.docx);
  const before = new Uint8Array(
    await services.signer.prepareSheet(arrayBufferOf(form), [fieldOf[party]])
  );
  const identity = await identities.identityFor(session.accountId, input.accountName);
  const signedAt = new Date();
  const signed = await signField(
    services.signer,
    before,
    {
      field: fieldOf[party],
      certificatePem: identity.certificatePem,
      chainPem: identities.chainPem,
      reason:
        party === 'declarant'
          ? 'Declarație privind un eveniment de muncă'
          : 'Conform cu originalul: copia dactilografiată a declarației',
      signedAt,
      certify: true,
      lockFields: [],
      name: input.signerName,
    },
    async (toSign, prepared) => {
      await checkToSign(prepared, toSign, identity.certificatePem);
      return identities.signWithIdentity(identity, toSign);
    }
  );

  const path = `${row.storage_prefix}/${party === 'declarant' ? 'signed.pdf' : 'typed-copy.pdf'}`;
  const files = adminFileStore(c.env);
  await files.writeStatementObject(path, signed, 'application/pdf');
  const evidence = await admin.from('work_accident_statement_signatures').insert({
    organization_id: row.organization_id,
    client_id: row.client_id,
    case_id: row.case_id,
    statement_id: row.id,
    party,
    document: party === 'declarant' ? 'statement' : 'typed_copy',
    storage_path: path,
    printed_data: document.printed as unknown as NonNullable<Json>,
    ...sessionEvidence({
      session,
      signer: { accountId: session.accountId, name: input.signerName },
      certificateSerial: identity.certificateSerial,
      signedAt,
      digestBefore: await sha256(before),
      digestAfter: await sha256(signed),
      clientIp: input.clientIp,
      userAgent: input.userAgent,
    }),
  });
  if (evidence.error) {
    await files.removeStatementObjects([path]).catch(() => undefined);
    if (evidence.error.code === 'WAS03' || evidence.error.code === '23505') {
      throw statementNotAwaiting();
    }
    console.error(`Statement signature evidence failed: ${evidence.error.code ?? 'no code'}`);
    throw fromDatabaseError(evidence.error, 'statement signature evidence');
  }
}
