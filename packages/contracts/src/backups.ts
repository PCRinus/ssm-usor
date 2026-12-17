import { z } from 'zod';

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
  z.strictObject({
    ...metadata,
    bucket: z.literal(workAccidentStatementsBucket),
    fileRole: z.enum(['paper-original', 'signed', 'typed-copy', 'attested-original']),
  }),
]);

const statementPath = z.tuple([
  uuid,
  z.literal('work-accidents'),
  uuid,
  z.literal('statements'),
  uuid,
  z.string(),
]);

export function validBackupPath(organizationId: string, path: string) {
  const [owner, ...parts] = path.split('/');
  return (
    owner === organizationId &&
    parts.length > 0 &&
    parts.every((part) => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(part))
  );
}

// The same folder also holds temporary ID photos, which must never enter a backup.
export function backupStatement(path: string) {
  const parsed = statementPath.safeParse(path.split('/').slice(1));
  if (!parsed.success) return null;
  const [, , , , sourceId, name] = parsed.data;
  if (/^paper-original-[0-9a-f]{32}$/.test(name)) return { sourceId, fileRole: 'paper-original' };
  const match = /^(signed|typed-copy|attested-original)-[0-9a-f]{8}\.pdf$/.exec(name);
  return match ? { sourceId, fileRole: match[1]! } : null;
}

function validSourcePath({
  organizationId,
  bucket,
  path,
  sourceId,
  fileRole,
}: z.infer<typeof manifest>) {
  if (!validBackupPath(organizationId, path)) return false;
  if (bucket !== workAccidentStatementsBucket) return true;
  const statement = backupStatement(path);
  return statement?.sourceId === sourceId && statement.fileRole === fileRole;
}

export const fileBackupManifestSchema = manifest
  .refine(({ fileRole, revision }) => fileRole !== 'signing-agreement' || revision <= 2, {
    path: ['revision'],
    message: 'A signing agreement has only an employee and an employer signature.',
  })
  .refine(({ fileRole, revision }) => fileRole !== 'paper-original' || revision === 1, {
    path: ['revision'],
    message: 'A new paper original requires a separate statement.',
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
