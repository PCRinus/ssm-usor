import {
  type StatementSigningParty,
  workAccidentStatementErrorReasons,
  workAccidentStatementFieldNames,
} from '@ssm-usor/contracts';
import { type WorkAccidentDocumentContext, workAccidentTypeKeys } from '@ssm-usor/document-engine';
import type { Context } from 'hono';
import { PDFDocument } from 'pdf-lib';

import type { Json } from '../../database.types';
import { type AdminClient, createLastingAdminClient } from '../../lib/admin-db';
import { archivedClientError, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { backupProducer } from '../../lib/file-backups';
import { adminFileStore } from '../../lib/files';
import { sha256 } from '../../lib/hash';
import { arrayBufferOf, pdfSigningServices, signField } from '../../lib/pdf-signing';
import { printedDay, romanianDay } from '../../lib/romanian';
import { checkToSign } from '../../lib/signed-attributes';
import { getStatementAgreement } from '../signing/agreement-state';
import { sessionEvidence } from '../signing/evidence';
import type { createSigningIdentities } from '../signing/identities';
import { publishPdf } from '../signing/pdf-publication';
import type { SigningSession } from '../signing/signing-sessions';
import { effectiveCaseRoute, isStatementFormOutdated, statementFilerParty } from './commission';
import { statementFormOutdated, workAccidentDatabaseError } from './errors';
import {
  blankDeclaredFields,
  copyContext,
  declarationContext,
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

export const statementAgreementRefusal = (
  reason: 'agreement_withdrawn' | 'agreement_required' | 'agreement_pending'
) =>
  ApiError.conflict(
    reason === 'agreement_withdrawn' ? reason : 'statement_agreement_required',
    reason === 'agreement_withdrawn'
      ? 'This worker withdrew their agreement. Take the statement on paper.'
      : 'An active signing agreement that covers statements is required.'
  );

async function storedOriginal(
  c: Context<ApiEnv>,
  original: { storage_path: string; digest_after: string }
) {
  const bytes = await adminFileStore(c.env).readStatementObject(original.storage_path);
  if ((await sha256(bytes)) !== original.digest_after) {
    throw new ApiError('internal_error', 'The stored statement could not be verified.');
  }
  return bytes;
}

async function clientArchived(admin: AdminClient, clientId: string) {
  const { data, error } = await admin
    .from('clients')
    .select('archived_at')
    .eq('id', clientId)
    .single();
  if (error) throw fromDatabaseError(error, 'statement client');
  return data.archived_at !== null;
}

async function declarantSignature(admin: AdminClient, statementId: string) {
  const { data, error } = await admin
    .from('work_accident_statement_signatures')
    .select('printed_data, signed_at, digest_after, storage_path')
    .eq('statement_id', statementId)
    .eq('document', 'statement')
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'statement printed data');
  if (!data) throw statementNotAwaiting();
  return data;
}

const filingDigest = (copyDigest: string, originalDigest: string) =>
  sha256(new TextEncoder().encode(copyDigest + originalDigest));

// An e-signed original is dated „Dată în fața mea/noastră” the day a member files it, and so is
// its copy; a paper original carries the day written on it.
async function copySource(admin: AdminClient, row: LoadedStatement, filingDay: string) {
  if (row.state === 'on_paper') return { printed: statementContext(row), takenOn: null };
  const data = await declarantSignature(admin, row.id);
  return {
    printed: data.printed_data as unknown as WorkAccidentDocumentContext,
    takenOn: filingDay,
  };
}

const isDeclaration = (row: Pick<LoadedStatement, 'role'>) => row.role === 'medical_declaration';

const originalType = (row: LoadedStatement) =>
  isDeclaration(row) ? workAccidentTypeKeys.medicalDeclaration : workAccidentTypeKeys.statement;

// The art. 134 declaration has no rubric for a member and no certified copy (ADR 050).
const awaits = (row: LoadedStatement, party: StatementSigningParty) =>
  party === 'declarant'
    ? row.state === 'requested' && row.employee_id !== null
    : !isDeclaration(row) &&
      (row.state === 'signed' || (row.state === 'on_paper' && row.paper_original_path !== null));

async function drawn(
  c: Context<ApiEnv>,
  admin: AdminClient,
  row: LoadedStatement,
  party: StatementSigningParty,
  signerName: string,
  now: Date
) {
  const readTemplate = pdfSigningServices(c).files.readTemplate;
  if (party === 'declarant') {
    if (!row.statement_text) {
      throw new ApiError(
        'unprocessable',
        'Write the statement before signing it.',
        undefined,
        workAccidentStatementErrorReasons.textMissing
      );
    }
    if (!isDeclaration(row) && blankDeclaredFields(row).length > 0) {
      throw new ApiError(
        'unprocessable',
        'Fill in every box of the statement, or tick that it does not apply.',
        undefined,
        workAccidentStatementErrorReasons.fieldsMissing
      );
    }
    const printed = isDeclaration(row) ? declarationContext(row, now) : statementContext(row);
    return {
      printed,
      ...(await drawStatement(admin, readTemplate, { ...printed, form: true }, originalType(row))),
    };
  }
  const source = await copySource(admin, row, romanianDay(now));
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

function checkAwaiting(row: LoadedStatement, party: StatementSigningParty) {
  if (!awaits(row, party)) throw statementNotAwaiting();
  if (party === 'declarant') return;
  const route = effectiveCaseRoute(row.work_accident_cases);
  if (isStatementFormOutdated(row, route)) throw statementFormOutdated();
  if (party !== statementFilerParty(route)) throw statementNotAwaiting();
}

/** What the signer is shown when they ask for the code; checked again when the code is typed. */
export async function statementDigest(
  c: Context<ApiEnv>,
  input: { statementId: string; party: StatementSigningParty; signerName: string },
  on = new Date()
) {
  const admin = createLastingAdminClient(c);
  const row = await loadStatement(admin, input.statementId);
  checkAwaiting(row, input.party);
  const { digest } = await drawn(c, admin, row, input.party, input.signerName, on);
  if (input.party === 'declarant' || row.state !== 'signed') return digest;
  const original = await declarantSignature(admin, row.id);
  return filingDigest(digest, original.digest_after);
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

export async function signStatement(
  c: Context<ApiEnv>,
  identities: Awaited<ReturnType<typeof createSigningIdentities>>,
  input: StatementSigning
) {
  const { party, session } = input;
  const admin = createLastingAdminClient(c);
  const row = await loadStatement(admin, input.statementId);
  checkAwaiting(row, party);
  if (await clientArchived(admin, row.client_id)) throw archivedClientError();

  const isOriginal = party === 'declarant';
  if (isOriginal) {
    const blocked = await getStatementAgreement(admin, row.employee_id!);
    if (blocked) throw statementAgreementRefusal(blocked);
  }

  const services = pdfSigningServices(c);
  const { signer, pdf } = services;
  if (!signer) throw unavailable('signer_unavailable');
  if (!pdf) throw unavailable('pdf_unavailable');
  const signedAt = services.now();
  const document = await drawn(
    c,
    admin,
    row,
    party,
    input.signerName,
    isDeclaration(row) ? session.codeSentAt : signedAt
  );
  const original =
    !isOriginal && row.state === 'signed' ? await declarantSignature(admin, row.id) : null;
  const digest = original
    ? await filingDigest(document.digest, original.digest_after)
    : document.digest;
  if (digest !== input.digest) throw statementChanged();

  let form = await pdf.convertForm(document.docx);
  if (isOriginal) {
    const count = (await PDFDocument.load(form)).getPageCount();
    document.printed.statement = { ...document.printed.statement!, pageCount: count };
    const counted = await drawStatement(
      admin,
      services.files.readTemplate,
      { ...document.printed, form: true },
      originalType(row)
    );
    form = await pdf.convertForm(counted.docx);
    if ((await PDFDocument.load(form)).getPageCount() !== count) {
      throw new ApiError(
        'internal_error',
        'The statement pagination changed after counting its pages.'
      );
    }
  }

  const fields = workAccidentStatementFieldNames;
  const field = isOriginal ? fields.declarant : fields.member;
  const before = new Uint8Array(
    await signer.prepareSheet(
      arrayBufferOf(form),
      isOriginal && !isDeclaration(row) ? [field, fields.attestation] : [field]
    )
  );
  const identity = await identities.identityFor(session.accountId, input.accountName);
  const sign = (bytes: Uint8Array, field: string, reason: string, certify: boolean) =>
    signField(
      signer,
      bytes,
      {
        field,
        certificatePem: identity.certificatePem,
        chainPem: identities.chainPem,
        reason,
        signedAt,
        certify,
        lockFields: [],
        name: input.signerName,
      },
      async (toSign, prepared) => {
        await checkToSign(prepared, toSign, identity.certificatePem);
        return identities.signWithIdentity(identity, toSign);
      }
    );

  const files = adminFileStore(c.env);
  // A failed attempt may leave its file behind; each attempt writes under a name of its own.
  const attempt = crypto.randomUUID().slice(0, 8);
  let attested: { bytes: Uint8Array; path: string; digest: string } | null = null;
  if (original) {
    const bytes = await storedOriginal(c, original);
    const dated = new Uint8Array(
      await signer.fillFields(arrayBufferOf(bytes), {
        [fields.attestationDate]: printedDay(signedAt),
      })
    );
    const signedOriginal = await sign(dated, fields.attestation, 'Dată în fața mea/noastră', false);
    attested = {
      bytes: signedOriginal,
      path: `${row.storage_prefix}/attested-original-${attempt}.pdf`,
      digest: await sha256(signedOriginal),
    };
  }
  const signed = await sign(
    before,
    field,
    isOriginal
      ? 'Declarație privind un eveniment de muncă'
      : 'Conform cu originalul: copia tehnoredactată a declarației',
    true
  );

  const path = `${row.storage_prefix}/${isOriginal ? 'signed' : 'typed-copy'}-${attempt}.pdf`;
  const objectId = await files.writeStatementObject(path, signed, 'application/pdf');
  let attestedObjectId: string | null = null;
  if (attested) {
    try {
      attestedObjectId = await files.writeStatementObject(
        attested.path,
        attested.bytes,
        'application/pdf'
      );
    } catch (error) {
      await files.removeStatementObjects([path]).catch(() => undefined);
      throw error;
    }
  }
  const args = {
    p_session_digest: digest,
    p_route: effectiveCaseRoute(row.work_accident_cases),
    p_expected_statement: {
      state: row.state,
      requested_at: row.requested_at,
      statement_text: row.statement_text,
      parent_one_first_name: row.parent_one_first_name,
      parent_two_first_name: row.parent_two_first_name,
      id_document_type: row.id_document_type,
      id_document_series: row.id_document_series,
      id_document_number: row.id_document_number,
      id_document_issuer: row.id_document_issuer,
      id_document_issued_on: row.id_document_issued_on,
      declared_details: row.declared_details,
      missing_worker_fields: row.missing_worker_fields,
      page_count: row.page_count,
      paper_original_path: row.paper_original_path,
      paper_received_at: row.paper_received_at,
      signed_pdf_path: row.signed_pdf_path,
    },
    p_evidence: {
      object_id: objectId,
      size_bytes: signed.byteLength,
      attested_original_object_id: attestedObjectId,
      attested_original_size_bytes: attested?.bytes.byteLength ?? null,
      organization_id: row.organization_id,
      client_id: row.client_id,
      case_id: row.case_id,
      statement_id: row.id,
      party,
      document: party === 'declarant' ? 'statement' : 'typed_copy',
      storage_path: path,
      attested_original_path: attested?.path ?? null,
      attested_original_digest: attested?.digest ?? null,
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
    },
  };
  const enqueue = backupProducer(c);
  const result = await publishPdf(
    (error) => {
      if (error.code === 'WAS06') return statementAgreementRefusal('agreement_required');
      if (error.code === 'SIG05') return statementAgreementRefusal('agreement_withdrawn');
      if (error.code === 'WAS09') return statementChanged();
      if (error.code === 'WAS03' || error.code === '23505') return statementNotAwaiting();
      return workAccidentDatabaseError(error, 'statement signature evidence');
    },
    () => admin.rpc('finalize_statement_signature', args).single(),
    enqueue,
    () => files.removeStatementObjects(attested ? [path, attested.path] : [path])
  );
  if (!result) throw new ApiError('service_unavailable');
  if (result.attested_backup_version_id) enqueue(result.attested_backup_version_id);
}
