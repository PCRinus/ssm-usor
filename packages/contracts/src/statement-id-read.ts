import { z } from 'zod';

export const statementIdReadLimits = {
  maxBytes: 10 * 1024 * 1024,
  mimeTypes: ['image/jpeg', 'image/png', 'image/heic', 'image/heif'],
  credits: 1,
  // charge_statement_id_read refuses the sixth unrefunded read; the two must agree.
  maxReads: 5,
} as const;

export const statementIdReadErrorReasons = {
  limitReached: 'statement_id_read_limit_reached',
  unsupportedDocument: 'statement_id_unsupported_document',
  invalidPhoto: 'statement_id_invalid_photo',
  tooLarge: 'statement_id_photo_too_large',
  unreadable: 'statement_id_unreadable',
  unavailable: 'statement_id_read_unavailable',
} as const;

export const portalStatementIdReadSchema = z.object({
  documentType: z.literal('ci'),
  format: z.enum(['old', 'electronic']),
  series: z.string().nullable(),
  number: z.string().nullable(),
  issuer: z.string().nullable(),
  issuedOn: z.iso.date().nullable(),
  expiresOn: z.iso.date().nullable(),
  remainingReads: z.int().min(0).max(statementIdReadLimits.maxReads),
});

export type PortalStatementIdRead = z.infer<typeof portalStatementIdReadSchema>;
