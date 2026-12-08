import { createRoute, z } from '@hono/zod-openapi';
import {
  maxWorkAccidentIdPhotoBytes,
  portalStatementListSchema,
  portalStatementPhotoResponseSchema,
  portalStatementResponseSchema,
  reportStatementCorrectionSchema,
  statementDraftSchema,
  workAccidentStatementErrorReasons,
} from '@ssm-usor/contracts';
import { bodyLimit } from 'hono/body-limit';

import { requireAuth } from '../../lib/auth';
import { ApiError } from '../../lib/errors';
import { authErrors, bearerSecurity, errorContent } from '../../lib/openapi';
import { requireParticipant } from '../../lib/participant';

// The portal's generated client is made of the operations with this tag and no others.
const tags = ['portal'];

const base = '/portal/participants/{participantId}/work-accident-statements';
const one = `${base}/{statementId}` as const;
const participantParams = z.object({ participantId: z.uuid() });
const statementParams = participantParams.extend({ statementId: z.uuid() });
const standard = {
  tags,
  security: bearerSecurity,
  middleware: [requireAuth, requireParticipant],
};
const errors = {
  ...authErrors,
  400: { description: 'Invalid path or request body', content: errorContent },
  403: { description: 'The account is not a participant of any client', content: errorContent },
  404: {
    description: "The participation is not the account's, or the statement is not asked of it",
    content: errorContent,
  },
  409: {
    description:
      'The statement is signed, voided or its case closed (reason `statement_not_awaiting`)',
    content: errorContent,
  },
} as const;
const json = <Schema extends z.ZodType>(schema: Schema) => ({ 'application/json': { schema } });
const statementResponse = {
  description: 'The statement as its form shows it',
  content: json(portalStatementResponseSchema.meta({ id: 'PortalStatementResponse' })),
};

export const statementPhotoTooLarge = () =>
  new ApiError(
    'validation_error',
    'The photo is larger than 10 MiB.',
    undefined,
    workAccidentStatementErrorReasons.photoTooLarge
  );

const limitPhoto = bodyLimit({
  maxSize: maxWorkAccidentIdPhotoBytes,
  onError: () => {
    throw statementPhotoTooLarge();
  },
});

export const listPortalStatementsRoute = createRoute({
  ...standard,
  method: 'get',
  path: base,
  operationId: 'listPortalStatements',
  summary: 'The statements asked of the participant, open ones first',
  request: { params: participantParams },
  responses: {
    ...errors,
    200: {
      description: 'The statements',
      content: json(portalStatementListSchema.meta({ id: 'PortalStatementList' })),
    },
  },
});

export const getPortalStatementRoute = createRoute({
  ...standard,
  method: 'get',
  path: one,
  operationId: 'getPortalStatement',
  summary: "A statement's form: what the app holds, the draft, and how the code would go",
  request: { params: statementParams },
  responses: { ...errors, 200: statementResponse },
});

export const savePortalStatementDraftRoute = createRoute({
  ...standard,
  method: 'put',
  path: `${one}/draft`,
  operationId: 'savePortalStatementDraft',
  summary: 'Save what the declarant has written so far',
  description:
    'A field the worker record already holds is ignored under `missingWorkerFields`: it shows read-only.',
  request: {
    params: statementParams,
    body: {
      required: true,
      content: json(statementDraftSchema.meta({ id: 'PortalStatementDraft' })),
    },
  },
  responses: { ...errors, 200: statementResponse },
});

export const reportPortalStatementCorrectionRoute = createRoute({
  ...standard,
  method: 'post',
  path: `${one}/correction`,
  operationId: 'reportPortalStatementCorrection',
  summary: 'Tell the specialist that data the app holds is wrong; nothing else changes',
  request: {
    params: statementParams,
    body: {
      required: true,
      content: json(
        reportStatementCorrectionSchema.meta({ id: 'ReportPortalStatementCorrection' })
      ),
    },
  },
  responses: { ...errors, 200: statementResponse },
});

export const uploadPortalStatementIdPhotoRoute = createRoute({
  tags,
  security: bearerSecurity,
  middleware: [requireAuth, requireParticipant, limitPhoto],
  method: 'put',
  path: `${one}/id-photo`,
  operationId: 'uploadPortalStatementIdPhoto',
  summary: 'Keep the photo of the ID document with the statement',
  description:
    'Only the members on the case commission can read it; it is deleted when it has served.',
  request: {
    params: statementParams,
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
    ...errors,
    200: {
      description: 'The photo is kept',
      content: json(
        portalStatementPhotoResponseSchema.meta({ id: 'PortalStatementPhotoResponse' })
      ),
    },
  },
});
