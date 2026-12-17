import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { readExportHealth } from '../src/export-health.ts';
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
const ahead = '2026-12-17T10:00:05.123Z';
const future = '2026-12-17T10:00:05.123001Z';
const cutoff = '2026-12-16T08:00:00.123000Z';
const expired = '2026-12-16T08:00:00.122999Z';
const snapshotId = 'c142cbdd-19e9-45f4-988a-25b17aa2edcc';
const verified = {
  startedAt: cutoff,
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
const receipts = {
  reconciliation: verified,
  delivery: probe,
  restoreSample: sample,
  exports: today,
};
const privateData = 'private/path/@everyone';
const encode = (value) => btoa(JSON.stringify(value)).replace(/=+$/, '');
function monitorToken(days) {
  return (
    encode({ alg: 'HS256' }) +
    '.' +
    encode({
      role: 'file_backup_monitor',
      exp: Math.floor(Date.parse(now) / 1000) + days * 86400,
    }) +
    '.test'
  );
}

const env = {
  SUPABASE_URL: 'https://db.example.test',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  MONITOR_TOKEN: monitorToken(180),
  DISCORD_BACKUP_WEBHOOK: 'https://discord.example.test/' + privateData,
  HEARTBEAT_URL: 'https://heartbeat.example.test/' + privateData,
};
const ledger = vi.fn();
const discord = vi.fn();
const ping = vi.fn();
let saved;
let monitor;

function restart(changes = {}) {
  const kv = {
    get: (key) => structuredClone(saved.get(key)),
    put: (key, value) => saved.set(key, structuredClone(value)),
  };
  monitor = new BackupMonitor({ storage: { kv } }, { ...env, ...changes });
}

const state = () => saved.get('state');
const issues = () => state().delivered.issues;
const payload = () => JSON.parse(discord.mock.lastCall[1].body);
const exposed = () => JSON.stringify([...saved, payload(), console.error.mock.calls]);

function advance(minutes, changes = {}, refresh = true) {
  const at = new Date(Date.parse(now) + minutes * 60_000);
  vi.setSystemTime(at);
  const observedAt = at.toISOString();
  ledger.mockImplementation(async () => Response.json({ ...baseline, observedAt, ...changes }));
  if (!refresh) return;
  monitor.record({
    reconciliation: { ...verified, verifiedCutoff: now },
    delivery: { ...probe, startedAt: observedAt, checkedAt: observedAt },
    restoreSample: { ...sample, checkedAt: now },
    exports: { ...today, checkedAt: observedAt },
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', (url, init) => {
    if (url === env.SUPABASE_URL + '/rest/v1/rpc/file_backup_health') return ledger(url, init);
    if (url === env.DISCORD_BACKUP_WEBHOOK) return discord(url, init);
    if (url === env.HEARTBEAT_URL) return ping(url, init);
    throw new Error('Unexpected request');
  });
  ledger.mockImplementation(async () => Response.json(observation));
  discord.mockImplementation(async () => new Response(null, { status: 204 }));
  ping.mockImplementation(async () => new Response(null, { status: 204 }));
  saved = new Map([['state', { baseline, incident: null, delivered: null }]]);
  restart();
  monitor.record(receipts);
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
  expect(issues()).toEqual([]);
  expect(payload().allowed_mentions).toEqual({ parse: [] });
  for (const field of [
    'Daily backup summary',
    'Ledger now: 100 versions, 0 deletions',
    observation.oldestPendingAt,
    today.latestUploadedAt,
    'Missing exports (7 nights): 1',
    snapshotId,
    cutoff,
    'Reconciliations: 1/1 verified',
    '0/1 on time (missed)',
    'none due',
  ])
    expect(payload().content).toContain(field);
  expect(payload().content).not.toContain(privateData);
  expect(payload().content).not.toContain('APPROVED_INCIDENT');
  restart();
  monitor.record({ exports: { ...today, missingRuns: 2 } });
  ledger.mockResolvedValueOnce(
    Response.json({ ...observation, observedAt: '2026-12-17T10:00:00.123001Z' })
  );
  await monitor.poll();
  expect(discord).toHaveBeenCalledOnce();
  expect(ping).toHaveBeenCalledTimes(2);
  expect(ping).toHaveBeenCalledWith(env.HEARTBEAT_URL, {
    method: 'POST',
    redirect: 'manual',
    signal: expect.any(AbortSignal),
  });
});

it.each([
  ['reconciliation', null, 'coverage_unavailable'],
  [
    'reconciliation',
    { status: 'failed', startedAt: now, capturedAt: cutoff, snapshotId, verifiedCutoff: null },
    'coverage_failed',
  ],
  [
    'reconciliation',
    { status: 'disabled', startedAt: now, snapshotId, verifiedCutoff: null },
    'coverage_disabled',
  ],
  ['reconciliation', { ...verified, verifiedCutoff: future }, 'coverage_unavailable'],
  ['reconciliation', { ...verified, errors: 1 }, 'coverage_unavailable'],
  ['reconciliation', { ...verified, gapPositions: [1] }, 'coverage_unavailable'],
  ['reconciliation', { ...verified, verifiedVersions: 0 }, 'coverage_unavailable'],
  ['reconciliation', { ...verified, verifiedVersions: 4 }, 'coverage_unavailable'],
  ['reconciliation', { ...verified, snapshotId: privateData }, 'coverage_unavailable'],
  ['reconciliation', { ...verified, path: privateData }, 'coverage_unavailable'],
  ['delivery', null, 'delivery_unverified'],
  ['delivery', { ...probe, checkedAt: future }, 'delivery_unverified'],
  ['delivery', { ...probe, startedAt: now, checkedAt: cutoff }, 'delivery_unverified'],
  ['delivery', { ...probe, status: 'failed' }, 'delivery_unverified'],
  ['delivery', { ...probe, file: privateData }, 'delivery_unverified'],
  ['restoreSample', { ...sample, checkedAt: future }, 'restore_unverified'],
  ['restoreSample', { ...sample, checked: 0 }, 'restore_unverified'],
  ['restoreSample', { ...sample, failures: 1 }, 'restore_unverified'],
  ['restoreSample', { ...sample, status: 'failed' }, 'restore_unverified'],
  ['restoreSample', { ...sample, checked: 11 }, 'restore_unverified'],
  ['exports', { status: 'unavailable', missingRuns: null }, 'exports_unavailable'],
  ['exports', { ...today, checkedAt: future }, 'exports_unavailable'],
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
])('lets an unusable %s result replace the last good one: %j', async (key, value, code) => {
  monitor.record({ [key]: value });
  await monitor.poll();
  expect(issues()).toEqual([code]);
  expect(state().baseline).toEqual(observation);
  expect(payload().content).toContain(`Last verified cutoff: ${cutoff}`);
  expect(exposed()).not.toContain(privateData);
});

it('keeps the nightly export check until the next deadline while other results expire', async () => {
  monitor.record({ exports: { ...today, checkedAt: '2026-12-17T01:47:00Z' } });
  await monitor.poll();
  expect(issues()).toEqual([]);
  const at = new Date(Date.parse(now) + 301_000);
  vi.setSystemTime(at);
  ledger.mockImplementation(async () =>
    Response.json({ ...baseline, observedAt: at.toISOString() })
  );
  await monitor.poll();
  expect(issues()).toEqual(['cutoff_unverified', 'delivery_unverified', 'restore_unverified']);
});

it('reports every check as unverified until its first result', async () => {
  saved.delete('reconciliations');
  for (const key of ['delivery', 'restoreSample', 'exports']) saved.delete(key);
  await monitor.poll();
  expect(issues()).toEqual([
    'exports_unavailable',
    'coverage_unavailable',
    'cutoff_unverified',
    'delivery_unverified',
    'restore_unverified',
  ]);
  expect(payload().content).toContain('Reconciliations: none');
});

it('reports counts alone for gaps and keeps the last verified cutoff', async () => {
  monitor.record({
    reconciliation: {
      ...verified,
      status: 'incomplete',
      capturedAt: cutoff,
      itemCount: 100000,
      verifiedCutoff: null,
      errors: 2,
      gapPositions: [98765],
    },
  });
  await monitor.poll();
  expect(issues()).toEqual(['coverage_incomplete']);
  const { content } = payload();
  expect(content).toContain('Coverage errors: 2');
  expect(content).toContain(snapshotId);
  expect(content).toContain(cutoff);
  expect(content).not.toContain('98765');
});

it('keeps the latest attempt per snapshot, fourteen runs and the newest verified cutoff', async () => {
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const run = (n, verifiedCutoff) =>
    monitor.record({
      reconciliation: { ...verified, startedAt: now, snapshotId: id(n), verifiedCutoff },
    });
  const history = () => saved.get('reconciliations');
  const failed = {
    status: 'failed',
    startedAt: cutoff,
    capturedAt: now,
    snapshotId: id(1),
    verifiedCutoff: null,
  };
  monitor.record({ reconciliation: failed });
  expect(history().runs[0]).toEqual({ at: now, report: failed });
  run(1, now);
  expect(history().runs.map(({ report }) => report.status)).toEqual(['verified', 'verified']);
  run(2, cutoff);
  expect(history().cutoff).toBe(now);
  monitor.record({ reconciliation: null });
  monitor.record({ reconciliation: null });
  const [latest, earlier] = history().runs;
  expect([latest.report, earlier.report]).toEqual([null, null]);
  for (let n = 3; n < 20; n++) run(n, expired);
  expect(history().runs).toHaveLength(14);
  expect(history().cutoff).toBe(now);
});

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
    monitor.record({ exports: { ...missing, checkedAt: new Date().toISOString() } });
    await monitor.poll();
  }
  expect(discord).toHaveBeenCalledTimes(2);
  expect(payload().content).toContain('Backup alarm');
  expect(issues()).toEqual(['exports_missing']);
  advance(75);
  const at = new Date().toISOString();
  monitor.record({ delivery: { startedAt: at, checkedAt: at, status: 'failed' } });
  await monitor.poll();
  expect(issues()).toEqual(['delivery_unverified']);
  advance(80);
  await monitor.poll();
  expect(payload().content).toContain('Backup recovered');
  expect(discord).toHaveBeenCalledTimes(4);
});

it.each([
  ['counters_rewound', { versionCount: 99 }, 'Ledger now: 99 versions, 0 deletions'],
  ['mass_deletion', { deletionCount: 10 }, 'Ledger now: 100 versions, 10 deletions'],
])(
  'keeps %s after failed delivery, a restart and a rebound until the operator names it',
  async (code, changes, counts) => {
    await monitor.poll();
    advance(5, changes);
    discord.mockRejectedValueOnce(new Error(privateData));
    await expect(monitor.poll()).rejects.toThrow('Backup monitor poll failed');
    const { id } = state().incident;
    expect(state()).toMatchObject({
      incident: { id, codes: [code], before: observation },
      delivered: { issues: [], incidentId: null },
    });
    expect(ping).toHaveBeenCalledOnce();
    restart();
    advance(10, changes);
    await monitor.poll();
    expect(issues()).toEqual([code]);
    for (const field of [
      'Backup alarm',
      'Ledger before the incident: 100 versions, 0 deletions',
      counts,
      `set APPROVED_INCIDENT to \`${id}\``,
    ])
      expect(payload().content).toContain(field);
    for (const [minutes, approval] of [
      [15, ''],
      [20, now],
      [25, state().baseline.observedAt],
    ]) {
      restart({ APPROVED_INCIDENT: approval });
      advance(minutes);
      await monitor.poll();
      expect(state().incident?.codes).toContain(code);
    }
    const latest = state().incident.id;
    restart({ APPROVED_INCIDENT: latest + '\n' });
    advance(30);
    await monitor.poll();
    expect(state().incident).toBeNull();
    expect(issues()).toEqual([]);
    expect(payload().content).toContain('Backup recovered');
    expect(JSON.stringify(console.error.mock.calls)).not.toContain(privateData);
  }
);

it.each([true, false])(
  'alerts on further loss even with the earlier incident approved (failed delivery: %s)',
  async (fail) => {
    advance(5, { deletionCount: 10 });
    await monitor.poll();
    const first = state().incident.id;
    restart({ APPROVED_INCIDENT: first });
    advance(10, { deletionCount: 20 });
    if (fail) {
      discord.mockRejectedValueOnce(new Error(privateData));
      await expect(monitor.poll()).rejects.toThrow('Backup monitor poll failed');
      advance(15, { deletionCount: 20 });
    }
    await monitor.poll();
    expect(discord).toHaveBeenCalledTimes(fail ? 3 : 2);
    expect(payload().content).toContain('Backup alarm');
    expect(state().incident.id).not.toBe(first);
    expect(state().incident.before).toEqual(baseline);
    expect(issues()).toEqual(['mass_deletion']);
    advance(20, { deletionCount: 20 });
    await monitor.poll();
    expect(discord).toHaveBeenCalledTimes(fail ? 3 : 2);
  }
);

it('requires approval for a first, lost or stale baseline', async () => {
  saved.delete('state');
  await monitor.poll();
  expect(issues()).toEqual(['missing_baseline']);
  expect(payload().content).toContain('Ledger before the incident: unknown');
  expect(state()).toMatchObject({ baseline: observation, incident: { before: null } });
  advance(5);
  await monitor.poll();
  expect(issues()).toEqual(['missing_baseline']);
  expect(discord).toHaveBeenCalledOnce();
  restart({ APPROVED_INCIDENT: state().incident.id });
  advance(10);
  await monitor.poll();
  expect(payload().content).toContain('Backup recovered');
  advance(26);
  await monitor.poll();
  expect(issues()).toEqual(['stale_baseline']);
  advance(31);
  await monitor.poll();
  expect(issues()).toEqual(['stale_baseline']);
  expect(discord).toHaveBeenCalledTimes(3);
  restart({ APPROVED_INCIDENT: state().incident.id });
  advance(120);
  ledger.mockRejectedValueOnce(new Error(privateData));
  await monitor.poll();
  expect(issues()).toEqual(['stale_baseline', 'missing_observation']);
  await monitor.poll();
  expect(issues()).toEqual(['stale_baseline']);
});

it('reports unusable observations without moving the baseline', async () => {
  advance(6);
  const at = Date.now();
  for (const [value, code] of [
    [null, 'missing_observation'],
    [{ ...observation, deletionCount: 101 }, 'invalid_observation'],
    [observation, 'stale_observation'],
    [{ ...observation, observedAt: new Date(at + 5001).toISOString() }, 'future_observation'],
  ]) {
    ledger.mockImplementationOnce(async () => Response.json(value));
    await monitor.poll();
    expect(issues()).toEqual([code]);
    expect(payload().content).toContain('Oldest pending copy: unknown');
    expect(state()).toMatchObject({ baseline, incident: null });
  }
  await monitor.poll();
  expect(issues()).toEqual([]);
  const latest = state().baseline;
  const earlier = { ...latest, observedAt: new Date(at - 1).toISOString(), versionCount: 99 };
  ledger.mockImplementationOnce(async () => Response.json(earlier));
  await monitor.poll();
  expect(issues()).toEqual(['unordered_samples']);
  expect(state().baseline).toEqual(latest);
});

it('coalesces overlapping polls and keeps a result recorded during one', async () => {
  const reading = Promise.withResolvers();
  const release = Promise.withResolvers();
  discord.mockImplementationOnce(async () => {
    reading.resolve();
    await release.promise;
    return new Response(null, { status: 204 });
  });
  const first = monitor.poll();
  await reading.promise;
  const second = monitor.poll();
  monitor.record({ restoreSample: { ...sample, status: 'failed', failures: 1 } });
  release.resolve();
  await Promise.all([first, second]);
  expect(ledger).toHaveBeenCalledOnce();
  expect(discord).toHaveBeenCalledOnce();
  expect(ping).toHaveBeenCalledOnce();
  ledger.mockImplementation(async () =>
    Response.json({ ...observation, observedAt: '2026-12-17T10:00:00.123001Z' })
  );
  await monitor.poll();
  expect(issues()).toEqual(['restore_unverified']);
});

it('stops and withholds the heartbeat on unreadable state instead of starting afresh', async () => {
  for (const [key, value] of [
    ['state', { baseline, delivered: null }],
    ['state', { baseline: { ...baseline, versionCount: -1 }, incident: null, delivered: null }],
    ['reconciliations', { runs: [] }],
  ]) {
    const good = saved.get(key);
    saved.set(key, value);
    await expect(monitor.poll()).rejects.toThrow('Backup monitor poll failed');
    saved.set(key, good);
  }
  expect(discord).not.toHaveBeenCalled();
  expect(ping).not.toHaveBeenCalled();
});

it('retries Discord errors but not a recorded post after an unsuccessful heartbeat', async () => {
  discord.mockResolvedValueOnce(new Response(privateData, { status: 302 }));
  await expect(monitor.poll()).rejects.toThrow('Backup monitor poll failed');
  expect(state()).toEqual({ baseline: observation, incident: null, delivered: null });
  expect(ping).not.toHaveBeenCalled();
  advance(5);
  ping.mockResolvedValueOnce(new Response(privateData, { status: 302 }));
  await expect(monitor.poll()).rejects.toThrow('Backup monitor poll failed');
  restart();
  advance(10);
  await monitor.poll();
  expect(discord).toHaveBeenCalledTimes(2);
  expect(ping).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(console.error.mock.calls)).not.toContain(privateData);
  restart({ HEARTBEAT_URL: 'http://insecure.example.test' });
  advance(15);
  await expect(monitor.poll()).rejects.toThrow('Backup monitor poll failed');
  expect(ping).toHaveBeenCalledTimes(2);
});

it('sends one daily summary even if the same incident remains open at midnight', async () => {
  advance(14 * 60 - 5);
  await monitor.poll();
  const { id } = state().incident;
  advance(14 * 60);
  await monitor.poll();
  for (const field of ['Daily backup summary', 'stale_baseline', id])
    expect(payload().content).toContain(field);
  advance(14 * 60 + 5);
  await monitor.poll();
  expect(discord).toHaveBeenCalledTimes(2);
});

it('accepts verified empty coverage without relaxing the weekly sample', async () => {
  monitor.record({
    reconciliation: { ...verified, itemCount: 0, verifiedVersions: 0 },
    restoreSample: { ...sample, checked: 0 },
  });
  await monitor.poll();
  expect(issues()).toEqual(['restore_unverified']);
  expect(payload().content).toContain('Verified versions: 0');
});

it('allows check jobs and the database a five second clock lead', async () => {
  monitor.record({
    reconciliation: { ...verified, verifiedCutoff: ahead },
    delivery: { ...probe, checkedAt: ahead },
    restoreSample: { ...sample, checkedAt: ahead },
    exports: { ...today, checkedAt: ahead },
  });
  ledger.mockResolvedValueOnce(Response.json({ ...observation, observedAt: ahead }));
  await monitor.poll();
  expect(issues()).toEqual([]);
});

it.each([
  ['stale_observation', -6],
  ['future_observation', 1],
])('keeps a rewind found in a %s across a rebound', async (code, offset) => {
  advance(5);
  const observedAt = new Date(Date.now() + offset * 60_000).toISOString();
  ledger.mockResolvedValueOnce(Response.json({ ...baseline, observedAt, versionCount: 90 }));
  await monitor.poll();
  expect(issues()).toContain(code);
  expect(issues()).toContain('counters_rewound');
  expect(state().baseline).toEqual(baseline);
  advance(10);
  restart();
  await monitor.poll();
  expect(issues()).toEqual(['counters_rewound']);
});

it('keeps an approved incident open until a fresh ordered reading confirms it', async () => {
  advance(5, { versionCount: 90 });
  await monitor.poll();
  const { id } = state().incident;
  restart({ APPROVED_INCIDENT: id });
  ledger.mockRejectedValueOnce(new Error(privateData));
  await monitor.poll();
  expect(state().incident?.id).toBe(id);
  await monitor.poll();
  expect(state().incident?.id).toBe(id);
  advance(10);
  await monitor.poll();
  expect(state().incident).toBeNull();
});

it('refuses to combine an earlier report with a newer verified cutoff', async () => {
  monitor.record({ reconciliation: { ...verified, verifiedCutoff: now } });
  monitor.record({ reconciliation: { ...verified, verifiedCutoff: expired } });
  await monitor.poll();
  expect(issues()).toContain('cutoff_unverified');
});

it('records loss before refusing a backwards clock, then retries without a false recovery', async () => {
  await monitor.poll();
  advance(5);
  ledger.mockImplementationOnce(async () => {
    vi.setSystemTime(new Date(Date.parse(now) - 60000));
    return Response.json({ ...baseline, observedAt: '2026-12-17T10:05:00Z', versionCount: 90 });
  });
  await expect(monitor.poll()).rejects.toThrow('Backup monitor poll failed');
  expect(discord).toHaveBeenCalledOnce();
  expect(ping).toHaveBeenCalledOnce();
  expect(state().incident.codes).toContain('counters_rewound');
  restart();
  advance(10);
  await monitor.poll();
  expect(issues()).toEqual(['counters_rewound']);
});

it('does not recover when an earlier snapshot is verified after a newer gap', async () => {
  const later = '2026-12-17T09:00:00Z';
  const earlier = { ...verified, verifiedCutoff: '2026-12-17T08:00:00Z' };
  monitor.record({
    ...receipts,
    reconciliation: earlier,
    delivery: { ...probe, startedAt: now },
    restoreSample: { ...sample, checkedAt: now },
  });
  const gap = {
    ...verified,
    snapshotId: crypto.randomUUID(),
    status: 'incomplete',
    verifiedCutoff: null,
    capturedAt: later,
    startedAt: later,
    errors: 1,
    gapPositions: [1],
  };
  monitor.record({ reconciliation: gap });
  await monitor.poll();
  expect(issues()).toEqual(['coverage_incomplete']);
  restart();
  advance(5, {}, false);
  monitor.record({ reconciliation: { ...earlier, startedAt: new Date().toISOString() } });
  await monitor.poll();
  expect(issues()).toEqual(['coverage_incomplete']);
  expect(discord).toHaveBeenCalledOnce();
  advance(10, {}, false);
  monitor.record({
    reconciliation: {
      ...verified,
      snapshotId: gap.snapshotId,
      startedAt: new Date().toISOString(),
      verifiedCutoff: later,
    },
  });
  await monitor.poll();
  expect(issues()).toEqual([]);
  expect(payload().content).toContain('Backup recovered');
});

it.each([now, '2026-12-17T10:00:01Z'])(
  'keeps failures at %s on replay after restart',
  async (later) => {
    monitor.record({
      reconciliation: {
        status: 'failed',
        snapshotId,
        verifiedCutoff: null,
        capturedAt: cutoff,
        startedAt: later,
      },
      delivery: { ...probe, startedAt: later, checkedAt: later, status: 'failed' },
      restoreSample: { ...sample, checkedAt: later, status: 'failed', failures: 1 },
      exports: {
        ...today,
        checkedAt: later,
        status: 'missing',
        missingRuns: 7,
        latestScheduledAt: null,
        latestUploadedAt: null,
      },
    });
    restart();
    monitor.record({
      ...receipts,
      reconciliation: { ...verified, startedAt: now },
      restoreSample: { ...sample, checkedAt: now },
      delivery: { ...probe, startedAt: now },
    });
    await monitor.poll();
    expect(issues()).toEqual([
      'exports_missing',
      'coverage_failed',
      'delivery_unverified',
      'restore_unverified',
    ]);
  }
);

it('allows clearance after a far-future loss once the database clock is corrected', async () => {
  advance(5);
  ledger.mockResolvedValueOnce(
    Response.json({
      ...baseline,
      observedAt: '2099-12-17T10:05:00Z',
      versionCount: 90,
    })
  );
  await monitor.poll();
  expect(issues()).toContain('counters_rewound');
  expect(issues()).toContain('future_observation');
  expect(state().baseline).toEqual(baseline);
  restart({ APPROVED_INCIDENT: state().incident.id });
  advance(10);
  await monitor.poll();
  expect(state().incident).toBeNull();
  expect(payload().content).toContain('Backup recovered');
});

it('requires a new approval for even one more deletion during a mass deletion', async () => {
  advance(0, { versionCount: 1000 });
  await monitor.poll();
  advance(5, { versionCount: 1000, deletionCount: 100 });
  await monitor.poll();
  const first = state().incident.id;
  restart({ APPROVED_INCIDENT: first });
  advance(10, { versionCount: 1000, deletionCount: 101 });
  await monitor.poll();
  expect(issues()).toEqual(['mass_deletion']);
  const next = state().incident.id;
  expect(next).not.toBe(first);
  expect(payload().content).toContain(next);
  restart({ APPROVED_INCIDENT: next });
  advance(15, { versionCount: 1000, deletionCount: 101 });
  await monitor.poll();
  expect(state().incident).toBeNull();
});

it('ignores expired successes delivered after newer valid checks', async () => {
  const old = {
    delivery: { ...probe, startedAt: expired },
    restoreSample: { ...sample, checkedAt: '2026-12-09T10:00:00.122999Z' },
    exports: { ...today, checkedAt: '2026-12-17T01:46:59Z' },
  };
  monitor.record(old);
  await monitor.poll();
  expect(issues()).toEqual([]);
  for (const key of Object.keys(old)) saved.delete(key);
  monitor.record(old);
  ledger.mockResolvedValueOnce(Response.json({ ...observation, observedAt: ahead }));
  await monitor.poll();
  expect(issues()).toEqual(['exports_unavailable', 'delivery_unverified', 'restore_unverified']);
});

it('does not hide malformed results behind a fast producer clock', async () => {
  const fast = {
    reconciliation: { ...verified, startedAt: ahead, verifiedCutoff: ahead },
    delivery: { ...probe, startedAt: ahead, checkedAt: ahead },
    restoreSample: { ...sample, checkedAt: ahead },
    exports: { ...today, checkedAt: ahead },
  };
  monitor.record(fast);
  monitor.record({ reconciliation: null, delivery: null, restoreSample: null, exports: null });
  monitor.record(fast);
  await monitor.poll();
  expect(issues()).toEqual([
    'exports_unavailable',
    'coverage_unavailable',
    'delivery_unverified',
    'restore_unverified',
  ]);
});

it('ignores a delayed archive read failure after a newer healthy check', async () => {
  const store = { list: vi.fn().mockRejectedValue(new Error(privateData)) };
  const failed = await readExportHealth(store, '2026-12-17T09:00:00Z');
  monitor.record({ exports: failed });
  await monitor.poll();
  expect(issues()).toEqual([]);
  expect(exposed()).not.toContain(privateData);
});

it('warns once within thirty days of rotation and reports recovery after renewal', async () => {
  restart({ MONITOR_TOKEN: monitorToken(30) });
  await monitor.poll();
  expect(issues()).toEqual(['credentials_expiring']);
  expect(payload().content).toContain('2027-01-16');
  expect(exposed()).not.toContain(monitorToken(30));
  advance(5);
  await monitor.poll();
  expect(discord).toHaveBeenCalledOnce();
  restart();
  advance(10);
  await monitor.poll();
  expect(issues()).toEqual([]);
  expect(payload().content).toContain('Backup recovered');
});

it('reports an invalid monitor credential without exposing the value', async () => {
  restart({ MONITOR_TOKEN: privateData });
  await monitor.poll();
  expect(issues()).toEqual(['missing_observation', 'credentials_expiring']);
  expect(ledger).not.toHaveBeenCalled();
  expect(exposed()).not.toContain(privateData);
});

it('keeps a failed deployment alarm when a pre-deployment file is rechecked later', async () => {
  monitor.record({
    delivery: {
      status: 'failed',
      startedAt: '2026-12-17T09:55:00Z',
      checkedAt: '2026-12-17T09:56:00Z',
    },
  });
  restart();
  monitor.record({
    delivery: { status: 'verified', startedAt: '2026-12-17T09:30:00Z', checkedAt: now },
  });
  await monitor.poll();
  expect(issues()).toEqual(['delivery_unverified']);
});
