import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { monitorBackups } from '../src/monitor.ts';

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
function monitor(overrides = {}) {
  const token = encode({ role: 'file_backup_monitor', exp: Math.floor(Date.now() / 1000) + 600 });
  return monitorBackups({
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
    readBaseline: async () => baseline,
    readHeartbeat: async () => '2026-12-17T09:45:00.123456Z',
    readReconciliation: async () => verified,
    readVerifiedCutoff: async () => cutoff,
    readSyntheticCopy: async () => probe,
    readRestoreSample: async () => sample,
    readLastDelivery: async () => null,
    webhook,
    ...overrides,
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
    readLastDelivery: async () => ({ sentAt: '2026-12-16T23:59:59Z', issues: [] }),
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
  const again = await monitor({ readLastDelivery: async () => sent.receipt });
  expect(again).toMatchObject({ delivery: 'suppressed', receipt: null, nextBaseline: observation });
  expect(discord).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledTimes(2);
});

it.each([
  ['readHeartbeat', '2026-12-17T09:45:00.123455Z', 'heartbeat_missing'],
  ['readHeartbeat', future, 'heartbeat_missing'],
  ['readHeartbeat', null, 'heartbeat_missing'],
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
  ['readBaseline', null, 'missing_baseline'],
])('rejects unusable %s evidence %j', async (reader, value, issue) => {
  const result = await monitor({ [reader]: async () => value });
  expect(result).toMatchObject({
    issues: [issue],
    delivery: 'sent',
    nextBaseline: reader === 'readBaseline' ? null : observation,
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

it('reports each failure independently, even when adapters throw or reject', async () => {
  rpc.mockRejectedValueOnce(new Error(privateData));
  const result = await monitor({
    archives: { list: unavailable },
    readHeartbeat: unavailable,
    readReconciliation: unavailable,
    readVerifiedCutoff: unavailable,
    readSyntheticCopy: async () => unavailable(),
    readRestoreSample: unavailable,
    readLastDelivery: unavailable,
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
  expect(await monitor({ readBaseline: async () => previous })).toMatchObject({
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
  const alarm = { readBaseline: async () => null };
  const { receipt } = await monitor(alarm);
  const previous = {
    readLastDelivery: async () => ({ ...receipt, sentAt: '2026-12-17T09:00:00.123457Z' }),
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
      readLastDelivery: async () => ({ ...receipt, sentAt }),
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

it('cannot issue a receipt on an invalid clock', async () => {
  const result = await monitor({ now: unavailable });
  expect(result).toMatchObject({ issues: ['invalid_clock'], receipt: null, nextBaseline: null });
  expect(payload().content).not.toContain(privateData);
});

it('never reports stale pending work as current', async () => {
  rpc.mockResolvedValueOnce(Response.json(baseline));
  const result = await monitor();
  expect(result.issues).toEqual(['stale_observation']);
  expect(payload().content).toContain('Oldest pending copy: unknown');
});

it('retries a failed alarm and ignores malformed suppression state', async () => {
  const alarm = {
    readHeartbeat: async () => null,
    readLastDelivery: async () => ({
      sentAt: now,
      issues: ['heartbeat_missing'],
      error: privateData,
    }),
  };
  discord.mockRejectedValueOnce(new Error(privateData));
  expect(await monitor(alarm)).toMatchObject({ delivery: 'failed', receipt: null });
  expect((await monitor(alarm)).receipt).toEqual({ sentAt: now, issues: ['heartbeat_missing'] });
  expect(discord).toHaveBeenCalledTimes(2);
  expect(JSON.stringify([payload(), console.error.mock.calls])).not.toContain(privateData);
});
