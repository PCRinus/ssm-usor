import type { RouteHandler } from '@hono/zod-openapi';
import {
  extractionRefusalOf,
  importErrorReasons,
  statementIdReadErrorReasons,
  statementIdReadLimits,
  workAccidentStatementErrorReasons,
} from '@ssm-usor/contracts';
import {
  GatewayError,
  ModelAnswerError,
  type ModelClient,
  statementIdFields,
  statementIdReadFallbackModel,
  statementIdReadModel,
  statementIdReadRequest,
} from '@ssm-usor/import';
import { StorageApiError } from '@supabase/supabase-js';
import type { Context } from 'hono';

import { createLastingAdminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError, errorStatus } from '../../lib/errors';
import { createExtractor } from '../../lib/extractor';
import { adminFileStore } from '../../lib/files';
import { later } from '../../lib/later';
import {
  createPortalReadClient,
  employeeOfParticipation,
  participationOf,
} from '../../lib/participant';
import { isPdf } from '../../lib/pdf';
import { contentMatches } from '../client-files/file-type';
import { creditPolicy } from '../credits/policy';
import { creditsStore } from '../credits/store';
import { dataUrl } from '../imports/pipeline-files';
import { importModel } from '../imports/settings';
import {
  type readPortalStatementIdRoute,
  statementPhotoTooLarge,
} from './statement-id-read-routes';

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
      'storage_prefix, id_document_type, work_accident_cases!work_accident_statements_case!inner(clients!work_accident_cases_client_in_organization!inner(id))'
    )
    .eq('id', statementId)
    .eq('employee_id', employeeId)
    .eq('client_id', clientId)
    .eq('organization_id', organizationId)
    .eq('state', 'requested')
    .neq('role', 'medical_declaration')
    .is('id_photo_deleted_at', null)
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
      statementIdReadErrorReasons.unsupportedDocument
    );
  }
  return { organizationId, storagePrefix: data.storage_prefix };
}

const heicBrands = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs'];

function statementPhotoType(bytes: Uint8Array) {
  if (isPdf(bytes)) return 'application/pdf';
  if (contentMatches('image/jpeg', bytes)) return 'image/jpeg';
  if (contentMatches('image/png', bytes)) return 'image/png';
  if (bytes.length < 16 || String.fromCharCode(...bytes.subarray(4, 8)) !== 'ftyp') return null;

  const firstBoxSize = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
  if (firstBoxSize < 16 || firstBoxSize > bytes.length) return null;
  const brand = String.fromCharCode(...bytes.subarray(8, 12));
  if (heicBrands.includes(brand)) return 'image/heic';
  if (['mif1', 'msf1', 'heif'].includes(brand)) return 'image/heif';
  return null;
}

const unavailable = () =>
  new ApiError(
    'service_unavailable',
    'Identity card reading is unavailable.',
    undefined,
    statementIdReadErrorReasons.unavailable
  );

const invalidPhoto = () =>
  new ApiError(
    'unprocessable',
    'Send one JPEG, PNG, HEIC or HEIF identity card photo, or a PDF scan of the card.',
    undefined,
    statementIdReadErrorReasons.invalidPhoto
  );

// A scan of the card puts its back, where the electronic card has the issuer and the issue date,
// on the second page; pages after that are not the card.
async function scannedCardImages(env: ApiEnv['Bindings'], bytes: Uint8Array) {
  const extractor = createExtractor(env);
  if (!extractor) throw unavailable();
  const pdf = bytes.slice().buffer;
  const page = async (number: number) =>
    dataUrl(new Uint8Array(await extractor.pdfPageImage(pdf, number)), 'image/jpeg');
  try {
    const [front, back] = await Promise.all([
      page(1),
      page(2).catch((error: unknown) => {
        if (extractionRefusalOf(error) === 'page_out_of_range') return null;
        throw error;
      }),
    ]);
    return back ? [front, back] : [front];
  } catch (error) {
    const refusal = extractionRefusalOf(error);
    console.error('Statement ID scan could not be rendered', {
      name: error instanceof Error ? error.name : 'unknown',
      refusal,
    });
    if (refusal && refusal !== 'timeout') throw invalidPhoto();
    throw unavailable();
  }
}

const primaryTimeoutMs = 8_000;
const totalBudgetMs = 20_000;
const minFallbackBudgetMs = 3_000;

function withTimeout(signal: AbortSignal, milliseconds: number) {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new DOMException('The operation timed out.', 'TimeoutError')),
    milliseconds
  );
  return {
    signal: AbortSignal.any([signal, controller.signal]),
    timedOut: () => controller.signal.aborted,
    cancel: () => clearTimeout(timer),
  };
}

type FallbackCause =
  | { reason: 'timeout' | 'unreachable' | ModelAnswerError['reason']; status?: undefined }
  | { reason?: undefined; status: number };

function fallbackCauseOf(error: unknown, timedOut: boolean): FallbackCause | null {
  if (error instanceof ModelAnswerError) return { reason: error.reason };
  if (error instanceof GatewayError) {
    if (error.status === 429 || (error.status !== null && error.status >= 500)) {
      return { status: error.status };
    }
    if (error.status === null) return { reason: timedOut ? 'timeout' : 'unreachable' };
  }
  return null;
}

async function completeStatementIdRead(
  model: ModelClient,
  images: string[],
  signal: AbortSignal,
  key: string
) {
  const deadline = Date.now() + totalBudgetMs;
  const primary = withTimeout(signal, primaryTimeoutMs);
  let primaryError: unknown;
  try {
    const { value } = await model.complete(
      statementIdReadRequest(images, primary.signal, statementIdReadModel)
    );
    console.log('Statement ID read answered', {
      key,
      model: statementIdReadModel,
      fallback: false,
    });
    return value;
  } catch (error) {
    primaryError = error;
  } finally {
    primary.cancel();
  }

  if (signal.aborted) throw primaryError;
  const cause = fallbackCauseOf(primaryError, primary.timedOut());
  if (!cause) throw primaryError;

  // OpenAI's image input takes PNG, JPEG, WEBP and GIF only, so a HEIC or HEIF photo has no fallback.
  if (images.some((url) => /^data:image\/hei[cf];/.test(url))) {
    console.warn('Statement ID read fallback skipped', {
      key,
      from: statementIdReadModel,
      to: statementIdReadFallbackModel,
      ...cause,
      unsupportedImage: true,
    });
    throw primaryError;
  }

  const remainingMs = deadline - Date.now();
  if (remainingMs < minFallbackBudgetMs) {
    console.warn('Statement ID read fallback skipped', {
      key,
      from: statementIdReadModel,
      to: statementIdReadFallbackModel,
      ...cause,
    });
    throw primaryError;
  }

  console.warn('Statement ID read falling back', {
    key,
    from: statementIdReadModel,
    to: statementIdReadFallbackModel,
    ...cause,
  });

  const fallback = withTimeout(signal, remainingMs);
  try {
    const { value } = await model.complete(
      statementIdReadRequest(images, fallback.signal, statementIdReadFallbackModel)
    );
    console.log('Statement ID read answered', {
      key,
      model: statementIdReadFallbackModel,
      fallback: true,
    });
    return value;
  } finally {
    fallback.cancel();
  }
}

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
  if (!type) throw invalidPhoto();
  if (type === 'application/pdf' && !createExtractor(c.env)) throw unavailable();

  const store = creditsStore(createLastingAdminClient(c));
  const key = `id-read:${crypto.randomUUID()}`;
  const policy = creditPolicy(await store.subscription(organizationId), new Date());
  const signal = c.req.raw.signal;

  const work = (async () => {
    signal.throwIfAborted();
    // Counted before the charge: a failed count after a paid read would cost the worker a retry.
    const remainingBefore = await store.statementIdReadsRemaining(statementId);
    const charge = await store.chargeStatementIdRead(organizationId, statementId, key, policy);
    if (charge === 'limit_reached') {
      throw ApiError.conflict(
        statementIdReadErrorReasons.limitReached,
        'This statement has already used all five identity card reads.'
      );
    }
    if (charge === 'insufficient_credits') {
      throw ApiError.conflict(
        importErrorReasons.creditsInsufficient,
        'Identity card reading requires one AI credit.'
      );
    }
    if (charge === 'statement_not_awaiting') {
      throw ApiError.conflict(
        workAccidentStatementErrorReasons.notAwaiting,
        'The statement is no longer awaiting a response.'
      );
    }
    if (charge !== 'charged') throw unavailable();

    let fields: NonNullable<ReturnType<typeof statementIdFields>>;
    try {
      // Rendered after the charge, so the read cap and the credits bound the converter's work too;
      // a scan it cannot open is refunded like any failed read.
      const images =
        type === 'application/pdf' ? await scannedCardImages(c.env, bytes) : [dataUrl(bytes, type)];
      const value = await completeStatementIdRead(model, images, signal, key);
      const parsed = statementIdFields(value);
      if (!parsed) {
        throw new ApiError(
          'unprocessable',
          'No Romanian identity card fields could be read from this photo.',
          undefined,
          statementIdReadErrorReasons.unreadable
        );
      }
      signal.throwIfAborted();
      const { storagePrefix } = await requireOwnOpenStatement(c, participantId, statementId);
      signal.throwIfAborted();
      await adminFileStore(c.env).writeStatementIdPhoto(`${storagePrefix}/id-photo`, bytes, type);
      fields = parsed;
    } catch (error) {
      const refusal =
        error instanceof ApiError &&
        (error.reason === statementIdReadErrorReasons.unreadable ||
          error.reason === statementIdReadErrorReasons.invalidPhoto)
          ? error
          : unavailable();
      const reason =
        error instanceof ModelAnswerError || error instanceof ApiError ? error.reason : undefined;
      const status =
        error instanceof GatewayError || error instanceof StorageApiError
          ? error.status
          : error instanceof ApiError
            ? errorStatus[error.code]
            : undefined;
      console.error('Statement ID read failed', {
        key,
        name: error instanceof Error ? error.name : 'unknown',
        reason,
        status: status === undefined ? errorStatus[refusal.code] : status,
      });
      const refundFailure = await store.refundIdRead(key);
      if (refundFailure)
        console.error('Statement ID read refund failed', { key, ...refundFailure });
      throw new ApiError(refusal.code, refusal.message, undefined, refusal.reason, undefined, {
        creditsRefunded: !refundFailure,
      });
    }
    return { ...fields, remainingReads: Math.max(0, remainingBefore - 1) };
  })();
  // Workers can cancel an awaited request when the caller disconnects, including its refund.
  later(
    c,
    work.catch(() => undefined)
  );
  return c.json(await work, 200);
};
