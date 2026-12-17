import { DurableObject } from 'cloudflare:workers';
import { z } from 'zod';

import { backupWebhook } from './alerts';
import { parseExportReceipt } from './export-health';
import {
  assessBackupHealth,
  assessLoss,
  clockSkew,
  healthReasons,
  InvalidBackupObservation,
  parseBackupHealth,
  readBackupHealth,
} from './health';
import { coverageReportSchema } from './reports';
import type { SupabaseEnv } from './supabase';
import { micros, utc } from './time';

const minute = 60_000_000n;
const hour = 60n * minute;
const daily = 26n * hour;
const weekly = 8n * 24n * hour;

const lossIssues = ['counters_rewound', 'mass_deletion'] as const;

const issue = z.enum([
  ...healthReasons,
  'evidence_unavailable',
  'exports_missing',
  'exports_unavailable',
  'coverage_unavailable',
  'coverage_disabled',
  'coverage_failed',
  'coverage_incomplete',
  'cutoff_unverified',
  'synthetic_unverified',
  'restore_unverified',
]);
type Issue = z.infer<typeof issue>;
const deliveryReceipt = z.strictObject({
  sentAt: utc,
  issues: z.array(issue).max(issue.options.length),
});

const synthetic = z.strictObject({ status: z.literal('verified'), startedAt: utc, checkedAt: utc });
const restore = z.strictObject({
  status: z.literal('verified'),
  checkedAt: utc,
  checked: z.int().positive().max(10),
  failures: z.literal(0),
});

function fresh(at: string | undefined, now: bigint, limit: bigint, lead = 0n) {
  if (!at) return false;
  const age = now - micros(at);
  return age >= -lead && age <= limit;
}

interface Bindings extends SupabaseEnv {
  MONITOR: DurableObjectNamespace<BackupMonitor>;
  MONITOR_TOKEN: string;
  EVIDENCE_URL: string;
  EVIDENCE_TOKEN: string;
  DISCORD_BACKUP_WEBHOOK: string;
  HEARTBEAT_URL: string;
}

const state = z.strictObject({
  baseline: z.unknown().transform(parseBackupHealth).refine(Boolean).nullable(),
  loss: z.array(z.enum(lossIssues)).max(lossIssues.length),
  receipt: z.union([deliveryReceipt, z.literal('cleared')]).nullable(),
  checkedAt: utc.nullable(),
});

function https(url: string) {
  const target = new URL(url);
  if (target.protocol !== 'https:' || target.username || target.password) throw new Error();
  return url;
}

async function evidence(env: Bindings) {
  try {
    if (!env.EVIDENCE_TOKEN.trim()) return null;
    const response = await fetch(https(env.EVIDENCE_URL), {
      headers: { Authorization: `Bearer ${env.EVIDENCE_TOKEN}` },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status !== 200 || response.redirected || !response.body) {
      await response.body?.cancel();
      return null;
    }
    const bytes = new Uint8Array(16_384);
    let used = 0;
    for await (const chunk of response.body) {
      if (used + chunk.length > bytes.length) return null;
      bytes.set(chunk, used);
      used += chunk.length;
    }
    const body = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, used));
    return z.record(z.string(), z.unknown()).parse(JSON.parse(body));
  } catch {
    return null;
  }
}

async function heartbeat(url: string) {
  const response = await fetch(https(url), {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
  });
  await response.body?.cancel();
  if (!response.ok || response.redirected) throw new Error();
}

function goal(met: boolean | null, cohort?: { due: number; onTime: number }) {
  if (!cohort) return 'unknown';
  if (met === null) return 'none due';
  return `${cohort.onTime}/${cohort.due} on time (${met ? 'met' : 'missed'})`;
}

function assessReceipts(receipts: Record<string, unknown> | null, now: bigint) {
  const issues: Issue[] = [];
  const exports = parseExportReceipt(receipts?.exports, now);
  const report = coverageReportSchema.safeParse(receipts?.reconciliation).data;
  const cutoff = utc.safeParse(receipts?.verifiedCutoff).data;
  const probe = synthetic.safeParse(receipts?.syntheticCopy).data;
  const restored = restore.safeParse(receipts?.restoreSample).data;
  if (!receipts) issues.push('evidence_unavailable');
  else {
    if (!exports) issues.push('exports_unavailable');
    else if (exports.status === 'missing') issues.push('exports_missing');
    if (!report) issues.push('coverage_unavailable');
    else if (report.status !== 'verified') issues.push(`coverage_${report.status}`);
    if (
      !fresh(cutoff, now, daily) ||
      (report?.status === 'verified' && report.verifiedCutoff !== cutoff)
    )
      issues.push('cutoff_unverified');
    if (
      !probe ||
      !fresh(probe.startedAt, now, daily) ||
      micros(probe.checkedAt) < micros(probe.startedAt) ||
      micros(probe.checkedAt) > now
    )
      issues.push('synthetic_unverified');
    if (!fresh(restored?.checkedAt, now, weekly)) issues.push('restore_unverified');
  }
  return { issues, exports, report, cutoff };
}

export class BackupMonitor extends DurableObject<Bindings> {
  #running?: Promise<void>;

  #load() {
    const saved = this.ctx.storage.kv.get('state');
    if (saved === undefined) return { baseline: null, loss: [], receipt: null, checkedAt: null };
    const parsed = state.safeParse(saved);
    if (!parsed.success) throw new Error('Invalid monitor state');
    return parsed.data;
  }

  approveBaseline(observation: unknown, expectedLoss: string[]) {
    const previous = this.#load();
    const baseline = parseBackupHealth(observation);
    const previousAt = previous.baseline?.observedAt;
    if (
      this.#running ||
      !baseline ||
      !fresh(baseline.observedAt, BigInt(Date.now()) * 1000n, 5n * minute, clockSkew) ||
      !Array.isArray(expectedLoss) ||
      previous.loss.length !== expectedLoss.length ||
      previous.loss.some((code, index) => expectedLoss[index] !== code) ||
      (previousAt &&
        !previous.loss.length &&
        assessLoss(baseline, previous.baseline).reason !== 'stale_baseline') ||
      (previous.checkedAt && micros(baseline.observedAt) <= micros(previous.checkedAt)) ||
      (previousAt && micros(baseline.observedAt) <= micros(previousAt))
    )
      throw new Error('Backup baseline refused');
    this.ctx.storage.kv.put('state', {
      ...previous,
      baseline,
      loss: [],
      receipt: previous.loss.length ? 'cleared' : previous.receipt,
    });
  }

  poll() {
    this.#running ??= this.#run()
      .catch(() => {
        throw new Error('Backup monitor poll failed');
      })
      .finally(() => {
        this.#running = undefined;
      });
    return this.#running;
  }

  async #run() {
    const previous = this.#load();
    const started = Date.now();
    https(this.env.SUPABASE_URL);
    const observation = await readBackupHealth(this.env).catch((error: unknown) =>
      error instanceof InvalidBackupObservation ? error : null
    );
    const sample = observation instanceof InvalidBackupObservation ? null : observation;
    const loss = sample && assessLoss(sample, previous.baseline).reason;
    const held = lossIssues.filter((code) => previous.loss.includes(code) || code === loss);
    if (held.length > previous.loss.length) {
      this.ctx.storage.kv.put('state', { ...previous, loss: held });
      await this.ctx.storage.sync();
    }

    const receipts = await evidence(this.env);
    const checkedAt = new Date().toISOString();
    const now = micros(checkedAt);
    if (Date.parse(checkedAt) < started || (previous.checkedAt && now < micros(previous.checkedAt)))
      throw new Error('Invalid monitor clock');
    const health = assessBackupHealth(observation, previous.baseline, checkedAt);
    const issues: Issue[] = [...held];
    for (const reason of health.reasons) {
      if (!issues.includes(reason) && !(held.length && reason === 'stale_baseline'))
        issues.push(reason);
    }
    const checks = assessReceipts(receipts, now);
    issues.push(...checks.issues);
    const baseline = !held.length && health.abnormalLoss === false ? sample : previous.baseline;
    const next = { baseline, loss: held, checkedAt, receipt: previous.receipt };
    this.ctx.storage.kv.put('state', next);
    const { receipt } = previous;
    const changed = receipt === 'cleared' || (receipt?.issues ?? []).join() !== issues.join();
    const summary =
      receipt !== 'cleared' && receipt?.sentAt.slice(0, 10) !== checkedAt.slice(0, 10);
    if (changed || summary) {
      const current =
        issues.includes('stale_observation') || issues.includes('future_observation')
          ? null
          : sample;
      const { exports, report, cutoff } = checks;
      const counts = report && 'errors' in report ? report : null;

      const title = issues.length ? 'Backup alarm' : 'Backup recovered';
      const content = [
        `**${changed ? title : 'Daily backup summary'}** · ${checkedAt}`,
        ...issues,
        ...(held.length ? ['Investigate ledger loss before approving a new baseline.'] : []),
        `Pending copies: ${current?.pendingCopies ?? 'unknown'}`,
        `Oldest pending copy: ${current ? (current.oldestPendingAt ?? 'none') : 'unknown'}`,
        `99% in 5 minutes: ${goal(health.priorityGoalMet, current?.priority)}`,
        `99% in 15 minutes: ${goal(health.otherGoalMet, current?.other)}`,
        `Last export uploaded: ${exports?.latestUploadedAt ?? 'unknown'}`,
        `Missing exports (7 nights): ${exports?.missingRuns ?? 'unknown'}`,
        `Snapshot: ${report?.snapshotId ?? 'unknown'}`,
        `Verified versions: ${counts?.verifiedVersions ?? 'unknown'}`,
        `Coverage errors: ${counts?.errors ?? 'unknown'}`,
        `Last verified cutoff: ${cutoff && micros(cutoff) <= now ? cutoff : 'unknown'}`,
      ].join('\n');
      if (
        !(await backupWebhook(https(this.env.DISCORD_BACKUP_WEBHOOK), 'A backup report').send({
          content,
        }))
      )
        throw new Error('Backup notification failed');
      this.ctx.storage.kv.put('state', { ...next, receipt: { sentAt: checkedAt, issues } });
    }
    await this.ctx.storage.sync();
    await heartbeat(this.env.HEARTBEAT_URL);
  }
}

export default {
  async scheduled(_event, env) {
    await env.MONITOR.getByName('backups').poll();
  },
} satisfies ExportedHandler<Bindings>;
