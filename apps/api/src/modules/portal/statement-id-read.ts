import type { RouteHandler } from '@hono/zod-openapi';
import {
  importErrorReasons,
  statementIdReadErrorReasons,
  statementIdReadLimits,
} from '@ssm-usor/contracts';
import { statementIdFields, statementIdReadRequest } from '@ssm-usor/import';
import type { Context } from 'hono';

import { createLastingAdminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import {
  createPortalReadClient,
  employeeOfParticipation,
  participationOf,
} from '../../lib/participant';
import { creditPolicy } from '../credits/policy';
import { creditsStore } from '../credits/store';
import { chargeStandaloneRead } from '../credits/usage';
import { blocksReporterOf } from '../extras/reporting';
import { dataUrl } from '../imports/pipeline-files';
import { importModel } from '../imports/settings';
import {
  type readPortalStatementIdRoute,
  statementPhotoTooLarge,
} from './statement-id-read-routes';
import { keepStatementIdPhoto, statementPhotoType } from './statements';

async function requireOwnOpenStatement(
  c: Context<ApiEnv>,
  participantId: string,
  statementId: string
) {
  const participation = participationOf(c, participantId);
  const { clientId, employeeId } = employeeOfParticipation(participation);
  const { organizationId } = participation;
  const { data, error } = await createPortalReadClient(c)
    .from('work_accident_statements')
    .select(
      'id, storage_prefix, id_photo_path, id_document_type, work_accident_cases!work_accident_statements_case!inner(clients!work_accident_cases_client_in_organization!inner(id))'
    )
    .eq('id', statementId)
    .eq('employee_id', employeeId)
    .eq('client_id', clientId)
    .eq('organization_id', organizationId)
    .eq('state', 'requested')
    .is('id_photo_deleted_at', null)
    .eq('work_accident_cases.start', 'event')
    .eq('work_accident_cases.ending', 'none')
    .is('work_accident_cases.deleting_at', null)
    .is('work_accident_cases.itm_approval_received_on', null)
    .is('work_accident_cases.clients.archived_at', null)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'open work accident statement');
  if (!data) throw new ApiError('not_found', 'No open statement for this participant.');
  if (data.id_document_type !== null && data.id_document_type !== 'ci') {
    throw new ApiError(
      'unprocessable',
      'Only Romanian identity cards can be read.',
      undefined,
      statementIdReadErrorReasons.unavailable
    );
  }
  return { organizationId, statement: data };
}

const unavailable = () =>
  new ApiError(
    'service_unavailable',
    'Identity card reading is unavailable.',
    undefined,
    statementIdReadErrorReasons.unavailable
  );

export const readPortalStatementId: RouteHandler<
  typeof readPortalStatementIdRoute,
  ApiEnv
> = async (c) => {
  const { participantId, statementId } = c.req.valid('param');
  const { organizationId } = await requireOwnOpenStatement(c, participantId, statementId);
  const model = importModel(c.env);
  if (!model) throw unavailable();

  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.byteLength > statementIdReadLimits.maxBytes) throw statementPhotoTooLarge();
  const type = statementPhotoType(bytes);
  if (!type) {
    throw new ApiError(
      'unprocessable',
      'Send one JPEG, PNG, HEIC or HEIF identity card photo.',
      undefined,
      statementIdReadErrorReasons.invalidPhoto
    );
  }

  const store = creditsStore(createLastingAdminClient(c), blocksReporterOf(c));
  const key = `id-read:${crypto.randomUUID()}`;
  const charge = await chargeStandaloneRead(
    store,
    { organizationId, key, kind: 'id_read', credits: statementIdReadLimits.credits },
    creditPolicy(await store.subscription(organizationId), new Date())
  );
  if (!charge.started) {
    throw new ApiError(
      'conflict',
      'Identity card reading requires one AI credit.',
      undefined,
      importErrorReasons.creditsInsufficient,
      undefined,
      { credits: charge.short }
    );
  }

  const signal = AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(25_000)]);
  const fields = await model
    .complete(statementIdReadRequest(dataUrl(bytes, type), signal))
    .then(async ({ value }) => {
      const fields = statementIdFields(value);
      if (!fields) return null;
      const { statement } = await requireOwnOpenStatement(c, participantId, statementId);
      c.req.raw.signal.throwIfAborted();
      await keepStatementIdPhoto(c, statement, bytes, type);
      return fields;
    })
    .catch(() => undefined);
  if (fields) return c.json(fields, 200);

  const refunded = await store.refundIdRead(key).then(
    () => true,
    () => false
  );
  const error =
    fields === null
      ? new ApiError(
          'unprocessable',
          'No Romanian identity card fields could be read from this photo.',
          undefined,
          statementIdReadErrorReasons.unreadable
        )
      : unavailable();
  throw new ApiError(error.code, error.message, undefined, error.reason, undefined, {
    creditsRefunded: refunded,
  });
};
