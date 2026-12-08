import { createRoute, z } from '@hono/zod-openapi';
import { fileLinkResponseSchema, portalAccidentDocumentListSchema } from '@ssm-usor/contracts';

import { requireAuth } from '../../lib/auth';
import { authErrors, bearerSecurity, errorContent } from '../../lib/openapi';
import { requireParticipant } from '../../lib/participant';

// The portal's generated client is made of the operations with this tag and no others.
const tags = ['portal'];

const base = '/portal/participants/{participantId}/accident-documents';
const participantParams = z.object({ participantId: z.uuid() });
const standard = {
  tags,
  security: bearerSecurity,
  middleware: [requireAuth, requireParticipant],
};
const errors = {
  ...authErrors,
  400: { description: 'Invalid path', content: errorContent },
  403: { description: 'The account is not a participant of any client', content: errorContent },
  404: { description: "The participation is not the account's", content: errorContent },
} as const;

export const listPortalAccidentDocumentsRoute = createRoute({
  ...standard,
  method: 'get',
  path: base,
  operationId: 'listPortalAccidentDocuments',
  summary: "The participant's own documents from work accident cases",
  description:
    'Per case, newest event first: their statement once filed, their FIAM once the ITM approved it, and the investigation report when they are the only victim, after the ITM approved the dossier or, on the ITM route, the inspector’s report as received. Nothing for a victim who died, and nothing for a client administrator who is not an employee (ADR 050).',
  request: { params: participantParams },
  responses: {
    ...errors,
    200: {
      description: 'The cases with documents',
      content: {
        'application/json': {
          schema: portalAccidentDocumentListSchema.meta({ id: 'PortalAccidentDocumentList' }),
        },
      },
    },
  },
});

export const getPortalAccidentDocumentLinkRoute = createRoute({
  ...standard,
  method: 'get',
  path: `${base}/{documentId}/link`,
  operationId: 'getPortalAccidentDocumentLink',
  summary: 'A short-lived link to one of the participant’s accident documents',
  description:
    'For a real link on the page, which the browser opens through `GET /files/download`. Valid for ten minutes.',
  request: { params: participantParams.extend({ documentId: z.uuid() }) },
  responses: {
    ...errors,
    200: {
      description: 'The link',
      content: {
        'application/json': { schema: fileLinkResponseSchema.meta({ id: 'FileLinkResponse' }) },
      },
    },
    404: {
      description: "The participation is not the account's, or the document is not theirs",
      content: errorContent,
    },
    503: { description: 'Storage is unavailable', content: errorContent },
  },
});
