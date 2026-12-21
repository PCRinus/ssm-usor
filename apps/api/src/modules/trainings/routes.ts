import { createRoute, z } from '@hono/zod-openapi';
import {
  employeeTrainingRecordListResponseSchema,
  listEmployeeTrainingRecordsQuerySchema,
  listTrainingsQuerySchema,
  trainingListResponseSchema,
  trainingProposalRequestSchema,
  trainingProposalSchema,
  trainingRequestSchema,
  trainingResponseSchema,
} from '@ssm-usor/contracts';

import { allowWhileReadOnly } from '../../lib/access';
import { requireAuth } from '../../lib/auth';
import { requireMembership } from '../../lib/membership';
import {
  bearerSecurity,
  clientNotFoundResponse,
  clientParams,
  employeeParams,
  errorContent,
  membershipErrors,
} from '../../lib/openapi';

const trainingParams = clientParams.extend({ trainingId: z.uuid() });

const noSuchTraining = {
  description: 'The client, or the training under it, does not exist',
  content: errorContent,
};
const refusedClient = {
  description: 'The client is archived (reason `client_archived`) or a lead (`client_is_lead`)',
  content: errorContent,
};
const refusedSigners = {
  description:
    'A signer who is neither a member of the organization nor an active participant of the client (reason `signer_not_of_client`), or whose own name is not the name the slot prints, compared without order, case or diacritics (`signer_name_mismatch`), each with an issue on the slot; checked before anything is saved',
  content: errorContent,
};
const invalidBody = {
  description:
    'Invalid path or body, a day after today, an attendee who is not an employee of this client (an issue on `employeeIds`), or a themes revision of another client (on `themesRevisionId`)',
  content: errorContent,
};
const trainingContent = {
  'application/json': { schema: trainingResponseSchema.meta({ id: 'TrainingResponse' }) },
};
const trainingBody = {
  required: true,
  content: {
    'application/json': { schema: trainingRequestSchema.meta({ id: 'TrainingRequest' }) },
  },
};

export const listTrainingsRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/trainings',
  operationId: 'listTrainings',
  summary: "List a client's trainings held",
  description:
    "A page of the trainings held at the client, newest first unless sorted otherwise, each with its number of attendees and its signing state: `paper` for a training transcribed from paper; for one held in the app, `pending` while any slot lacks a live signature, electronic or marked on paper, with how many attendees and how many of the trainer, verifier and admitter slots, each slot counted once; else `electronic` once any signature is electronic; else `paper` (ADR 021, ADR 023, ADR 042). `domain` scopes the list and its `unfilteredTotal`; the phase, the signing state, the way it was recorded (`mode`) and the period (`from`, `to`, inclusive) filter it, each repeatable key matching any of its values; `q` matches when every term is in one attendee's name, never a CNP. With `open` and no `page`, the answer is the page that holds that training, when the filters keep it.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientParams, query: listTrainingsQuerySchema },
  responses: {
    200: {
      description: 'The trainings held',
      content: {
        'application/json': {
          schema: trainingListResponseSchema.meta({ id: 'TrainingListResponse' }),
        },
      },
    },
    400: { description: 'Invalid path or query', content: errorContent },
    404: clientNotFoundResponse,
    ...membershipErrors,
  },
});

// A POST though it writes nothing: 500 attendees do not fit in an address.
export const getTrainingProposalRoute = createRoute({
  method: 'post',
  path: '/clients/{clientId}/trainings/proposal',
  operationId: 'getTrainingProposal',
  summary: 'Propose the facts of a training held from the plan',
  description:
    "The duration, the material, the trainer, the verifier and who admits to work, as the plan proposes them for the domain, the phase, the day and the job position (ADR 021): a periodic training takes the session of that month, else the last one before it, from the client's newest training themes revision of the domain, by position for occupational safety and by the position's staff category for fire safety; a hiring training the templates' plan, 240 or 480 minutes; a supplementary training 60 minutes and no material. Each value is null where nothing can be proposed.",
  security: bearerSecurity,
  middleware: [requireAuth, allowWhileReadOnly, requireMembership] as const,
  request: {
    params: clientParams,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: trainingProposalRequestSchema.meta({ id: 'TrainingProposalRequest' }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'The proposal',
      content: {
        'application/json': { schema: trainingProposalSchema.meta({ id: 'TrainingProposal' }) },
      },
    },
    400: {
      description: 'Invalid path or body, or a job position of another client',
      content: errorContent,
    },
    404: clientNotFoundResponse,
    ...membershipErrors,
  },
});

export const createTrainingRoute = createRoute({
  method: 'post',
  path: '/clients/{clientId}/trainings',
  operationId: 'createTraining',
  summary: 'Record a training held with its attendees',
  description:
    'Every attendee gets a training record carrying the name of their job position as the occupation. The attendees are employees of the client in any status, since a record typed from paper may belong to someone who has left. `admission`, "admis la lucru", is given to every attendee and only on a workplace training. A training held in the app (`source` `app`) names its duration, material and trainer; one typed from paper may leave out any of them its sheet does not write, and the reads then answer them null.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: clientParams, body: trainingBody },
  responses: {
    201: { description: 'The training with its records', content: trainingContent },
    400: invalidBody,
    404: clientNotFoundResponse,
    409: refusedClient,
    422: refusedSigners,
    ...membershipErrors,
  },
});

export const getTrainingRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/trainings/{trainingId}',
  operationId: 'getTraining',
  summary: 'Read a training held with its records',
  description: "The records by the attendee's name.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: trainingParams },
  responses: {
    200: { description: 'The training with its records', content: trainingContent },
    400: { description: 'Invalid path', content: errorContent },
    404: noSuchTraining,
    ...membershipErrors,
  },
});

export const updateTrainingRoute = createRoute({
  method: 'put',
  path: '/clients/{clientId}/trainings/{trainingId}',
  operationId: 'updateTraining',
  summary: "Replace a training's facts and attendees",
  description:
    'An attendee who stays keeps their record and the occupation it printed; one who is left out loses theirs; a new one gets a record with the name of their current job position.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: trainingParams, body: trainingBody },
  responses: {
    200: { description: 'The training after the change', content: trainingContent },
    400: invalidBody,
    404: noSuchTraining,
    409: {
      description:
        'The client is archived (reason `client_archived`) or a lead (`client_is_lead`), a record of the training carries a live electronic signature, or is a record from paper printed on a certified sheet, and a fact it prints changed (`record_signed`), or an attendee left out has a signature or a row on a sheet (`record_has_signatures`). The requests and the sheet rows the save brings are best effort after it: a failure there is logged and the save answers 200',
      content: errorContent,
    },
    422: refusedSigners,
    ...membershipErrors,
  },
});

export const deleteTrainingRoute = createRoute({
  method: 'delete',
  path: '/clients/{clientId}/trainings/{trainingId}',
  operationId: 'deleteTraining',
  summary: 'Delete a training held and its records',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: trainingParams },
  responses: {
    204: { description: 'Deleted' },
    400: { description: 'Invalid path', content: errorContent },
    404: noSuchTraining,
    409: {
      description:
        'The client is archived (reason `client_archived`) or a lead (`client_is_lead`), or a record of the training has a signature, voided and paper ones included, or a row on a stored sheet (`record_has_signatures`)',
      content: errorContent,
    },
    ...membershipErrors,
  },
});

export const listEmployeeTrainingRecordsRoute = createRoute({
  method: 'get',
  path: '/clients/{clientId}/employees/{employeeId}/training-records',
  operationId: 'listEmployeeTrainingRecords',
  summary: "List an employee's training records",
  description:
    "Each record with the facts of its training held, its number of attendees and the employee's own signature, `pending`, `electronic` or `paper` as on the trainings list, newest first, of one domain when given.",
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  request: { params: employeeParams, query: listEmployeeTrainingRecordsQuerySchema },
  responses: {
    200: {
      description: 'The training records',
      content: {
        'application/json': {
          schema: employeeTrainingRecordListResponseSchema.meta({
            id: 'EmployeeTrainingRecordListResponse',
          }),
        },
      },
    },
    400: { description: 'Invalid path or query', content: errorContent },
    404: {
      description: 'The employee does not exist under this client in the organization',
      content: errorContent,
    },
    ...membershipErrors,
  },
});
