import type { RouteHandler } from '@hono/zod-openapi';
import {
  type ApiErrorReason,
  type CreditsShort,
  extractionRefusalOf,
  importCredits,
  importErrorReasons,
  type PdfText,
  safetySheetErrorReasons,
  safetySheetLimits,
} from '@ssm-usor/contracts';
import {
  type Completion,
  createModelClient,
  GatewayError,
  hasSafetySheetStructure,
  ModelAnswerError,
  noUsage,
  readSafetySheetAnswer,
  type SafetySheetAnswer,
  safetySheetModel,
  safetySheetRequest,
  SafetySheetTooLongError,
  type Usage,
} from '@ssm-usor/import';

import { createLastingAdminClient } from '../../lib/admin-db';
import {
  type AiReadingFailure,
  type AiReadingRefundFailure,
  aiReadingReporter,
  classifyModelError,
  classifyUnexpectedError,
  refundFailureOf,
} from '../../lib/ai-reading-alerts';
import { createDataClient } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError, errorMessage } from '../../lib/errors';
import { createExtractor } from '../../lib/extractor';
import { later } from '../../lib/later';
import { isPdf } from '../../lib/pdf';
import { requireWritableClient } from '../clients/lookup';
import { creditsStore } from '../credits/store';
import { safetySheetCharges } from '../credits/usage';
import { blocksReporterOf } from '../extras/reporting';
import type { readSafetySheetRoute } from './routes';

const refused = (reason: ApiErrorReason, message: string) =>
  new ApiError('unprocessable', message, undefined, reason);

const failed = (message: string) =>
  new ApiError('service_unavailable', message, undefined, safetySheetErrorReasons.failed);

const creditsShort = (short: CreditsShort) =>
  new ApiError(
    'conflict',
    `Reading a safety data sheet needs ${short.needed} credits, and ${short.left} are left.`,
    undefined,
    importErrorReasons.creditsInsufficient,
    undefined,
    { credits: short }
  );

// The member waits on the dialog for the answer, so an attempt that hangs is cut well before the
// import's ten minutes; the gateway client still tries a failed one again.
const attemptMilliseconds = 120_000;

function sheetModel(env: ApiEnv['Bindings']) {
  const baseUrl = env.AI_GATEWAY_URL?.trim();
  const token = env.AI_GATEWAY_TOKEN?.trim();
  if (!baseUrl || !token) return null;
  return createModelClient({ baseUrl, token, timeoutMilliseconds: attemptMilliseconds });
}

export const tooLarge = () =>
  refused(safetySheetErrorReasons.tooLarge, 'The file is larger than a safety data sheet may be.');

async function sheetText(
  pdf: () => Promise<PdfText>,
  onFailure: (failure: AiReadingFailure) => void
) {
  let read: PdfText;
  try {
    read = await pdf();
  } catch (error) {
    const refusal = extractionRefusalOf(error);
    if (refusal === 'too_large') throw tooLarge();
    if (refusal === 'corrupt' || refusal === 'password_protected' || refusal === 'unsupported') {
      throw refused(safetySheetErrorReasons.unreadable, `The PDF cannot be read (${refusal}).`);
    }
    onFailure({ reason: refusal === 'timeout' ? 'extractor_timeout' : 'extractor_failed' });
    throw failed('The text of the file could not be taken out.');
  }
  if (read.pageCount > safetySheetLimits.maxPages) {
    throw refused(
      safetySheetErrorReasons.tooManyPages,
      `The PDF has ${read.pageCount} pages, more than ${safetySheetLimits.maxPages}.`
    );
  }
  const scanned = read.pages.filter((page) => page.isScan).length;
  if (scanned * 2 > read.pageCount || read.pageCount === 0) {
    throw refused(safetySheetErrorReasons.scanned, 'The PDF has no text layer on most pages.');
  }
  return read.pages
    .filter((page) => !page.isScan)
    .map((page) => page.text)
    .join('\n\n');
}

const notASheet = () =>
  refused(safetySheetErrorReasons.notASheet, 'The file is not a safety data sheet.');

function logUsage(fields: {
  organizationId: string;
  clientId: string;
  usage: Usage;
  cost: number;
  outcome: string;
  droppedCodes?: number;
}) {
  console.log(
    JSON.stringify({ event: 'safety_sheet_reading', model: safetySheetModel, ...fields })
  );
}

export const readSafetySheet: RouteHandler<typeof readSafetySheetRoute, ApiEnv> = async (c) => {
  const { clientId } = c.req.valid('param');
  const organizationId = c.get('membership').organizationId;
  const readings = aiReadingReporter(c.env);
  const model = sheetModel(c.env);
  const extractor = createExtractor(c.env);
  if (!model || !extractor) {
    later(
      c,
      readings.record({
        kind: 'safety_sheet',
        organizationId,
        outcome: 'failed',
        reason: !model ? 'not_configured' : 'extractor_not_configured',
      })
    );
    throw new ApiError(
      'service_unavailable',
      'Reading safety data sheets is not configured.',
      undefined,
      safetySheetErrorReasons.unavailable
    );
  }
  // The body is the file itself, not JSON, so it is read here rather than validated above.
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (!isPdf(bytes)) throw refused(safetySheetErrorReasons.notPdf, 'The file is not a PDF.');
  await requireWritableClient(createDataClient(c), clientId, { lead: 'refused' });

  // The refund must land even when the member closes the dialog while the model reads.
  const charges = safetySheetCharges(
    creditsStore(createLastingAdminClient(c), blocksReporterOf(c))
  );
  const key = `sheet:${crypto.randomUUID()}`;
  const charge = await charges.charge(organizationId, key);
  if (!charge.started) throw creditsShort(charge.short);

  let spent: { usage: Usage; cost: number } = { usage: noUsage, cost: 0 };
  let modelCalled = false;
  let stageFailure: AiReadingFailure | undefined;
  try {
    const text = await sheetText(
      () => extractor.pdfText(bytes.slice().buffer),
      (failure) => {
        stageFailure = failure;
      }
    );
    if (!hasSafetySheetStructure(text)) throw notASheet();
    let completion: Completion<SafetySheetAnswer>;
    try {
      const request = safetySheetRequest(text);
      modelCalled = true;
      completion = await model.complete({
        ...request,
        metadata: { organizationId, reading: 'safety_sheet', clientId },
      });
    } catch (error) {
      if (error instanceof SafetySheetTooLongError) throw tooLarge();
      if (error instanceof GatewayError || error instanceof ModelAnswerError) {
        spent = { usage: error.usage, cost: error.cost };
        stageFailure = classifyModelError(error);
        console.error(`Safety data sheet reading failed: ${error.message}`);
        throw failed('The safety data sheet could not be read.');
      }
      throw error;
    }
    spent = { usage: completion.usage, cost: completion.cost };
    const reading = readSafetySheetAnswer(completion.value, text);
    if (reading.kind === 'not_a_sheet') throw notASheet();
    logUsage({
      organizationId,
      clientId,
      ...spent,
      outcome: 'draft',
      droppedCodes: reading.droppedCodes,
    });
    later(
      c,
      readings.record({
        kind: 'safety_sheet',
        organizationId,
        readingKey: key,
        outcome: 'succeeded',
        model: safetySheetModel,
        costUsd: spent.cost,
      })
    );
    return c.json(
      {
        draft: reading.draft,
        droppedCodes: reading.droppedCodes,
        credits: importCredits.safetySheet,
      },
      200
    );
  } catch (error) {
    let refundFailure: AiReadingRefundFailure | undefined;
    const refunded = await charges.refund(key).then(
      () => true,
      (refund: unknown) => {
        console.error(
          `Credits of safety sheet reading ${key} were not given back: ${errorMessage(refund)}`
        );
        refundFailure = refundFailureOf(refund);
        return false;
      }
    );
    const refusal =
      error instanceof ApiError ? error : failed('The safety data sheet could not be read.');
    if (!(error instanceof ApiError)) {
      console.error(
        `Safety data sheet reading broke: ${error instanceof Error ? error.name : 'unknown'}`
      );
    }
    if (spent.cost > 0) {
      logUsage({ organizationId, clientId, ...spent, outcome: refusal.reason ?? refusal.code });
    }
    if (stageFailure || !(error instanceof ApiError)) {
      const failure = stageFailure ?? classifyUnexpectedError(error);
      later(
        c,
        readings.record({
          kind: 'safety_sheet',
          organizationId,
          readingKey: key,
          outcome: 'failed',
          reason: failure.reason,
          httpStatus: failure.httpStatus,
          errorName: failure.errorName,
          model: modelCalled ? safetySheetModel : undefined,
          costUsd: spent.cost,
          refundFailure,
        })
      );
    } else {
      const refusalReason = refusal.reason ?? refusal.code;
      if (modelCalled) {
        later(
          c,
          readings.record({
            kind: 'safety_sheet',
            organizationId,
            readingKey: key,
            outcome: 'refused',
            reason: refusalReason,
            model: safetySheetModel,
            costUsd: spent.cost,
            refundFailure,
          })
        );
      } else if (refundFailure) {
        later(
          c,
          readings.reportRefundFailure({
            kind: 'safety_sheet',
            organizationId,
            readingKey: key,
            outcome: 'refused',
            reason: refusalReason,
            refundFailure,
          })
        );
      }
    }
    throw new ApiError(refusal.code, refusal.message, refusal.issues, refusal.reason, undefined, {
      ...refusal.extra,
      creditsRefunded: refunded,
    });
  }
};
