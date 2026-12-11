import { GatewayError, ModelAnswerError, type ModelId } from '@ssm-usor/import';

import type { Database } from '../database.types';
import { type AdminClient, adminClient } from './admin-db';
import { type AlertMessage, type AlertSender, alertSender } from './alerts';
import { fromDatabaseError } from './db';
import type { ApiEnv } from './env';
import { ApiError, errorStatus, failureLabel } from './errors';

export const aiReadingKinds = {
  statement_id: { title: 'Statement ID read', short: 'ID read' },
  safety_sheet: { title: 'Safety data sheet reading', short: 'safety sheet' },
} as const;

export type AiReadingKind = keyof typeof aiReadingKinds;
export type AiReadingOutcome = 'succeeded' | 'refused' | 'failed';

export interface AiReadingFailure {
  reason: string;
  httpStatus?: number;
  errorName?: string;
}

export interface AiReadingFallback {
  from: ModelId;
  reason: string;
}

export interface AiReadingRefundFailure {
  name?: string;
  reason?: string;
  status?: number;
}

export interface AiReadingReport {
  kind: AiReadingKind;
  organizationId?: string | null;
  readingKey?: string;
  outcome: AiReadingOutcome;
  reason?: string;
  httpStatus?: number;
  errorName?: string;
  model?: ModelId;
  fallback?: AiReadingFallback;
  fallbackAnswered?: boolean;
  costUsd?: number;
  refundFailure?: AiReadingRefundFailure;
}

export interface AiReadingRefundReport {
  kind: AiReadingKind;
  organizationId?: string | null;
  readingKey?: string;
  outcome: AiReadingOutcome;
  reason?: string;
  refundFailure: AiReadingRefundFailure;
}

export type AiReadingDayRow = Pick<
  Database['public']['Tables']['ai_reading_runs']['Row'],
  'kind' | 'outcome' | 'fallback_from' | 'cost_usd'
>;

export interface AiReadingDayReader {
  between(from: string, to: string): Promise<AiReadingDayRow[]>;
}

export interface RecordedAiReading {
  runId: string;
  fallbackAlertClaimed: boolean;
}

export interface AiReadingStore extends AiReadingDayReader {
  recordRun(report: AiReadingReport, claimFallbackAlert: boolean): Promise<RecordedAiReading>;
  releaseFallbackClaim(runId: string): Promise<void>;
}

const codePattern = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,59}$/;
const keyPattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/;

// PostgREST's max_rows in supabase/config.toml: a longer answer is cut there without an error.
const pageRows = 1000;

export const safeCode = (value: string | undefined, fallback = 'Error') =>
  value && codePattern.test(value) ? value : fallback;

const safeKey = (value: string | undefined) =>
  value && keyPattern.test(value) ? value : undefined;

export function formatReadingUsd(value: number) {
  if (value > 0 && value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

export function classifyModelError(error: unknown, timedOut = false): AiReadingFailure {
  if (error instanceof ModelAnswerError) {
    return { reason: `model_${error.reason}` };
  }
  if (error instanceof GatewayError) {
    if (error.status !== null) {
      return { reason: 'gateway_refused', httpStatus: error.status };
    }
    return { reason: timedOut || error.message.includes('in time') ? 'timeout' : 'unreachable' };
  }
  return classifyUnexpectedError(error);
}

export function classifyUnexpectedError(error: unknown): AiReadingFailure {
  if (error instanceof ApiError) {
    return {
      reason: safeCode(error.reason ?? error.code, 'api_error'),
      httpStatus: errorStatus[error.code],
    };
  }
  return {
    reason: 'unexpected',
    errorName: safeCode(error instanceof Error ? error.name : 'unknown', 'unknown'),
  };
}

export function refundFailureOf(error: unknown): AiReadingRefundFailure {
  if (error instanceof ApiError) {
    return {
      name: 'ApiError',
      reason: safeCode(error.reason ?? error.code, 'api_error'),
      status: errorStatus[error.code],
    };
  }
  return { name: safeCode(error instanceof Error ? error.name : 'unknown', 'unknown') };
}

function labelOf(kind: string) {
  return kind in aiReadingKinds
    ? aiReadingKinds[kind as AiReadingKind]
    : { title: kind, short: kind };
}

export function aiReadingFailureMessage(report: AiReadingReport): AlertMessage {
  const reason = safeCode(report.reason, 'unexpected');
  const detail =
    report.httpStatus !== undefined
      ? ` (HTTP ${report.httpStatus})`
      : report.errorName
        ? ` (${safeCode(report.errorName)})`
        : '';
  const key = safeKey(report.readingKey);
  const cost = report.costUsd ?? 0;
  return {
    severity: 'now',
    title: `${labelOf(report.kind).title} failed`,
    lines: [
      ...(report.organizationId ? [`Organization: ${report.organizationId}`] : []),
      ...(key ? [`Key: ${key}`] : []),
      ...(report.fallback && report.model
        ? [`Models: ${report.fallback.from} → ${report.model}`]
        : report.model
          ? [`Model: ${report.model}`]
          : []),
      `Reason: ${reason}${detail}`,
      ...(report.fallback ? [`Primary failure: ${safeCode(report.fallback.reason)}`] : []),
      ...(cost > 0 ? [`Cost: ${formatReadingUsd(cost)}`] : []),
    ],
  };
}

export function aiReadingFallbackMessage(
  report: AiReadingReport & { fallback: AiReadingFallback }
): AlertMessage {
  const key = safeKey(report.readingKey);
  return {
    severity: 'week',
    title: `${labelOf(report.kind).title} fell back`,
    lines: [
      ...(report.organizationId ? [`Organization: ${report.organizationId}`] : []),
      ...(key ? [`Key: ${key}`] : []),
      report.model
        ? `Models: ${report.fallback.from} → ${report.model}`
        : `Primary model: ${report.fallback.from}`,
      `Reason: ${safeCode(report.fallback.reason)}`,
      'Throttled: at most one alert per UTC day for this reason',
    ],
  };
}

export function aiReadingRefundFailureMessage(report: AiReadingRefundReport): AlertMessage {
  const key = safeKey(report.readingKey);
  const outcomeDetail = report.reason ? ` (${safeCode(report.reason)})` : '';
  const parts = [
    safeCode(report.refundFailure.name, 'Error'),
    ...(report.refundFailure.reason ? [safeCode(report.refundFailure.reason)] : []),
  ];
  const status =
    report.refundFailure.status !== undefined ? ` (HTTP ${report.refundFailure.status})` : '';
  return {
    severity: 'now',
    title: `${labelOf(report.kind).title} credit refund failed`,
    lines: [
      ...(report.organizationId ? [`Organization: ${report.organizationId}`] : []),
      ...(key ? [`Key: ${key}`] : []),
      `Reading outcome: ${report.outcome}${outcomeDetail}`,
      `Error: ${parts.join(' · ')}${status}`,
    ],
  };
}

export function aiReadingsSummaryLine(runs: readonly AiReadingDayRow[] | null): string {
  if (runs === null) return 'Other AI readings: could not be read';
  const ran = runs.length;
  const failed = runs.filter((run) => run.outcome === 'failed').length;
  const fellBack = runs.filter((run) => run.fallback_from !== null).length;
  const cost = runs.reduce((sum, run) => sum + Number(run.cost_usd ?? 0), 0);
  const counts = new Map<string, number>();
  for (const run of runs) counts.set(run.kind, (counts.get(run.kind) ?? 0) + 1);
  const breakdown =
    counts.size > 0
      ? ` (${[...counts.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([kind, count]) => `${labelOf(kind).short} ${count}`)
          .join(', ')})`
      : '';
  return `Other AI readings: ${ran} ran${breakdown} · ${failed} failed · ${fellBack} fell back · ${formatReadingUsd(cost)}`;
}

export function aiReadingStore(admin: AdminClient): AiReadingStore {
  return {
    async recordRun(report, claimFallbackAlert) {
      const key = safeKey(report.readingKey);
      const reason = report.reason ? safeCode(report.reason, 'unexpected') : undefined;
      const fallbackReason = report.fallback ? safeCode(report.fallback.reason) : undefined;
      const { data, error } = await admin
        .rpc('record_ai_reading_run', {
          p_kind: report.kind,
          p_outcome: report.outcome,
          ...(report.organizationId ? { p_organization_id: report.organizationId } : {}),
          ...(key ? { p_reading_key: key } : {}),
          ...(reason ? { p_reason: reason } : {}),
          ...(report.httpStatus !== undefined ? { p_http_status: report.httpStatus } : {}),
          ...(report.model ? { p_model: report.model } : {}),
          ...(report.fallback ? { p_fallback_from: report.fallback.from } : {}),
          ...(fallbackReason ? { p_fallback_reason: fallbackReason } : {}),
          p_cost_usd: Number((report.costUsd ?? 0).toFixed(6)),
          p_claim_fallback_alert: claimFallbackAlert,
        })
        .single();
      if (error) throw fromDatabaseError(error, 'record AI reading run');
      return {
        runId: data.run_id,
        fallbackAlertClaimed: data.fallback_alert_claimed,
      };
    },

    async releaseFallbackClaim(runId) {
      const { error } = await admin
        .from('ai_reading_runs')
        .update({ fallback_alerted_day: null })
        .eq('id', runId);
      if (error) throw fromDatabaseError(error, 'release AI reading fallback claim');
    },

    async between(from, to) {
      const found: AiReadingDayRow[] = [];
      for (let start = 0; ; start += pageRows) {
        const { data, error } = await admin
          .from('ai_reading_runs')
          .select('kind, outcome, fallback_from, cost_usd')
          .gte('created_at', from)
          .lt('created_at', to)
          .order('id')
          .range(start, start + pageRows - 1);
        if (error) throw fromDatabaseError(error, 'read the day of AI readings');
        found.push(...data);
        if (data.length < pageRows) return found;
      }
    },
  };
}

function optionalStore(env: ApiEnv['Bindings']): AiReadingStore | null {
  try {
    return aiReadingStore(adminClient(env));
  } catch {
    return null;
  }
}

export function aiReadingReporter(
  env: ApiEnv['Bindings'],
  deps?: { alerts?: AlertSender; store?: AiReadingStore | null }
) {
  const alerts = deps?.alerts ?? alertSender(env);
  const store = deps?.store === undefined ? optionalStore(env) : deps.store;

  return {
    async record(report: AiReadingReport) {
      const shouldClaimFallback =
        alerts.enabled &&
        report.outcome !== 'failed' &&
        Boolean(report.fallbackAnswered && report.fallback);
      let recorded: RecordedAiReading | null = null;
      if (store) {
        try {
          recorded = await store.recordRun(report, shouldClaimFallback);
        } catch (error) {
          console.error('AI reading telemetry was not recorded', {
            kind: report.kind,
            key: safeKey(report.readingKey),
            error: failureLabel(error),
          });
        }
      }
      if (!alerts.enabled) return;
      try {
        if (report.outcome === 'failed') {
          await alerts.send(aiReadingFailureMessage(report));
        } else if (shouldClaimFallback && recorded?.fallbackAlertClaimed && report.fallback) {
          const posted = await alerts.send(
            aiReadingFallbackMessage({ ...report, fallback: report.fallback })
          );
          // Release the day's claim when Discord drops the post so a later fallback still alerts.
          if (!posted && store) {
            await store.releaseFallbackClaim(recorded.runId).catch((error: unknown) =>
              console.error('AI reading fallback claim was not released', {
                kind: report.kind,
                key: safeKey(report.readingKey),
                error: failureLabel(error),
              })
            );
          }
        }
        if (report.refundFailure) {
          await alerts.send(
            aiReadingRefundFailureMessage({
              kind: report.kind,
              organizationId: report.organizationId,
              readingKey: report.readingKey,
              outcome: report.outcome,
              reason: report.reason,
              refundFailure: report.refundFailure,
            })
          );
        }
      } catch (error) {
        console.error('AI reading alert was not posted', {
          kind: report.kind,
          key: safeKey(report.readingKey),
          error: failureLabel(error),
        });
      }
    },

    async reportRefundFailure(report: AiReadingRefundReport) {
      if (!alerts.enabled) return;
      try {
        await alerts.send(aiReadingRefundFailureMessage(report));
      } catch (error) {
        console.error('AI reading refund alert was not posted', {
          kind: report.kind,
          key: safeKey(report.readingKey),
          error: failureLabel(error),
        });
      }
    },
  };
}

export type AiReadingReporter = ReturnType<typeof aiReadingReporter>;
