import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { BackupMonitor } from '../src/monitor.ts';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(ctx, env) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

const now = '2026-12-17T10:00:00.123000+00:00';
const future = '2026-12-17T10:00:00.123001Z';
const cutoff = '2026-12-16T08:00:00.123000Z';
const expired = '2026-12-16T08:00:00.122999Z';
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
  checkedAt: '2026-12-09T10:00:00.123000Z',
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
  observedAt: '2026-12-17T09:55:00.123Z',
  pendingCopies: 0,
  oldestPendingAt: null,
};

const today = {
  status: 'healthy',
  checkedAt: now,
  missingRuns: 1,
  latestScheduledAt: '2026-12-17T01:17:00Z',
  latestUploadedAt: '2026-12-17T01:18:00Z',
};
const privateData = 'private/path/@everyone';
const encode = (value) => btoa(JSON.stringify(value)).replace(/=+$/, '');
const env = {
  SUPABASE_URL: 'https://db.example.test',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  MONITOR_TOKEN:
    encode({ alg: 'HS256' }) +
    '.' +
    encode({ role: 'file_backup_monitor', exp: Math.floor(Date.parse(now) / 1000) + 86400 }) +
    '.test',
  EVIDENCE_URL: 'https://evidence.example.test/latest',
  EVIDENCE_TOKEN: privateData,
  DISCORD_BACKUP_WEBHOOK: 'https://discord.example.test/' + privateData,
  HEARTBEAT_URL: 'https://heartbeat.example.test/' + privateData,
};
const ledger = vi.fn();
const discord = vi.fn();
const ping = vi.fn();
const evidence = vi.fn();
let receipts;
let saved;
let monitor;

function restart(changes = {}) {
  const storage = {
    kv: { get: () => structuredClone(saved), put: (_, value) => (saved = structuredClone(value)) },
    sync: vi.fn(),
  };
  return new BackupMonitor({ storage }, { ...env, ...changes });
}

function payload() {
  return JSON.parse(discord.mock.lastCall[1].body);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', (url, init) => {
    if (url === env.SUPABASE_URL + '/rest/v1/rpc/file_backup_health') return ledger(url, init);
    if (url === env.DISCORD_BACKUP_WEBHOOK) return discord(url, init);
    if (url === env.HEARTBEAT_URL) return ping(url, init);
    if (url === env.EVIDENCE_URL) return evidence(url, init);
    throw new Error('Unexpected request');
  });
  ledger.mockImplementation(async () => Response.json(observation));
  discord.mockImplementation(async () => new Response(null, { status: 204 }));
  ping.mockImplementation(async () => new Response(null, { status: 204 }));
  evidence.mockImplementation(async () => Response.json(receipts));
  receipts = {
    reconciliation: verified,
    verifiedCutoff: cutoff,
    syntheticCopy: probe,
    restoreSample: sample,
    exports: { ...today },
  };
  saved = undefined;
  monitor = restart();
  monitor.approveBaseline(baseline, []);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it('posts one summary, keeps historical misses informational and pings independently on suppression', async () => {
  ledger.mockImplementationOnce(async () =>
    Response.json({ ...observation, priority: { due: 1, onTime: 0 } })
  );
  await monitor.poll();
  expect(saved.receipt.issues).toEqual([]);
  expect(evidence).toHaveBeenCalledWith(
    env.EVIDENCE_URL,
    expect.objectContaining({
      headers: { Authorization: 'Bearer ' + privateData },
      redirect: 'manual',
      cache: 'no-store',
      signal: expect.any(AbortSignal),
    })
  );
  expect(payload().allowed_mentions).toEqual({ parse: [] });
  for (const field of [
    'Daily backup summary',
    observation.oldestPendingAt,
    today.latestUploadedAt,
    'Missing exports (7 nights): 1',
    snapshotId,
    cutoff,
    '0/1 on time (missed)',
    'none due',
  ])
    expect(payload().content).toContain(field);
  expect(payload().content).not.toContain(privateData);
  receipts.exports.missingRuns = 2;
  ledger.mockResolvedValueOnce(Response.json({ ...observation, observedAt: future }));
  await restart().poll();
  expect(discord).toHaveBeenCalledOnce();
  expect(ping).toHaveBeenCalledTimes(2);
  expect(ping).toHaveBeenCalledWith(env.HEARTBEAT_URL, {
    method: 'POST',
    redirect: 'manual',
    signal: expect.any(AbortSignal),
  });
});

it.each([
  ['verifiedCutoff', null, 'cutoff_unverified'],
  ['verifiedCutoff', now, 'cutoff_unverified'],
  ['reconciliation', null, 'coverage_unavailable'],
  ['reconciliation', { status: 'failed', snapshotId, verifiedCutoff: null }, 'coverage_failed'],
  ['reconciliation', { status: 'disabled', snapshotId, verifiedCutoff: null }, 'coverage_disabled'],
  ['reconciliation', { ...verified, errors: 1 }, 'coverage_unavailable'],
  ['reconciliation', { ...verified, gapPositions: [1] }, 'coverage_unavailable'],
  ['reconciliation', { ...verified, verifiedVersions: 0 }, 'coverage_unavailable'],
  ['reconciliation', { ...verified, verifiedVersions: 4 }, 'coverage_unavailable'],
  ['reconciliation', { ...verified, snapshotId: privateData }, 'coverage_unavailable'],
  ['reconciliation', { ...verified, path: privateData }, 'coverage_unavailable'],
  ['syntheticCopy', { ...probe, startedAt: expired }, 'synthetic_unverified'],
  ['syntheticCopy', { ...probe, checkedAt: future }, 'synthetic_unverified'],
  ['syntheticCopy', { ...probe, checkedAt: expired }, 'synthetic_unverified'],
  ['syntheticCopy', { ...probe, status: 'failed' }, 'synthetic_unverified'],
  ['syntheticCopy', { ...probe, file: privateData }, 'synthetic_unverified'],
  ['restoreSample', { ...sample, checkedAt: '2026-12-09T10:00:00.122999Z' }, 'restore_unverified'],
  ['restoreSample', { ...sample, checkedAt: future }, 'restore_unverified'],
  ['restoreSample', { ...sample, checked: 0 }, 'restore_unverified'],
  ['restoreSample', { ...sample, failures: 1 }, 'restore_unverified'],
  ['restoreSample', { ...sample, status: 'failed' }, 'restore_unverified'],
  ['restoreSample', { ...sample, checked: 11 }, 'restore_unverified'],
  ['exports', { ...today, checkedAt: '2026-12-17T09:55:00Z' }, 'exports_unavailable'],
  ['exports', { ...today, checkedAt: '2026-12-17T10:00:05.123001Z' }, 'exports_unavailable'],
  ['exports', { ...today, latestUploadedAt: null }, 'exports_unavailable'],
  ['exports', { ...today, latestUploadedAt: '2026-12-17T01:15:00Z' }, 'exports_unavailable'],
  ['exports', { ...today, missingRuns: 7 }, 'exports_unavailable'],
  ['exports', { ...today, status: 'missing' }, 'exports_unavailable'],
  [
    'exports',
    {
      ...today,
      status: 'missing',
      latestScheduledAt: null,
      latestUploadedAt: null,
      missingRuns: 7,
    },
    'exports_missing',
  ],
])('rejects unusable %s evidence %j', async (key, value, issue) => {
  receipts[key] = value;
  await monitor.poll();
  expect(saved.receipt.issues).toEqual([issue]);
  expect(saved.baseline).toEqual(observation);
  expect(JSON.stringify([saved, payload(), console.error.mock.calls])).not.toContain(privateData);
});

it.each([expired, future])('rejects matching but unusable cutoff %s', async (verifiedCutoff) => {
  receipts.reconciliation = { ...verified, verifiedCutoff };
  receipts.verifiedCutoff = verifiedCutoff;
  await monitor.poll();
  expect(saved.receipt.issues).toEqual(['cutoff_unverified']);
});

it('reports counts alone for gaps and keeps the last verified cutoff', async () => {
  receipts.reconciliation = {
    ...verified,
    status: 'incomplete',
    itemCount: 100000,
    verifiedCutoff: null,
    errors: 2,
    gapPositions: [98765],
  };
  await monitor.poll();
  expect(saved.receipt.issues).toEqual(['coverage_incomplete']);
  const { content } = payload();
  expect(content).toContain('Coverage errors: 2');
  expect(content).toContain(snapshotId);
  expect(content).toContain(cutoff);
  expect(JSON.stringify([saved, payload()])).not.toContain('98765');
});

function advance(minutes, changes = {}) {
  const at = new Date(Date.parse(now) + minutes * 60_000);
  vi.setSystemTime(at);
  const observedAt = at.toISOString();
  ledger.mockImplementation(async () => Response.json({ ...baseline, observedAt, ...changes }));
  receipts = {
    ...receipts,
    reconciliation: { ...verified, verifiedCutoff: now },
    verifiedCutoff: now,
    syntheticCopy: { ...probe, startedAt: now },
    restoreSample: { ...sample, checkedAt: now },
    exports: { ...today, checkedAt: observedAt },
  };
}

it('announces latest missed export, changed issues, recovery and only one summary each UTC day', async () => {
  await monitor.poll();
  const missing = {
    ...today,
    status: 'missing',
    latestScheduledAt: '2026-12-16T01:17:00Z',
    latestUploadedAt: '2026-12-16T01:18:00Z',
  };
  for (let i = 5; i <= 70; i += 5) {
    advance(i);
    receipts.exports = { ...missing, checkedAt: new Date().toISOString() };
    await monitor.poll();
  }
  expect(discord).toHaveBeenCalledTimes(2);
  expect(payload().content).toContain('Backup alarm');
  expect(saved.receipt.issues).toEqual(['exports_missing']);
  advance(75);
  receipts.syntheticCopy = null;
  await monitor.poll();
  expect(saved.receipt.issues).toEqual(['synthetic_unverified']);
  advance(80);
  await monitor.poll();
  expect(payload().content).toContain('Backup recovered');
  expect(discord).toHaveBeenCalledTimes(4);
  advance(14 * 60);
  await monitor.poll();
  expect(payload().content).toContain('Backup alarm');
  expect(saved.receipt.issues).toEqual(['stale_baseline']);
  advance(14 * 60 + 5);
  await monitor.poll();
  expect(discord).toHaveBeenCalledTimes(5);
  advance(14 * 60 + 6);
  monitor.approveBaseline({ ...baseline, observedAt: new Date().toISOString() }, []);
  advance(14 * 60 + 10);
  await monitor.poll();
  expect(payload().content).toContain('Backup recovered');
});

it.each([
  ['counters_rewound', { versionCount: 99 }],
  ['mass_deletion', { deletionCount: 10 }],
])(
  'keeps %s after failed delivery and rebound until verified operator clearance',
  async (code, changes) => {
    await monitor.poll();
    advance(5, changes);
    discord.mockRejectedValueOnce(new Error(privateData));
    await expect(monitor.poll()).rejects.toThrow('Backup monitor poll failed');
    expect(saved).toMatchObject({ baseline: observation, loss: [code], receipt: { issues: [] } });
    expect(ping).toHaveBeenCalledOnce();
    monitor = restart();
    advance(10);
    await monitor.poll();
    expect(saved.receipt.issues).toEqual([code]);
    expect(payload().content).toContain('Backup alarm');
    advance(75);
    await monitor.poll();
    expect(saved.baseline).toEqual(observation);
    expect(discord).toHaveBeenCalledTimes(3);
    advance(76);
    const fresh = { ...baseline, observedAt: new Date().toISOString() };
    for (const invalid of [
      null,
      observation,
      { ...fresh, secret: privateData },
      { ...fresh, pendingCopies: 1 },
      { ...fresh, observedAt: '2026-12-17T11:17:00Z' },
    ])
      expect(() => monitor.approveBaseline(invalid, [code])).toThrow('Backup baseline refused');
    expect(() => monitor.approveBaseline(fresh, [])).toThrow('Backup baseline refused');
    monitor.approveBaseline(fresh, [code]);
    expect(() => monitor.approveBaseline(fresh, [code])).toThrow('Backup baseline refused');
    advance(80);
    await monitor.poll();
    expect(saved.loss).toEqual([]);
    expect(saved.receipt.issues).toEqual([]);
    expect(payload().content).toContain('Backup recovered');
    expect(JSON.stringify(console.error.mock.calls)).not.toContain(privateData);
  }
);

it('coalesces overlapping polls and persists loss before the clock or any other evidence can fail', async () => {
  const reading = Promise.withResolvers();
  const release = Promise.withResolvers();
  ledger.mockResolvedValueOnce(Response.json({ ...observation, versionCount: 99 }));
  evidence.mockImplementationOnce(async () => {
    reading.resolve();
    await release.promise;
    vi.setSystemTime(new Date(baseline.observedAt));
    return Response.json(receipts);
  });
  const first = monitor.poll();
  await reading.promise;
  expect(saved).toMatchObject({ baseline, loss: ['counters_rewound'], receipt: null });
  const second = monitor.poll();
  expect(() => monitor.approveBaseline(observation, ['counters_rewound'])).toThrow();
  release.resolve();
  await expect(Promise.all([first, second])).rejects.toThrow('Backup monitor poll failed');
  expect(ledger).toHaveBeenCalledOnce();
  expect(discord).not.toHaveBeenCalled();
  expect(ping).not.toHaveBeenCalled();
  advance(5);
  await restart().poll();
  expect(saved.receipt.issues).toEqual(['counters_rewound']);
});

it('does not silently bootstrap, replace stale evidence, or advance through invalid samples', async () => {
  expect(() => monitor.approveBaseline(observation, [])).toThrow('Backup baseline refused');
  saved = undefined;
  await monitor.poll();
  expect(saved.receipt.issues).toEqual(['missing_baseline']);
  expect(saved.baseline).toBeNull();
  advance(1);
  monitor.approveBaseline({ ...baseline, observedAt: new Date().toISOString() }, []);
  const approved = saved.baseline;
  advance(20);
  await monitor.poll();
  expect(saved.receipt.issues).toEqual(['stale_baseline']);
  ledger.mockResolvedValueOnce(Response.json({ ...observation, deletionCount: 101 }));
  await monitor.poll();
  expect(saved.receipt.issues).toEqual(['invalid_observation']);
  expect(payload().content).toContain('Oldest pending copy: unknown');
  ledger.mockResolvedValueOnce(Response.json(observation));
  await monitor.poll();
  expect(saved.receipt.issues).toEqual(['stale_observation']);
  expect(saved.baseline).toEqual(approved);
});

it('redacts malformed or unavailable evidence, refuses insecure destinations and never follows redirects', async () => {
  ledger.mockImplementation(async () => {
    throw new Error(privateData);
  });
  evidence
    .mockRejectedValueOnce(new Error(privateData))
    .mockResolvedValueOnce(new Response(privateData, { status: 302 }))
    .mockResolvedValueOnce(Response.json({ padding: 'x'.repeat(16384) }));
  for (let i = 0; i < 3; i++) {
    await monitor.poll();
    expect(saved.receipt.issues).toEqual(['missing_observation', 'evidence_unavailable']);
  }
  await restart({ EVIDENCE_URL: 'http://insecure.example.test' }).poll();
  expect(evidence).toHaveBeenCalledTimes(3);
  expect(discord).toHaveBeenCalledOnce();
  expect(JSON.stringify([saved, payload(), console.error.mock.calls])).not.toContain(privateData);
});

it('retries Discord errors but not a recorded post after an unsuccessful heartbeat', async () => {
  discord.mockResolvedValueOnce(new Response(privateData, { status: 302 }));
  await expect(monitor.poll()).rejects.toThrow('Backup monitor poll failed');
  expect(saved.receipt).toBeNull();
  expect(saved.baseline).toEqual(observation);
  expect(ping).not.toHaveBeenCalled();
  advance(5);
  ping.mockResolvedValueOnce(new Response(privateData, { status: 302 }));
  await expect(monitor.poll()).rejects.toThrow('Backup monitor poll failed');
  advance(10);
  await restart().poll();
  expect(discord).toHaveBeenCalledTimes(2);
  expect(ping).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(console.error.mock.calls)).not.toContain(privateData);
  advance(15);
  await expect(restart({ HEARTBEAT_URL: 'http://insecure.example.test' }).poll()).rejects.toThrow(
    'Backup monitor poll failed'
  );
  expect(ping).toHaveBeenCalledTimes(2);
});

it('sends one daily summary even if the same incident remains open at midnight', async () => {
  advance(14 * 60 - 5);
  await monitor.poll();
  expect(saved.receipt.issues).toEqual(['stale_baseline']);
  advance(14 * 60);
  await monitor.poll();
  expect(payload().content).toContain('Daily backup summary');
  expect(payload().content).toContain('stale_baseline');
  advance(14 * 60 + 5);
  await monitor.poll();
  expect(discord).toHaveBeenCalledTimes(2);
});

it('accepts verified empty coverage without relaxing the weekly sample', async () => {
  receipts.reconciliation = { ...verified, itemCount: 0, verifiedVersions: 0 };
  receipts.restoreSample = { ...sample, checked: 0 };
  await monitor.poll();
  expect(payload().content).toContain('restore_unverified');
  expect(payload().content).not.toContain('coverage_unavailable');
  expect(payload().content).toContain('Verified versions: 0');
});

it.each([true, false])(
  'alerts on renewed loss after clearance even across failed delivery (%s)',
  async (fail) => {
    advance(5, { deletionCount: 10 });
    await monitor.poll();
    expect(saved.loss).toEqual(['mass_deletion']);
    advance(6);
    monitor.approveBaseline(
      { ...baseline, observedAt: new Date().toISOString(), deletionCount: 10 },
      ['mass_deletion']
    );
    advance(10, { deletionCount: 20 });
    if (fail) {
      discord.mockRejectedValueOnce(new Error(privateData));
      await expect(monitor.poll()).rejects.toThrow('Backup monitor poll failed');
      monitor = restart();
      advance(15, { deletionCount: 20 });
    }
    await monitor.poll();
    expect(discord).toHaveBeenCalledTimes(fail ? 3 : 2);
    expect(payload().content).toContain('Backup alarm');
    expect(payload().content).toContain('mass_deletion');
    advance(20, { deletionCount: 20 });
    await monitor.poll();
    expect(discord).toHaveBeenCalledTimes(fail ? 3 : 2);
  }
);

it('allows a five second export reader clock lead', async () => {
  receipts.exports.checkedAt = '2026-12-17T10:00:05.123Z';
  await monitor.poll();
  expect(saved.receipt.issues).toEqual([]);
});

it('accepts a baseline from a database up to five seconds ahead', () => {
  saved = undefined;
  const approve = (observedAt, loss = []) =>
    monitor.approveBaseline({ ...baseline, observedAt }, loss);
  expect(() => approve(now, '')).toThrow('Backup baseline refused');
  expect(() => approve('2026-12-17T10:00:05.123001Z')).toThrow('Backup baseline refused');
  approve('2026-12-17T10:00:05.123Z');
  expect(saved.baseline.observedAt).toBe('2026-12-17T10:00:05.123Z');
});
