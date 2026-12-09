import { createRoute, z } from '@hono/zod-openapi';
import {
  portalStatementIdReadSchema,
  statementIdReadErrorReasons,
  statementIdReadLimits,
} from '@ssm-usor/contracts';
import { bodyLimit } from 'hono/body-limit';

import { requireAuth } from '../../lib/auth';
import { ApiError } from '../../lib/errors';
import { authErrors, bearerSecurity, errorContent } from '../../lib/openapi';
import { requireParticipant } from '../../lib/participant';

export const statementPhotoTooLarge = () =>
  new ApiError(
    'unprocessable',
    'The identity card photo exceeds 10 MiB.',
    undefined,
    statementIdReadErrorReasons.tooLarge
  );

const limitPhoto = bodyLimit({
  maxSize: statementIdReadLimits.maxBytes,
  onError: () => {
    throw statementPhotoTooLarge();
  },
});

export const readPortalStatementIdRoute = createRoute({
  method: 'post',
  path: '/portal/participants/{participantId}/work-accident-statements/{statementId}/read-id',
  operationId: 'readPortalStatementId',
  summary: 'Read a Romanian identity card for a work accident statement',
  description:
    'Accepts one JPEG, PNG, HEIC or HEIF image, or a PDF scan whose first two pages are read as the card’s two sides, up to 10 MiB as the raw body for the participant’s open statement request. A successful read costs the organization one AI credit and keeps the photo with the statement. Up to five successful reads are allowed per statement. The photo is sent first to the primary model and falls back to a secondary model within the read’s time budget if the primary model is unavailable, times out or gives no usable answer (malformed, refused or cut short), except for HEIC and HEIF photos, which the secondary model cannot read; a model may also be asked once more if its answer is outside the schema, and every request has payload logging disabled. The response includes the card format and draft identity fields, with null for any fields the photo does not show clearly.',
  tags: ['portal'],
  security: bearerSecurity,
  middleware: [requireAuth, requireParticipant, limitPhoto] as const,
  request: {
    params: z.object({ participantId: z.uuid(), statementId: z.uuid() }),
    body: {
      required: true,
      content: {
        'application/octet-stream': {
          schema: z.string().openapi({ type: 'string', format: 'binary' }),
        },
      },
    },
  },
  responses: {
    ...authErrors,
    200: {
      description: 'The fields read from the identity card',
      content: {
        'application/json': {
          schema: portalStatementIdReadSchema.meta({ id: 'PortalStatementIdRead' }),
        },
      },
    },
    400: { description: 'Invalid path', content: errorContent },
    403: { description: 'The account cannot write as this participant', content: errorContent },
    404: { description: 'No open statement for this participant', content: errorContent },
    409: {
      description:
        'Read limit reached, insufficient AI credits or statement no longer awaiting a response',
      content: errorContent,
    },
    422: {
      description:
        'Unsupported document type, invalid or unreadable photo, or a scan that cannot be opened',
      content: errorContent,
    },
    503: { description: 'The reading failed or is unavailable', content: errorContent },
  },
});
