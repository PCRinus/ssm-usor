import assert from 'node:assert/strict';
import { Blob, Buffer } from 'node:buffer';
import console from 'node:console';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { json, text } from 'node:stream/consumers';
import { WritableStream } from 'node:stream/web';

import { copyFileBackup } from '../../backup/src/copy.ts';
import { listFileBackups, recoverFileBackup } from '../../backup/src/recovery.ts';
import { writeRetirement } from '../../backup/src/retention.ts';
import {
  BackupIntegrityError,
  encodeMetadata,
  manifestKey,
  objectKey,
  readRetirement,
  retirementKey,
} from '../../backup/src/storage.ts';
import { syntheticPdf } from '../../backup/src/synthetic-copy.ts';

const [, , work, action] = process.argv;
const original = `${work}/original.json`;
const fresh = `${work}/fresh.json`;
const primary = `${work}/primary.json`;

function pdf(id) {
  return Buffer.from(syntheticPdf(id)).toString();
}

function uploads(minutes) {
  const organization = '10000000-0000-4000-8000-000000000001';
  const client = randomUUID();
  return minutes.map((minute) => {
    const id = randomUUID();
    const body = pdf(id);
    if (action === 'new') writeFileSync(`${work}/${id}.pdf`, body, { flag: 'wx' });
    return [
      id,
      organization,
      client,
      createHash('sha256').update(body).digest('hex'),
      Buffer.byteLength(body),
      `2026-12-16T01:${minute}:00+00:00`,
    ].join(',');
  });
}

if (action === 'seed' || action === 'new') {
  const minutes = action === 'seed' ? [10, 11, 12, 13] : [41];
  writeFileSync(1, uploads(minutes).join('\n') + '\n');
  process.exit(0);
}

const rows = await json(process.stdin);
const resumed = action === 'backup' || action === 'restore-again';
assert.equal(rows.length, resumed ? 2 : action === 'archive' ? 4 : 3);
assert.ok(rows.every(Boolean), 'Missing or conflicting ledger entry for a ready upload');
const versions = rows.map((row) => ({
  organizationId: row.organization_id,
  versionId: row.version_id,
  sourceId: row.source_id,
  revision: row.revision,
  bucket: 'client-files',
  fileRole: row.file_role,
  path: row.path,
  sizeBytes: row.size_bytes,
  contentType: 'application/pdf',
  sha256: row.sha256,
  committedAt: row.committed_at,
}));
const [lost, changed, deleted] = versions;

function deletion(version) {
  return {
    organizationId: version.organizationId,
    versionId: version.versionId,
    reason: 'deleted',
    retiredAt: '2026-12-16T01:30:00Z',
  };
}

function archive() {
  const objects = {};
  for (const version of versions) {
    objects[manifestKey(version)] = encodeMetadata(version);
    objects[objectKey(version)] = pdf(version.sourceId);
  }
  objects[retirementKey(deleted)] = encodeMetadata(deletion(deleted));
  const current = { [changed.path]: 'newer work' };
  writeFileSync(original, JSON.stringify({ objects, current }), { flag: 'wx' });
}

function inventory(objects) {
  return {
    async *list(prefix) {
      for (const key of Object.keys(objects)) if (key.startsWith(prefix)) yield key;
    },
    async get(key) {
      return Object.hasOwn(objects, key) ? new Blob([objects[key]]).stream() : null;
    },
  };
}

function store(objects) {
  return {
    ...inventory(objects),
    async createIfAbsent(key, stream, size, sha256) {
      const body = await text(stream);
      assert.equal(Buffer.byteLength(body), size);
      assert.equal(createHash('sha256').update(body).digest('hex'), sha256);
      objects[key] ??= body;
    },
  };
}

async function readPdf(reader, version) {
  const chunks = [];
  await recoverFileBackup(
    reader,
    version,
    new WritableStream({
      write: (chunk) => chunks.push(chunk),
    })
  );
  return Buffer.concat(chunks).toString();
}

async function recover(reader, current) {
  const missingRows = [];
  for await (const entry of listFileBackups(reader, lost.organizationId)) {
    if ('error' in entry) throw entry.error;
    if (!versions.some((v) => v.versionId === entry.manifest.versionId))
      missingRows.push(entry.manifest);
  }
  assert.equal(missingRows.length, 1);
  const [later] = missingRows;
  assert.equal(later.committedAt, '2026-12-16T01:13:00.123456+00:00');
  assert.equal(await readPdf(reader, later), pdf(later.sourceId));
  assert.equal(await readRetirement(reader, later), null);

  const point = versions.at(-1).committedAt;
  const staged = new Map();
  for (const version of versions) {
    staged.set(version.path, await readPdf(reader, version));
    const retirement = await readRetirement(reader, version);
    if (retirement && version !== deleted) throw new BackupIntegrityError('Unexpected retirement');
    if (retirement) {
      assert.deepEqual(retirement, deletion(deleted));
      staged.delete(version.path);
    }
  }
  if (staged.has(deleted.path)) throw new BackupIntegrityError('Missing deletion marker');
  for (const [path, bytes] of staged) {
    if (!current.has(path)) current.set(path, bytes);
  }
  return { point, later };
}

async function backup() {
  const [survivor, added] = versions;
  const { objects: old } = JSON.parse(readFileSync(original, 'utf8'));
  const sources = new Map(JSON.parse(readFileSync(primary, 'utf8')));
  assert.deepEqual([...sources.keys()], [survivor.path]);
  assert.equal(added.committedAt, '2026-12-16T01:41:00.123456+00:00');
  sources.set(added.path, readFileSync(`${work}/${added.sourceId}.pdf`));

  const objects = {};
  for (const manifest of versions) {
    await assert.rejects(readPdf(inventory(old), manifest), /Missing manifest/);
    const result = await copyFileBackup(
      { versionId: manifest.versionId },
      {
        ledger: {
          claim: async () => ({
            organizationId: manifest.organizationId,
            manifest,
            token: 'lease',
          }),
          complete: async () => true,
        },
        openSource: async () => new Blob([sources.get(manifest.path)]).stream(),
        store: store(objects),
      }
    );
    assert.equal(result, 'verified');
  }
  writeFileSync(fresh, JSON.stringify(objects), { flag: 'wx' });
}

async function restoreAgain() {
  const reader = inventory(JSON.parse(readFileSync(fresh, 'utf8')));
  const keys = await Array.fromAsync(reader.list('files/'));
  assert.deepEqual(keys.sort(), versions.flatMap((v) => [manifestKey(v), objectKey(v)]).sort());
  for (const version of versions) {
    assert.equal(await readRetirement(reader, version), null);
    assert.equal(await readPdf(reader, version), pdf(version.sourceId));
  }
  console.log('Recovered the surviving and new PDFs from the fresh generation alone.');
}

if (action === 'archive') {
  archive();
} else if (action === 'backup') {
  await backup();
} else if (action === 'restore-again') {
  await restoreAgain();
} else if (action === 'recover') {
  const { objects, current } = JSON.parse(readFileSync(original, 'utf8'));
  const destination = new Map(Object.entries(current));
  const { point, later } = await recover(inventory(objects), destination);
  assert.equal(point, '2026-12-16T01:12:00.123456+00:00');
  assert.equal(destination.get(lost.path), pdf(lost.sourceId));
  assert.equal(destination.get(changed.path), 'newer work');
  assert.ok(!destination.has(deleted.path));
  assert.ok(!destination.has(later.path));
  writeFileSync(primary, JSON.stringify([[lost.path, destination.get(lost.path)]]), { flag: 'wx' });
  writeFileSync(`${work}/withhold`, `${changed.sourceId} ${deleted.sourceId}\n`, { flag: 'wx' });
  console.log('One post-export PDF survived without its database row and stayed unpublished.');
  console.log(
    `Synthetic consistent point ${point}, 3 matched versions verified. Newer work and deletion preserved.`
  );
} else {
  assert.equal(action, 'faults');
  const { objects, current } = JSON.parse(readFileSync(original, 'utf8'));
  const replay = { ...objects };
  await assert.rejects(
    writeRetirement(store(replay), {
      ...deletion(deleted),
      retiredAt: '2026-12-16T01:40:00Z',
    }),
    /Retirement mismatch/
  );
  assert.deepEqual(replay, objects);
  for (const [key, replacement, message] of [
    [manifestKey({ ...lost, versionId: randomUUID() }), '{', 'Invalid manifest'],
    [manifestKey(lost), null, 'Missing manifest'],
    [
      manifestKey(changed),
      encodeMetadata({ ...changed, sha256: lost.sha256 }),
      'Manifest mismatch',
    ],
    [objectKey(changed), null, 'Missing object'],
    [objectKey(deleted), objects[objectKey(lost)], 'File digest mismatch'],
    [retirementKey(lost), encodeMetadata(deletion(lost)), 'Unexpected retirement'],
    [retirementKey(deleted), null, 'Missing deletion marker'],
    [
      retirementKey(deleted),
      encodeMetadata({
        ...JSON.parse(objects[retirementKey(deleted)]),
        versionId: lost.versionId,
      }),
      'Mismatched retirement',
    ],
  ]) {
    const damaged = { ...objects };
    if (replacement === null) delete damaged[key];
    else damaged[key] = replacement;
    const untouched = new Map(Object.entries(current));
    await assert.rejects(
      recover(inventory(damaged), untouched),
      (error) => error instanceof BackupIntegrityError && error.message === message
    );
    assert.deepEqual(untouched, new Map(Object.entries(current)));
  }
  console.log('Missing or conflicting evidence and corrupt bytes blocked recovery without writes.');
}
