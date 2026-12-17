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
  EVIDENCE_URL: 'https://evidence.example.test/latest',
  EVIDENCE_TOKEN: 'test',
  DISCORD_BACKUP_WEBHOOK: 'https://discord.example.test/report',
  HEARTBEAT_URL: 'https://heartbeat.example.test/success',
};

function sample(age, versionCount) {
  return {
    observedAt: new Date(Date.now() - age).toISOString(),
    versionCount,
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

let count = 9;
let pings = 0;
const messages = [];
const start = () =>
  new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: '.wrangler/monitor/monitor.js',
      compatibilityDate: '2026-12-17',
      durableObjects: { MONITOR: { className: 'BackupMonitor', useSQLite: true } },
      resourcePersistencePath: dir,
      bindings,
      async outboundService(request) {
        if (request.url === bindings.SUPABASE_URL + '/rest/v1/rpc/file_backup_health')
          return Response.json(sample(1000, count));
        if (request.url === bindings.EVIDENCE_URL) return Response.json({});
        if (request.url === bindings.DISCORD_BACKUP_WEBHOOK) {
          messages.push((await request.json()).content);
          return new Response(null, { status: count === 9 ? 500 : 204 });
        }
        if (request.url === bindings.HEARTBEAT_URL) {
          pings++;
          return new Response(null, { status: 204 });
        }
        throw new Error('Unexpected request');
      },
    })
  );

let mf = start();
try {
  const namespace = await mf.getDurableObjectNamespace('MONITOR');
  const stub = namespace.get(namespace.idFromName('backups'));
  await stub.approveBaseline(sample(60000, 10), []);
  await assert.rejects(stub.poll(), /Backup monitor poll failed/);
  assert.match(messages[0], /counters_rewound/);
  assert.match(messages[0], /coverage_unavailable/);
  assert.equal(pings, 0);
  await mf.dispose();
  count = 10;
  mf = start();
  const worker = await mf.getWorker();
  assert.equal((await worker.scheduled()).outcome, 'ok');
  assert.match(messages[1], /counters_rewound/);
  assert.equal(pings, 1);
} finally {
  await mf.dispose();
  await rm(dir, { recursive: true, force: true });
}
