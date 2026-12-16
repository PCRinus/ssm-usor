import { z } from 'zod';

import { importChangePathPattern } from './import-change-paths';
import {
  type InstructionBody,
  instructionBodySchema,
  instructionCategorySchema,
} from './instruction-body';
import { type InstructionDomain, instructionDomainSchema } from './instruction-modules';
import { defaultPageSize, maxPageSize, pageSchema } from './list';
import { preventionMeasureRequestSchema, workSystemComponentSchema } from './risk-evaluations';

// Imports from documents (ADR 030). The proposal itself is `@ssm-usor/import`'s schema, which
// the API's routes add to the answer.

export const importStatuses = [
  'uploading',
  'preparing',
  'sorting',
  'reading',
  'checking',
  'ready',
  'confirmed',
  'abandoned',
  'failed',
] as const;

export type ImportStatus = (typeof importStatuses)[number];

export const importFileStates = [
  'uploading',
  'uploaded',
  'prepared',
  'read',
  'set_aside',
  'for_employees',
  'other_company',
  'failed',
] as const;

export type ImportFileState = (typeof importFileStates)[number];

export const importFileTypes = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'image/heic',
  'image/heif',
] as const;

export type ImportFileType = (typeof importFileTypes)[number];

export const importFileExtensions = {
  pdf: ['application/pdf'],
  doc: ['application/msword'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png: ['image/png'],
  heic: ['image/heic', 'image/heif'],
  heif: ['image/heic', 'image/heif'],
} as const satisfies Record<string, readonly ImportFileType[]>;

export const importKinds = ['client', 'employees'] as const;
export type ImportKind = (typeof importKinds)[number];

export type ImportLimits = {
  files: number;
  totalBytes: number;
  fileBytes: number;
  // Photographs and scanned PDF pages, each read by the model on its own.
  scannedPages: number;
};

/** The caps of each kind (ADR 030, ADR 032), which the database applies as well. */
export const importLimits = {
  client: {
    files: 150,
    totalBytes: 100 * 1024 * 1024,
    fileBytes: 20 * 1024 * 1024,
    scannedPages: 150,
  },
  employees: {
    files: 500,
    totalBytes: 1024 * 1024 * 1024,
    fileBytes: 25 * 1024 * 1024,
    scannedPages: 500,
  },
} as const satisfies Record<ImportKind, ImportLimits>;

// What a request may carry before its import's kind is known; the API holds each kind to its own.
const largestImport = importLimits.employees;

/** `reason` values on import errors, so the SPA can word them itself. */
export const importErrorReasons = {
  unavailable: 'import_unavailable',
  notUploading: 'import_not_uploading',
  tooLarge: 'import_too_large',
  empty: 'import_empty',
  duplicatePath: 'import_duplicate_path',
  typeMismatch: 'import_type_mismatch',
  systemFile: 'import_system_file',
  notReady: 'import_not_ready',
  changed: 'import_changed',
  ended: 'import_ended',
  incomplete: 'import_incomplete',
  refused: 'import_refused',
  otherCompany: 'import_other_company',
  clientExists: 'import_client_exists',
  alreadySplit: 'import_already_split',
  notOtherCompany: 'import_not_other_company',
  outdated: 'import_outdated',
  notSetAside: 'import_file_not_set_aside',
  tooMuchText: 'import_too_much_text',
  tooManyScans: 'import_too_many_scans',
  wrongKind: 'import_wrong_kind',
  photosOnly: 'import_photos_only',
  noFoundSheets: 'import_no_found_sheets',
  creditsInsufficient: 'credits_insufficient',
  clientUnconfirmed: 'import_client_unconfirmed',
  partNotReady: 'import_part_not_ready',
  partExpired: 'import_part_expired',
  partNotFailed: 'import_part_not_failed',
  titleTaken: 'instruction_title_taken',
  nameTaken: 'evaluation_profile_name_taken',
  reportImpersonated: 'import_report_impersonated',
} as const;

/** With `credits_insufficient`: what the import needs to start, and what is left. */
export const creditsShortSchema = z.object({
  needed: z.int().min(0),
  // The month's credits and the gift's together; below zero after a reading that found more
  // scanned pages than were left.
  left: z.int(),
  // When the month's credits come again; null in a trial without a plan, which does not renew.
  renewsAt: z.iso.datetime({ offset: true }).nullable(),
});

export type CreditsShort = z.infer<typeof creditsShortSchema>;

export const sheetFileTypes = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/heic',
  'image/heif',
] as const satisfies readonly ImportFileType[];

// What macOS, Windows and Word leave beside the documents. A Word lock file (~$name.docx) keeps
// the document's extension but holds no document, so the extension alone does not keep it out.
export function isSystemPath(path: string) {
  const parts = path.split('/');
  const name = parts.at(-1) ?? '';
  return (
    parts.some((part) => part === '__MACOSX') ||
    name === '.DS_Store' ||
    name.toLowerCase() === 'thumbs.db' ||
    name.toLowerCase() === 'desktop.ini' ||
    name.startsWith('._') ||
    name.startsWith('~$')
  );
}

const uploadPath = z
  .string()
  .min(1)
  .max(1024)
  .refine((path) => !path.startsWith('/') && !path.endsWith('/') && !path.includes('//'), {
    message: 'A path has no empty folder and does not start or end with /.',
  })
  .refine((path) => !path.split('/').some((part) => part === '.' || part === '..'), {
    message: 'A path does not climb out of its folder.',
  })
  .refine((path) => (path.split('/').at(-1) ?? '').length <= 255, {
    message: 'A file name has at most 255 characters.',
  });

export const createImportRequestSchema = z
  .object({
    clientId: z.uuid().optional(),
    // A client import when left out. An employee import is for an existing client.
    kind: z.enum(importKinds).optional(),
    // An employee import: start it with every sheet photograph the client's documentation pack
    // held that no employee import has taken.
    addFoundSheets: z.boolean().optional(),
  })
  .refine((body) => body.kind !== 'employees' || body.clientId !== undefined, {
    message: 'An employee import is for an existing client.',
    path: ['clientId'],
  })
  .refine((body) => !body.addFoundSheets || body.kind === 'employees', {
    message: 'Only an employee import takes the sheets found in the documentation.',
    path: ['addFoundSheets'],
  });

export type CreateImportRequest = z.infer<typeof createImportRequestSchema>;

export const registerImportFilesRequestSchema = z.object({
  files: z
    .array(
      z.object({
        // Its folders inside the upload and its name, with / between them; the name is the
        // last part.
        uploadPath,
        mimeType: z.enum(importFileTypes),
        sizeBytes: z.int().min(1).max(largestImport.fileBytes),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
        // A PDF's pages as the browser counted them, which an employee import's start is charged
        // for; the extractor's count settles it once the file is prepared.
        pages: z.int().min(1).max(1000).optional(),
      })
    )
    .min(1)
    .max(largestImport.files),
});

export type RegisterImportFilesRequest = z.infer<typeof registerImportFilesRequestSchema>;

export const registeredImportFileSchema = z.object({
  id: z.uuid(),
  uploadPath: z.string(),
  // Where the browser uploads the file with the member's own session: Supabase Storage,
  // this bucket and this path, which the bucket's policy accepts while the file is uploading.
  bucket: z.literal('imports'),
  storagePath: z.string(),
});

export type RegisteredImportFile = z.infer<typeof registeredImportFileSchema>;

export const skippedImportFileSchema = z.object({
  uploadPath: z.string(),
  // The upload path of the file with the same bytes that the import keeps in its place.
  duplicateOf: z.string(),
});

export type SkippedImportFile = z.infer<typeof skippedImportFileSchema>;

export const registerImportFilesResponseSchema = z.object({
  files: z.array(registeredImportFileSchema),
  skipped: z.array(skippedImportFileSchema),
});

export type RegisterImportFilesResponse = z.infer<typeof registerImportFilesResponseSchema>;

const person = z.object({ id: z.uuid(), fullName: z.string().nullable() });

export const importProgressSchema = z.object({
  files: z.int().min(0),
  // Files whose text is taken out, or that failed on the way.
  prepared: z.int().min(0),
  // Photographs and PDFs with scanned pages, and those of them already read.
  scans: z.int().min(0),
  scansRead: z.int().min(0),
});

/** De verificat, Verificat, Lăsat deoparte: only a checked person is written. */
export const employeeImportPersonStates = ['to_check', 'checked', 'set_aside'] as const;

export type EmployeeImportPersonState = (typeof employeeImportPersonStates)[number];

export const employeeImportPeopleSchema = z.object({
  total: z.int().min(0),
  toCheck: z.int().min(0),
  checked: z.int().min(0),
  setAside: z.int().min(0),
});

export type EmployeeImportPeople = z.infer<typeof employeeImportPeopleSchema>;

/**
 * A client import's library proposals: the own instructions of each domain (ADR 034) and the risk
 * evaluations (ADR 036).
 */
export const importLibraryParts = [
  'instructions_ssm',
  'instructions_su',
  'risk_evaluations',
] as const;

export type ImportLibraryPart = (typeof importLibraryParts)[number];

export const importLibraryPartSchema = z.enum(importLibraryParts);

export const instructionsParts = ['instructions_ssm', 'instructions_su'] as const;

export type InstructionsPart = (typeof instructionsParts)[number];

export const isInstructionsPart = (part: ImportLibraryPart): part is InstructionsPart =>
  (instructionsParts as readonly string[]).includes(part);

export const instructionsPartDomains: Record<InstructionsPart, InstructionDomain> = {
  instructions_ssm: 'ssm',
  instructions_su: 'su',
};

/** Se citește, De verificat, Nimic nou, Nu s-a putut citi, Confirmat. */
export const importLibraryPartStatuses = [
  'reading',
  'to_review',
  'nothing_new',
  'failed',
  'confirmed',
] as const;

export type ImportLibraryPartStatus = (typeof importLibraryPartStatuses)[number];

/** A library part not confirmed this many days after its client has expired. */
export const libraryPartDays = 14;

// A part read with nothing new can still be confirmed, and a failed one read again.
export const isOpenLibraryPartStatus = (status: ImportLibraryPartStatus) => status !== 'confirmed';

export const importSummarySchema = z.object({
  id: z.uuid(),
  kind: z.enum(importKinds),
  status: z.enum(importStatuses),
  // The client completed, or the one a confirmed import created; null for a new client before.
  client: z.object({ id: z.uuid(), legalName: z.string() }).nullable(),
  intoExistingClient: z.boolean(),
  // The company the documents are about, once the sorting found it.
  companyName: z.string().nullable(),
  companyCui: z.string().nullable(),
  sourceImportId: z.uuid().nullable(),
  failureReason: z.string().nullable(),
  fileCount: z.int().min(0),
  createdBy: person.nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  startedAt: z.iso.datetime({ offset: true }).nullable(),
  readyAt: z.iso.datetime({ offset: true }).nullable(),
  failedAt: z.iso.datetime({ offset: true }).nullable(),
  confirmedAt: z.iso.datetime({ offset: true }).nullable(),
  // For an import abandoned after it failed, when it failed.
  abandonedAt: z.iso.datetime({ offset: true }).nullable(),
  // While uploading or ready for review: when the import fails if nobody changes it, 14 days
  // after its last change. Null at the other steps.
  expiresAt: z.iso.datetime({ offset: true }).nullable(),
  // An employee import ready for review: its people by state. Null otherwise.
  people: employeeImportPeopleSchema.nullable(),
  // A confirmed employee import listed for one client: how many current employees it brought are
  // neither participants nor invited. Null otherwise.
  uninvited: z.int().min(0).nullable(),
  // A listed import still being read: how far its files got. Null otherwise.
  progress: importProgressSchema.nullable(),
  // A client import's library proposals, which are confirmed after the client: a part neither
  // confirmed nor expired is a task left on the client's page.
  libraryParts: z.array(
    z.object({
      part: importLibraryPartSchema,
      status: z.enum(importLibraryPartStatuses),
      // 14 days after the client's confirmation; null before it.
      expiresAt: z.iso.datetime({ offset: true }).nullable(),
    })
  ),
});

export type ImportSummary = z.infer<typeof importSummarySchema>;

export const confirmedListed = 10;

export const listImportsQuerySchema = z.object({
  clientId: z.uuid().optional().meta({
    description: 'Only the imports into this client; without it, every open import.',
  }),
  kind: z
    .enum([...importKinds, 'all'])
    .optional()
    .meta({
      description: 'The imports of this kind, or `all` of both; client imports when left out.',
    }),
  status: z
    .enum(['open', 'confirmed'])
    .optional()
    .meta({
      description: `The open imports when left out; \`confirmed\` the ${confirmedListed} confirmed last, or, with \`clientId\` and client imports (\`kind\` left out or \`client\`), every confirmed import of that client; with \`uninvited\` counted for a client's employee imports.`,
    }),
  withOpenParts: z.stringbool().optional().meta({
    description:
      'With the open imports: also the confirmed client imports with a library part neither confirmed nor expired.',
  }),
});

export type ListImportsQuery = z.infer<typeof listImportsQuerySchema>;

export const importListResponseSchema = z.object({ items: z.array(importSummarySchema) });

export type ImportListResponse = z.infer<typeof importListResponseSchema>;

export const listClosedImportsQuerySchema = z.object({
  kind: z.enum(importKinds),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(maxPageSize).default(defaultPageSize),
});

export type ListClosedImportsQuery = z.infer<typeof listClosedImportsQuerySchema>;

export const closedImportListResponseSchema = pageSchema(importSummarySchema);

export type ClosedImportListResponse = z.infer<typeof closedImportListResponseSchema>;

export const importFileSchema = z.object({
  id: z.uuid(),
  uploadPath: z.string(),
  fileName: z.string(),
  mimeType: z.enum(importFileTypes),
  sizeBytes: z.int().min(1),
  state: z.enum(importFileStates),
  // What the sorting took it for, as `@ssm-usor/import`'s `documentKinds` name it.
  documentKind: z.string().nullable(),
  // Own instructions and training themes: the library part they are read for (ADR 034).
  documentDomain: instructionDomainSchema.nullable(),
  // In Romanian: why it was set aside or failed.
  reason: z.string().nullable(),
  companyName: z.string().nullable(),
  companyCui: z.string().nullable(),
  pageCount: z.int().nullable(),
  // Whether pages of it are read as images: a photograph, or a PDF with scanned pages.
  isScan: z.boolean().nullable(),
  // A `.doc` converted to `.docx`, or a HEIC photograph to JPEG.
  hasDerived: z.boolean(),
});

export type ImportFile = z.infer<typeof importFileSchema>;

export const otherCompanySchema = z.object({
  name: z.string().nullable(),
  cui: z.string().nullable(),
  fileIds: z.array(z.uuid()),
});

export type OtherCompany = z.infer<typeof otherCompanySchema>;

export const registeredCompanySchema = z.object({
  cui: z.string(),
  legalName: z.string(),
  vatPayer: z.boolean(),
  inactive: z.boolean(),
});

const changedValue = z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.string())]);

/**
 * What the member decided in the review, by the proposal's paths. A value is the proposal's
 * unless the member changed it.
 */
export const importChangesSchema = z.object({
  // A single value by `client.<name>`, `trainingSchedule.<name>` or `fireSafety.<name>`, the
  // count of a kind of means at a workplace by `fireEquipmentCounts.<id>`, which takes only an
  // option, a workplace's assembly point kept as read by `assemblyPoints.<workplace id>`
  // with option 0, the member's other value or none being the workplace's own `assemblyPoint`,
  // a workplace's suggested values confirmed by `suggestedValues.<workplace id>` with option 0,
  // each value changed or emptied in the workplace's own values, and a registered office
  // suggested to have no activity by `officeActivity.<workplace id>`, option 0 keeping the
  // suggestion and option 1 saying activity takes place there.
  fields: z
    .record(
      z.string().regex(importChangePathPattern),
      z
        .object({
          // The option chosen among those the documents gave.
          option: z.int().min(0).optional(),
          // A value the member wrote instead; null leaves the field empty.
          value: z.union([z.string(), z.number(), z.null()]).optional(),
          // Whether a value only another company's passages give is taken.
          included: z.boolean().optional(),
          // Into an existing client: the documents' value replaces the one the app has.
          replace: z.boolean().optional(),
        })
        .strict()
    )
    .default({}),
  // A list item by its id in the proposal, such as `workplace-2`.
  items: z
    .record(
      z.string().min(1).max(80),
      z
        .object({
          // Whether the item is imported; by default, unless only another company's passages
          // give it.
          included: z.boolean().optional(),
          // The member's values, by the item's own field names. A reference is
          // `workplace`, `jobPosition` or `employee`: an item id of the proposal, or the id of
          // an existing row of the client.
          values: z.record(z.string(), changedValue).optional(),
          // Into an existing client, a workplace or job position: the row it completes, or null
          // for a new one. Left out, a workplace is matched by its name or address and a
          // position by its name.
          existingId: z.uuid().nullable().optional(),
          // Into an existing client: the fields where the documents' value replaces the row's.
          replace: z.array(z.string()).optional(),
        })
        .strict()
    )
    .default({}),
});

export type ImportChanges = z.infer<typeof importChangesSchema>;

/** What an employee import reads of a person from their sheets (ADR 032), by field. */
export const employeeImportFieldNames = [
  'lastName',
  'firstName',
  'cnp',
  'employeeNumber',
  'birthDate',
  'birthPlace',
  'homeAddress',
  'residenceAddress',
  'education',
  'qualification',
  'bloodGroup',
  'rhFactor',
  'jobTitle',
  'hiredAt',
  'leftOn',
  'workplace',
  'commuteRoute',
  // One value for the codes and the means typed apart, as `commuteMeansKey` writes it.
  'commuteMeans',
  'commuteMinutes',
] as const;

export type EmployeeImportFieldName = (typeof employeeImportFieldNames)[number];

const proposalId = z.string().min(1).max(80);

/**
 * What the member decided in an employee import's review, by the ids of its proposal
 * (`@ssm-usor/import`'s `EmployeeImportProposal`). A value is the proposal's unless the member
 * changed it.
 */
export const employeeImportChangesSchema = z.object({
  people: z
    .record(
      proposalId,
      z
        .object({
          // Left out, `to_check`.
          state: z.enum(employeeImportPersonStates).optional(),
          // Whether a leaver is imported, as a former employee; by default not.
          included: z.boolean().optional(),
          fields: z
            .partialRecord(
              z.enum(employeeImportFieldNames),
              z
                .object({
                  // The option chosen among those the sheets gave.
                  option: z.int().min(0).optional(),
                  // A value the member wrote instead; null leaves the field empty.
                  value: z.union([z.string(), z.number(), z.null()]).optional(),
                  // Into an existing employee: the sheet's value replaces the one the app has.
                  replace: z.boolean().optional(),
                })
                .strict()
            )
            .optional(),
          // The corrected CNP the import offered is taken.
          cnpCorrection: z.boolean().optional(),
          // Whether the person is the client's employee the import proposed: false creates them
          // instead. Asked of a match by the name alone.
          existing: z.boolean().optional(),
          // This person's post or workplace, over the one decided for their title or text.
          jobPositionId: z.uuid().optional(),
          workplaceId: z.uuid().nullable().optional(),
        })
        .strict()
    )
    .default({}),
  // One post for everyone whose sheets give the title, by the title's group id.
  jobTitles: z.record(proposalId, z.object({ jobPositionId: z.uuid() }).strict()).default({}),
  // One workplace for everyone whose sheets give the text; null leaves it empty.
  workplaces: z
    .record(proposalId, z.object({ workplaceId: z.uuid().nullable() }).strict())
    .default({}),
  rows: z
    .record(
      proposalId,
      z
        .object({
          // Whether the row is imported; by default unless unsigned or already in the app.
          included: z.boolean().optional(),
          // Whether the paper test result the row carries is imported; by default when the
          // signature that closes the test is seen.
          test: z.boolean().optional(),
          // The member's values, by the row's own field names.
          values: z.record(z.string(), z.union([z.string(), z.number(), z.null()])).optional(),
        })
        .strict()
    )
    .default({}),
  // A page given to another person, or null when it is left out.
  pages: z.record(proposalId, z.object({ personId: proposalId.nullable() }).strict()).default({}),
});

export type EmployeeImportChanges = z.infer<typeof employeeImportChangesSchema>;

export const importBlockerSchema = z.object({
  // A path of the proposal, as its flags name them.
  path: z.string(),
  code: z.enum(['choice', 'missing', 'unknown_reference', 'invalid']),
});

export type ImportBlocker = z.infer<typeof importBlockerSchema>;

export const importModelUsageSchema = z
  .object({
    // At the models' list price.
    costUsd: z.number().min(0),
    inputTokens: z.int().min(0),
    cachedInputTokens: z.int().min(0),
    outputTokens: z.int().min(0),
  })
  .meta({ id: 'ImportModelUsage' });

export const importUsageSchema = importModelUsageSchema
  .extend({
    // The characters of text sent to the reading model; null until the files are sorted.
    readCharacters: z.int().min(0).nullable(),
    bySteps: z.object({
      sorting: importModelUsageSchema.optional(),
      reading: importModelUsageSchema.optional(),
      scanning: importModelUsageSchema.optional(),
      // Where an employee import's pages write what was read from them (ADR 043).
      locating: importModelUsageSchema.optional(),
      // The library parts' readings and their comparisons with the library (ADR 034).
      instructions: importModelUsageSchema.optional(),
      // The risk evaluations' readings (ADR 036).
      risks: importModelUsageSchema.optional(),
    }),
  })
  .meta({ id: 'ImportUsage' });

export type ImportUsage = z.infer<typeof importUsageSchema>;

export const importCreditsSchema = z
  .object({
    // Net of what was given back.
    used: z.int().min(0),
    // What its start was charged, settled for an employee import once its pages were counted.
    atStart: z.int().min(0),
    // A client import's scanned pages found and charged, one credit each.
    scannedPages: z.int().min(0),
    // The readings of its own instructions for the library, net of those given back: 25 for SSM
    // and 10 for SU each time one is read (ADR 034).
    ownInstructions: z.int().min(0),
    // The readings of its risk evaluations, net of those given back: 15 each time (ADR 036).
    riskEvaluations: z.int().min(0),
    // Everything given back, after a failure on our side.
    refunded: z.boolean(),
  })
  .meta({ id: 'ImportCredits' });

export type ImportCredits = z.infer<typeof importCreditsSchema>;

/**
 * An employee import's review besides its proposal (`@ssm-usor/import`'s
 * `EmployeeImportProposal`, which the API adds): the member's changes and each person's state.
 */
export const employeeReviewSchema = z.object({
  changes: employeeImportChangesSchema.nullable(),
  // By the proposal's person ids: `to_check` unless the member checked or set them aside.
  states: z.record(z.string(), z.enum(employeeImportPersonStates)),
});

export const importDetailSchema = importSummarySchema.extend({
  version: z.int().min(0),
  files: z.array(importFileSchema),
  progress: importProgressSchema,
  otherCompanies: z.array(otherCompanySchema),
  // What ANAF answered for the documents' CUI, when it was asked and knew it.
  registeredCompany: registeredCompanySchema.nullable(),
  changes: importChangesSchema.nullable(),
  // What keeps the import from being confirmed; empty once it can be.
  blockers: z.array(importBlockerSchema),
  proposalDroppedAt: z.iso.datetime({ offset: true }).nullable(),
  // A debugging aid, served outside production and to platform admins only.
  usage: importUsageSchema.optional(),
  // What the import used so far; null before it started.
  credits: importCreditsSchema.nullable(),
  // An employee import from `ready` on; null otherwise. `changes`, `registeredCompany` and
  // `otherCompanies` are a client import's.
  employees: employeeReviewSchema.nullable(),
});

export type ImportDetail = z.infer<typeof importDetailSchema>;

export const saveImportChangesRequestSchema = z.object({
  version: z.int().min(0),
  changes: importChangesSchema,
});

export type SaveImportChangesRequest = z.infer<typeof saveImportChangesRequestSchema>;

export const saveImportChangesResponseSchema = z.object({ version: z.int().min(0) });

export const saveClientImportChangesResponseSchema = saveImportChangesResponseSchema.extend({
  // As the import's detail gives them for the changes just saved.
  blockers: z.array(importBlockerSchema),
});

export const saveEmployeeImportChangesRequestSchema = z.object({
  version: z.int().min(0),
  changes: employeeImportChangesSchema,
});

export type SaveEmployeeImportChangesRequest = z.infer<
  typeof saveEmployeeImportChangesRequestSchema
>;

export const confirmImportRequestSchema = z.object({ version: z.int().min(0) });

export type ConfirmImportRequest = z.infer<typeof confirmImportRequestSchema>;

export const confirmImportResponseSchema = z.object({
  clientId: z.uuid(),
  // The import folder's files are copied into the client's files after the answer.
  fileCount: z.int().min(0),
  // An employee import: the employees it created or completed.
  employeeIds: z.array(z.uuid()).optional(),
});

export type ConfirmImportResponse = z.infer<typeof confirmImportResponseSchema>;

export const splitImportRequestSchema = z.object({
  // Files of another company, as `otherCompanies` lists them.
  fileIds: z.array(z.uuid()).min(1).max(importLimits.client.files),
});

export type SplitImportRequest = z.infer<typeof splitImportRequestSchema>;

export const foundSheetSchema = z.object({
  // The client import's file, which an employee import takes by this id.
  id: z.uuid(),
  // The client file it became in the client's import folder, which shows it.
  clientFileId: z.uuid(),
  uploadPath: z.string(),
  fileName: z.string(),
  mimeType: z.enum(sheetFileTypes),
  sizeBytes: z.int().min(1),
  // A PDF's pages as the client import counted them, each charged when the employee import starts;
  // null when they were not counted.
  pageCount: z.int().nullable(),
});

export type FoundSheet = z.infer<typeof foundSheetSchema>;

export const foundSheetsResponseSchema = z.object({
  // By the client import that found them, newest first.
  items: z.array(
    z.object({
      importId: z.uuid(),
      confirmedAt: z.iso.datetime({ offset: true }),
      sheets: z.array(foundSheetSchema),
    })
  ),
  total: z.int().min(0),
});

export type FoundSheetsResponse = z.infer<typeof foundSheetsResponseSchema>;

export const addFoundSheetsRequestSchema = z.object({
  // The found sheets to add, as the list names them; every one offered when left out.
  fileIds: z.array(z.uuid()).min(1).max(importLimits.employees.files).optional(),
});

export type AddFoundSheetsRequest = z.infer<typeof addFoundSheetsRequestSchema>;

export const importSourceQuerySchema = z.object({
  // A source's `file`, exactly as the proposal names it.
  file: z.string().min(1).max(1100),
  quote: z.string().max(2000).optional(),
  // What the passage stands under, as the post an equipment row is for: of the places the quote
  // is found in, the one that follows it most closely is matched.
  near: z.string().max(200).optional(),
});

export type ImportSourceQuery = z.infer<typeof importSourceQuerySchema>;

const link = z.object({ url: z.url(), mimeType: z.string() });
const span = z.object({ start: z.int().min(0), end: z.int().min(0) });

export const importSourceResponseSchema = z.object({
  fileId: z.uuid(),
  uploadPath: z.string(),
  fileName: z.string(),
  // A page of a PDF read as an image, or null for the whole file.
  page: z.int().min(1).nullable(),
  // Signed links valid for `expiresInSeconds`: the file as uploaded, and the `.docx` of a `.doc`
  // or the JPEG of a HEIC photograph.
  original: link,
  derived: link.nullable(),
  // The text taken out of a Word file; null for a PDF and an image.
  text: z.string().nullable(),
  // The text of each page of a PDF, which its viewer's text layer shows.
  pages: z.array(z.object({ number: z.int().min(1), text: z.string() })).nullable(),
  // Where the quote is: in `text`, or in the text of `match.page`. Null when it was not found
  // or the file is an image. `parts` are the places of the passages an ellipsis in the quote
  // separates, one for a quote without one.
  match: z
    .object({
      page: z.int().min(1).nullable(),
      ...span.shape,
      parts: z.array(span).min(1),
    })
    .nullable(),
  // An employee import's page: where it writes each value read from it, in thousandths of the
  // page image's height (top, bottom) and width (left, right). `target` names the value by its
  // place in the page's reading, as `trainings[0].heldOn`. Null for another import's file, or a
  // page not located yet.
  locations: z
    .array(
      z.object({
        target: z.string(),
        top: z.int().min(0).max(1000),
        left: z.int().min(0).max(1000),
        bottom: z.int().min(0).max(1000),
        right: z.int().min(0).max(1000),
      })
    )
    .nullable(),
  expiresInSeconds: z.int(),
});

export type ImportSourceResponse = z.infer<typeof importSourceResponseSchema>;

// A post of the client the instructions apply to: a job position of the client import's
// proposal by its id ("position-1"), or a job position of the client by its id.
const postReference = z.string().min(1).max(100);

export const instructionImportChangesSchema = z
  .object({
    // By the proposed instruction's key.
    instructions: z
      .record(
        z.string().min(1).max(100),
        z
          .object({
            // False leaves the instruction out of the library and off the posts.
            included: z.boolean().optional(),
            title: z.string().trim().min(2).max(200).optional(),
            category: instructionCategorySchema.optional(),
            // A similar instruction: the library's module as it is, or the pack's as a new one.
            choice: z.enum(['use_existing', 'add_new']).optional(),
            ending: z.enum(['keep', 'include']).optional(),
            // Every post it applies to, in place of those the training themes give.
            posts: z.array(postReference).max(500).optional(),
            // The text the member edited, in place of the one cut from the pack.
            body: instructionBodySchema.optional(),
          })
          .strict()
      )
      .default({}),
  })
  .strict();

export type InstructionImportChanges = z.infer<typeof instructionImportChangesSchema>;

export type InstructionEnding = InstructionImportChanges['instructions'][string]['ending'];

export const instructionLocationSchema = z.object({
  file: z.string(),
  start: z.number(),
  end: z.number(),
  firstParagraph: z.number(),
  lastParagraph: z.number(),
});

export type InstructionLocation = z.infer<typeof instructionLocationSchema>;

export const instructionContinuationSchema = z.object({
  fullMatch: z.object({ moduleId: z.string(), title: z.string() }).optional(),
  heading: z.string(),
  articles: z.array(z.object({ number: z.number(), text: z.string() })).min(1),
  location: instructionLocationSchema,
});

export type InstructionContinuation = z.infer<typeof instructionContinuationSchema>;

export function instructionWithEnding<
  T extends {
    body: InstructionBody;
    sourceNumbers: (number | null)[];
    location: InstructionLocation;
    continuation?: InstructionContinuation;
  },
>(instruction: T, ending: InstructionEnding) {
  const { continuation } = instruction;
  if (!continuation || ending !== 'include') return instruction;
  const { heading, articles, location, fullMatch } = continuation;
  const sourceNumbers = [...instruction.sourceNumbers, ...articles.map((a) => a.number)];
  // The original library comparison covers only the shorter text.
  return {
    ...instruction,
    body: {
      blocks: [
        ...instruction.body.blocks,
        { kind: 'heading' as const, text: heading },
        ...articles.map((a) => ({ kind: 'article' as const, paragraphs: [a.text] })),
      ],
    },
    articleCount: sourceNumbers.length,
    sourceNumbers,
    location: { ...instruction.location, end: location.end, lastParagraph: location.lastParagraph },
    status: fullMatch ? ('identical' as const) : ('new' as const),
    choice: null,
    match: fullMatch
      ? { ...fullMatch, similarity: 1, decidedBy: 'hash' as const, differences: [] }
      : null,
  };
}

/**
 * Folosește ce ai, Adaugă ca nouă: for a post's sheet similar to an entry. A post's new sheet always
 * goes to the library and a client-level one never does (ADR 036, 2026-11-07).
 */
export const riskImportLibraryChoices = ['use_existing', 'add_new'] as const;

export type RiskImportLibraryChoice = (typeof riskImportLibraryChoices)[number];

/** Adaugă după cei existenți, Înlocuiește, Lasă cum e: for a sheet that already has factors. */
export const riskImportExistingChoices = ['append', 'replace', 'keep'] as const;

export type RiskImportExistingChoice = (typeof riskImportExistingChoices)[number];

// Null clears a text the pack gave.
const riskImportText = (max: number) => z.string().trim().min(1).max(max).nullable().optional();

export const riskImportFactorChangeSchema = z
  .object({
    // False leaves the factor out of the client's sheet and of the library.
    included: z.boolean().optional(),
    component: workSystemComponentSchema.optional(),
    group: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().min(1).max(1000).optional(),
    gravityClass: z.int().min(1).max(7).optional(),
    probabilityClass: z.int().min(1).max(6).optional(),
    measures: z.array(preventionMeasureRequestSchema).max(30).optional(),
    actions: riskImportText(2000),
    deadline: riskImportText(200),
    responsiblePerson: riskImportText(200),
    observations: riskImportText(1000),
  })
  .strict();

export type RiskImportFactorChange = z.infer<typeof riskImportFactorChangeSchema>;

export const riskImportChangesSchema = z
  .object({
    // By the proposed sheet's key; its factors by the factor's key.
    sheets: z
      .record(
        z.string().min(1).max(100),
        z
          .object({
            libraryName: z.string().trim().min(2).max(160).optional(),
            library: z.enum(riskImportLibraryChoices).optional(),
            // Every post the sheet applies to, in place of those its heading names.
            posts: z.array(postReference).max(500).optional(),
            // For a post that already has factors, by the post.
            postChoices: z.record(postReference, z.enum(riskImportExistingChoices)).optional(),
            // For a client-level sheet whose evaluation already has factors.
            existingChoice: z.enum(riskImportExistingChoices).optional(),
            meansOfProduction: riskImportText(2000),
            workEnvironment: riskImportText(2000),
            exposure: riskImportText(120),
            factors: z.record(z.string().min(1).max(100), riskImportFactorChangeSchema).optional(),
          })
          .strict()
      )
      .default({}),
  })
  .strict();

export type RiskImportChanges = z.infer<typeof riskImportChangesSchema>;

export const importLibraryPartCountsSchema = z.object({
  identical: z.int().min(0),
  similar: z.int().min(0),
  new: z.int().min(0),
  // Found in the pack but not cut from it, so not created.
  unread: z.int().min(0),
});

const libraryPartDetailBase = z.object({
  status: z.enum(importLibraryPartStatuses),
  // 1, then one more each time it is read again.
  attempt: z.int().min(1),
  // In Romanian, with `failed`.
  failureReason: z.string().nullable(),
  version: z.int().min(0),
  // Null before read, and once dropped with the import's proposal.
  counts: importLibraryPartCountsSchema.nullable(),
  readAt: z.iso.datetime({ offset: true }).nullable(),
  confirmedAt: z.iso.datetime({ offset: true }).nullable(),
  // 14 days after the client's confirmation; null before it.
  expiresAt: z.iso.datetime({ offset: true }).nullable(),
  // Its readings' credits, net of those given back.
  credits: z.int().min(0),
  // A debugging aid, served outside production and to platform admins only.
  usage: importModelUsageSchema.optional(),
});

/**
 * An instructions part besides its proposal (`@ssm-usor/import`'s `InstructionsProposal`, which
 * the API adds).
 */
export const instructionsPartDetailSchema = libraryPartDetailBase.extend({
  part: z.enum(instructionsParts),
  domain: instructionDomainSchema,
  changes: instructionImportChangesSchema.nullable(),
  // By the proposal's position key: the client's post it is, as the changes name posts; null for
  // a post the themes name that is none of the client's, or that the client import left out.
  positionPosts: z.record(z.string(), postReference.nullable()),
});

/**
 * The risk evaluations' part besides its proposal (`@ssm-usor/import`'s `RisksProposal`, which the
 * API adds). Its counts are of sheets, `unread` those found with no factor read.
 */
export const risksPartDetailSchema = libraryPartDetailBase.extend({
  part: z.literal('risk_evaluations'),
  changes: riskImportChangesSchema.nullable(),
  // By a post's name as the proposal's sheets give it: the client's post it is, as the changes
  // name posts; null for one the client import left out.
  postReferences: z.record(z.string(), postReference.nullable()),
  // The factors the client's sheets have now, which confirming follows where the member made no
  // choice: by job position, and a client-level sheet's by the sheet's key. Null while the import
  // has no client.
  existingFactors: z
    .object({
      jobPositions: z.record(z.uuid(), z.int().min(0)),
      sheets: z.record(z.string(), z.int().min(0)),
    })
    .nullable(),
  // Every entry of the library now, archived ones included, since a new entry's name is none of
  // theirs.
  libraryNames: z.array(z.object({ id: z.uuid(), name: z.string(), archived: z.boolean() })),
});

export const importLibraryPartDetailSchema = z.discriminatedUnion('part', [
  instructionsPartDetailSchema,
  risksPartDetailSchema,
]);

export type InstructionsPartDetail = z.infer<typeof instructionsPartDetailSchema>;
export type RisksPartDetail = z.infer<typeof risksPartDetailSchema>;
export type ImportLibraryPartDetail = z.infer<typeof importLibraryPartDetailSchema>;

export const importLibraryPostSchema = z.object({
  // As the changes name it.
  id: postReference,
  name: z.string(),
  // The client's job position once the client is confirmed; null before, or when the client
  // import left the post out.
  jobPositionId: z.uuid().nullable(),
});

export type ImportLibraryPost = z.infer<typeof importLibraryPostSchema>;

export const saveImportLibraryPartChangesRequestSchema = z.object({
  version: z.int().min(0),
  // An instructions part's changes, or the risk evaluations' (`sheets`).
  changes: z.union([instructionImportChangesSchema, riskImportChangesSchema]),
});

export type SaveImportLibraryPartChangesRequest = z.infer<
  typeof saveImportLibraryPartChangesRequestSchema
>;

export const confirmImportLibraryPartRequestSchema = z.object({ version: z.int().min(0) });

export type ConfirmImportLibraryPartRequest = z.infer<typeof confirmImportLibraryPartRequestSchema>;

export const confirmInstructionsPartResponseSchema = z.object({
  // The modules created, and those of the library applied as they are.
  createdModuleIds: z.array(z.uuid()),
  usedModuleIds: z.array(z.uuid()),
  // The posts' links added; a post that applied a module already is skipped.
  links: z.int().min(0),
});

export const confirmRisksPartResponseSchema = z.object({
  // The library entries created.
  createdProfileIds: z.array(z.uuid()),
  // The client's evaluations written, those created among them.
  evaluationIds: z.array(z.uuid()),
  // The factors written to the client.
  factors: z.int().min(0),
});

export const confirmImportLibraryPartResponseSchema = z.union([
  confirmInstructionsPartResponseSchema,
  confirmRisksPartResponseSchema,
]);

export type ConfirmImportLibraryPartResponse = z.infer<
  typeof confirmImportLibraryPartResponseSchema
>;
