import { createRoute, z } from '@hono/zod-openapi';
import {
  createOrganizationExportRequestSchema,
  currentOrganizationExportResponseSchema,
  organizationExportDownloadSchema,
  organizationExportParamsSchema,
  organizationExportResponseSchema,
} from '@ssm-usor/contracts';

import { allowWhileReadOnly } from '../../lib/access';
import { requireAuth } from '../../lib/auth';
import { refuseDuringImpersonation } from '../../lib/impersonation';
import { requireMembership, requireOwner } from '../../lib/membership';
import { bearerSecurity, errorContent, inPersonOwnerErrors, ownerErrors } from '../../lib/openapi';

const base = '/organization/exports';
const json = <Schema extends z.ZodType>(schema: Schema) => ({ 'application/json': { schema } });

const inPersonExportOwnerErrors = {
  ...inPersonOwnerErrors,
  403: {
    description:
      'The account is not an owner of an organization, or is a platform admin impersonating a member (reason `impersonation_refused`)',
    content: errorContent,
  },
} as const;

export const getCurrentOrganizationExportRoute = createRoute({
  method: 'get',
  path: `${base}/current`,
  operationId: 'getCurrentOrganizationExport',
  summary: "Read the organization's current data archive",
  description:
    'Owners only (ADR 029). Returns the preparing archive while one is running; otherwise returns the latest archive when ready (and not yet expired) or failed, falling back to an older live ready archive with `replacementFailed: true` when the replacement failed. Returns null when there is no live archive. `expiresAt` is the earlier of the 7-day retention window and the organization’s scheduled data deletion, computed when read.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership, requireOwner] as const,
  responses: {
    200: {
      description: 'The current archive, or null',
      content: json(
        currentOrganizationExportResponseSchema.meta({ id: 'CurrentOrganizationExportResponse' })
      ),
    },
    ...ownerErrors,
  },
});

export const createOrganizationExportRoute = createRoute({
  method: 'post',
  path: base,
  operationId: 'createOrganizationExport',
  summary: 'Request a new organization data archive',
  description:
    'Owners only, allowed while the organization is read-only, and refused during impersonation (`impersonation_refused`). Keeps any existing ready archive until the replacement is ready. Refused with `export_in_progress` while another archive is still being prepared.',
  security: bearerSecurity,
  middleware: [
    requireAuth,
    allowWhileReadOnly,
    requireMembership,
    requireOwner,
    refuseDuringImpersonation,
  ] as const,
  request: {
    body: {
      required: true,
      content: json(
        createOrganizationExportRequestSchema.meta({ id: 'CreateOrganizationExportRequest' })
      ),
    },
  },
  responses: {
    202: {
      description: 'The archive has been queued and is being prepared',
      content: json(organizationExportResponseSchema.meta({ id: 'OrganizationExportResponse' })),
    },
    400: { description: 'Invalid request body', content: errorContent },
    409: {
      description: 'An archive is already being prepared (`export_in_progress`)',
      content: errorContent,
    },
    ...inPersonExportOwnerErrors,
  },
});

export const getOrganizationExportDownloadRoute = createRoute({
  method: 'get',
  path: `${base}/{exportId}/download`,
  operationId: 'getOrganizationExportDownload',
  summary: 'Get a short-lived download URL for a ready organization archive',
  description:
    'Owners only, refused during impersonation (`impersonation_refused`). Checks expiry at the moment of the request and answers with a 60-second signed Storage URL under the archive’s file name.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership, requireOwner, refuseDuringImpersonation] as const,
  request: { params: organizationExportParamsSchema },
  responses: {
    200: {
      description: 'A short-lived signed download URL and file name',
      content: json(
        organizationExportDownloadSchema.meta({ id: 'OrganizationExportDownloadResponse' })
      ),
    },
    400: { description: 'Invalid path', content: errorContent },
    404: { description: 'No such archive in the organization', content: errorContent },
    409: {
      description:
        'The archive has expired (`export_expired`) or is not ready to download (`export_not_ready`)',
      content: errorContent,
    },
    ...inPersonExportOwnerErrors,
  },
});
