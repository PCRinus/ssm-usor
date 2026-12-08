import { z } from 'zod';

import { documentRevisionSchema } from './documents';
import { workAccidentDocumentTypeKeySchema, workAccidentStepKeySchema } from './work-accidents';

export const generateWorkAccidentDocumentTypeSchema = workAccidentDocumentTypeKeySchema.exclude([
  'accident_statement',
  'accident_statement_copy',
  'work_accident_fiam',
  'work_accident_fiam_annex',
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

const dossierEvidenceSection = z.enum([
  'c',
  'd',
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
]);

export const generateWorkAccidentDocumentRequestSchema = z.object({
  sending: workAccidentCoverLetterSendingSchema.optional(),
  dossierEvidence: z
    .array(z.object({ fileId: z.uuid(), section: dossierEvidenceSection }))
    .max(250)
    .optional(),
});

export const workAccidentCaseDocumentSchema = z.object({
  id: z.uuid(),
  typeKey: workAccidentDocumentTypeKeySchema,
  title: z.string(),
  victimId: z.uuid().nullable(),
  statementId: z.uuid().nullable(),
  editable: z.boolean(),
  revisions: z.array(documentRevisionSchema),
});

export const workAccidentCaseDocumentsResponseSchema = z.object({
  documents: z.array(workAccidentCaseDocumentSchema),
});
export const workAccidentCaseDocumentResponseSchema = z.object({
  document: workAccidentCaseDocumentSchema,
});

export type GenerateWorkAccidentDocumentRequest = z.infer<
  typeof generateWorkAccidentDocumentRequestSchema
>;
export type WorkAccidentCoverLetterSending = z.infer<typeof workAccidentCoverLetterSendingSchema>;
export type WorkAccidentCaseDocument = z.infer<typeof workAccidentCaseDocumentSchema>;
