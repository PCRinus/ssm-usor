import { z } from 'zod';

import {
  documentRevisionSchema,
  documentRevisionStatusSchema,
  issueDocumentRequestSchema,
} from './documents';
import {
  workAccidentDocumentTypeKeySchema,
  workAccidentDossierEvidenceSectionSchema,
  workAccidentStatementStateSchema,
  workAccidentStepKeySchema,
} from './work-accidents';

export const generateWorkAccidentDocumentTypeSchema = workAccidentDocumentTypeKeySchema.exclude([
  'accident_statement',
  'accident_statement_copy',
]);

export const workAccidentCoverLetterSendingSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('recorded'), sendingId: z.uuid() }),
  z.object({
    type: z.literal('planned'),
    step: workAccidentStepKeySchema,
    recipient: z.string().trim().min(1).max(300),
    victimId: z.uuid().optional(),
    documentRevisionIds: z.array(z.uuid()).max(250),
    evidenceFileIds: z.array(z.uuid()).max(250),
  }),
]);

export const generateWorkAccidentDocumentRequestSchema = z.object({
  victimId: z.uuid().optional(),
  sending: workAccidentCoverLetterSendingSchema.optional(),
  dossierEvidence: z
    .array(z.object({ fileId: z.uuid(), section: workAccidentDossierEvidenceSectionSchema }))
    .max(250)
    .refine((entries) => new Set(entries.map(({ fileId }) => fileId)).size === entries.length)
    .optional(),
});

export const issueWorkAccidentDocumentRequestSchema = issueDocumentRequestSchema.extend({
  coverLetterDraftVersion: z.uuid().optional(),
});

export const workAccidentCaseDocumentSchema = z
  .object({
    id: z.uuid(),
    typeKey: workAccidentDocumentTypeKeySchema,
    title: z.string(),
    victimId: z.uuid().nullable(),
    statementId: z.uuid().nullable(),
    editable: z.boolean(),
    coverLetterDraftVersion: z.uuid().optional(),
    revisions: z.array(documentRevisionSchema),
  })
  .meta({ id: 'WorkAccidentCaseDocument' });

export const workAccidentDossierEntrySectionSchema = z.enum([
  'b',
  'c',
  'd',
  'e',
  'f',
  'g',
  'h',
  'i',
  'j',
  'k',
  'l',
  'm',
  'n',
  'o',
  'p',
  'q',
  'r',
]);
export type WorkAccidentDossierEntrySection = z.infer<typeof workAccidentDossierEntrySectionSchema>;
const dossierMissingItemSchema = z.object({
  id: z.string(),
  section: workAccidentDossierEntrySectionSchema,
  title: z.string(),
});
const dossierItemSectionSchema = z.union([z.literal('a'), workAccidentDossierEntrySectionSchema]);
export const workAccidentDossierItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('document'),
    id: z.string(),
    section: dossierItemSectionSchema,
    title: z.string(),
    typeKey: workAccidentDocumentTypeKeySchema,
    documentId: z.uuid().optional(),
  }),
  z.object({
    kind: z.literal('evidence'),
    id: z.string(),
    section: workAccidentDossierEntrySectionSchema,
    title: z.string(),
    fileId: z.uuid(),
  }),
  z.object({
    kind: z.literal('statement'),
    id: z.string(),
    section: workAccidentDossierEntrySectionSchema,
    title: z.string(),
    statementId: z.uuid(),
    state: workAccidentStatementStateSchema,
  }),
  z.object({
    kind: z.literal('training'),
    id: z.string(),
    section: workAccidentDossierEntrySectionSchema,
    title: z.string(),
    ready: z.boolean(),
  }),
  z.object({
    kind: z.literal('missing'),
    id: z.string(),
    section: workAccidentDossierEntrySectionSchema,
    title: z.string(),
    reason: z.enum(['missing', 'not_requested']),
  }),
]);
export type WorkAccidentDossierItem = z.infer<typeof workAccidentDossierItemSchema>;
// The numbered dossier's last revision, draft or issued, as its opis lists it. The opis itself
// takes the first `indexPages` pages.
const dossierIndexSchema = z.object({
  revisionId: z.uuid(),
  status: documentRevisionStatusSchema,
  indexPages: z.int().positive(),
  stale: z.boolean().optional(),
  entries: z.array(
    z.object({
      id: z.string(),
      section: workAccidentDossierEntrySectionSchema,
      title: z.string(),
      annex: z.string().nullable(),
      firstPage: z.int().positive(),
      lastPage: z.int().positive(),
    })
  ),
});
const workAccidentDocumentWarningSchema = z.object({
  code: z.literal('invalid_worker_facts_override'),
  victimId: z.uuid(),
  message: z.string(),
});
export type WorkAccidentDocumentWarning = z.infer<typeof workAccidentDocumentWarningSchema>;

export const workAccidentCaseDocumentsResponseSchema = z.object({
  documents: z.array(workAccidentCaseDocumentSchema),
  missingDossierItems: z.array(dossierMissingItemSchema),
  dossierItems: z.array(workAccidentDossierItemSchema),
  dossierIndex: dossierIndexSchema.nullable(),
});
export const workAccidentCaseDocumentResponseSchema = z.object({
  document: workAccidentCaseDocumentSchema,
  missingDossierItems: z.array(dossierMissingItemSchema).optional(),
  warnings: z.array(workAccidentDocumentWarningSchema).optional(),
});

export type GenerateWorkAccidentDocumentRequest = z.infer<
  typeof generateWorkAccidentDocumentRequestSchema
>;
export type WorkAccidentCoverLetterSending = z.infer<typeof workAccidentCoverLetterSendingSchema>;
export type WorkAccidentCaseDocument = z.infer<typeof workAccidentCaseDocumentSchema>;
