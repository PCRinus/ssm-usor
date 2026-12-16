import { z } from 'zod';

import { clientFileExtensions } from './client-files';
import { workAccidentStatementsBucket } from './work-accidents';

export const fileBackupMessageSchema = z.strictObject({ versionId: z.uuid() });

export type FileBackupMessage = z.infer<typeof fileBackupMessageSchema>;

const version = { ...fileBackupMessageSchema.shape, organizationId: z.uuid() };
const metadata = {
  ...version,
  sourceId: z.uuid(),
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

const uuid = z.uuid();
const signedPdf = z.string().regex(/^v[1-9]\d*-[0-9a-f]{8}\.pdf$/);
const word = z.tuple([uuid, uuid, z.string().regex(/^[1-9]\d*\.docx$/)]);
const pdf = z.tuple([uuid, uuid, z.string().regex(/^[1-9]\d*\.pdf$/)]);
const documentPaths = {
  'signed-sheet': z.tuple([
    z.literal('signed-sheets'),
    uuid,
    uuid,
    z.string().regex(/^(ssm|su)-[1-9]\d*$/),
    signedPdf,
  ]),
  'test-sheet': z.tuple([z.literal('test-sheets'), uuid, uuid, uuid, signedPdf]),
  'signing-agreement': z.tuple([z.literal('signing-agreements'), uuid, uuid, signedPdf]),
  'itm-report': z.tuple([
    z.literal('itm-reports'),
    z.string().regex(/^\d{4}-[12]$/),
    z.union([z.templateLiteral([uuid, '-v1.pdf']), z.templateLiteral([uuid, '-', signedPdf])]),
  ]),
  'evacuation-plan': z.tuple([
    uuid,
    z.literal('evacuation-plans'),
    uuid,
    uuid,
    z.templateLiteral([uuid, '.pdf']),
  ]),
  'draft-word': word,
  'issued-word': word,
  'draft-pdf': pdf,
  'issued-pdf': pdf,
  'signed-copy': z.tuple([uuid, uuid, z.string().regex(/^[1-9]\d*\.signed\.pdf$/)]),
};

function validSourcePath({
  organizationId,
  bucket,
  path,
  sourceId,
  fileRole,
  revision,
}: z.infer<typeof manifest>) {
  const [owner, ...parts] = path.split('/');
  if (owner !== organizationId) return false;
  const name = parts.at(-1);
  if (!name) return false;
  switch (bucket) {
    case 'documents':
      if (!documentPaths[fileRole].safeParse(parts).success) return false;
      if (fileRole === 'signed-sheet' || fileRole === 'test-sheet')
        return name.startsWith(`v${revision}-`);
      if (fileRole === 'signing-agreement')
        return revision <= 2 && name.startsWith(`v${revision}-`);
      // The frozen PDF is uploaded before the ITM signing record gets its ID.
      if (fileRole === 'itm-report')
        return revision === 1
          ? name.endsWith('-v1.pdf')
          : name.startsWith(`${sourceId}-v${revision}-`);
      if (fileRole === 'evacuation-plan') return parts[3] === sourceId;
      return true;
    case 'billing-invoices':
      return parts.length === 1 && /^[A-Za-z0-9_-]+\.pdf$/.test(name);
    case 'client-files':
      if (fileRole === 'accident-evidence')
        return z
          .tuple([uuid, z.literal('work-accidents'), uuid, z.literal(sourceId)])
          .safeParse(parts).success;
      return (
        parts.length === 2 &&
        uuid.safeParse(parts[0]).success &&
        name.startsWith(sourceId + '.') &&
        Object.hasOwn(clientFileExtensions, name.slice(sourceId.length + 1))
      );
    case workAccidentStatementsBucket:
      // Temporary ID photos share this folder with the permanent statement files.
      return z
        .tuple([
          uuid,
          z.literal('work-accidents'),
          uuid,
          z.literal('statements'),
          z.literal(sourceId),
          fileRole === 'paper-original'
            ? z.literal(fileRole)
            : z.string().regex(new RegExp(`^${fileRole}-[0-9a-f]{8}\\.pdf$`)),
        ])
        .safeParse(parts).success;
  }
}

export const fileBackupManifestSchema = manifest.refine(validSourcePath, {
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
