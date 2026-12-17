import { z } from 'zod';

import { clientFileTypeSchema } from './client-files';
import { maxWorkAccidentPaperOriginalBytes } from './work-accident-statements';
import { workAccidentStatementsBucket } from './work-accidents';

const uuid = z.uuid();

export const fileBackupMessageSchema = z.strictObject({ versionId: uuid });

export type FileBackupMessage = z.infer<typeof fileBackupMessageSchema>;

const version = { ...fileBackupMessageSchema.shape, organizationId: uuid };
const metadata = {
  ...version,
  sourceId: uuid,
  revision: z.int().positive(),
  path: z.string().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  sizeBytes: z.int().positive(),
  contentType: z.string().regex(/^[\w.+-]+\/[\w.+-]+$/),
  committedAt: z.iso.datetime({ offset: true }),
};

const manifest = z.discriminatedUnion('bucket', [
  z.strictObject({
    ...metadata,
    bucket: z.literal('documents'),
    fileRole: z.enum([
      'signed-sheet',
      'test-sheet',
      'itm-report',
      'signing-agreement',
      'draft-word',
      'draft-pdf',
      'issued-word',
      'issued-pdf',
      'signed-copy',
      'evacuation-plan',
    ]),
  }),
  z.strictObject({
    ...metadata,
    bucket: z.literal('client-files'),
    revision: z.literal(1),
    fileRole: z.enum(['client-file', 'accident-evidence']),
  }),
  z.strictObject({
    ...metadata,
    bucket: z.literal('billing-invoices'),
    revision: z.literal(1),
    fileRole: z.literal('invoice'),
    sourceId: z.string().regex(/^[a-z]+_[A-Za-z0-9]+$/),
  }),
  z.discriminatedUnion('fileRole', [
    z.strictObject({
      ...metadata,
      bucket: z.literal(workAccidentStatementsBucket),
      fileRole: z.enum(['signed', 'typed-copy', 'attested-original']),
    }),
    z.strictObject({
      ...metadata,
      bucket: z.literal(workAccidentStatementsBucket),
      fileRole: z.literal('paper-original'),
      revision: z.literal(1),
      contentType: clientFileTypeSchema,
      sizeBytes: metadata.sizeBytes.max(maxWorkAccidentPaperOriginalBytes),
    }),
  ]),
]);

const statementPath = z.tuple([
  uuid,
  z.literal('work-accidents'),
  uuid,
  z.literal('statements'),
  uuid,
  z.string(),
]);

function validSourcePath({
  organizationId,
  bucket,
  path,
  sourceId,
  fileRole,
}: z.infer<typeof manifest>) {
  const [owner, ...parts] = path.split('/');
  if (owner !== organizationId || !parts.length) return false;
  if (!parts.every((part) => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(part))) return false;

  // Temporary ID photos share this folder with the permanent statement files.
  if (bucket !== workAccidentStatementsBucket) return true;
  const parsed = statementPath.safeParse(parts);
  if (!parsed.success) return false;
  const [, , , , statementId, name] = parsed.data;
  if (statementId !== sourceId) return false;
  if (fileRole === 'paper-original') return /^paper-original-[0-9a-f]{32}$/.test(name);
  return name.startsWith(fileRole) && /^-[0-9a-f]{8}\.pdf$/.test(name.slice(fileRole.length));
}

export const fileBackupManifestSchema = manifest
  .refine(({ fileRole, revision }) => fileRole !== 'signing-agreement' || revision <= 2, {
    path: ['revision'],
    message: 'A signing agreement has only an employee and an employer signature.',
  })
  .refine(validSourcePath, {
    path: ['path'],
    message: 'Invalid source path for this organization and file role.',
  });

export type FileBackupManifest = z.infer<typeof fileBackupManifestSchema>;

export const fileBackupRetirementSchema = z.strictObject({
  ...version,
  reason: z.enum(['replaced', 'deleted']),
  retiredAt: z.iso.datetime({ offset: true }),
});

export type FileBackupRetirement = z.infer<typeof fileBackupRetirementSchema>;
