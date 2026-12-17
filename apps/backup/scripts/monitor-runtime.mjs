import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { convertV4MiniflareOptions, Miniflare, Response } from 'miniflare';

const dir = await mkdtemp(join(tmpdir(), 'backup-monitor-'));
const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
const role = encode({ role: 'file_backup_monitor', exp: Math.floor(Date.now() / 1000) + 600 });
const bindings = {
  MONITOR_TOKEN: encode({ alg: 'HS256' }) + '.' + role + '.test',
  SUPABASE_URL: 'https://db.example.test',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  DISCORD_BACKUP_WEBHOOK: 'https://discord.example.test/report',
  HEARTBEAT_URL: 'https://heartbeat.example.test/success',
};

let count = 10;
let discordStatus = 204;
let pings = 0;
let reads = 0;
const messages = [];

function observe() {
  return {
    // Each read is later than the last even when two polls share a millisecond.
    observedAt: new Date(Date.now() - 1000 + reads++).toISOString(),
    versionCount: count,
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
}

const start = (approval) =>
  new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: '.wrangler/monitor/monitor.js',
      compatibilityDate: '2026-12-17',
      durableObjects: { MONITOR: { className: 'BackupMonitor', useSQLite: true } },
      resourcePersistencePath: dir,
      bindings: approval ? { ...bindings, APPROVED_INCIDENT: approval } : bindings,
      async outboundService(request) {
        if (request.url === bindings.SUPABASE_URL + '/rest/v1/rpc/file_backup_health')
          return Response.json(observe());
        if (request.url === bindings.DISCORD_BACKUP_WEBHOOK) {
          messages.push((await request.json()).content);
          return new Response(null, { status: discordStatus });
        }
        if (request.url === bindings.HEARTBEAT_URL) {
          pings++;
          return new Response(null, { status: 204 });
        }
        throw new Error('Unexpected request');
      },
    })
  );

function stubFor(namespace) {
  return namespace.get(namespace.idFromName('backups'));
}

let mf = start();
try {
  let stub = stubFor(await mf.getDurableObjectNamespace('MONITOR'));
  const startedAt = new Date().toISOString();
  await stub.record({ syntheticCopy: { status: 'verified', startedAt, checkedAt: startedAt } });
  await stub.poll();
  assert.match(messages[0], /missing_baseline/);
  assert.match(messages[0], /coverage_unavailable/);
  assert.doesNotMatch(messages[0], /synthetic_unverified/);
  assert.equal(pings, 1);
  const [, approval] = /APPROVED_INCIDENT to `(.+)`/.exec(messages[0]);
  await mf.dispose();

  mf = start(approval);
  stub = stubFor(await mf.getDurableObjectNamespace('MONITOR'));
  await stub.poll();
  assert.doesNotMatch(messages[1], /missing_baseline/);
  assert.doesNotMatch(messages[1], /synthetic_unverified/);
  count = 9;
  discordStatus = 500;
  await assert.rejects(stub.poll(), /Backup monitor poll failed/);
  assert.match(messages[2], /counters_rewound/);
  assert.equal(pings, 2);
  await mf.dispose();

  count = 10;
  discordStatus = 204;
  mf = start(approval);
  const worker = await mf.getWorker();
  assert.equal((await worker.scheduled()).outcome, 'ok');
  assert.match(messages[3], /counters_rewound/);
  assert.equal(pings, 3);
} finally {
  await mf.dispose();
  await rm(dir, { recursive: true, force: true });
}
