import { GatewayError, ModelAnswerError, noUsage } from '@ssm-usor/import';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { callsTo, routeUpstream, stubFetch, testEnv, testSecretKey } from '../test/upstream';
import { adminClient } from './admin-db';
import {
  type AiReadingDayRow,
  aiReadingFailureMessage,
  aiReadingFallbackMessage,
  aiReadingRefundFailureMessage,
  aiReadingReporter,
  aiReadingsSummaryLine,
  aiReadingStore,
  classifyModelError,
  classifyUnexpectedError,
  formatReadingUsd,
  refundFailureOf,
  safeCode,
} from './ai-reading-alerts';
import { type AlertMessage, alertText } from './alerts';
import { ApiError } from './errors';

const organizationId = '3b1d6d2a-1d4e-4d7b-9a40-8e3a7c1b2f10';
const sensitive = /Popescu|BRUTĂRIA|1850312350011|Lac Lucios|Xilen|payload|secret|fișă\.pdf/i;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('classifiers', () => {
  it('classifies GatewayError and ModelAnswerError by stable codes without leaking messages', () => {
    expect(
      classifyModelError(new GatewayError('401 Popescu secret payload', 401, noUsage, 0))
    ).toEqual({
      reason: 'gateway_refused',
      httpStatus: 401,
    });
    expect(
      classifyModelError(new GatewayError('The gateway did not answer in time.', null, noUsage, 0))
    ).toEqual({ reason: 'timeout' });
    expect(
      classifyModelError(new GatewayError('The gateway could not be reached.', null, noUsage, 0))
    ).toEqual({ reason: 'unreachable' });
    expect(
      classifyModelError(
        new GatewayError('The gateway could not be reached.', null, noUsage, 0),
        true
      )
    ).toEqual({ reason: 'timeout' });
    expect(
      classifyModelError(new ModelAnswerError('refused Popescu', 'refused', noUsage, 0.002))
    ).toEqual({ reason: 'model_refused' });
    expect(
      classifyModelError(new ModelAnswerError('bad json', 'outside_schema', noUsage, 0.002))
    ).toEqual({ reason: 'model_outside_schema' });
  });

  it('classifies unexpected and refund errors without forwarding messages', () => {
    expect(classifyUnexpectedError(new TypeError('Cannot read Popescu Ion payload'))).toEqual({
      reason: 'unexpected',
      errorName: 'TypeError',
    });
    expect(
      classifyUnexpectedError(
        new ApiError(
          'service_unavailable',
          'Popescu secret',
          undefined,
          'statement_id_read_unavailable'
        )
      )
    ).toEqual({ reason: 'statement_id_read_unavailable', httpStatus: 503 });
    expect(
      refundFailureOf(
        new ApiError('internal_error', 'Popescu secret', undefined, 'safety_sheet_failed')
      )
    ).toEqual({ name: 'ApiError', reason: 'safety_sheet_failed', status: 500 });
    expect(refundFailureOf(new RangeError('Popescu secret'))).toEqual({ name: 'RangeError' });
    expect(safeCode('valid_code-1.2')).toBe('valid_code-1.2');
    expect(safeCode('23505')).toBe('23505');
    expect(safeCode('Popescu Ion\n**bold**')).toBe('Error');
  });
});

describe('message builders', () => {
  it('formats failure, fallback, and refund alerts with only value-free facts', () => {
    const failure = alertText(
      aiReadingFailureMessage({
        kind: 'statement_id',
        organizationId,
        readingKey: 'id-read:11111111-1111-4111-8111-111111111111',
        outcome: 'failed',
        reason: 'gateway_refused',
        httpStatus: 403,
        model: 'gemini-3.1-flash-lite',
        costUsd: 0.0012,
      }),
      'production'
    );
    expect(failure).toBe(
      [
        '🔴 **Statement ID read failed** · production',
        `Organization: ${organizationId}`,
        'Key: id-read:11111111-1111-4111-8111-111111111111',
        'Model: gemini-3.1-flash-lite',
        'Reason: gateway_refused (HTTP 403)',
        'Cost: $0.0012',
      ].join('\n')
    );

    const bothFailed = alertText(
      aiReadingFailureMessage({
        kind: 'statement_id',
        organizationId,
        readingKey: 'id-read:22222222-2222-4222-8222-222222222222',
        outcome: 'failed',
        reason: 'gateway_refused',
        httpStatus: 503,
        model: 'gpt-6.1-terra',
        fallback: { from: 'gemini-3.1-flash-lite', reason: 'http_429' },
        costUsd: 0.02,
      }),
      'non-prod'
    );
    expect(bothFailed).toBe(
      [
        '🔴 **Statement ID read failed** · non-prod',
        `Organization: ${organizationId}`,
        'Key: id-read:22222222-2222-4222-8222-222222222222',
        'Models: gemini-3.1-flash-lite → gpt-6.1-terra',
        'Reason: gateway_refused (HTTP 503)',
        'Primary failure: http_429',
        'Cost: $0.02',
      ].join('\n')
    );

    const fallback = alertText(
      aiReadingFallbackMessage({
        kind: 'statement_id',
        organizationId,
        readingKey: 'id-read:33333333-3333-4333-8333-333333333333',
        outcome: 'succeeded',
        model: 'gpt-6.1-terra',
        fallback: { from: 'gemini-3.1-flash-lite', reason: 'http_429' },
        fallbackAnswered: true,
      }),
      'production'
    );
    expect(fallback).toBe(
      [
        '🟡 **Statement ID read fell back** · production',
        `Organization: ${organizationId}`,
        'Key: id-read:33333333-3333-4333-8333-333333333333',
        'Models: gemini-3.1-flash-lite → gpt-6.1-terra',
        'Reason: http_429',
        'Throttled: at most one alert per UTC day for this reason',
      ].join('\n')
    );

    const refund = alertText(
      aiReadingRefundFailureMessage({
        kind: 'safety_sheet',
        organizationId,
        readingKey: 'sheet:44444444-4444-4444-8444-444444444444',
        outcome: 'failed',
        reason: 'gateway_refused',
        refundFailure: { name: 'ApiError', reason: 'internal_error', status: 500 },
      }),
      'production'
    );
    expect(refund).toBe(
      [
        '🔴 **Safety data sheet reading credit refund failed** · production',
        `Organization: ${organizationId}`,
        'Key: sheet:44444444-4444-4444-8444-444444444444',
        'Reading outcome: failed (gateway_refused)',
        'Error: ApiError · internal_error (HTTP 500)',
      ].join('\n')
    );

    for (const text of [failure, bothFailed, fallback, refund]) {
      expect(text).not.toMatch(sensitive);
    }
  });

  it('drops unsafe keys and sanitizes unsafe error names before formatting', () => {
    const text = alertText(
      aiReadingFailureMessage({
        kind: 'safety_sheet',
        readingKey: 'Popescu Ion fișă.pdf',
        outcome: 'failed',
        reason: 'Popescu secret',
        errorName: 'Lac Lucios payload',
      }),
      'production'
    );
    expect(text).not.toMatch(sensitive);
    expect(text).not.toContain('Key:');
    expect(text).toContain('Reason: unexpected (Error)');
  });
});

describe('aiReadingsSummaryLine', () => {
  it('shows a line on a quiet day, an active day, and when unreadable', () => {
    expect(aiReadingsSummaryLine([])).toBe(
      'Other AI readings: 0 ran · 0 failed · 0 fell back · $0.00'
    );
    expect(aiReadingsSummaryLine(null)).toBe('Other AI readings: could not be read');
    const runs: AiReadingDayRow[] = [
      { kind: 'statement_id', outcome: 'succeeded', fallback_from: null, cost_usd: 0.0008 },
      {
        kind: 'statement_id',
        outcome: 'succeeded',
        fallback_from: 'gemini-3.1-flash-lite',
        cost_usd: 0.0042,
      },
      { kind: 'safety_sheet', outcome: 'failed', fallback_from: null, cost_usd: 0.025 },
      { kind: 'safety_sheet', outcome: 'refused', fallback_from: null, cost_usd: 0.01 },
    ];
    expect(aiReadingsSummaryLine(runs)).toBe(
      'Other AI readings: 4 ran (safety sheet 2, ID read 2) · 1 failed · 1 fell back · $0.04'
    );
    expect(formatReadingUsd(0)).toBe('$0.00');
    expect(formatReadingUsd(0.0012)).toBe('$0.0012');
    expect(formatReadingUsd(0.04)).toBe('$0.04');
  });
});

describe('aiReadingReporter', () => {
  function setup(options: { enabled?: boolean; claimed?: boolean; sendResult?: boolean } = {}) {
    const sent: AlertMessage[] = [];
    const recordRun = vi.fn(async () => ({
      runId: 'run-1',
      fallbackAlertClaimed: options.claimed ?? false,
    }));
    const releaseFallbackClaim = vi.fn(async () => undefined);
    const reporter = aiReadingReporter(testEnv(), {
      alerts: {
        enabled: options.enabled ?? true,
        send: vi.fn(async (message: AlertMessage) => {
          sent.push(message);
          return options.sendResult ?? true;
        }),
      },
      store: {
        recordRun,
        releaseFallbackClaim,
        between: vi.fn(async () => []),
      },
    });
    return { reporter, sent, recordRun, releaseFallbackClaim };
  }

  it('sends a now alert on failure and a separate now alert if refund also failed', async () => {
    const { reporter, sent, recordRun } = setup();
    await reporter.record({
      kind: 'statement_id',
      organizationId,
      readingKey: 'id-read:11111111-1111-4111-8111-111111111111',
      outcome: 'failed',
      reason: 'gateway_refused',
      httpStatus: 401,
      model: 'gemini-3.1-flash-lite',
      refundFailure: { name: 'PostgrestError', reason: 'XX000', status: 500 },
    });
    expect(recordRun).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'failed' }), false);
    expect(sent.map((m) => [m.severity, m.title])).toEqual([
      ['now', 'Statement ID read failed'],
      ['now', 'Statement ID read credit refund failed'],
    ]);
  });

  it('still sends a now alert even when telemetry recording fails', async () => {
    const { reporter, sent, recordRun } = setup();
    recordRun.mockRejectedValueOnce(new Error('db down'));
    await expect(
      reporter.record({
        kind: 'safety_sheet',
        organizationId,
        outcome: 'failed',
        reason: 'gateway_refused',
        httpStatus: 403,
        model: 'gpt-6.1-terra',
      })
    ).resolves.toBeUndefined();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ severity: 'now', title: 'Safety data sheet reading failed' });
  });

  it('sends a week alert on fallback only when the day slot is claimed, and releases on failed post', async () => {
    const claimed = setup({ claimed: true });
    await claimed.reporter.record({
      kind: 'statement_id',
      organizationId,
      readingKey: 'id-read:11111111-1111-4111-8111-111111111111',
      outcome: 'succeeded',
      model: 'gpt-6.1-terra',
      fallback: { from: 'gemini-3.1-flash-lite', reason: 'http_429' },
      fallbackAnswered: true,
    });
    expect(claimed.recordRun).toHaveBeenCalledWith(expect.anything(), true);
    expect(claimed.sent).toHaveLength(1);
    expect(claimed.sent[0]).toMatchObject({
      severity: 'week',
      title: 'Statement ID read fell back',
    });
    expect(claimed.releaseFallbackClaim).not.toHaveBeenCalled();

    const duplicate = setup({ claimed: false });
    await duplicate.reporter.record({
      kind: 'statement_id',
      organizationId,
      outcome: 'succeeded',
      model: 'gpt-6.1-terra',
      fallback: { from: 'gemini-3.1-flash-lite', reason: 'http_429' },
      fallbackAnswered: true,
    });
    expect(duplicate.sent).toEqual([]);

    const dropped = setup({ claimed: true, sendResult: false });
    await dropped.reporter.record({
      kind: 'statement_id',
      organizationId,
      outcome: 'succeeded',
      model: 'gpt-6.1-terra',
      fallback: { from: 'gemini-3.1-flash-lite', reason: 'http_429' },
      fallbackAnswered: true,
    });
    expect(dropped.releaseFallbackClaim).toHaveBeenCalledWith('run-1');
  });

  it('does not alert on a normal success or member refusal without refund failure', async () => {
    const { reporter, sent } = setup();
    await reporter.record({
      kind: 'safety_sheet',
      organizationId,
      outcome: 'succeeded',
      model: 'gpt-6.1-terra',
      costUsd: 0.02,
    });
    await reporter.record({
      kind: 'safety_sheet',
      organizationId,
      outcome: 'refused',
      reason: 'safety_sheet_not_a_sheet',
      model: 'gpt-6.1-terra',
      costUsd: 0.01,
    });
    expect(sent).toEqual([]);
  });

  it('reports refund failures on pre-model refusals without recording a run', async () => {
    const { reporter, sent, recordRun } = setup();
    await reporter.reportRefundFailure({
      kind: 'safety_sheet',
      organizationId,
      readingKey: 'sheet:11111111-1111-4111-8111-111111111111',
      outcome: 'refused',
      reason: 'safety_sheet_scanned',
      refundFailure: { name: 'ApiError', reason: 'internal_error', status: 500 },
    });
    expect(recordRun).not.toHaveBeenCalled();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      severity: 'now',
      title: 'Safety data sheet reading credit refund failed',
    });
  });
});

describe('aiReadingStore', () => {
  stubFetch();

  it('records runs via RPC, releases claims, and paginates daily reads', async () => {
    let pageCalls = 0;
    routeUpstream({
      'POST /rest/v1/rpc/record_ai_reading_run': () => ({
        run_id: 'run-42',
        fallback_alert_claimed: true,
      }),
      'PATCH /rest/v1/ai_reading_runs': () => [],
      'GET /rest/v1/ai_reading_runs': () => {
        pageCalls += 1;
        if (pageCalls === 1) {
          return Array.from({ length: 1000 }, () => ({
            kind: 'statement_id',
            outcome: 'succeeded',
            fallback_from: null,
            cost_usd: 0.001,
          }));
        }
        return [
          {
            kind: 'safety_sheet',
            outcome: 'failed',
            fallback_from: null,
            cost_usd: 0.02,
          },
        ];
      },
    });
    const store = aiReadingStore(adminClient(testEnv({ SUPABASE_SECRET_KEY: testSecretKey })));
    const recorded = await store.recordRun(
      {
        kind: 'statement_id',
        organizationId,
        readingKey: 'id-read:11111111-1111-4111-8111-111111111111',
        outcome: 'succeeded',
        model: 'gpt-6.1-terra',
        fallback: { from: 'gemini-3.1-flash-lite', reason: 'http_429' },
        fallbackAnswered: true,
        costUsd: 0.0045678,
      },
      true
    );
    expect(recorded).toEqual({ runId: 'run-42', fallbackAlertClaimed: true });
    expect(callsTo('/rest/v1/rpc/record_ai_reading_run')[0]?.body).toEqual({
      p_kind: 'statement_id',
      p_outcome: 'succeeded',
      p_organization_id: organizationId,
      p_reading_key: 'id-read:11111111-1111-4111-8111-111111111111',
      p_model: 'gpt-6.1-terra',
      p_fallback_from: 'gemini-3.1-flash-lite',
      p_fallback_reason: 'http_429',
      p_cost_usd: 0.004568,
      p_claim_fallback_alert: true,
    });

    await store.releaseFallbackClaim('run-42');
    expect(callsTo('/rest/v1/ai_reading_runs', 'PATCH')).toHaveLength(1);

    const rows = await store.between('2026-12-10T00:00:00.000Z', '2026-12-11T00:00:00.000Z');
    expect(rows).toHaveLength(1001);
    expect(callsTo('/rest/v1/ai_reading_runs', 'GET')).toHaveLength(2);
  });
});
