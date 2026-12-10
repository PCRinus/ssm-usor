import { z } from 'zod';

import { itmReportSemesterSchema, itmReportSignerSlotSchema } from './itm-reports';
import { listQuerySchema, listSearchSchema, pageSchema, repeatedQueryValue } from './list';
import { participantChannelSchema } from './participant-channels';
import { signatureSlotStateSchema } from './signature-slot-states';
import { type KnowledgeTest, knowledgeTestSchema } from './tests';
import {
  supplementaryTrainingReasonSchema,
  trainingAdmissionSchema,
  type TrainingDomain,
  trainingDomainLabels,
  trainingDomainSchema,
  type TrainingPhase,
  trainingPhaseLabels,
  trainingPhases,
  trainingPhaseSchema,
} from './trainings';

export const signerSlots = ['trainee', 'trainer', 'verifier', 'admitter'] as const;
export const signerSlotSchema = z.enum(signerSlots);
export type SignerSlot = z.infer<typeof signerSlotSchema>;

/** The slots of a test sheet (ADR 024): the examiner signs nothing else. */
export const testSheetSignerSlots = ['trainee', 'examiner'] as const;
export const testSheetSignerSlotSchema = z.enum(testSheetSignerSlots);
export type TestSheetSignerSlot = z.infer<typeof testSheetSignerSlotSchema>;

export const signatureRequestSlots = [...signerSlots, 'examiner'] as const;
export const signatureRequestSlotSchema = z.enum(signatureRequestSlots);
export type SignatureRequestSlot = z.infer<typeof signatureRequestSlotSchema>;

export const signerSlotLabels: Record<SignatureRequestSlot, string> = {
  trainee: 'Instruit',
  trainer: 'Instructor',
  verifier: 'Verificator',
  admitter: 'Admite la lucru',
  examiner: 'Examinator',
};

export const signatureRequestKinds = ['training_record', 'test_sheet'] as const;
export const signatureRequestKindSchema = z.enum(signatureRequestKinds);
export type SignatureRequestKind = z.infer<typeof signatureRequestKindSchema>;

const printedDay = (isoDate: string) => {
  const [year, month, day] = isoDate.slice(0, 10).split('-');
  return `${day}.${month}.${year}`;
};

const testSheetTestLabels: Record<KnowledgeTest, string> = {
  hiring: 'Test la angajare',
  annual: 'Test anual',
};

/**
 * One line naming what a request signs, for the lists that show both kinds alike:
 * "Instruire introductiv-generală SSM · 05.01.2026", "Fișa de test · Test la angajare SSM ·
 * 21.10.2026".
 */
export function signatureRequestLabel(
  document:
    | { kind: 'training_record'; domain: TrainingDomain; phase: TrainingPhase; heldOn: string }
    | { kind: 'test_sheet'; domain: TrainingDomain; test: KnowledgeTest; takenOn: string }
) {
  const domain = trainingDomainLabels[document.domain];
  return document.kind === 'training_record'
    ? `Instruire ${trainingPhaseLabels[document.phase].toLocaleLowerCase('ro')} ${domain} · ${printedDay(document.heldOn)}`
    : `Fișa de test · ${testSheetTestLabels[document.test]} ${domain} · ${printedDay(document.takenOn)}`;
}

export const signatureRequestStates = ['pending', 'signed', 'void'] as const;
export const signatureRequestStateSchema = z.enum(signatureRequestStates);
export type SignatureRequestState = z.infer<typeof signatureRequestStateSchema>;

export {
  type SignatureSlotState,
  signatureSlotStates,
  signatureSlotStateSchema,
} from './signature-slot-states';

export const signerKinds = ['member', 'employee', 'client_administrator'] as const;
export const signerKindSchema = z.enum(signerKinds);
export type SignerKind = z.infer<typeof signerKindSchema>;

export const signatureErrorReasons = {
  recordSigned: 'record_signed',
  examinerRequired: 'examiner_required',
  slotNotOnSheet: 'slot_not_on_sheet',
  recordHasSignatures: 'record_has_signatures',
  slotSigned: 'slot_signed',
  slotNotOnRecord: 'slot_not_on_record',
  slotNotOnReport: 'slot_not_on_report',
  reasonRequired: 'reason_required',
  signerNameRequired: 'signer_name_required',
  signerNotOfClient: 'signer_not_of_client',
  signerNotOfOrganization: 'signer_not_of_organization',
  signerNotAddressed: 'signer_not_addressed',
  signatureWrittenOnce: 'signature_written_once',
  agreementSignedElectronically: 'agreement_signed_electronically',
  codeRateLimited: 'code_rate_limited',
  codeAttemptsExceeded: 'code_attempts_exceeded',
  codeExpired: 'code_expired',
  codeAlreadyUsed: 'code_already_used',
  codeInvalid: 'code_invalid',
  signingSessionNotFound: 'signing_session_not_found',
  employeeHasNoAddress: 'employee_has_no_address',
  // 503: nothing was signed or sent.
  signingUnavailable: 'signing_unavailable',
  signingCodeNotSent: 'signing_code_not_sent',
  signingItemNotFound: 'signing_item_not_found',
  agreementSignedInPortal: 'agreement_signed_in_portal',
  signerHasNoAddress: 'signer_has_no_address',
  requestNotPending: 'request_not_pending',
  sessionMismatch: 'session_mismatch',
  sessionUsed: 'session_used',
  agreementNotAwaiting: 'agreement_not_awaiting',
  agreementSignerNotParty: 'agreement_signer_not_party',
  agreementRecorded: 'agreement_recorded',
  agreementWithdrawn: 'agreement_withdrawn',
  agreementWithdrawalRecorded: 'agreement_withdrawal_recorded',
  signerNameMismatch: 'signer_name_mismatch',
} as const;

/**
 * Why a request was voided, as `voidReason` carries it: these codes, or the member's own words
 * when they voided the record's signatures.
 */
export const signatureVoidReasons = [
  'record_changed',
  'signed_on_paper',
  'signer_changed',
  'paper',
  'signer_left',
  'archived',
  'withdrawn',
] as const;
export type SignatureVoidReason = (typeof signatureVoidReasons)[number];

export type SignatureErrorReason =
  (typeof signatureErrorReasons)[keyof typeof signatureErrorReasons];

export const signerCandidateSchema = z.object({
  accountId: z.uuid(),
  name: z.string(),
  // A member's professional title, an employee's contract title; null when none is held.
  jobTitle: z.string().nullable(),
  kind: signerKindSchema,
  // The employee a participant is; null for a member and an administrator who is not one.
  employeeId: z.uuid().nullable(),
});

export type SignerCandidate = z.infer<typeof signerCandidateSchema>;

export const signerCandidatesResponseSchema = z.object({
  items: z.array(signerCandidateSchema),
});

export type SignerCandidatesResponse = z.infer<typeof signerCandidatesResponseSchema>;

export const signatureSlotSchema = z.object({
  slot: signerSlotSchema,
  state: signatureSlotStateSchema,
  // The live request, or the newest void one.
  requestId: z.uuid().nullable(),
  // The account addressed by a pending or electronically signed slot, with its name as the app
  // knows it; null when the account is no longer a member or a participant.
  signer: z.object({ accountId: z.uuid(), name: z.string().nullable() }).nullable(),
  issuedAt: z.iso.datetime({ offset: true }).nullable(),
  notifiedAt: z.iso.datetime({ offset: true }).nullable(),
  // The signature, electronic or on paper: the name and function as printed.
  signedAt: z.iso.datetime({ offset: true }).nullable(),
  signerName: z.string().nullable(),
  signerJobTitle: z.string().nullable(),
  voidedAt: z.iso.datetime({ offset: true }).nullable(),
  voidReason: z.string().nullable(),
});

export type SignatureSlot = z.infer<typeof signatureSlotSchema>;

// Only what the signed sheet prints: the request, the addressed account, the delivery and the
// void reason stay with the specialist.
export const portalSignatureSlotSchema = signatureSlotSchema.pick({
  slot: true,
  state: true,
  signedAt: true,
  signerName: true,
  signerJobTitle: true,
});

export type PortalSignatureSlot = z.infer<typeof portalSignatureSlotSchema>;

/** Only the slots the record has: the verifier with a verifier, the admitter with an admission. */
export const recordSignaturesResponseSchema = z.object({
  recordId: z.uuid(),
  slots: z.array(signatureSlotSchema),
  // Any signature row, voided or on paper included, which keeps the record and its training from
  // being deleted.
  hasSignatures: z.boolean(),
});

export type RecordSignaturesResponse = z.infer<typeof recordSignaturesResponseSchema>;

export const paperSignatureRequestSchema = z.object({
  slot: signerSlotSchema,
  signerName: z.string().trim().min(1).max(160),
  signerJobTitle: z.string().trim().min(1).max(160).nullish(),
});

export type PaperSignatureRequest = z.infer<typeof paperSignatureRequestSchema>;

export const voidSignaturesRequestSchema = z.object({
  reason: z.string().trim().min(1).max(500),
});

export type VoidSignaturesRequest = z.infer<typeof voidSignaturesRequestSchema>;

/**
 * `withdrawn`: the employee went back to signing by hand, and no trainee request goes to them
 * while it stands. `in_contract`: a new hire whose employment contract carries the clause, which
 * counts as agreed, with no PDF of its own.
 */
export const signingAgreementStates = [
  'generated',
  'signed_electronically',
  'signed_on_paper',
  'withdrawn',
  'in_contract',
] as const;
export const signingAgreementStateSchema = z.enum(signingAgreementStates);
export type SigningAgreementState = z.infer<typeof signingAgreementStateSchema>;

/**
 * Null until the employee signs it in the portal, which it awaits from their first sign-in, or a
 * member records it as handed out, signed or settled otherwise.
 */
export const signingAgreementSchema = z
  .object({
    state: signingAgreementStateSchema,
    textVersion: z.union([z.literal(1), z.literal(2)]).optional(),
    generatedAt: z.iso.datetime({ offset: true }),
    signedAt: z.iso.datetime({ offset: true }).nullable(),
    // The scan of a paper agreement, a file of the client.
    clientFileId: z.uuid().nullable(),
    // The electronic signatures: the employee's first, then the employer's.
    employeeSignedAt: z.iso.datetime({ offset: true }).nullable(),
    employerSignedAt: z.iso.datetime({ offset: true }).nullable(),
    // Whose electronic signature the agreement waits for: the employee's first, then the
    // employer's; null once settled or recorded otherwise.
    awaiting: z.enum(['employee', 'employer']).nullable(),
    // A newer text the employee signed, awaiting the employer; the agreement above stays in force
    // until the employer signs it too.
    renewal: z
      .object({ textVersion: z.literal(2), employeeSignedAt: z.iso.datetime({ offset: true }) })
      .nullable(),
    // Null outside `withdrawn`. The withdrawal took effect at `recordedAt`, whatever the day of the
    // employee's written request; both are null on an agreement withdrawn before they were kept.
    withdrawal: z
      .object({
        recordedAt: z.iso.datetime({ offset: true }).nullable(),
        requestedOn: z.iso.date().nullable(),
        fileId: z.uuid().nullable(),
      })
      .nullable(),
  })
  .nullable();

export type SigningAgreement = z.infer<typeof signingAgreementSchema>;

/**
 * Why the agreement cannot be drawn up for the employee to sign in the portal: the client's legal
 * representative is not filled in (`missing` names what), or the employee has no email or phone
 * for the codes. Null when it can be, and once it is signed by the employee or recorded otherwise.
 */
export const signingAgreementUnavailableSchema = z
  .object({
    reason: z.enum(['missing_document_data', 'employee_has_no_address']),
    missing: z.array(z.enum(['client.representativeName', 'client.representativeRole'])),
  })
  .nullable();

export type SigningAgreementUnavailable = z.infer<typeof signingAgreementUnavailableSchema>;

export const signingAgreementResponseSchema = z.object({
  agreement: signingAgreementSchema,
  unavailable: signingAgreementUnavailableSchema,
});

export type SigningAgreementResponse = z.infer<typeof signingAgreementResponseSchema>;

export const signingAgreementVersionSchema = z.object({
  id: z.uuid(),
  date: z.iso.datetime({ offset: true }),
  hasStoredPdf: z.boolean(),
  clientFileId: z.uuid().nullable(),
});

export const memberSigningAgreementResponseSchema = signingAgreementResponseSchema.extend({
  previousVersions: z.array(signingAgreementVersionSchema),
});

/**
 * `signed_electronically` is set by the signing flow only. `signedOn` is the day a paper agreement
 * was signed, `requestedOn` and `requestFileId` the day and the scan of a withdrawal request; each
 * defaults to today in Romania and belongs to its state alone.
 */
export const signingAgreementStateRequestSchema = z
  .object({
    state: z.enum(['generated', 'signed_on_paper', 'withdrawn', 'in_contract']),
    clientFileId: z.uuid().nullish(),
    textVersion: z.union([z.literal(1), z.literal(2)]).optional(),
    signedOn: z.iso.date().optional(),
    requestedOn: z.iso.date().optional(),
    requestFileId: z.uuid().nullish(),
  })
  .superRefine((body, context) => {
    const outOfState = (path: string, belongsTo: string) =>
      context.addIssue({
        code: 'custom',
        path: [path],
        message: `Only an agreement recorded as ${belongsTo} takes this field.`,
      });
    if (
      body.textVersion !== undefined &&
      body.state !== 'signed_on_paper' &&
      body.state !== 'in_contract'
    ) {
      outOfState('textVersion', 'signed_on_paper or in_contract');
    }
    if (body.signedOn !== undefined && body.state !== 'signed_on_paper') {
      outOfState('signedOn', 'signed_on_paper');
    }
    if (body.state !== 'withdrawn') {
      if (body.requestedOn !== undefined) outOfState('requestedOn', 'withdrawn');
      if (body.requestFileId != null) outOfState('requestFileId', 'withdrawn');
    } else if (body.clientFileId != null) {
      context.addIssue({
        code: 'custom',
        path: ['clientFileId'],
        message: 'The scan of a withdrawal request goes in requestFileId.',
      });
    }
  });

export type SigningAgreementStateRequest = z.infer<typeof signingAgreementStateRequestSchema>;

/**
 * The employee's signing agreement beside a request: null when none is recorded, which the lists
 * warn about, and with the signatures so far, so a list can tell the employer's turn from unsigned.
 */
export const signingAgreementSummarySchema = z
  .object({
    state: signingAgreementStateSchema,
    employeeSignedAt: z.iso.datetime({ offset: true }).nullable(),
    employerSignedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .nullable();

export type SigningAgreementSummary = z.infer<typeof signingAgreementSummarySchema>;

const requestEmployeeSchema = z.object({
  id: z.uuid(),
  lastName: z.string(),
  firstName: z.string(),
});

const requestRecordSchema = z.object({
  id: z.uuid(),
  trainingId: z.uuid(),
  employee: requestEmployeeSchema,
  domain: trainingDomainSchema,
  phase: trainingPhaseSchema,
  heldOn: z.iso.date(),
});

const requestTestSheetSchema = z.object({
  id: z.uuid(),
  resultId: z.uuid(),
  domain: trainingDomainSchema,
  test: knowledgeTestSchema,
  takenOn: z.iso.date(),
});

/**
 * `record` for a training record's request and `testSheet` for a test sheet's, the other null;
 * `employee` and `label` for both, so a list shows either kind alike.
 */
export const signatureRequestItemSchema = z.object({
  id: z.uuid(),
  kind: signatureRequestKindSchema,
  label: z.string(),
  slot: signatureRequestSlotSchema,
  state: signatureRequestStateSchema,
  issuedAt: z.iso.datetime({ offset: true }),
  notifiedAt: z.iso.datetime({ offset: true }).nullable(),
  client: z.object({ id: z.uuid(), name: z.string() }),
  employee: requestEmployeeSchema,
  record: requestRecordSchema.nullable(),
  testSheet: requestTestSheetSchema.nullable(),
  signer: z.object({ accountId: z.uuid(), name: z.string().nullable() }).nullable(),
  agreement: signingAgreementSummarySchema,
});

export type SignatureRequestItem = z.infer<typeof signatureRequestItemSchema>;

export const signatureRequestListResponseSchema = z.object({
  items: z.array(signatureRequestItemSchema),
});

export type SignatureRequestListResponse = z.infer<typeof signatureRequestListResponseSchema>;

export const clientSignatureRequestsQuerySchema = z.object({
  state: signatureRequestStateSchema.default('pending'),
});

// The slots the Semnături place lists: every one but the trainee's, who signs in the portal.
export const signatureListSlots = ['trainer', 'verifier', 'admitter', 'examiner'] as const;
export const signatureListSlotSchema = z.enum(signatureListSlots);
export type SignatureListSlot = z.infer<typeof signatureListSlotSchema>;

export const signatureListSubjects = [...trainingPhases, 'test', 'itm_report'] as const;
export const signatureListSubjectSchema = z.enum(signatureListSubjects);
export type SignatureListSubject = z.infer<typeof signatureListSubjectSchema>;

export const signatureListSortKeys = ['issuedAt', 'day', 'client'] as const;
export type SignatureListSortKey = (typeof signatureListSortKeys)[number];

export const signatureListFiltersSchema = z.object({
  client: repeatedQueryValue(z.uuid()).optional(),
  domain: repeatedQueryValue(trainingDomainSchema).optional(),
  kind: repeatedQueryValue(signatureListSubjectSchema).optional(),
});

export type SignatureListFilters = z.infer<typeof signatureListFiltersSchema>;

export const listMySignaturesQuerySchema = listQuerySchema(signatureListSortKeys, 'issuedAt')
  .extend({
    // Matches the workers' names only, never a CNP: the search sits in the page's address.
    q: listSearchSchema.optional(),
  })
  .extend(signatureListFiltersSchema.shape);

export type ListMySignaturesQuery = z.infer<typeof listMySignaturesQuerySchema>;

export const signatureListWorkerSchema = z.object({
  employee: requestEmployeeSchema,
  agreement: signingAgreementSummarySchema,
  // One request for each slot the signer holds on the worker's record or sheet.
  requests: z.array(z.object({ id: z.uuid(), slot: signatureListSlotSchema })).min(1),
});

export type SignatureListWorker = z.infer<typeof signatureListWorkerSchema>;

/** A training, or a test sheet: `phase` for a training and `test` for a sheet, the other null. */
export const clientSignatureListItemSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['training', 'test_sheet']),
  client: z.object({ id: z.uuid(), name: z.string() }),
  domain: trainingDomainSchema,
  phase: trainingPhaseSchema.nullable(),
  test: knowledgeTestSchema.nullable(),
  day: z.iso.date(),
  slots: z.array(signatureListSlotSchema).min(1),
  // The oldest pending request on the row.
  issuedAt: z.iso.datetime({ offset: true }),
  signatures: z.int().min(1),
  workers: z.array(signatureListWorkerSchema).min(1),
});

export type ClientSignatureListItem = z.infer<typeof clientSignatureListItemSchema>;

/** A round of signing of the organization's semi-annual ITM report (ADR 051): no client, no workers. */
export const itmReportSignatureListItemSchema = z.object({
  id: z.uuid(),
  kind: z.literal('itm_report'),
  semester: itmReportSemesterSchema,
  // The semester's last day.
  day: z.iso.date(),
  slots: z.array(itmReportSignerSlotSchema).min(1),
  issuedAt: z.iso.datetime({ offset: true }),
  signatures: z.int().min(1),
  requests: z.array(z.object({ id: z.uuid(), slot: itmReportSignerSlotSchema })).min(1),
});

export type ItmReportSignatureListItem = z.infer<typeof itmReportSignatureListItemSchema>;

export const signatureListItemSchema = z.discriminatedUnion('kind', [
  clientSignatureListItemSchema,
  itmReportSignatureListItemSchema,
]);

export type SignatureListItem = z.infer<typeof signatureListItemSchema>;

export const isClientSignatureListItem = (
  item: SignatureListItem
): item is ClientSignatureListItem => item.kind !== 'itm_report';

/** `total` counts rows; `signatures` counts the requests on them, which is what a code signs. */
export const signatureListResponseSchema = pageSchema(signatureListItemSchema).extend({
  unfilteredTotal: z.int().min(0),
  signatures: z.int().min(0),
  unfilteredSignatures: z.int().min(0),
});

export type SignatureListResponse = z.infer<typeof signatureListResponseSchema>;

const portalPersonSchema = z.object({ name: z.string(), jobTitle: z.string() });

/** As `signatureRequestItemSchema`: `record` or `testSheet`, the other null. */
export const portalSignatureRequestSchema = z.object({
  id: z.uuid(),
  kind: signatureRequestKindSchema,
  label: z.string(),
  slot: signatureRequestSlotSchema,
  issuedAt: z.iso.datetime({ offset: true }),
  // The person the slot prints: the trainee, the trainer, the verifier, who admits to work, or
  // the examiner.
  signerName: z.string(),
  employee: requestEmployeeSchema,
  record: z
    .object({
      id: z.uuid(),
      employee: z.object({ id: z.uuid(), lastName: z.string(), firstName: z.string() }),
      domain: trainingDomainSchema,
      phase: trainingPhaseSchema,
      heldOn: z.iso.date(),
      durationMinutes: z.int(),
      material: z.string(),
      trainer: portalPersonSchema,
      verifier: portalPersonSchema.nullable(),
      supplementaryReason: supplementaryTrainingReasonSchema.nullable(),
      occupation: z.string(),
      admission: trainingAdmissionSchema.nullable(),
    })
    .nullable(),
  testSheet: z
    .object({
      id: z.uuid(),
      resultId: z.uuid(),
      domain: trainingDomainSchema,
      test: knowledgeTestSchema,
      code: z.string(),
      title: z.string(),
      takenOn: z.iso.date(),
      score: z.int(),
      total: z.int(),
      examiner: portalPersonSchema.nullable(),
    })
    .nullable(),
  agreement: signingAgreementSummarySchema,
});

export type PortalSignatureRequest = z.infer<typeof portalSignatureRequestSchema>;

export const portalSignatureRequestsResponseSchema = z.object({
  items: z.array(portalSignatureRequestSchema),
});

export type PortalSignatureRequestsResponse = z.infer<typeof portalSignatureRequestsResponseSchema>;

export const signingAgreementParties = ['employee', 'employer'] as const;
export const signingAgreementPartySchema = z.enum(signingAgreementParties);
export type SigningAgreementParty = z.infer<typeof signingAgreementPartySchema>;

// A session signs within one Worker request, a few dozen subrequests per item.
export const SIGNING_SESSION_MAX_ITEMS = 30;
const idList = z.array(z.uuid()).max(SIGNING_SESSION_MAX_ITEMS);

export const signingSessionRequestSchema = z
  .object({
    requestIds: idList,
    // Only in the portal: an employee's own agreement, or for the client administrator the
    // agreements of the client's employees that await the employer.
    agreementEmployeeIds: idList.optional(),
    statementIds: idList.optional(),
  })
  .superRefine((body, ctx) => {
    const total =
      body.requestIds.length +
      (body.agreementEmployeeIds?.length ?? 0) +
      (body.statementIds?.length ?? 0);
    if (total === 0) {
      ctx.addIssue({ code: 'custom', path: ['requestIds'], message: 'Nothing to sign.' });
    }
    if (total > SIGNING_SESSION_MAX_ITEMS) {
      ctx.addIssue({
        code: 'custom',
        path: ['requestIds'],
        message: `At most ${SIGNING_SESSION_MAX_ITEMS} items in one session.`,
      });
    }
    if (new Set(body.requestIds).size !== body.requestIds.length) {
      ctx.addIssue({ code: 'custom', path: ['requestIds'], message: 'Each request once.' });
    }
    const agreements = body.agreementEmployeeIds ?? [];
    if (new Set(agreements).size !== agreements.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['agreementEmployeeIds'],
        message: 'Each agreement once.',
      });
    }
    const statements = body.statementIds ?? [];
    if (new Set(statements).size !== statements.length) {
      ctx.addIssue({ code: 'custom', path: ['statementIds'], message: 'Each statement once.' });
    }
  });

export type SigningSessionRequest = z.infer<typeof signingSessionRequestSchema>;

export const statementSigningPartySchema = z.enum([
  'declarant',
  'commission_member',
  'statement_taker',
]);
export type StatementSigningParty = z.infer<typeof statementSigningPartySchema>;

export const signingSessionItemSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('request'), requestId: z.uuid() }),
  z.object({
    kind: z.literal('agreement'),
    employeeId: z.uuid(),
    party: signingAgreementPartySchema,
  }),
  z.object({
    kind: z.literal('statement'),
    statementId: z.uuid(),
    party: statementSigningPartySchema,
  }),
]);

export type SigningSessionItem = z.infer<typeof signingSessionItemSchema>;

export const signingSessionResponseSchema = z.object({
  sessionId: z.uuid(),
  channel: participantChannelSchema,
  // The address the code went to, masked: `i***@example.ro`, `+40 7** *** *12`.
  addressHint: z.string(),
  expiresAt: z.iso.datetime({ offset: true }),
  // Agreements first, then the requests in the order asked.
  items: z.array(signingSessionItemSchema),
});

export type SigningSessionResponse = z.infer<typeof signingSessionResponseSchema>;

export const signCodeRequestSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Six digits.'),
});

export type SignCodeRequest = z.infer<typeof signCodeRequestSchema>;

/**
 * Why one item of a session was not signed while the others were: `request_not_pending` and
 * `agreement_not_awaiting` when it was signed, voided or changed since the code was asked for,
 * `agreement_changed` when the agreement no longer says what it said then, and likewise
 * `statement_not_awaiting` and `statement_changed` for an accident statement,
 * `missing_document_data` for an agreement of a client without its legal representative's name
 * or role,
 * `client_archived`, `signer_not_of_client` when the signer left the organization or the client,
 * `sheet_busy` when another write held the sheet, `slot_not_on_sheet` for a slot the sheet has no
 * field for (the fire-safety sheet's verifier and admitter), `missing_sheet_data` when the sheet
 * cannot be drawn up yet, `row_locked` when the record's row is held by a signature whose evidence
 * is missing, the signer service's own refusals (`already_signed`, `locked_field`,
 * `unknown_fields`, `cannot_certify`, `signer_refused` for any other), `signer_unavailable` and
 * `pdf_unavailable` when a service failed, `template_missing`, and `signing_failed` for anything
 * else.
 */
export const signingItemFailureReasons = [
  'request_not_pending',
  'agreement_not_awaiting',
  'agreement_changed',
  'statement_not_awaiting',
  'statement_form_outdated',
  'statement_agreement_required',
  'agreement_withdrawn',
  'statement_changed',
  'missing_document_data',
  'client_archived',
  'signer_not_of_client',
  'sheet_busy',
  'slot_not_on_sheet',
  'missing_sheet_data',
  'row_locked',
  'already_signed',
  'locked_field',
  'unknown_fields',
  'cannot_certify',
  'signer_refused',
  'signer_unavailable',
  'pdf_unavailable',
  'template_missing',
  'signing_failed',
] as const;
export const signingItemFailureReasonSchema = z.enum(signingItemFailureReasons);
export type SigningItemFailureReason = z.infer<typeof signingItemFailureReasonSchema>;

export const signSessionResponseSchema = z.object({
  signed: z.array(
    z.object({
      requestId: z.uuid(),
      // The trainee's signing agreement after this session; a record is signed without one, and
      // the screen keeps warning.
      agreementState: signingAgreementStateSchema.nullable(),
    })
  ),
  failed: z.array(z.object({ requestId: z.uuid(), reason: signingItemFailureReasonSchema })),
  agreements: z.array(
    z.object({
      employeeId: z.uuid(),
      party: signingAgreementPartySchema,
      signed: z.boolean(),
      reason: signingItemFailureReasonSchema.nullable(),
      agreementState: signingAgreementStateSchema.nullable(),
    })
  ),
  statements: z.array(
    z.object({
      statementId: z.uuid(),
      signed: z.boolean(),
      reason: signingItemFailureReasonSchema.nullable(),
    })
  ),
});

export type SignSessionResponse = z.infer<typeof signSessionResponseSchema>;

export const portalSigningAgreementItemSchema = z.object({
  employee: z.object({ id: z.uuid(), lastName: z.string(), firstName: z.string() }),
  agreement: signingAgreementSchema.unwrap(),
  // The employee has signed and the employer has not.
  awaitingEmployer: z.boolean(),
});

export type PortalSigningAgreementItem = z.infer<typeof portalSigningAgreementItemSchema>;

export const portalSigningAgreementsResponseSchema = z.object({
  items: z.array(portalSigningAgreementItemSchema),
});

export type PortalSigningAgreementsResponse = z.infer<typeof portalSigningAgreementsResponseSchema>;
