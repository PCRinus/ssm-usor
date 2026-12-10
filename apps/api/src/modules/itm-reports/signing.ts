import {
  type ItmReport,
  itmReportErrorReasons,
  type ItmReportSemester,
  type ItmReportSignerSlot,
  itmReportSignerSlotLabels,
  itmReportSignerSlots,
  type ItmReportSigning,
  type ItmReportSigningProposal,
  type ItmReportSigningSlot,
  type ItmReportVoidedSigning,
  samePerson,
} from '@ssm-usor/contracts';
import { itmReportSignatureFields } from '@ssm-usor/document-engine';

import type { AdminClient } from '../../lib/admin-db';
import type { DataClient } from '../../lib/db';
import { fromDatabaseError } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import { sha256 } from '../../lib/hash';
import { type PdfSigningServices, rewriteVersioned, signField } from '../../lib/pdf-signing';
import { toIso } from '../../lib/timestamps';
import { memberSigners } from '../signing/signers';
import { toItmReportDocument } from './compute';
import { type ItmReportServices, type ItmReportSigner, renderItmReportForSigning } from './render';
import { frozenValues } from './store';

const signingColumns =
  'id, round, started_at, voided_at, void_reason, signature_requests!signature_requests_itm_report_signing_in_organization(slot, state, void_reason, signer_account_id), itm_report_signatures!itm_report_signatures_signing_in_organization(slot, signer_account_id, signer_name, signed_at)';

type SigningRead = {
  id: string;
  round: number;
  started_at: string;
  voided_at: string | null;
  void_reason: string | null;
  signature_requests: {
    slot: string;
    state: string;
    void_reason: string | null;
    signer_account_id: string | null;
  }[];
  itm_report_signatures: {
    slot: string;
    signer_account_id: string;
    signer_name: string;
    signed_at: string;
  }[];
};

async function memberNames(db: DataClient) {
  return (await memberSigners(db)).map(({ accountId, name, contact }) => ({
    accountId,
    // The function's types say text, but a member who never set a name has none.
    name: ((name as string | null) ?? '').trim(),
    email: contact?.channel === 'email' ? contact.address : null,
  }));
}

// A request voided with its round was still waiting; one voided earlier, when its signer lost
// standing, had left the slot to paper.
const waitingIn = (round: SigningRead) =>
  round.signature_requests.filter((request) =>
    round.voided_at
      ? request.state === 'void' && request.void_reason === 'report_changed'
      : request.state === 'pending'
  );

async function slotsOf(db: DataClient, round: SigningRead): Promise<ItmReportSigningSlot[]> {
  const waiting = waitingIn(round);
  const names = waiting.length > 0 ? await memberNames(db) : [];
  return itmReportSignerSlots.map((slot) => {
    const signature = round.itm_report_signatures.find((each) => each.slot === slot);
    if (signature) {
      return {
        slot,
        state: 'signed' as const,
        signer: { accountId: signature.signer_account_id, name: signature.signer_name },
        signedAt: toIso(signature.signed_at),
      };
    }
    const request = waiting.find((each) => each.slot === slot && each.signer_account_id);
    if (request) {
      const accountId = request.signer_account_id!;
      return {
        slot,
        state: 'pending' as const,
        signer: {
          accountId,
          name: names.find((member) => member.accountId === accountId)?.name ?? '',
        },
        signedAt: null,
      };
    }
    return { slot, state: 'paper' as const, signer: null, signedAt: null };
  });
}

/**
 * The live round, or else the last one when a change to the report voided it. A round voided by
 * a restart always has a live one after it.
 */
export async function readItmReportSignings(
  db: DataClient,
  organizationId: string,
  { year, half }: ItmReportSemester
): Promise<{ signing: ItmReportSigning | null; voidedSigning: ItmReportVoidedSigning | null }> {
  const { data, error } = await db
    .from('itm_report_signings')
    .select(signingColumns)
    .eq('organization_id', organizationId)
    .eq('year', year)
    .eq('half', half)
    .order('round', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'itm report signing');
  if (!data) return { signing: null, voidedSigning: null };
  const round = data as unknown as SigningRead;
  if (round.voided_at) {
    if (round.void_reason !== 'report_changed') return { signing: null, voidedSigning: null };
    return {
      signing: null,
      voidedSigning: {
        round: round.round,
        startedAt: toIso(round.started_at),
        voidedAt: toIso(round.voided_at),
        slots: await slotsOf(db, round),
      },
    };
  }
  const slots = await slotsOf(db, round);
  return {
    signing: {
      round: round.round,
      startedAt: toIso(round.started_at),
      complete: slots.every((slot) => slot.state !== 'pending'),
      slots,
    },
    voidedSigning: null,
  };
}

export async function readItmReportSigning(
  db: DataClient,
  organizationId: string,
  semester: ItmReportSemester
): Promise<ItmReportSigning | null> {
  return (await readItmReportSignings(db, organizationId, semester)).signing;
}

/**
 * The certificate holder is matched by name, as ADR 051 says; two members bearing the legal
 * representative's name leave the slot to paper rather than guess which one holds it.
 */
export async function itmReportSigningProposals(
  db: DataClient,
  organizationId: string
): Promise<ItmReportSigningProposal[]> {
  const [members, organization] = await Promise.all([
    memberNames(db),
    db
      .from('organizations')
      .select('legal_representative_name, head_of_service_name, head_of_service_user_id')
      .eq('id', organizationId)
      .maybeSingle(),
  ]);
  if (organization.error) throw fromDatabaseError(organization.error, 'itm report signers');
  const head = members.find(
    (member) => member.accountId === organization.data?.head_of_service_user_id
  );
  const holderName = organization.data?.legal_representative_name?.trim();
  const holders = holderName
    ? members.filter((member) => member.name && samePerson(member.name, holderName))
    : [];
  const holderUnmatched = !holderName
    ? 'no_name'
    : holders.length === 0
      ? 'no_member'
      : holders.length > 1
        ? 'several_members'
        : null;
  return [
    {
      slot: 'legal_representative',
      printedName: holderName || null,
      signer: holderUnmatched ? null : holders[0]!,
      unmatched: holderUnmatched,
    },
    {
      slot: 'head_of_service',
      printedName: organization.data?.head_of_service_name?.trim() || null,
      signer: head ?? null,
      unmatched: head ? null : 'no_member',
    },
  ];
}

const signerUnavailable = () =>
  new ApiError(
    'service_unavailable',
    'The signing service could not be reached. Nothing was signed; try again in a moment.',
    undefined,
    'signer_unavailable'
  );

export const signingFolderOf = (organizationId: string, { year, half }: ItmReportSemester) =>
  `${organizationId}/itm-reports/${year}-${half}/`;

const slotUnmatched = () =>
  ApiError.conflict(
    itmReportErrorReasons.slotUnmatched,
    'A confirmed slot has no member to sign it; leave it for paper.'
  );

export type StartSigningDeps = {
  db: DataClient;
  admin: AdminClient;
  files: {
    writeDocument(path: string, bytes: Uint8Array, options: { replace: boolean }): Promise<void>;
    removeDocument(path: string): Promise<void>;
  };
  services: ItmReportServices;
  signer: ItmReportSigner | null;
};

/** The PDF is drawn from the very report frozen with it, so the two cannot differ. */
export async function startItmReportSigning(
  deps: StartSigningDeps,
  start: {
    organizationId: string;
    startedBy: string;
    semester: ItmReportSemester;
    updatedAt: string | null;
    report: ItmReport;
    confirmed: ItmReportSignerSlot[];
  }
) {
  const { organizationId, semester, report } = start;
  if (!deps.signer) throw signerUnavailable();
  const proposals = await itmReportSigningProposals(deps.db, organizationId);
  const requests = start.confirmed.map((slot) => {
    const signer = proposals.find((proposal) => proposal.slot === slot)?.signer;
    if (!signer) throw slotUnmatched();
    return { slot, signer_account_id: signer.accountId };
  });

  const pdf = new Uint8Array(
    await renderItmReportForSigning(toItmReportDocument(report), deps.services, deps.signer)
  );
  const path = `${signingFolderOf(organizationId, semester)}${crypto.randomUUID()}-v1.pdf`;
  await deps.files.writeDocument(path, pdf, { replace: false });
  const started = await deps.admin.rpc('start_itm_report_signing', {
    p_organization_id: organizationId,
    p_started_by: start.startedBy,
    p_year: semester.year,
    p_half: semester.half,
    p_updated_at: start.updatedAt as string,
    p_frozen: frozenValues(report),
    p_storage_path: path,
    p_digest: await sha256(pdf),
    p_requests: requests,
  });
  if (started.error) {
    await deps.files.removeDocument(path).catch(() => undefined);
    throw fromDatabaseError(started.error, 'start itm report signing');
  }
}

const roundColumns =
  'id, organization_id, year, half, version, storage_path, digest, certified_at, voided_at';

type RoundRow = {
  id: string;
  organization_id: string;
  year: number;
  half: number;
  version: number;
  storage_path: string;
  digest: string;
  certified_at: string | null;
  voided_at: string | null;
};

const requestNotPending = () =>
  ApiError.conflict('request_not_pending', 'The report changed since the request was issued.');

const roundBusy = () =>
  ApiError.conflict('sheet_busy', 'The report was being signed by someone else. Try again.');

export async function applyItmReportSignature(
  deps: { admin: AdminClient; sheets: PdfSigningServices },
  signingId: string,
  slot: ItmReportSignerSlot,
  signer: { certificatePem: string; chainPem: string[]; name: string },
  sign: (toSign: ArrayBuffer, prepared: ArrayBuffer) => Promise<ArrayBuffer>
) {
  const { admin, sheets } = deps;
  const service = sheets.signer;
  if (!service) throw signerUnavailable();
  let signedAt = sheets.now();
  const { before, after } = await rewriteVersioned(sheets.files, {
    async read() {
      const read = await admin
        .from('itm_report_signings')
        .select(roundColumns)
        .eq('id', signingId)
        .maybeSingle();
      if (read.error) throw fromDatabaseError(read.error, 'itm report signing');
      const round = read.data as RoundRow | null;
      if (!round || round.voided_at) throw requestNotPending();
      return round;
    },
    pathOf: (round) => round.storage_path,
    nextPathOf: (round) =>
      `${signingFolderOf(round.organization_id, { year: round.year, half: round.half === 1 ? 1 : 2 })}${round.id}-v${round.version + 1}-${crypto.randomUUID().slice(0, 8)}.pdf`,
    unverified(round) {
      console.error(
        `ITM report signing ${round.id} does not match its digest at version ${round.version}.`
      );
      return new ApiError('internal_error', 'The stored report could not be verified.');
    },
    async rewrite(round, bytes) {
      signedAt = sheets.now();
      return {
        bytes: await signField(
          service,
          bytes,
          {
            field: itmReportSignatureFields[slot],
            certificatePem: signer.certificatePem,
            chainPem: signer.chainPem,
            reason: `Raportul semestrial către ITM: ${itmReportSignerSlotLabels[slot]}`,
            signedAt,
            certify: round.certified_at === null,
            lockFields: [],
            name: signer.name,
          },
          sign
        ),
        certify: signedAt.toISOString(),
      };
    },
    async advance(round, next, { path, digest }) {
      const moved = await admin
        .from('itm_report_signings')
        .update({
          storage_path: path,
          digest,
          version: round.version + 1,
          ...(round.certified_at ? {} : { certified_at: next.certify }),
        })
        .eq('id', round.id)
        .eq('version', round.version)
        .is('voided_at', null)
        .select(roundColumns)
        .maybeSingle();
      if (moved.error) {
        await sheets.files.removeDocument(path).catch(() => undefined);
        throw fromDatabaseError(moved.error, 'advance itm report signing');
      }
      return moved.data as RoundRow | null;
    },
    busy: roundBusy,
  });
  return {
    digestBefore: before.digest,
    digestAfter: after.digest,
    version: after.version,
    signedAt,
  };
}

export async function readSignedItmReport(
  db: DataClient,
  files: { readDocument(path: string): Promise<Uint8Array> },
  organizationId: string,
  { year, half }: ItmReportSemester
) {
  const { data, error } = await db
    .from('itm_report_signings')
    .select('storage_path, digest')
    .eq('organization_id', organizationId)
    .eq('year', year)
    .eq('half', half)
    .is('voided_at', null)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'itm report signing');
  if (!data) {
    throw new ApiError(
      'not_found',
      'The report has no signing under way.',
      undefined,
      itmReportErrorReasons.notSigning
    );
  }
  const bytes = await files.readDocument(data.storage_path);
  if ((await sha256(bytes)) !== data.digest) {
    console.error(`An ITM report's signed PDF does not match its digest: ${data.storage_path}`);
    throw new ApiError('internal_error', 'The stored report could not be verified.');
  }
  return bytes;
}
