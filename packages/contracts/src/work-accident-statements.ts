import { z } from 'zod';

import { maxClientFileBytes } from './client-files';
import { participantChannelSchema } from './participant-channels';
import { statementIdReadLimits } from './statement-id-read';
import {
  workAccidentIdDocumentTypeSchema,
  workAccidentStatementRoleSchema,
  workAccidentStatementStateSchema,
} from './work-accidents';

const text = (length: number) => z.string().trim().min(1).max(length);
const timestamp = z.iso.datetime({ offset: true });
const day = z.iso.date();

export const workAccidentStatementFieldNames = {
  declarant: 'statement_sig_declarant',
  attestation: 'statement_sig_member',
  attestationDate: 'statement_date_member',
  member: 'copy_sig_member',
} as const;

export const maxWorkAccidentStatementText = 20_000;
export const maxWorkAccidentPaperOriginalBytes = maxClientFileBytes;

export const requestableStatementRoles = ['victim', 'witness', 'other'] as const;
// The art. 134 declaration goes the same way as a statement but answers a medical certificate.
const askedRoleSchema = z.enum([...requestableStatementRoles, 'medical_declaration']);

export const requestWorkAccidentStatementsSchema = z.object({
  requests: z
    .array(
      z.object({
        employeeId: z.uuid(),
        role: askedRoleSchema,
        victimId: z.uuid().nullable(),
      })
    )
    .min(1)
    .max(30)
    .superRefine((requests, ctx) => {
      const employees = requests.map(({ employeeId }) => employeeId.toLowerCase());
      if (new Set(employees).size !== employees.length) {
        ctx.addIssue({ code: 'custom', message: 'Each worker once.' });
      }
    }),
});

export const voidWorkAccidentStatementSchema = z.object({
  reason: text(4000),
  requestAgain: z.boolean(),
});

/**
 * A statement written and signed by hand. It is either one already asked for that the declarant
 * gives on paper instead, or a new one, which is how a person from outside the client gives one.
 * An art. 134 declaration is kept as its original alone, so it has no typed text or page count.
 */
export const paperWorkAccidentStatementSchema = z.object({
  statementId: z.uuid().nullable(),
  declarant: z
    .discriminatedUnion('type', [
      z.object({ type: z.literal('employee'), employeeId: z.uuid() }),
      z.object({ type: z.literal('outside'), name: text(300), employerName: text(300) }),
    ])
    .nullable(),
  role: askedRoleSchema.nullable(),
  victimId: z.uuid().nullable(),
  // Typed from the handwritten original, for the copy art. 123 h) asks for.
  statementText: text(maxWorkAccidentStatementText).nullable(),
  pageCount: z.int().min(1).max(99).nullable(),
});

export const uploadPaperOriginalQuerySchema = z.object({ fileName: text(255) });

export const workAccidentStatementFileKinds = [
  'signed',
  'typed_copy',
  'paper_original',
  'id_photo',
] as const;
export const workAccidentStatementFileKindSchema = z.enum(workAccidentStatementFileKinds);
export type WorkAccidentStatementFileKind = z.infer<typeof workAccidentStatementFileKindSchema>;

export const workAccidentStatementLinkSchema = z.object({
  url: z.url(),
  expiresInSeconds: z.int(),
});

export const statementDeclarantReachSchema = z.enum([
  'participant',
  'invited',
  'invitable',
  'unreachable',
  'withdrawn',
]);

// What keeps a worker from signing a statement in the portal, as far as their signing agreement
// goes: none signed, only the text before statements, the employer's countersignature missing, or
// withdrawn.
export const statementAgreementStandingSchema = z.enum([
  'none',
  'old_text',
  'awaiting_employer',
  'withdrawn',
]);
export type StatementAgreementStanding = z.infer<typeof statementAgreementStandingSchema>;

export const workAccidentStatementForms = ['commission', 'minor'] as const;
export const workAccidentStatementFormSchema = z.enum(workAccidentStatementForms);
export type WorkAccidentStatementForm = z.infer<typeof workAccidentStatementFormSchema>;

export const workAccidentStatementDetailSchema = z.object({
  id: z.uuid(),
  role: workAccidentStatementRoleSchema,
  state: workAccidentStatementStateSchema,
  declarantName: z.string(),
  // Null for a person from outside the client.
  employeeId: z.uuid().nullable(),
  agreement: statementAgreementStandingSchema.nullable(),
  declarantJobTitle: z.string().nullable(),
  outsideEmployerName: z.string().nullable(),
  victimId: z.uuid().nullable(),
  requestedAt: timestamp,
  notifiedAt: timestamp.nullable(),
  notifiedChannel: participantChannelSchema.nullable(),
  notifiedAddressHint: z.string().nullable(),
  signedAt: timestamp.nullable(),
  filedAt: timestamp.nullable(),
  filedByName: z.string().nullable(),
  voidedAt: timestamp.nullable(),
  voidReason: z.string().nullable(),
  paperReceivedAt: timestamp.nullable(),
  pageCount: z.int().nullable(),
  correctionReportedAt: timestamp.nullable(),
  correctionNote: z.string().nullable(),
  canFile: z.boolean(),
  formOutdated: z.boolean(),
  files: z.array(workAccidentStatementFileKindSchema),
});
export type WorkAccidentStatementDetail = z.infer<typeof workAccidentStatementDetailSchema>;

export const workAccidentStatementsResponseSchema = z.object({
  statements: z.array(workAccidentStatementDetailSchema),
  candidates: z.array(
    z.object({
      employeeId: z.uuid(),
      name: z.string(),
      jobTitle: z.string(),
      workplace: z.string().nullable(),
      victimId: z.uuid().nullable(),
      reach: statementDeclarantReachSchema,
      agreement: statementAgreementStandingSchema.nullable(),
    })
  ),
});
export type WorkAccidentStatementsResponse = z.infer<typeof workAccidentStatementsResponseSchema>;

export const requestWorkAccidentStatementsResponseSchema =
  workAccidentStatementsResponseSchema.extend({
    unreached: z.array(z.uuid()),
    smsTrialRefused: z.array(z.uuid()),
  });

export const workAccidentStatementErrorReasons = {
  notAwaiting: 'statement_not_awaiting',
  changed: 'statement_changed',
  alreadyRequested: 'statement_already_requested',
  notReached: 'statement_not_reached',
  cannotFile: 'statement_cannot_file',
  formOutdated: 'statement_form_outdated',
  fileMissing: 'statement_file_missing',
  textMissing: 'statement_text_missing',
  agreementRequired: 'statement_agreement_required',
  fieldsMissing: 'statement_fields_missing',
  // The case was not started from a medical certificate, or already holds a live declaration.
  declarationRefused: 'statement_declaration_refused',
  declarationRequiresInjuredWorker: 'statement_declaration_requires_injured_worker',
  caseHasSigned: 'work_accident_statements_signed',
} as const;

const editableWorkerFields = [
  'cnp',
  'birthDate',
  'birthPlace',
  'homeAddress',
  'profession',
] as const;
export const statementWorkerFieldSchema = z.enum(editableWorkerFields);
export type StatementWorkerField = z.infer<typeof statementWorkerFieldSchema>;

export const statementMissingWorkerFieldsSchema = z
  .object({
    cnp: z.string().regex(/^\d{13}$/),
    birthDate: day,
    birthPlace: text(200),
    homeAddress: text(500),
    profession: text(200),
  })
  .partial();

/**
 * Annex 14 asks for these; a declarant who truly has none (an unknown parent, a birth abroad, a
 * village without streets) says so, and the box prints a dash instead of waiting to be filled.
 */
export const statementDeclaredFields = [
  'parentOne',
  'parentTwo',
  'idIssuer',
  'idIssuedOn',
  'birthPlace',
  'birthCounty',
  'domicileCounty',
  'domicileLocality',
  'domicileStreet',
  'profession',
] as const;
export const statementDeclaredFieldSchema = z.enum(statementDeclaredFields);
export type StatementDeclaredField = z.infer<typeof statementDeclaredFieldSchema>;

export function statementFieldCanBeOmitted(
  field: StatementDeclaredField,
  idType: z.infer<typeof workAccidentIdDocumentTypeSchema> | null
) {
  return idType !== 'ci' || (field !== 'idIssuer' && field !== 'idIssuedOn');
}

export const statementDomicileSchema = z.object({
  county: text(100).nullable(),
  locality: text(200).nullable(),
  sector: text(10).nullable(),
  street: text(200).nullable(),
  number: text(20).nullable(),
  block: text(20).nullable(),
  entrance: text(20).nullable(),
  floor: text(20).nullable(),
  apartment: text(20).nullable(),
});
export type StatementDomicile = z.infer<typeof statementDomicileSchema>;

export const statementDeclaredDetailsSchema = z.object({
  birthCounty: text(100).nullable(),
  domicile: statementDomicileSchema,
  notApplicable: z.array(statementDeclaredFieldSchema).max(statementDeclaredFields.length),
});
export type StatementDeclaredDetails = z.infer<typeof statementDeclaredDetailsSchema>;

export const statementDraftSchema = z.object({
  parentOneFirstName: text(100).nullable(),
  parentTwoFirstName: text(100).nullable(),
  idDocumentType: workAccidentIdDocumentTypeSchema.nullable(),
  idDocumentSeries: text(20).nullable(),
  idDocumentNumber: text(30).nullable(),
  idDocumentIssuer: text(200).nullable(),
  idDocumentIssuedOn: day.nullable(),
  missingWorkerFields: statementMissingWorkerFieldsSchema,
  declaredDetails: statementDeclaredDetailsSchema,
  statementText: text(maxWorkAccidentStatementText).nullable(),
});
export type StatementDraft = z.infer<typeof statementDraftSchema>;

export const portalStatementSummarySchema = z.object({
  id: z.uuid(),
  role: workAccidentStatementRoleSchema,
  state: workAccidentStatementStateSchema,
  form: workAccidentStatementFormSchema,
  occurredAt: timestamp,
  requestedAt: timestamp,
  requestedByName: z.string().nullable(),
  signedAt: timestamp.nullable(),
});
export type PortalStatementSummary = z.infer<typeof portalStatementSummarySchema>;

export const portalStatementListSchema = z.object({ items: z.array(portalStatementSummarySchema) });

/**
 * Why the declarant cannot sign in the portal, so the form says so before they write: a trial
 * sends no SMS and they have no email, or there is no address at all.
 */
export const portalStatementSigningBlockSchema = z.enum([
  'sms_on_trial',
  'no_address',
  'agreement_withdrawn',
  'agreement_required',
  'agreement_pending',
]);

export const portalStatementSchema = portalStatementSummarySchema.extend({
  clientName: z.string(),
  event: z.object({
    occurredAt: timestamp,
    place: z.string().nullable(),
    involved: z.array(z.string()),
  }),
  // What the app holds, shown read-only; a null value is one the declarant fills in.
  declarant: z.object({
    lastName: z.string(),
    firstName: z.string(),
    cnp: z.string().nullable(),
    birthDate: day.nullable(),
    birthPlace: z.string().nullable(),
    homeAddress: z.string().nullable(),
    profession: z.string().nullable(),
    employer: z.string(),
    employedSince: day.nullable(),
    jobTitle: z.string(),
    workplace: z.string().nullable(),
  }),
  draft: statementDraftSchema,
  idPhotoUploaded: z.boolean(),
  idReadsRemaining: z.int().min(0).max(statementIdReadLimits.maxReads),
  correctionReportedAt: timestamp.nullable(),
  signing: z.object({
    channel: participantChannelSchema.nullable(),
    addressHint: z.string().nullable(),
    blocked: portalStatementSigningBlockSchema.nullable(),
  }),
});
export type PortalStatement = z.infer<typeof portalStatementSchema>;

export const portalStatementResponseSchema = z.object({ statement: portalStatementSchema });

/**
 * What the law gives a worker from their own accident case (ADR 050): their statement once filed,
 * their FIAM once the ITM approved it (art. 140 (4)), and the investigation report when they are
 * its only victim (art. 132 (1)), on the ITM route the inspector's.
 */
export const portalAccidentDocumentKinds = ['statement', 'fiam', 'investigation_report'] as const;
export const portalAccidentDocumentKindSchema = z.enum(portalAccidentDocumentKinds);
export type PortalAccidentDocumentKind = z.infer<typeof portalAccidentDocumentKindSchema>;

export const portalAccidentCaseSchema = z.object({
  caseId: z.uuid(),
  occurredAt: timestamp,
  documents: z.array(
    z.object({
      kind: portalAccidentDocumentKindSchema,
      // The statement, the issued revision or the uploaded file, as the link asks for it.
      id: z.uuid(),
      statementNumber: z.int().positive().optional(),
    })
  ),
});
export type PortalAccidentCase = z.infer<typeof portalAccidentCaseSchema>;

export const portalAccidentDocumentListSchema = z.object({
  items: z.array(portalAccidentCaseSchema),
});

export const reportStatementCorrectionSchema = z.object({ note: text(2000) });

export type RequestWorkAccidentStatements = z.infer<typeof requestWorkAccidentStatementsSchema>;
export type VoidWorkAccidentStatement = z.infer<typeof voidWorkAccidentStatementSchema>;
export type PaperWorkAccidentStatement = z.infer<typeof paperWorkAccidentStatementSchema>;
export type ReportStatementCorrection = z.infer<typeof reportStatementCorrectionSchema>;
export type StatementDeclarantReach = z.infer<typeof statementDeclarantReachSchema>;
export type PortalStatementSigningBlock = z.infer<typeof portalStatementSigningBlockSchema>;
