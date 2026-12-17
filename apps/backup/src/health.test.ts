import { afterEach, describe, expect, it, vi } from 'vitest';

import { assessBackupHealth, type BackupHealthObservation, readBackupHealth } from './health';
import { micros } from './time';

const now = '2026-12-17T10:00:00.123456+00:00';
const quiet: BackupHealthObservation = {
  observedAt: now,
  versionCount: 100,
  deletionCount: 0,
  pendingCopies: 0,
  overdueCopies: 0,
  oldestPendingAt: null,
  pendingMarkers: 0,
  oldestMarkerAt: null,
  pendingRemovals: 0,
  oldestRemovalAt: null,
  priority: { due: 0, onTime: 0 },
  other: { due: 0, onTime: 0 },
};
const baseline = { ...quiet, observedAt: '2026-12-17T09:55:00.123456Z' };
const atLimit = '2026-12-17T09:30:00.123456Z';
const backlog = {
  ...quiet,
  pendingCopies: 1,
  overdueCopies: 1,
  oldestPendingAt: atLimit,
  pendingMarkers: 1,
  oldestMarkerAt: atLimit,
  pendingRemovals: 1,
  oldestRemovalAt: atLimit,
  priority: { due: 1, onTime: 0 },
};

function token(role = 'file_backup_monitor', exp = Math.floor(Date.now() / 1000) + 600) {
  const part = (data: object) => btoa(JSON.stringify(data)).replace(/=+$/, '');
  return part({ alg: 'HS256' }) + '.' + part({ role, exp }) + '.test';
}

describe('readBackupHealth', () => {
  const env = {
    SUPABASE_URL: 'https://db.example.test',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    MONITOR_TOKEN: token(),
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('uses only the scoped monitor RPC, preserving the aggregate and its precision', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json(backlog))
      .mockResolvedValueOnce(Response.json(null));
    vi.stubGlobal('fetch', fetch);
    await expect(readBackupHealth(env)).resolves.toEqual(backlog);
    expect(fetch.mock.calls).toEqual([
      [
        env.SUPABASE_URL + '/rest/v1/rpc/file_backup_health',
        {
          method: 'POST',
          headers: {
            apikey: env.SUPABASE_PUBLISHABLE_KEY,
            Authorization: 'Bearer ' + env.MONITOR_TOKEN,
            'Content-Type': 'application/json',
          },
          body: '{}',
          signal: expect.any(AbortSignal),
          redirect: 'manual',
        },
      ],
    ]);
    await expect(readBackupHealth(env)).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('refuses other credentials and expired tokens before making a request', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    for (const overrides of [
      { SUPABASE_PUBLISHABLE_KEY: 'sb_secret_private' },
      { MONITOR_TOKEN: token('service_role') },
      { MONITOR_TOKEN: token('file_backup_reconciler') },
      { MONITOR_TOKEN: token('file_backup_monitor', 1) },
      { MONITOR_TOKEN: 'private' },
    ])
      await expect(readBackupHealth({ ...env, ...overrides })).rejects.toThrow(
        /^Backup health read failed$/
      );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('exposes no response, transport details or validation payload on failure', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error('private'))
      .mockResolvedValueOnce(new Response('private', { status: 500 }))
      .mockResolvedValueOnce(new Response('private', { status: 302 }))
      .mockResolvedValueOnce(new Response('private'))
      .mockResolvedValueOnce(Response.json({ ...quiet, private: 'path' }))
      .mockResolvedValueOnce(Response.json({ ...backlog, overdueCopies: 0 }));
    vi.stubGlobal('fetch', fetch);
    for (let i = 0; i < 4; i++)
      await expect(readBackupHealth(env)).rejects.toThrow(/^Backup health read failed$/);
    for (let i = 0; i < 2; i++)
      await expect(readBackupHealth(env)).rejects.toThrow(/^Invalid backup health observation$/);
    expect(log).not.toHaveBeenCalled();
  });
});

describe('assessBackupHealth', () => {
  it('distinguishes a quiet day from a missing observation or a measured success', () => {
    const empty = { ...quiet, versionCount: 0 };
    expect(assessBackupHealth(empty, { ...baseline, versionCount: 0 }, now)).toEqual({
      reasons: [],
      abnormalLoss: false,
      oldestCopyAgeMs: null,
      oldestMarkerAgeMs: null,
      oldestRemovalAgeMs: null,
      priorityGoalMet: null,
      otherGoalMet: null,
    });
    expect(assessBackupHealth(null, baseline, now)).toMatchObject({
      reasons: ['missing_observation'],
      abnormalLoss: null,
    });
  });

  it('measures 99% independently for the five- and fifteen-minute cohorts, without rounding', () => {
    const met = { due: 100, onTime: 99 };
    const missed = { due: 99, onTime: 98 };
    for (const priorityMet of [true, false]) {
      const sample = {
        ...quiet,
        versionCount: 199,
        priority: priorityMet ? met : missed,
        other: priorityMet ? missed : met,
      };
      expect(assessBackupHealth(sample, baseline, now)).toMatchObject({
        reasons: [],
        priorityGoalMet: priorityMet,
        otherGoalMet: !priorityMet,
        abnormalLoss: false,
      });
    }
    const due = Number.MAX_SAFE_INTEGER;
    const priority = { due, onTime: Number((BigInt(due) * 99n) / 100n) };
    expect(
      assessBackupHealth({ ...quiet, versionCount: due, priority }, baseline, now).priorityGoalMet
    ).toBe(false);
  });

  it('reports copy and marker delays at thirty minutes without paging for hourly cleanup', () => {
    expect(assessBackupHealth(backlog, null, now)).toEqual({
      reasons: ['missing_baseline', 'copy_overdue', 'marker_overdue'],
      abnormalLoss: null,
      oldestCopyAgeMs: 1_800_000,
      oldestMarkerAgeMs: 1_800_000,
      oldestRemovalAgeMs: 1_800_000,
      priorityGoalMet: false,
      otherGoalMet: null,
    });
  });

  it('alerts on a pending primary removal only after two hourly cleanup windows', () => {
    const sample = { ...quiet, pendingRemovals: 1 };
    const reasons = (oldestRemovalAt: string) =>
      assessBackupHealth({ ...sample, oldestRemovalAt }, baseline, now).reasons;
    expect(reasons('2026-12-17T08:00:00.123457Z')).toEqual([]);
    expect(reasons('2026-12-17T08:00:00.123456Z')).toEqual(['removal_overdue']);
  });

  it('bounds simultaneous alarms to one fixed code per check regardless of volume', () => {
    const total = Number.MAX_SAFE_INTEGER;
    const sample = {
      ...backlog,
      versionCount: total,
      deletionCount: total,
      pendingCopies: total,
      overdueCopies: total,
      pendingMarkers: total,
      pendingRemovals: total,
      oldestRemovalAt: '2026-12-17T08:00:00.123456Z',
      other: { due: total - 1, onTime: 0 },
    };
    const result = assessBackupHealth(sample, baseline, now);
    expect(result.reasons).toEqual([
      'mass_deletion',
      'copy_overdue',
      'marker_overdue',
      'removal_overdue',
    ]);
    expect(result.abnormalLoss).toBe(true);
    expect(JSON.stringify(result)).not.toContain(String(total));
  });

  it('counts pending work as a miss exactly at either deadline', () => {
    for (const [group, oldestPendingAt] of [
      ['priority', '2026-12-17T09:55:00.123456Z'],
      ['other', '2026-12-17T09:45:00.123456Z'],
    ] as const) {
      const sample = {
        ...quiet,
        pendingCopies: 1,
        oldestPendingAt,
        [group]: { due: 100, onTime: 98 },
      };
      expect(assessBackupHealth(sample, baseline, now)).toMatchObject({
        reasons: [],
        [`${group}GoalMet`]: false,
      });
    }
  });

  it('uses the single observation time and keeps each backlog independent', () => {
    const justUnder = '2026-12-17T09:30:00.123457Z';
    const sample = {
      ...backlog,
      overdueCopies: 0,
      oldestPendingAt: justUnder,
      oldestMarkerAt: '2026-12-17T09:30:00.123455Z',
      oldestRemovalAt: now,
      priority: { due: 100, onTime: 99 },
    };
    expect(assessBackupHealth(sample, baseline, '2026-12-17T10:05:00.123456Z')).toMatchObject({
      reasons: ['marker_overdue'],
      oldestCopyAgeMs: 1_799_999,
      oldestMarkerAgeMs: 1_800_000,
      oldestRemovalAgeMs: 0,
      abnormalLoss: false,
    });
  });

  it('allows overdue work whose deadlines have aged out of both cohorts', () => {
    const sample = {
      ...quiet,
      pendingCopies: 1,
      overdueCopies: 1,
      oldestPendingAt: '2026-12-16T09:45:00Z',
    };
    expect(assessBackupHealth(sample, baseline, now)).toMatchObject({
      reasons: ['copy_overdue'],
      priorityGoalMet: null,
      otherGoalMet: null,
    });
  });

  it.each([
    [0, 10, true],
    [90, 9, false],
    [100, 10, true],
    [101, 10, false],
    [1000, 99, false],
    [10000, 100, true],
  ] as const)(
    'compares %i previous versions and %i new deletions against both thresholds',
    (versionCount, deleted, abnormalLoss) => {
      const previous = { ...baseline, versionCount, deletionCount: versionCount ? 4 : 0 };
      const sample = {
        ...quiet,
        versionCount: versionCount + 500,
        deletionCount: previous.deletionCount + deleted,
      };
      expect(assessBackupHealth(sample, previous, now)).toMatchObject({
        abnormalLoss,
        reasons: abnormalLoss ? ['mass_deletion'] : [],
      });
    }
  );

  it('flags either cumulative count going backwards, independently of target results', () => {
    for (const sample of [{ ...backlog, versionCount: 99, deletionCount: 1 }, backlog]) {
      const result = assessBackupHealth(sample, { ...baseline, deletionCount: 1 }, now);
      expect(result.abnormalLoss).toBe(true);
      expect(result.reasons).toContain('counters_rewound');
      expect(result.priorityGoalMet).toBe(false);
    }
  });

  it('reports positive loss evidence even across a stale baseline', () => {
    const stale = { ...baseline, observedAt: '2026-12-17T09:44:00Z' };
    for (const [sample, issue] of [
      [{ ...quiet, deletionCount: 100 }, 'mass_deletion'],
      [{ ...quiet, versionCount: 99 }, 'counters_rewound'],
    ] as const)
      expect(assessBackupHealth(sample, stale, now)).toMatchObject({
        abnormalLoss: true,
        reasons: [issue],
      });
    expect(assessBackupHealth(quiet, stale, now).abnormalLoss).toBeNull();
  });

  it('tolerates clock skew on receipt and clamps concurrent writes to age zero', () => {
    const concurrent = '2026-12-17T10:00:00.123457Z';
    const sample = {
      ...quiet,
      pendingCopies: 1,
      oldestPendingAt: concurrent,
      pendingMarkers: 1,
      oldestMarkerAt: concurrent,
    };
    expect(assessBackupHealth(sample, baseline, '2026-12-17T09:59:55.123456Z')).toMatchObject({
      reasons: [],
      oldestCopyAgeMs: 0,
      oldestMarkerAgeMs: 0,
    });
  });

  it('requires a valid UTC clock, a fresh observation and an earlier baseline within fifteen minutes', () => {
    const previous = { ...baseline, observedAt: '2026-12-17T09:45:00.123456Z' };
    expect(assessBackupHealth(quiet, previous, now).abnormalLoss).toBe(false);
    for (const [asOf, observedAt, reason] of [
      ['2026-12-17T11:00:00+01:00', baseline.observedAt, 'invalid_clock'],
      ['2026-12-17T09:59:55.123455Z', baseline.observedAt, 'future_observation'],
      ['2026-12-17T10:05:00.123457Z', baseline.observedAt, 'stale_observation'],
      [now, now, 'unordered_samples'],
      [now, '2026-12-17T10:00:00.123457Z', 'unordered_samples'],
      [now, '2026-12-17T09:45:00.123455Z', 'stale_baseline'],
    ] as const)
      expect(assessBackupHealth(quiet, { ...baseline, observedAt }, asOf)).toMatchObject({
        abnormalLoss: null,
        reasons: [reason],
      });
  });

  it('rejects inconsistent observations and persisted baselines without echoing input', () => {
    for (const invalid of [
      { versionCount: Number.MAX_SAFE_INTEGER + 1 },
      { deletionCount: -1 },
      { deletionCount: 101 },
      { pendingMarkers: 1.5 },
      { pendingCopies: '0' },
      { observedAt: '2026-02-31T10:00:00Z' },
      { oldestMarkerAt: '2026-12-17T10:00:05.123457Z', pendingMarkers: 1 },
      { oldestRemovalAt: '2026-12-17T10:00:00.1234567Z', pendingRemovals: 1 },
      { oldestPendingAt: now },
      { oldestMarkerAt: now },
      { oldestRemovalAt: now },
      { pendingCopies: 1 },
      { pendingMarkers: 1 },
      { pendingRemovals: 1 },
      { pendingRemovals: 101, oldestRemovalAt: now },
      { ...backlog, overdueCopies: 2 },
      { ...backlog, overdueCopies: 0 },
      { ...backlog, oldestPendingAt: '2026-12-17T09:30:00.123457Z' },
      { ...backlog, priority: { due: 1, onTime: 1 } },
      { priority: { due: 0, onTime: 1 } },
      { priority: { due: 100, onTime: 99 }, other: { due: 1, onTime: 1 } },
      {
        priority: { due: 100, onTime: 99 },
        pendingCopies: 1,
        oldestPendingAt: '2026-12-17T09:55:00.123457Z',
      },
      {
        other: { due: 100, onTime: 99 },
        pendingCopies: 1,
        oldestPendingAt: '2026-12-17T09:45:00.123457Z',
      },
      { other: { due: 0, onTime: 0, path: 'private' } },
      { private: 'x'.repeat(10_000) },
      { other: undefined },
    ]) {
      const input = { ...quiet, ...invalid };
      expect(assessBackupHealth(input, baseline, now)).toMatchObject({
        reasons: ['invalid_observation'],
        abnormalLoss: null,
      });
      const later = '2026-12-17T10:05:00Z';
      expect(assessBackupHealth({ ...quiet, observedAt: later }, input, later)).toMatchObject({
        reasons: ['invalid_baseline'],
        abnormalLoss: null,
      });
    }
  });
});

it('compares database instants across offsets and rejects finer precision', () => {
  expect(micros('2026-12-17T12:00:00.000001+02:00') - micros('2026-12-17T10:00:00Z')).toBe(1n);
  expect(() => micros('2026-12-17T10:00:00.0000001Z')).toThrow(RangeError);
});
