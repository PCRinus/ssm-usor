import { chmod, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { monitorBackups } from '../src/monitor.ts';
import { bootstrapBackupMonitor, checkBackupHeartbeat, runBackupMonitor } from './monitor.mjs';

const now = '2026-12-17T10:00:00.123456+00:00';
const future = '2026-12-17T10:00:00.123457Z';
const cutoff = '2026-12-16T08:00:00.123456Z';
const expired = '2026-12-16T08:00:00.123455Z';
const snapshotId = 'c142cbdd-19e9-45f4-988a-25b17aa2edcc';
const verified = {
  status: 'verified',
  snapshotId,
  verifiedCutoff: cutoff,
  itemCount: 3,
  verifiedVersions: 2,
  errors: 0,
  gapPositions: [],
};
const probe = { status: 'verified', startedAt: cutoff, checkedAt: now };
const sample = {
  status: 'verified',
  checkedAt: '2026-12-09T10:00:00.123456Z',
  checked: 1,
  failures: 0,
};
const observation = {
  observedAt: now,
  versionCount: 100,
  deletionCount: 0,
  pendingCopies: 1,
  overdueCopies: 0,
  oldestPendingAt: '2026-12-17T09:59:00Z',
  pendingMarkers: 0,
  oldestMarkerAt: null,
  pendingRemovals: 0,
  oldestRemovalAt: null,
  priority: { due: 0, onTime: 0 },
  other: { due: 0, onTime: 0 },
};
const baseline = {
  ...observation,
  observedAt: '2026-12-17T09:55:00Z',
  pendingCopies: 0,
  oldestPendingAt: null,
};
const archives = Array.from({ length: 7 }, (_, i) => {
  const at = Date.UTC(2026, 11, 11 + i, 1, 17);
  return {
    key: `database/v1/${new Date(at).toISOString()}-${snapshotId}.dump.age`,
    uploaded: new Date(at + 60_000),
    size: 12,
    etag: 'etag',
    version: 'version',
    checksums: { sha256: new ArrayBuffer(32) },
  };
});

const privateData = 'private/path/@everyone';
function unavailable() {
  throw new Error(privateData);
}
const webhook = 'https://discord.example.test/' + privateData;
const rpc = vi.fn();
const discord = vi.fn();
const encode = (value) => btoa(JSON.stringify(value)).replace(/=+$/, '');
function source(overrides = {}) {
  const token = encode({ role: 'file_backup_monitor', exp: Math.floor(Date.now() / 1000) + 600 });
  return {
    now: () => now,
    ledger: {
      SUPABASE_URL: 'https://db.example.test',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      MONITOR_TOKEN: encode({ alg: 'HS256' }) + '.' + token + '.test',
    },
    archives: {
      list: async () => ({ objects: archives, truncated: false, delimitedPrefixes: [] }),
      head: async (key) => archives.find((o) => o.key === key),
    },
    readReconciliation: async () => verified,
    readVerifiedCutoff: async () => cutoff,
    readSyntheticCopy: async () => probe,
    readRestoreSample: async () => sample,
    webhook,
    ...overrides,
  };
}

function monitor({
  previous = baseline,
  completedAt = '2026-12-17T09:45:00.123456Z',
  receipt = null,
  ...overrides
} = {}) {
  return monitorBackups(source(overrides), {
    baseline: previous,
    completedAt,
    receipt,
    startedAt: now,
    loss: [],
    checkpoint: async () => {},
    beforeDelivery: () => {},
  });
}

function payload() {
  return JSON.parse(discord.mock.lastCall[1].body);
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  rpc.mockImplementation(async () => Response.json(observation));
  discord.mockImplementation(async () => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', (url, init) => {
    if (url === webhook) return discord(url, init);
    if (url === 'https://db.example.test/rest/v1/rpc/file_backup_health') return rpc(url, init);
    throw new Error('Unexpected request');
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('accepts inclusive freshness limits and sends one bounded summary per UTC day', async () => {
  const sent = await monitor({
    receipt: { sentAt: '2026-12-16T23:59:59Z', issues: [] },
  });
  expect(sent).toEqual({
    checkedAt: now,
    issues: [],
    nextBaseline: observation,
    delivery: 'sent',
    receipt: { sentAt: now, issues: [] },
  });
  expect(discord).toHaveBeenCalledWith(
    webhook,
    expect.objectContaining({ method: 'POST', redirect: 'manual' })
  );
  expect(payload().allowed_mentions).toEqual({ parse: [] });
  for (const field of [
    'Daily backup summary',
    observation.oldestPendingAt,
    '2026-12-17T01:18:00.000Z',
    snapshotId,
    cutoff,
    'Coverage errors: 0',
  ])
    expect(payload().content).toContain(field);
  const again = await monitor({ receipt: sent.receipt });
  expect(again).toMatchObject({ delivery: 'suppressed', receipt: null, nextBaseline: observation });
  expect(discord).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledTimes(2);
});

it.each([
  ['completedAt', '2026-12-17T09:45:00.123455Z', 'heartbeat_missing'],
  ['completedAt', future, 'heartbeat_missing'],
  ['completedAt', null, 'heartbeat_missing'],
  ['readVerifiedCutoff', null, 'cutoff_unverified'],
  ['readVerifiedCutoff', now, 'cutoff_unverified'],
  ['readReconciliation', null, 'coverage_unavailable'],
  ['readReconciliation', { status: 'failed', snapshotId, verifiedCutoff: null }, 'coverage_failed'],
  [
    'readReconciliation',
    { status: 'disabled', snapshotId, verifiedCutoff: null },
    'coverage_disabled',
  ],
  ['readReconciliation', { ...verified, errors: 1 }, 'coverage_unavailable'],
  ['readReconciliation', { ...verified, gapPositions: [1] }, 'coverage_unavailable'],
  ['readReconciliation', { ...verified, verifiedVersions: 0 }, 'coverage_unavailable'],
  ['readReconciliation', { ...verified, verifiedVersions: 4 }, 'coverage_unavailable'],
  ['readReconciliation', { ...verified, snapshotId: privateData }, 'coverage_unavailable'],
  ['readReconciliation', { ...verified, path: privateData }, 'coverage_unavailable'],
  ['readSyntheticCopy', { ...probe, startedAt: expired }, 'synthetic_unverified'],
  ['readSyntheticCopy', { ...probe, checkedAt: future }, 'synthetic_unverified'],
  ['readSyntheticCopy', { ...probe, checkedAt: expired }, 'synthetic_unverified'],
  ['readSyntheticCopy', { ...probe, status: 'failed' }, 'synthetic_unverified'],
  ['readSyntheticCopy', { ...probe, file: privateData }, 'synthetic_unverified'],
  [
    'readRestoreSample',
    { ...sample, checkedAt: '2026-12-09T10:00:00.123455Z' },
    'restore_unverified',
  ],
  ['readRestoreSample', { ...sample, checkedAt: future }, 'restore_unverified'],
  ['readRestoreSample', { ...sample, checked: 0 }, 'restore_unverified'],
  ['readRestoreSample', { ...sample, failures: 1 }, 'restore_unverified'],
  ['readRestoreSample', { ...sample, status: 'failed' }, 'restore_unverified'],
  ['previous', null, 'missing_baseline'],
])('rejects unusable %s evidence %j', async (reader, value, issue) => {
  const result = await monitor({ [reader]: reader.startsWith('read') ? async () => value : value });
  expect(result).toMatchObject({
    issues: [issue],
    delivery: 'sent',
    nextBaseline: reader === 'previous' ? null : observation,
  });
  expect(JSON.stringify([result, payload(), console.error.mock.calls])).not.toContain(privateData);
});

it.each([expired, future])('rejects matching but unusable cutoff %s', async (verifiedCutoff) => {
  const result = await monitor({
    readReconciliation: async () => ({ ...verified, verifiedCutoff }),
    readVerifiedCutoff: async () => verifiedCutoff,
  });
  expect(result.issues).toEqual(['cutoff_unverified']);
});

it('reports counts alone for gaps and keeps the previous cutoff visible after a failed pass', async () => {
  const incomplete = {
    ...verified,
    status: 'incomplete',
    itemCount: 100000,
    verifiedCutoff: null,
    errors: 2,
    gapPositions: [98765],
  };
  const result = await monitor({ readReconciliation: async () => incomplete });
  expect(result.issues).toEqual(['coverage_incomplete']);
  const { content } = payload();
  expect(content).toContain('Coverage errors: 2');
  expect(content).toContain(snapshotId);
  expect(content).toContain(cutoff);
  expect(JSON.stringify([result, payload()])).not.toContain('98765');
});

it('distinguishes an inconsistent ledger from a missing response without reporting its data', async () => {
  rpc.mockResolvedValueOnce(Response.json({ ...observation, deletionCount: 101 }));
  const result = await monitor();
  expect(result).toMatchObject({ issues: ['invalid_observation'], nextBaseline: null });
  expect(payload().content).toContain('Pending copies: unknown');
});

it('bounds a stalled ledger read without suppressing the other alarms', async () => {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const timer = vi.spyOn(AbortSignal, 'timeout').mockImplementationOnce(() => timeout(1));
  rpc.mockImplementationOnce(
    (_, { signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      })
  );
  const result = await monitor({ completedAt: null });
  expect(timer).toHaveBeenCalledWith(15_000);
  expect(result).toMatchObject({
    issues: ['missing_observation', 'heartbeat_missing'],
    delivery: 'sent',
    nextBaseline: null,
  });
});

it('reports each failure independently, even when adapters throw or reject', async () => {
  rpc.mockRejectedValueOnce(new Error(privateData));
  const result = await monitor({
    archives: { list: unavailable },
    completedAt: null,
    readReconciliation: unavailable,
    readVerifiedCutoff: unavailable,
    readSyntheticCopy: async () => unavailable(),
    readRestoreSample: unavailable,
    receipt: null,
  });
  expect(result.issues).toEqual([
    'missing_observation',
    'heartbeat_missing',
    'exports_unavailable',
    'coverage_unavailable',
    'cutoff_unverified',
    'synthetic_unverified',
    'restore_unverified',
  ]);
  expect(payload().content.length).toBeLessThan(2000);
  expect(JSON.stringify([result, payload(), console.error.mock.calls])).not.toContain(privateData);
});

it('can advance loss evidence during a target miss but freezes it across a rewind', async () => {
  const delayed = { ...observation, other: { due: 1, onTime: 0 } };
  rpc.mockResolvedValueOnce(Response.json(delayed));
  expect(await monitor()).toMatchObject({ issues: ['other_target_missed'], nextBaseline: delayed });
  const previous = { ...baseline, versionCount: 101, observedAt: '2026-12-17T09:40:00Z' };
  expect(await monitor({ previous })).toMatchObject({
    issues: ['counters_rewound'],
    nextBaseline: null,
  });
});

it('combines loss, delay and missing nights even with a fresh heartbeat', async () => {
  rpc.mockResolvedValueOnce(
    Response.json({
      ...observation,
      deletionCount: 10,
      oldestPendingAt: '2026-12-17T09:30:00Z',
      overdueCopies: 1,
      priority: { due: 1, onTime: 0 },
    })
  );
  const result = await monitor({
    archives: { list: async () => ({ objects: [], truncated: false, delimitedPrefixes: [] }) },
  });
  expect(result.issues).toEqual([
    'mass_deletion',
    'copy_overdue',
    'priority_target_missed',
    'exports_missing',
  ]);
  expect(payload().content).toContain('Missing exports: 7');
});

it('suppresses only the same alarm for less than an hour, allowing changes and recovery', async () => {
  const alarm = { previous: null };
  const { receipt } = await monitor(alarm);
  const previous = {
    receipt: { ...receipt, sentAt: '2026-12-17T09:00:00.123457Z' },
  };
  expect(await monitor({ ...alarm, ...previous })).toMatchObject({
    delivery: 'suppressed',
    receipt: null,
  });
  expect(discord).toHaveBeenCalledTimes(1);
  const changed = await monitor({ ...alarm, ...previous, readSyntheticCopy: async () => null });
  expect(changed.receipt.issues).toEqual(['missing_baseline', 'synthetic_unverified']);
  for (const sentAt of ['2026-12-17T09:00:00.123456Z', future, privateData]) {
    const retry = await monitor({
      ...alarm,
      receipt: { ...receipt, sentAt },
    });
    expect(retry.delivery).toBe('sent');
  }
  expect((await monitor(previous)).receipt.issues).toEqual([]);
  expect(payload().content).toContain('Backup recovered');
});

it('keeps the loss comparison independent of failed webhook delivery', async () => {
  discord
    .mockResolvedValueOnce(new Response(privateData, { status: 302 }))
    .mockResolvedValueOnce(new Response(privateData, { status: 500 }))
    .mockRejectedValueOnce(new Error(privateData));
  for (const url of ['', webhook, webhook, webhook]) {
    const failed = await monitor({ webhook: url });
    expect(failed).toMatchObject({ delivery: 'failed', receipt: null, nextBaseline: observation });
  }
  expect(JSON.stringify(console.error.mock.calls)).not.toContain(privateData);
  expect((await monitor()).delivery).toBe('sent');
  expect(discord).toHaveBeenCalledTimes(4);
});

it('refuses to send or issue a receipt on an invalid clock', async () => {
  await expect(monitor({ now: unavailable })).rejects.toThrow('Invalid monitor clock');
  expect(discord).not.toHaveBeenCalled();
});

it('never reports stale pending work as current', async () => {
  rpc.mockResolvedValueOnce(Response.json(baseline));
  const result = await monitor();
  expect(result.issues).toEqual(['stale_observation']);
  expect(payload().content).toContain('Oldest pending copy: unknown');
});

it('retries a failed alarm and ignores malformed suppression state', async () => {
  const alarm = {
    completedAt: null,
    receipt: {
      sentAt: now,
      issues: ['heartbeat_missing'],
      error: privateData,
    },
  };
  discord.mockRejectedValueOnce(new Error(privateData));
  expect(await monitor(alarm)).toMatchObject({ delivery: 'failed', receipt: null });
  expect((await monitor(alarm)).receipt).toEqual({ sentAt: now, issues: ['heartbeat_missing'] });
  expect(discord).toHaveBeenCalledTimes(2);
  expect(JSON.stringify([payload(), console.error.mock.calls])).not.toContain(privateData);
});

describe('local operator', () => {
  const seed = { ...baseline, observedAt: '2026-12-17T09:40:00.123456Z', versionCount: 1000 };
  const first = '2026-12-17T09:45:00.123456Z';
  const second = '2026-12-17T09:50:00.123456Z';
  const third = '2026-12-17T09:55:00.123456Z';
  let directory;
  let path;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'backup-monitor-'));
    path = join(directory, 'monitor.json');
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  async function saved() {
    return JSON.parse(await readFile(path, 'utf8'));
  }

  function poll(at, changes = {}, overrides = {}) {
    rpc.mockImplementation(async () => Response.json({ ...seed, observedAt: at, ...changes }));
    return runBackupMonitor(
      directory,
      source({
        now: () => at,
        readSyntheticCopy: async () => ({ ...probe, checkedAt: at }),
        ...overrides,
      })
    );
  }

  it('requires an explicit fresh baseline and never overwrites it on bootstrap', async () => {
    expect(await checkBackupHeartbeat(directory, now)).toBe('missing');
    await expect(poll(first)).rejects.toThrow('Backup monitor run failed');
    for (const sample of [
      null,
      { ...seed, secret: privateData },
      { ...seed, pendingCopies: 1 },
      { ...seed, observedAt: future },
      seed,
    ]) {
      await expect(bootstrapBackupMonitor(directory, sample, now)).rejects.toThrow(
        'Backup monitor initialization failed'
      );
    }
    await bootstrapBackupMonitor(directory, seed, first);
    await expect(bootstrapBackupMonitor(directory, observation, now)).rejects.toThrow();
    expect((await saved()).baseline).toEqual(seed);
    expect(await checkBackupHeartbeat(directory, first)).toBe('missing');
    expect(rpc).not.toHaveBeenCalled();
    expect(discord).not.toHaveBeenCalled();
  });

  it('checks completion independently on a quiet day and retains receipts across failures and suppression', async () => {
    await bootstrapBackupMonitor(directory, seed, first);
    const alarm = await poll(first);
    expect(alarm.issues).toEqual(['heartbeat_missing']);
    expect(await checkBackupHeartbeat(directory, now)).toBe('live');
    for (const time of [future, seed.observedAt, privateData])
      expect(await checkBackupHeartbeat(directory, time)).toBe('missing');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(discord).toHaveBeenCalledTimes(1);

    discord.mockRejectedValueOnce(new Error(privateData));
    expect(await poll(second)).toMatchObject({ issues: [], delivery: 'failed' });
    expect(await saved()).toMatchObject({
      completedAt: second,
      baseline: { observedAt: second },
      receipt: alarm.receipt,
    });
    const recovery = await poll(third);
    expect(payload().content).toContain('Backup recovered');
    const times = ['2026-12-17T09:59:59Z', now, now, future];
    expect(await poll(now, {}, { now: () => times.shift() })).toMatchObject({
      checkedAt: now,
      issues: [],
      delivery: 'suppressed',
    });
    expect(await saved()).toEqual({
      baseline: { ...seed, observedAt: now },
      completedAt: future,
      receipt: recovery.receipt,
      loss: [],
    });
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await checkBackupHeartbeat(directory, now)).toBe('missing');
    expect(discord).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['counters_rewound', { versionCount: 940 }],
    ['mass_deletion', { deletionCount: 100 }],
  ])('holds %s through a rebound after a successful alarm', async (issue, change) => {
    await bootstrapBackupMonitor(directory, seed, first);
    await poll(first);
    const alarm = await poll(second, change);
    expect(alarm).toMatchObject({ issues: [issue], delivery: 'sent', nextBaseline: null });
    expect(await poll(third)).toMatchObject({
      issues: [issue],
      delivery: 'suppressed',
      nextBaseline: null,
    });
    expect(await saved()).toMatchObject({
      baseline: { observedAt: first },
      loss: [issue],
      receipt: alarm.receipt,
    });
    expect(discord).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['counters_rewound', { versionCount: 940 }],
    ['mass_deletion', { deletionCount: 100 }],
  ])('retries %s after a failed alarm even if the counters rebound', async (issue, change) => {
    await bootstrapBackupMonitor(directory, seed, first);
    const previous = await poll(first);
    discord.mockRejectedValueOnce(new Error(privateData));
    expect(await poll(second, change)).toMatchObject({ issues: [issue], delivery: 'failed' });
    expect(await saved()).toMatchObject({ loss: [issue], receipt: previous.receipt });
    expect(await poll(third)).toMatchObject({
      issues: [issue],
      delivery: 'sent',
      nextBaseline: null,
    });
    expect(payload().content).toContain(issue);
    expect(payload().content).toContain('Backup alarm');
    expect((await saved()).baseline.observedAt).toBe(first);
  });

  it('records a rewind before waiting for other evidence or posting', async () => {
    await bootstrapBackupMonitor(directory, seed, first);
    const previous = await poll(first);
    const reading = Promise.withResolvers();
    const release = Promise.withResolvers();
    const pending = poll(
      second,
      { versionCount: 940 },
      {
        readSyntheticCopy: async () => {
          reading.resolve();
          await release.promise;
          return { ...probe, checkedAt: second };
        },
      }
    );
    await reading.promise;
    try {
      expect(await saved()).toEqual({
        baseline: previous.nextBaseline,
        loss: ['counters_rewound'],
        receipt: previous.receipt,
        completedAt: first,
      });
      expect(discord).toHaveBeenCalledOnce();
    } finally {
      release.resolve();
      await pending;
    }
  });

  it('blocks recovery from an interrupted loss checkpoint even after the lock is moved', async () => {
    await bootstrapBackupMonitor(directory, seed, first);
    await poll(first);
    await writeFile(path + '.pending', '{', { mode: 0o600 });
    await expect(poll(second)).rejects.toThrow('Backup monitor run failed');
    expect(await checkBackupHeartbeat(directory, second)).toBe('missing');
    expect(discord).toHaveBeenCalledOnce();
  });

  it('excludes a second writer through delivery and exposes only completed state', async () => {
    await bootstrapBackupMonitor(directory, seed, first);
    const sending = Promise.withResolvers();
    const response = Promise.withResolvers();
    discord.mockImplementationOnce(() => {
      sending.resolve();
      return response.promise;
    });
    const run = poll(first);
    await sending.promise;
    try {
      await expect(poll(second)).rejects.toThrow();
      expect(await checkBackupHeartbeat(directory, second)).toBe('missing');
      expect(discord).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledTimes(1);
    } finally {
      response.resolve(new Response(null, { status: 204 }));
      await run;
    }
    expect(await checkBackupHeartbeat(directory, second)).toBe('live');
  });

  it('rejects stale clocks, bad state and public permissions before sending', async () => {
    await bootstrapBackupMonitor(directory, seed, first);
    await poll(first);
    const previous = await saved();
    for (const at of [first, seed.observedAt, privateData])
      await expect(poll(at)).rejects.toThrow('Backup monitor run failed');
    expect(await saved()).toEqual(previous);
    for (const corrupt of [
      '{',
      JSON.stringify({ ...previous, baseline: null }),
      JSON.stringify({ ...previous, loss: [privateData] }),
      JSON.stringify({ ...previous, receipt: { sentAt: future, issues: [] } }),
      JSON.stringify({ ...previous, secret: privateData }),
    ]) {
      await writeFile(path, corrupt);
      await expect(poll(second)).rejects.toThrow('Backup monitor run failed');
      expect(await checkBackupHeartbeat(directory, second)).toBe('missing');
      expect(await readFile(path, 'utf8')).toBe(corrupt);
    }
    await writeFile(path, JSON.stringify(previous));
    await chmod(directory, 0o755);
    await expect(poll(second)).rejects.toThrow();
    expect(await checkBackupHeartbeat(directory, second)).toBe('missing');
    expect(discord).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it.each([seed.observedAt, null])(
    'persists a rewind even if the next clock reading is %s',
    async (badTime) => {
      await bootstrapBackupMonitor(directory, seed, first);
      await poll(first);
      const previous = await saved();
      const times = [second, badTime];
      await expect(
        poll(second, { versionCount: 940 }, { now: () => times.shift() })
      ).rejects.toThrow();
      expect(await saved()).toEqual({ ...previous, loss: ['counters_rewound'] });
      expect(discord).toHaveBeenCalledOnce();
      expect(await poll(third)).toMatchObject({
        issues: ['counters_rewound'],
        delivery: 'sent',
        nextBaseline: null,
      });
      expect(payload().content).toContain('Backup alarm');
    }
  );

  it('keeps a mass deletion seen before the first heartbeat even if the clock throws', async () => {
    await bootstrapBackupMonitor(directory, seed, first);
    const clock = vi
      .fn(() => {
        throw new Error(privateData);
      })
      .mockReturnValueOnce(first);
    await expect(
      poll(first, { deletionCount: seed.deletionCount + 100 }, { now: clock })
    ).rejects.toThrow('Backup monitor run failed');
    expect(await saved()).toEqual({
      baseline: seed,
      completedAt: null,
      receipt: null,
      loss: ['mass_deletion'],
    });
    expect(discord).not.toHaveBeenCalled();
    expect(await poll(second)).toMatchObject({
      issues: ['mass_deletion', 'heartbeat_missing'],
      nextBaseline: null,
      delivery: 'sent',
    });
  });

  it('accepts a receipt completed while the evidence was being read', async () => {
    await bootstrapBackupMonitor(directory, seed, first);
    await poll(first);
    let at = second;
    const finished = '2026-12-17T09:50:01.000Z';
    const result = await poll(
      second,
      {},
      {
        now: () => at,
        readSyntheticCopy: async () => {
          at = finished;
          return { ...probe, checkedAt: finished };
        },
      }
    );
    expect(result).toMatchObject({ checkedAt: finished, issues: [] });
  });

  it('refuses to post after a clock rollback during evidence reads and permits another poll', async () => {
    await bootstrapBackupMonitor(directory, seed, first);
    let at = first;
    await expect(
      poll(
        first,
        {},
        {
          now: () => at,
          readSyntheticCopy: async () => {
            at = seed.observedAt;
            return null;
          },
        }
      )
    ).rejects.toThrow();
    expect(discord).not.toHaveBeenCalled();
    expect(await checkBackupHeartbeat(directory, second)).toBe('missing');
    await expect(poll(second)).resolves.toMatchObject({ delivery: 'sent' });
  });

  it('blocks automatic retries after a clock rollback during delivery', async () => {
    await bootstrapBackupMonitor(directory, seed, first);
    let at = first;
    discord.mockImplementationOnce(async () => {
      at = seed.observedAt;
      return new Response(null, { status: 204 });
    });
    await expect(poll(first, {}, { now: () => at })).rejects.toThrow();
    await expect(poll(second)).rejects.toThrow();
    expect(await checkBackupHeartbeat(directory, second)).toBe('missing');
    expect(discord).toHaveBeenCalledTimes(1);
  });
});
