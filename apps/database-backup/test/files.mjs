import assert from 'node:assert/strict';
import { Blob, Buffer } from 'node:buffer';
import console from 'node:console';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { WritableStream } from 'node:stream/web';

import { recoverFileBackup } from '../../backup/src/recovery.ts';
import {
  BackupIntegrityError,
  encodeMetadata,
  manifestKey,
  objectKey,
  readRetirement,
  retirementKey,
} from '../../backup/src/storage.ts';
import { syntheticPdf } from '../../backup/src/synthetic-copy.ts';

const [, , file, action, started] = process.argv;
function pdf(id) {
  return Buffer.from(syntheticPdf(id)).toString();
}

function uploads() {
  const organization = '10000000-0000-4000-8000-000000000001';
  const client = randomUUID();
  return [10, 11, 12].map((minute) => {
    const id = randomUUID();
    const body = pdf(id);
    return {
      id,
      organization_id: organization,
      version_id: randomUUID(),
      path: `${organization}/${client}/${id}.pdf`,
      sha256: createHash('sha256').update(body).digest('hex'),
      size_bytes: Buffer.byteLength(body),
      ready_at: `2026-12-16T01:${minute}:00+00:00`,
    };
  });
}

const rows = action === 'archive' ? uploads() : JSON.parse(readFileSync(0, 'utf8'));
assert.equal(rows.length, 3);
const versions = rows.map((row) => ({
  organizationId: row.organization_id,
  versionId: row.version_id,
  sourceId: row.id,
  revision: 1,
  bucket: 'client-files',
  fileRole: 'client-file',
  path: row.path,
  sizeBytes: row.size_bytes,
  contentType: 'application/pdf',
  sha256: row.sha256,
  committedAt: row.ready_at,
}));
const [lost, changed, deleted] = versions;

function archive() {
  const objects = {};
  for (const version of versions) {
    objects[manifestKey(version)] = encodeMetadata(version);
    objects[objectKey(version)] = pdf(version.sourceId);
  }
  objects[retirementKey(deleted)] = encodeMetadata({
    organizationId: deleted.organizationId,
    versionId: deleted.versionId,
    reason: 'deleted',
    retiredAt: '2026-12-16T01:30:00Z',
  });
  const current = { [changed.path]: 'newer work' };
  writeFileSync(file, JSON.stringify({ objects, current }), { flag: 'wx' });
}

async function recover(objects, current) {
  const point = versions.at(-1).committedAt;
  const reader = {
    async get(key) {
      return Object.hasOwn(objects, key) ? new Blob([objects[key]]).stream() : null;
    },
  };
  const staged = new Map();
  for (const version of versions) {
    const chunks = [];
    await recoverFileBackup(
      reader,
      version,
      new WritableStream({
        write: (chunk) => chunks.push(chunk),
        close: () => staged.set(version.path, Buffer.concat(chunks).toString()),
      })
    );
    const retirement = await readRetirement(reader, version);
    if (retirement) {
      assert.equal(retirement.reason, 'deleted');
      assert.ok(Date.parse(retirement.retiredAt) > Date.parse(point));
      staged.delete(version.path);
    }
  }
  if (staged.has(deleted.path)) throw new BackupIntegrityError('Missing deletion marker');
  for (const [path, bytes] of staged) {
    if (!current.has(path)) current.set(path, bytes);
  }
  return point;
}

if (action === 'archive') {
  archive();
  for (const row of rows) console.log(Object.values(row).join(','));
} else {
  assert.equal(action, 'recover');
  const { objects, current } = JSON.parse(readFileSync(file, 'utf8'));
  const destination = new Map(Object.entries(current));
  const point = await recover(objects, destination);
  assert.equal(Date.parse(point), Date.parse('2026-12-16T01:12:00Z'));
  assert.equal(destination.get(lost.path), pdf(lost.sourceId));
  assert.equal(destination.get(changed.path), 'newer work');
  assert.ok(!destination.has(deleted.path));
  const elapsedMs = (process.hrtime.bigint() - BigInt(started)) / 1_000_000n;

  for (const [key, replacement, message] of [
    [manifestKey(lost), null, 'Missing manifest'],
    [
      manifestKey(changed),
      encodeMetadata({ ...changed, sha256: lost.sha256 }),
      'Manifest mismatch',
    ],
    [objectKey(changed), null, 'Missing object'],
    [objectKey(deleted), objects[objectKey(lost)], 'File digest mismatch'],
    [retirementKey(deleted), null, 'Missing deletion marker'],
  ]) {
    const damaged = { ...objects };
    if (replacement === null) delete damaged[key];
    else damaged[key] = replacement;
    const untouched = new Map(Object.entries(current));
    await assert.rejects(
      recover(damaged, untouched),
      (error) => error instanceof BackupIntegrityError && error.message === message
    );
    assert.deepEqual(untouched, new Map(Object.entries(current)));
  }
  console.log('Missing or conflicting evidence and corrupt bytes blocked recovery without writes.');
  console.log(
    `Synthetic consistent point ${point}, 3 versions verified. Newer work and deletion preserved.`
  );
  console.log(
    `Isolated database and file recovery ${elapsedMs} ms. Detection and operator delay unmeasured.`
  );
}
