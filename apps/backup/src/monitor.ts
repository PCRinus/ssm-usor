import { discordWebhook } from '@ssm-usor/discord';
import { z } from 'zod';

import { readExportHealth } from './export-health';
import {
  assessBackupHealth,
  healthReasons,
  InvalidBackupObservation,
  micros,
  readBackupHealth,
} from './health';
import { utc } from './supabase';

const minute = 60_000_000n;
const hour = 60n * minute;
const daily = 26n * hour;
const weekly = 8n * 24n * hour;

export const lossIssues = ['counters_rewound', 'mass_deletion'] as const;

const issue = z.enum([
  ...healthReasons,
  'heartbeat_missing',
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
export const deliveryReceipt = z.strictObject({
  sentAt: utc,
  issues: z.array(issue).max(issue.options.length),
});

const count = z.int().nonnegative();
const snapshotId = z.uuid().lowercase();
const coverage = z.union([
  z.strictObject({
    status: z.enum(['failed', 'disabled']),
    snapshotId: snapshotId.nullable(),
    verifiedCutoff: z.null(),
  }),
  z
    .strictObject({
      status: z.enum(['verified', 'incomplete']),
      snapshotId,
      verifiedCutoff: utc.nullable(),
      itemCount: count,
      verifiedVersions: count,
      errors: count,
      gapPositions: z.array(z.int().positive()).max(10),
    })
    .refine(
      (r) =>
        r.verifiedVersions <= r.itemCount &&
        r.gapPositions.every((p) => p <= r.itemCount) &&
        r.gapPositions.length <= r.errors &&
        (r.status === 'verified'
          ? r.verifiedCutoff !== null &&
            r.errors === 0 &&
            (r.itemCount === 0 || r.verifiedVersions > 0)
          : r.verifiedCutoff === null && r.errors > 0)
    ),
]);
const synthetic = z.strictObject({ status: z.literal('verified'), startedAt: utc, checkedAt: utc });
const restore = z.strictObject({
  status: z.literal('verified'),
  checkedAt: utc,
  checked: z.int().positive(),
  failures: z.literal(0),
});

type Read = () => Promise<unknown>;

export interface BackupMonitor {
  ledger: Parameters<typeof readBackupHealth>[0];
  archives: Parameters<typeof readExportHealth>[0];
  readBaseline: Read;
  readHeartbeat: Read;
  readReconciliation: Read;
  readVerifiedCutoff: Read;
  readSyntheticCopy: Read;
  readRestoreSample: Read;
  readLastDelivery: Read;
  now(): string;
  webhook?: string;
}

async function read<T>(source: () => T | Promise<T>) {
  try {
    return await source();
  } catch {
    return null;
  }
}

function fresh(at: string | undefined, now: bigint, limit: bigint) {
  if (!at) return false;
  const age = now - micros(at);
  return age >= 0n && age <= limit;
}

export function hasRecentHeartbeat(heartbeat: unknown, now: bigint) {
  return fresh(utc.safeParse(heartbeat).data, now, 15n * minute);
}

function notificationTitle(issues: Issue[], sent: unknown, checkedAt: string) {
  const receipt = deliveryReceipt.safeParse(sent).data;
  const now = micros(checkedAt);
  const previous = receipt && micros(receipt.sentAt) <= now ? receipt : null;
  if (issues.length) {
    if (
      previous &&
      previous.issues.join() === issues.join() &&
      now - micros(previous.sentAt) < hour
    )
      return null;
    return 'Backup alarm';
  }
  if (previous?.issues.length) return 'Backup recovered';
  if (previous?.sentAt.slice(0, 10) === checkedAt.slice(0, 10)) return null;
  return 'Daily backup summary';
}

async function post(url: string | undefined, content: string) {
  return discordWebhook(url, {
    what: 'A backup report',
    async fetcher(input, init) {
      try {
        const response = await fetch(input, { ...init, redirect: 'manual' });
        if (response.redirected) throw new Error();
        return response;
      } catch {
        // The Discord helper logs exception messages, which could contain the webhook URL.
        throw new Error('Webhook request failed');
      }
    },
  }).send({ content });
}

export async function monitorBackups(
  source: BackupMonitor,
  run?: { startedAt: string; loss: readonly (typeof lossIssues)[number][] }
) {
  const [observation, baseline, heartbeat, latest, lastCutoff, copy, restored, sent] =
    await Promise.all([
      readBackupHealth(source.ledger).catch((error: unknown) =>
        error instanceof InvalidBackupObservation ? error : null
      ),
      read(() => source.readBaseline()),
      read(() => source.readHeartbeat()),
      read(() => source.readReconciliation()),
      read(() => source.readVerifiedCutoff()),
      read(() => source.readSyntheticCopy()),
      read(() => source.readRestoreSample()),
      read(() => source.readLastDelivery()),
    ]);
  const checkedAt = utc.safeParse(await read(() => source.now())).data;
  if (run && (!checkedAt || micros(checkedAt) < micros(run.startedAt)))
    throw new Error('Invalid monitor clock');
  if (!checkedAt) {
    const posted = await post(source.webhook, '**Backup alarm**\ninvalid_clock');
    return {
      checkedAt: null,
      issues: ['invalid_clock'],
      receipt: null,
      delivery: posted ? 'sent' : 'failed',
      nextBaseline: null,
    } as const;
  }
  const now = micros(checkedAt);
  const exports = await readExportHealth(source.archives, checkedAt);
  const health = assessBackupHealth(observation, baseline, checkedAt);
  const sample = observation instanceof InvalidBackupObservation ? null : observation;
  const held = lossIssues.filter(
    (code) => run?.loss.includes(code) || health.reasons.includes(code)
  );
  const issues: Issue[] = [...new Set([...held, ...health.reasons])];
  if (!hasRecentHeartbeat(heartbeat, now)) issues.push('heartbeat_missing');
  if (exports.status !== 'healthy') issues.push(`exports_${exports.status}`);

  const report = coverage.safeParse(latest).data;
  const cutoff = utc.safeParse(lastCutoff).data;
  if (!report) issues.push('coverage_unavailable');
  else if (report.status !== 'verified') issues.push(`coverage_${report.status}`);
  if (
    !fresh(cutoff, now, daily) ||
    (report?.status === 'verified' && report.verifiedCutoff !== cutoff)
  )
    issues.push('cutoff_unverified');

  const probe = synthetic.safeParse(copy).data;
  if (
    !probe ||
    !fresh(probe.startedAt, now, daily) ||
    micros(probe.checkedAt) < micros(probe.startedAt) ||
    micros(probe.checkedAt) > now
  )
    issues.push('synthetic_unverified');
  if (!fresh(restore.safeParse(restored).data?.checkedAt, now, weekly))
    issues.push('restore_unverified');

  const title = notificationTitle(issues, sent, checkedAt);
  const result = {
    checkedAt,
    issues,
    nextBaseline: !held.length && health.abnormalLoss === false ? sample : null,
  };
  if (!title) return { ...result, delivery: 'suppressed', receipt: null } as const;

  const current =
    health.reasons.includes('stale_observation') || health.reasons.includes('future_observation')
      ? null
      : sample;
  const counts = report && 'errors' in report ? report : null;
  const content = [
    `**${title}** · ${checkedAt}`,
    ...issues,
    `Pending copies: ${current?.pendingCopies ?? 'unknown'}`,
    `Oldest pending copy: ${current ? (current.oldestPendingAt ?? 'none') : 'unknown'}`,
    `Last export uploaded: ${exports.latestUploadedAt ?? 'unknown'}`,
    `Missing exports: ${exports.missingRuns ?? 'unknown'}`,
    `Snapshot: ${report?.snapshotId ?? 'unknown'}`,
    `Verified versions: ${counts?.verifiedVersions ?? 'unknown'}`,
    `Coverage errors: ${counts?.errors ?? 'unknown'}`,
    `Last verified cutoff: ${cutoff && micros(cutoff) <= now ? cutoff : 'unknown'}`,
  ].join('\n');
  if (!(await post(source.webhook, content)))
    return { ...result, delivery: 'failed', receipt: null } as const;
  return { ...result, delivery: 'sent', receipt: { sentAt: checkedAt, issues } } as const;
}
