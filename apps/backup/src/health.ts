import { z } from 'zod';

import { scopedSupabase, type SupabaseEnv, utc } from './supabase';

const count = z.int().nonnegative();
const cohort = z.strictObject({ due: count, onTime: count }).refine((c) => c.onTime <= c.due);
const observation = z.strictObject({
  observedAt: utc,
  versionCount: count,
  deletionCount: count,
  pendingCopies: count,
  overdueCopies: count,
  oldestPendingAt: utc.nullable(),
  pendingMarkers: count,
  oldestMarkerAt: utc.nullable(),
  pendingRemovals: count,
  oldestRemovalAt: utc.nullable(),
  priority: cohort,
  other: cohort,
});

export type BackupHealthObservation = z.infer<typeof observation>;

const clockSkew = 5_000_000n;
const minute = 60_000_000n;
const priorityDeadline = 5n * minute;
const otherDeadline = 15n * minute;
const cohortWindow = 24n * 60n * minute;
const overdue = 30n * minute;

export function micros(iso: string) {
  // Date.parse truncates PostgreSQL's last three fractional digits at the alarm boundary.
  const tail = /\.\d{3}(\d{1,3})/.exec(iso)?.[1] ?? '';
  return BigInt(Date.parse(iso)) * 1000n + BigInt(tail.padEnd(3, '0'));
}

function consistentCopies({
  observedAt,
  oldestPendingAt,
  pendingCopies,
  overdueCopies,
  priority,
  other,
  versionCount,
}: BackupHealthObservation) {
  const age = oldestPendingAt === null ? 0n : micros(observedAt) - micros(oldestPendingAt);
  const oldestIsOverdue = age >= overdue;
  const reportsOverdue = overdueCopies > 0;
  if (overdueCopies > pendingCopies || oldestIsOverdue !== reportsOverdue) return false;

  const due = priority.due + other.due;
  if (due > versionCount) return false;
  const possiblePendingInCohorts =
    (age >= priorityDeadline ? priority.due - priority.onTime : 0) +
    (age >= otherDeadline ? other.due - other.onTime : 0);
  if (pendingCopies - possiblePendingInCohorts > versionCount - due) return false;

  // Older deadlines can already have dropped out of the rolling 24-hour cohorts.
  if (age >= otherDeadline && age < cohortWindow + priorityDeadline)
    return possiblePendingInCohorts >= Math.max(1, overdueCopies);
  return true;
}

export function parseBackupHealth(input: unknown) {
  const sample = observation.safeParse(input).data;
  if (!sample || sample.deletionCount > sample.versionCount) return null;
  const observed = micros(sample.observedAt);
  for (const [pending, oldest] of [
    [sample.pendingCopies, sample.oldestPendingAt],
    [sample.pendingMarkers, sample.oldestMarkerAt],
    [sample.pendingRemovals, sample.oldestRemovalAt],
  ] as const) {
    if (pending > sample.versionCount || (pending === 0) !== (oldest === null)) return null;
    if (oldest !== null && micros(oldest) > observed + clockSkew) return null;
  }
  return consistentCopies(sample) ? sample : null;
}

export class InvalidBackupObservation extends Error {}

export async function readBackupHealth(env: SupabaseEnv & { MONITOR_TOKEN: string }) {
  try {
    const db = scopedSupabase(env, env.MONITOR_TOKEN, 'file_backup_monitor');
    const result = await db.rpc('file_backup_health', {}, AbortSignal.timeout(15_000));
    if (result === null) return null;
    const sample = parseBackupHealth(result);
    if (sample) return sample;
  } catch {
    throw new Error('Backup health read failed');
  }
  throw new InvalidBackupObservation('Invalid backup health observation');
}

export const healthReasons = [
  'invalid_clock',
  'missing_observation',
  'invalid_observation',
  'future_observation',
  'stale_observation',
  'missing_baseline',
  'invalid_baseline',
  'unordered_samples',
  'stale_baseline',
  'counters_rewound',
  'mass_deletion',
  'copy_overdue',
  'marker_overdue',
  'removal_overdue',
  'priority_target_missed',
  'other_target_missed',
] as const;

type Reason = (typeof healthReasons)[number];

export function assessLoss(
  sample: BackupHealthObservation,
  baseline: unknown
): { abnormalLoss: boolean | null; reason?: Reason } {
  if (baseline == null) return { abnormalLoss: null, reason: 'missing_baseline' };
  const previous = parseBackupHealth(baseline);
  if (!previous) return { abnormalLoss: null, reason: 'invalid_baseline' };
  const gap = micros(sample.observedAt) - micros(previous.observedAt);
  if (gap <= 0n) return { abnormalLoss: null, reason: 'unordered_samples' };
  const deleted = sample.deletionCount - previous.deletionCount;
  if (sample.versionCount < previous.versionCount || deleted < 0)
    return { abnormalLoss: true, reason: 'counters_rewound' };
  if (deleted >= 100 || (deleted >= 10 && deleted * 10 >= previous.versionCount))
    return { abnormalLoss: true, reason: 'mass_deletion' };
  if (gap > 15n * minute) return { abnormalLoss: null, reason: 'stale_baseline' };
  return { abnormalLoss: false };
}

function meetsGoal({ due, onTime }: BackupHealthObservation['priority']) {
  return due === 0 ? null : BigInt(onTime) * 100n >= BigInt(due) * 99n;
}

export function assessBackupHealth(input: unknown, baseline: unknown, asOf: string) {
  const reasons: Reason[] = [];
  const sample = parseBackupHealth(input);
  if (!utc.safeParse(asOf).success) reasons.push('invalid_clock');
  else if (!sample) reasons.push(input == null ? 'missing_observation' : 'invalid_observation');
  else {
    const age = micros(asOf) - micros(sample.observedAt);
    if (age < -clockSkew) reasons.push('future_observation');
    if (age > 5n * minute) reasons.push('stale_observation');
  }
  if (!sample || reasons.length)
    return {
      reasons,
      abnormalLoss: null,
      oldestCopyAgeMs: null,
      oldestMarkerAgeMs: null,
      oldestRemovalAgeMs: null,
      priorityGoalMet: null,
      otherGoalMet: null,
    };

  const { abnormalLoss, reason } = assessLoss(sample, baseline);
  if (reason) reasons.push(reason);
  const observed = micros(sample.observedAt);
  function pendingAge(oldest: string | null, reason: Reason) {
    if (oldest === null) return null;
    const age = observed - micros(oldest);
    if (age >= overdue) reasons.push(reason);
    return Math.max(0, Number(age / 1000n));
  }
  const oldestCopyAgeMs = pendingAge(sample.oldestPendingAt, 'copy_overdue');
  const oldestMarkerAgeMs = pendingAge(sample.oldestMarkerAt, 'marker_overdue');
  const oldestRemovalAgeMs = pendingAge(sample.oldestRemovalAt, 'removal_overdue');
  const priorityGoalMet = meetsGoal(sample.priority);
  const otherGoalMet = meetsGoal(sample.other);
  if (priorityGoalMet === false) reasons.push('priority_target_missed');
  if (otherGoalMet === false) reasons.push('other_target_missed');
  return {
    reasons,
    abnormalLoss,
    oldestCopyAgeMs,
    oldestMarkerAgeMs,
    oldestRemovalAgeMs,
    priorityGoalMet,
    otherGoalMet,
  };
}
