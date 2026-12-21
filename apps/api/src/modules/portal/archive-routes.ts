import { createRoute, z } from '@hono/zod-openapi';

import { requireAuth } from '../../lib/auth';
import { authErrors, bearerSecurity, errorContent } from '../../lib/openapi';
import { requireParticipant } from '../../lib/participant';

// The portal's generated client is made of the operations with this tag and no others.
const tags = ['portal'];

const participantParams = z.object({ participantId: z.uuid() });

export const getPortalEmployeeArchiveRoute = createRoute({
  method: 'get',
  path: '/portal/participants/{participantId}/archive',
  operationId: 'getPortalEmployeeArchive',
  tags,
  summary: "Download all of the employee's own portal documents and data as a zip archive",
  description:
    'Employees only, for the client the portal has open (ADR 029, GDPR art. 15(3)). Built on demand and returned as `application/zip`, working in read-only access too. Answers `409` when the archive exceeds its size limit (`archive_too_large`), and `503` when the PDF Worker is unavailable (`pdf_unavailable`).',
  security: bearerSecurity,
  middleware: [requireAuth, requireParticipant] as const,
  request: { params: participantParams },
  responses: {
    200: {
      description: 'The zip archive, named in `Content-Disposition`',
      content: {
        'application/zip': { schema: z.string().openapi({ type: 'string', format: 'binary' }) },
      },
    },
    400: { description: 'Invalid path', content: errorContent },
    ...authErrors,
    403: { description: 'The account is not a participant of any client', content: errorContent },
    404: {
      description:
        "The participation is not the account's, or it is a client administrator's who is not an employee",
      content: errorContent,
    },
    409: {
      description: 'The archive exceeds its size limit (reason `archive_too_large`)',
      content: errorContent,
    },
    503: {
      description:
        'Supabase is unavailable, or the PDF converter is unavailable (reason `pdf_unavailable`)',
      content: errorContent,
    },
  },
});
