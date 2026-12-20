import { z } from 'zod';

export const organizationExportRetentionDays = 7;

export const organizationExportKinds = [
  'client_documentation',
  'employees',
  'uploaded_files',
  'work_accidents',
  'itm_reports',
  'library',
  'evacuation_plans',
  'invoices',
  'offers',
] as const;

export const organizationExportKindSchema = z
  .enum(organizationExportKinds)
  .meta({ id: 'OrganizationExportKind' });

export type OrganizationExportKind = z.infer<typeof organizationExportKindSchema>;

export const organizationExportKindLabels: Record<OrganizationExportKind, string> = {
  client_documentation: 'Documentația clienților',
  employees: 'Lucrătorii',
  uploaded_files: 'Fișierele încărcate',
  work_accidents: 'Accidentele de muncă',
  itm_reports: 'Rapoartele ITM',
  library: 'Biblioteca ta',
  evacuation_plans: 'Planurile de evacuare',
  invoices: 'Facturile',
  offers: 'Ofertele',
};

export const defaultOrganizationExportKinds = [
  'client_documentation',
  'employees',
  'uploaded_files',
  'work_accidents',
  'itm_reports',
  'library',
  'evacuation_plans',
  'invoices',
] as const satisfies readonly OrganizationExportKind[];

export const organizationExportStates = ['preparing', 'ready', 'failed'] as const;

export const organizationExportStateSchema = z
  .enum(organizationExportStates)
  .meta({ id: 'OrganizationExportState' });

export type OrganizationExportState = z.infer<typeof organizationExportStateSchema>;

export const organizationExportChoiceSchema = z
  .object({
    kinds: z.array(organizationExportKindSchema).min(1),
    includeArchived: z.boolean(),
  })
  .meta({ id: 'OrganizationExportChoice' });

export type OrganizationExportChoice = z.infer<typeof organizationExportChoiceSchema>;

export const createOrganizationExportRequestSchema = z.object({
  kinds: z
    .array(organizationExportKindSchema)
    .min(1)
    .max(organizationExportKinds.length)
    .refine((kinds) => new Set(kinds).size === kinds.length, {
      message: 'Each kind is listed at most once.',
    }),
  includeArchived: z.boolean().default(false),
});

export type CreateOrganizationExportRequest = z.infer<typeof createOrganizationExportRequestSchema>;

export const organizationExportParamsSchema = z.object({
  exportId: z.uuid(),
});

const timestamp = z.iso.datetime({ offset: true });

const exportBase = {
  id: z.uuid(),
  choice: organizationExportChoiceSchema,
  requestedByName: z.string().nullable(),
  requestedByMe: z.boolean(),
  requestedAt: timestamp,
};

// An expired export reads as null from the current-export route; `expiresAt` is the earlier of
// the 7-day retention window and the organization's scheduled data deletion, computed on read.
export const organizationExportSchema = z
  .discriminatedUnion('state', [
    z.object({ ...exportBase, state: z.literal('preparing') }),
    z.object({
      ...exportBase,
      state: z.literal('ready'),
      readyAt: timestamp,
      expiresAt: timestamp,
      sizeBytes: z.int().nonnegative(),
      // A newer export failed, so this older archive is shown again until its own expiry.
      replacementFailed: z.boolean(),
    }),
    z.object({ ...exportBase, state: z.literal('failed') }),
  ])
  .meta({ id: 'OrganizationExport' });

export type OrganizationExport = z.infer<typeof organizationExportSchema>;

export const currentOrganizationExportResponseSchema = z.object({
  // Not `.nullable()`: that would make the named `OrganizationExport` schema nullable for the
  // create route's 202 as well.
  archive: z.union([organizationExportSchema, z.null()]),
});

export type CurrentOrganizationExportResponse = z.infer<
  typeof currentOrganizationExportResponseSchema
>;

export const organizationExportResponseSchema = z.object({
  archive: organizationExportSchema,
});

export type OrganizationExportResponse = z.infer<typeof organizationExportResponseSchema>;

export const organizationExportDownloadSchema = z.object({
  url: z.url(),
  fileName: z.string().min(1),
});

export type OrganizationExportDownload = z.infer<typeof organizationExportDownloadSchema>;

export const organizationExportErrorReasons = {
  inProgress: 'export_in_progress',
  expired: 'export_expired',
  notReady: 'export_not_ready',
} as const;

export type OrganizationExportErrorReason =
  (typeof organizationExportErrorReasons)[keyof typeof organizationExportErrorReasons];
