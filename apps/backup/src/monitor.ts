import { DurableObject } from 'cloudflare:workers';
import { z } from 'zod';

import { backupWebhook } from './alerts';
import { parseExportReceipt, type readExportHealth } from './export-health';
import {
  assessBackupHealth,
  clockSkew,
  healthReasons,
  InvalidBackupObservation,
  parseBackupHealth,
  readBackupHealth,
} from './health';
import type { reconcileSnapshot } from './reconcile';
import { coverageReportSchema } from './reports';
import type { verifyRestoreSample } from './restore-sample';
import { type SupabaseEnv, tokenExpiry } from './supabase';
import type { SyntheticCopyReceipt } from './synthetic-copy';
import { micros, precedes, utc } from './time';

const hour = 3_600_000_000n;
const daily = 26n * hour;
const weekly = 8n * 24n * hour;
const keptRuns = 14;

const incidentCodes = [
  'missing_baseline',
  'stale_baseline',
  'counters_rewound',
  'mass_deletion',
] as const;

const issue = z.enum([
  ...healthReasons,
  'credentials_expiring',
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

const synthetic = z.strictObject({ status: z.literal('verified'), startedAt: utc, checkedAt: utc });
const restore = z.strictObject({
  status: z.literal('verified'),
  checkedAt: utc,
  checked: z.int().positive().max(10),
  failures: z.literal(0),
});

const savedObservation = z.unknown().transform(parseBackupHealth).refine(Boolean).nullable();
const state = z.strictObject({
  baseline: savedObservation,
  incident: z
    .strictObject({
      id: z.uuid(),
      after: utc.nullable(),
      codes: z.array(z.enum(incidentCodes)).min(1).max(incidentCodes.length),
      before: savedObservation,
    })
    .nullable(),
  delivered: z
    .strictObject({
      at: utc,
      issues: z.array(issue).max(issue.options.length),
      incidentId: z.uuid().nullable(),
    })
    .nullable(),
});
const reconciliations = z.strictObject({
  cutoff: utc.nullable(),
  runs: z.array(z.strictObject({ at: utc, report: coverageReportSchema.nullable() })).max(keptRuns),
});

interface CheckResults {
  reconciliation?: Awaited<ReturnType<typeof reconcileSnapshot>>;
  syntheticCopy?: SyntheticCopyReceipt;
  restoreSample?: Awaited<ReturnType<typeof verifyRestoreSample>>;
  exports?: Awaited<ReturnType<typeof readExportHealth>>;
}

interface Bindings extends SupabaseEnv {
  MONITOR: DurableObjectNamespace<BackupMonitor>;
  MONITOR_TOKEN: string;
  DISCORD_BACKUP_WEBHOOK: string;
  HEARTBEAT_URL: string;
  APPROVED_INCIDENT?: string;
}

function fresh(at: string, now: bigint, limit: bigint) {
  const age = now - micros(at);
  return age >= -clockSkew && age <= limit;
}

function parseSynthetic(value: unknown, now: bigint) {
  const receipt = synthetic.safeParse(value).data;
  return receipt &&
    fresh(receipt.startedAt, now, daily) &&
    fresh(receipt.checkedAt, now, daily) &&
    !precedes(receipt.checkedAt, receipt.startedAt)
    ? receipt
    : null;
}

function parseRestore(value: unknown, now: bigint) {
  const receipt = restore.safeParse(value).data;
  return receipt && fresh(receipt.checkedAt, now, weekly) ? receipt : null;
}

const checkTimes = z.object({ startedAt: utc.optional(), checkedAt: utc });
const storedCheck = z.strictObject({
  at: utc,
  checkedAt: utc,
  receipt: z.looseObject({ status: z.enum(['healthy', 'missing', 'verified']) }).nullable(),
});

function readRun(value: unknown, receivedAt: string) {
  const report = coverageReportSchema.safeParse(value).data;
  if (report) {
    const at =
      report.verifiedCutoff ??
      ('capturedAt' in report ? report.capturedAt : null) ??
      report.startedAt;
    const latest = micros(receivedAt) + clockSkew;
    if (micros(at) <= latest && micros(report.startedAt) <= latest) return { at, report };
  }
  return { at: receivedAt, report: null };
}

function https(url: string) {
  const target = new URL(url);
  if (target.protocol !== 'https:' || target.username || target.password) throw new Error();
  return url;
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

function ledger(counts?: { versionCount: number; deletionCount: number } | null) {
  return counts ? `${counts.versionCount} versions, ${counts.deletionCount} deletions` : 'unknown';
}

export class BackupMonitor extends DurableObject<Bindings> {
  #running?: Promise<void>;

  #reconciliations() {
    const saved = this.ctx.storage.kv.get('reconciliations');
    return reconciliations.parse(saved ?? { cutoff: null, runs: [] });
  }

  #check(key: string) {
    return storedCheck.optional().parse(this.ctx.storage.kv.get(key));
  }

  record(results: CheckResults) {
    const { kv } = this.ctx.storage;
    const receivedAt = new Date().toISOString();
    const now = micros(receivedAt);
    const save = (key: 'syntheticCopy' | 'restoreSample' | 'exports', receipt: unknown) => {
      const times = checkTimes.safeParse(results[key]).data;
      const valid =
        times &&
        micros(times.checkedAt) <= now + clockSkew &&
        (!times.startedAt || !precedes(times.checkedAt, times.startedAt));
      const prior = this.#check(key);
      const checkedAt = valid
        ? times.checkedAt
        : prior && precedes(receivedAt, prior.checkedAt)
          ? prior.checkedAt
          : receivedAt;
      const at = valid ? (times.startedAt ?? checkedAt) : checkedAt;
      if (prior) {
        const order = micros(at) - micros(prior.at) || micros(checkedAt) - micros(prior.checkedAt);
        if (order < 0n || (order === 0n && (!prior.receipt || prior.receipt.status === 'missing')))
          return;
      }
      kv.put(key, { at, checkedAt, receipt });
    };
    if (results.syntheticCopy !== undefined)
      save('syntheticCopy', parseSynthetic(results.syntheticCopy, now));
    if (results.restoreSample !== undefined)
      save('restoreSample', parseRestore(results.restoreSample, now));
    if (results.exports !== undefined) save('exports', parseExportReceipt(results.exports, now));
    if (results.reconciliation === undefined) return;

    const { cutoff, runs } = this.#reconciliations();
    const run = readRun(results.reconciliation, receivedAt);
    const { report } = run;
    if (!report && runs[0] && precedes(run.at, runs[0].at)) run.at = runs[0].at;
    const id = report?.snapshotId;
    const prior = id && runs.find((r) => r.report?.snapshotId === id)?.report;
    if (prior && report) {
      const order = micros(report.startedAt) - micros(prior.startedAt);
      if (
        order < 0n ||
        (order === 0n && prior.status !== 'verified' && report.status === 'verified')
      )
        return;
    }
    const verified = report?.verifiedCutoff;
    // Retrying an older snapshot cannot resolve a gap in a newer capture.
    const history = runs.filter((r) => !id || r.report?.snapshotId !== id);
    history.unshift(run);
    history.sort(
      (a, b) =>
        Number(micros(b.at) - micros(a.at)) ||
        Number(a.report?.status === 'verified') - Number(b.report?.status === 'verified')
    );
    kv.put('reconciliations', {
      cutoff: verified && (!cutoff || precedes(cutoff, verified)) ? verified : cutoff,
      runs: history.slice(0, keptRuns),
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

  #assessChecks(now: bigint) {
    const issues: Issue[] = [];
    const { cutoff, runs } = this.#reconciliations();
    const report = runs[0]?.report;
    const exports = parseExportReceipt(this.#check('exports')?.receipt, now);
    if (!exports) issues.push('exports_unavailable');
    else if (exports.status === 'missing') issues.push('exports_missing');
    if (!report) issues.push('coverage_unavailable');
    else if (report.status !== 'verified') issues.push(`coverage_${report.status}`);
    if (
      !cutoff ||
      !fresh(cutoff, now, daily) ||
      (report?.status === 'verified' && report.verifiedCutoff !== cutoff)
    )
      issues.push('cutoff_unverified');
    if (!parseSynthetic(this.#check('syntheticCopy')?.receipt, now))
      issues.push('synthetic_unverified');
    if (!parseRestore(this.#check('restoreSample')?.receipt, now))
      issues.push('restore_unverified');
    return { issues, exports, report, cutoff, runs };
  }

  async #run() {
    const { kv } = this.ctx.storage;
    const previous = state.parse(
      kv.get('state') ?? { baseline: null, incident: null, delivered: null }
    );
    const started = Date.now();
    https(this.env.SUPABASE_URL);
    const observation = await readBackupHealth(this.env).catch((error: unknown) =>
      error instanceof InvalidBackupObservation ? error : null
    );
    const checkedAt = new Date().toJSON();
    const validClock =
      checkedAt &&
      Date.parse(checkedAt) >= started &&
      (!previous.delivered || !precedes(checkedAt, previous.delivered.at));
    const health = assessBackupHealth(observation, previous.baseline, validClock ? checkedAt : '');
    const sample = observation instanceof InvalidBackupObservation ? null : observation;
    const current =
      !validClock ||
      health.reasons.includes('stale_observation') ||
      health.reasons.includes('future_observation')
        ? null
        : sample;

    let { baseline, incident } = previous;
    const cause = incidentCodes.find((code) => health.reasons.includes(code));
    const continuedDeletion =
      incident?.codes.includes('mass_deletion') &&
      baseline &&
      sample &&
      precedes(baseline.observedAt, sample.observedAt) &&
      sample.deletionCount > baseline.deletionCount;
    if (sample && (cause || continuedDeletion)) {
      // A new ID voids any approval given before this loss was seen.
      incident = {
        id: crypto.randomUUID(),
        after: current?.observedAt ?? (validClock ? checkedAt : null),
        codes: incidentCodes.filter(
          (code) => code === cause || previous.incident?.codes.includes(code)
        ),
        before: previous.incident ? previous.incident.before : baseline,
      };
    } else if (
      incident &&
      current &&
      health.abnormalLoss === false &&
      (!incident.after || precedes(incident.after, current.observedAt)) &&
      this.env.APPROVED_INCIDENT?.trim() === incident.id
    )
      incident = null;
    if (current && !health.reasons.includes('unordered_samples')) baseline = current;
    // The output gate holds the post until this is durable. A failed post cannot lose the incident.
    kv.put('state', { ...previous, baseline, incident });

    if (!validClock) throw new Error('Invalid monitor clock');
    const checks = this.#assessChecks(micros(checkedAt));
    const issues: Issue[] = [
      ...new Set([...(incident?.codes ?? []), ...health.reasons, ...checks.issues]),
    ];
    let rotation;
    try {
      const expiry = tokenExpiry(this.env.MONITOR_TOKEN, 'file_backup_monitor');
      if (expiry - Date.parse(checkedAt) <= 30 * 86_400_000)
        rotation = `Rotate backup credentials before ${new Date(expiry).toISOString()}`;
    } catch {
      rotation = 'Check monitor credentials immediately';
    }
    if (rotation) issues.push('credentials_expiring');
    const { delivered } = previous;
    const incidentId = incident?.id ?? null;
    const changed =
      (delivered?.incidentId ?? null) !== incidentId ||
      (delivered?.issues ?? []).join() !== issues.join();
    if (changed || delivered?.at.slice(0, 10) !== checkedAt.slice(0, 10)) {
      const { exports, report, cutoff, runs } = checks;
      const counts = report && 'errors' in report ? report : null;
      const title = issues.length ? 'Backup alarm' : 'Backup recovered';
      const successes = runs.filter((run) => run.report?.status === 'verified').length;
      const content = [
        `**${changed ? title : 'Daily backup summary'}** · ${checkedAt}`,
        ...issues,
        ...(rotation ? [rotation] : []),
        ...(incident
          ? [
              `Ledger before the incident: ${ledger(incident.before)}`,
              `Investigate, then set APPROVED_INCIDENT to \`${incident.id}\`.`,
            ]
          : []),
        `Ledger now: ${ledger(current)}`,
        `Pending copies: ${current?.pendingCopies ?? 'unknown'}`,
        `Oldest pending copy: ${current ? (current.oldestPendingAt ?? 'none') : 'unknown'}`,
        `99% in 5 minutes: ${goal(health.priorityGoalMet, current?.priority)}`,
        `99% in 15 minutes: ${goal(health.otherGoalMet, current?.other)}`,
        `Last export uploaded: ${exports?.latestUploadedAt ?? 'unknown'}`,
        `Missing exports (7 nights): ${exports?.missingRuns ?? 'unknown'}`,
        `Snapshot: ${report?.snapshotId ?? 'unknown'}`,
        `Verified versions: ${counts?.verifiedVersions ?? 'unknown'}`,
        `Coverage errors: ${counts?.errors ?? 'unknown'}`,
        `Last verified cutoff: ${cutoff ?? 'unknown'}`,
        runs.length
          ? `Reconciliations: ${successes}/${runs.length} verified`
          : 'Reconciliations: none',
      ].join('\n');
      if (
        !(await backupWebhook(https(this.env.DISCORD_BACKUP_WEBHOOK), 'A backup report').send({
          content,
        }))
      )
        throw new Error('Backup notification failed');
      kv.put('state', { baseline, incident, delivered: { at: checkedAt, issues, incidentId } });
    }
    await heartbeat(this.env.HEARTBEAT_URL);
  }
}

export default {
  async scheduled(_event, env) {
    await env.MONITOR.getByName('backups').poll();
  },
} satisfies ExportedHandler<Bindings>;
