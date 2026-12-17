import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { r2 } from '../src/r2.ts';
import { readRestoreInventory, reconcileSnapshot } from '../src/reconcile.ts';
import { verifyRestoreSample } from '../src/restore-sample.ts';
import { manifestKey, objectKey } from '../src/storage.ts';

export async function interruptReconciliation({ env, sql, bucket, publish }) {
  const snapshotId = randomUUID();
  const { get, head } = r2(bucket);
  const reader = { get };
  const scan = async (id) => {
    const { startedAt, ...result } = await reconcileSnapshot(env, id, reader);
    assert.equal(new Date(startedAt).toISOString(), startedAt);
    return result;
  };
  const versions = () =>
    sql('select version_id from private.file_backup_versions order by version_id')
      .split('\n')
      .filter(Boolean);
  const cutoff = (id) =>
    JSON.parse(
      sql(
        `set timezone = 'UTC'; select to_json(cutoff) from private.file_backup_snapshots where id = '${id}'`
      )
    );

  assert.deepEqual(await scan(snapshotId), {
    status: 'disabled',
    snapshotId,
    verifiedCutoff: null,
  });
  assert.deepEqual(versions(), []);
  sql('insert into private.file_backup_deployment values(true)');

  const request = globalThis.fetch;
  let registered;
  let publication;
  globalThis.fetch = async (url, options) => {
    const response = await request(url, options);
    if (url !== env.SUPABASE_URL + '/rest/v1/rpc/register_snapshot_sheet' || !response.ok)
      return response;
    registered = await response.json();
    publication = publish();
    await publication;
    throw new Error('Lost registration response');
  };
  try {
    assert.deepEqual(await scan(snapshotId), {
      status: 'failed',
      capturedAt: cutoff(snapshotId),
      snapshotId,
      verifiedCutoff: null,
    });
  } finally {
    globalThis.fetch = request;
  }
  assert.equal(registered?.length, 2, 'Expected a committed registration for both PDFs');
  // The runner catches fetch errors, which would also hide a failed signature.
  const result = await publication;
  assert.equal(result.committed, true);
  const versionId = result.backup_version_id;
  const expected = [...registered.map((row) => row.version_id), versionId].sort();
  const originalCutoff = cutoff(snapshotId);
  assert.ok(originalCutoff);
  const pending = await scan(snapshotId);
  assert.equal(pending.status, 'incomplete');
  assert.equal(pending.verifiedCutoff, null);
  assert.equal(pending.itemCount, 3);
  assert.equal(pending.verifiedVersions, 0);
  assert.equal(pending.errors, 2);
  assert.deepEqual(versions(), expected);
  console.log(
    'Retried the original snapshot after a lost registration response and a live signature'
  );

  async function verifyCoverage(manifest) {
    const later = randomUUID();
    let latest;
    for (const [id, items, count] of [
      [snapshotId, 3, 2],
      [later, 5, 3],
    ]) {
      const attempt = await reconcileSnapshot(env, id, reader);
      if (id === later) latest = attempt;
      assert.deepEqual(attempt, {
        startedAt: new Date(attempt.startedAt).toISOString(),
        status: 'verified',
        snapshotId: id,
        verifiedCutoff: id === snapshotId ? originalCutoff : cutoff(later),
        itemCount: items,
        verifiedVersions: count,
        errors: 0,
        gapPositions: [],
      });
    }
    assert.deepEqual(versions(), expected);
    const keys = expected.flatMap((versionId) => {
      const version = { organizationId: manifest.organizationId, versionId };
      return [objectKey(version), manifestKey(version)];
    });
    assert.deepEqual((await bucket.list()).objects.map((object) => object.key).sort(), keys.sort());

    const nightlyId = randomUUID();
    const paths = sql('select path from private.file_backup_versions').split('\n');
    async function nightly() {
      const copies = [];
      const sources = [];
      const request = globalThis.fetch;
      globalThis.fetch = (url, options) => {
        // An unregistered candidate in the sheet folder has no proof and is still read.
        sources.push(...paths.filter((path) => String(url).endsWith('/' + path)));
        return request(url, options);
      };
      try {
        const report = await reconcileSnapshot(
          env,
          nightlyId,
          {
            head,
            get(key) {
              if (key.includes('/objects/')) copies.push(key);
              return get(key);
            },
          },
          'nightly',
          latest.verifiedCutoff
        );
        return { report, copies, sources };
      } finally {
        globalThis.fetch = request;
      }
    }
    const unread = await nightly();
    assert.equal(unread.report.status, 'verified');
    assert.equal(unread.report.verifiedVersions, 3);
    assert.equal(unread.report.verifiedCutoff, cutoff(nightlyId));
    assert.deepEqual([unread.copies, unread.sources], [[], []]);

    const restorable = await readRestoreInventory(env, latest);
    async function sample(status, failures) {
      const result = await verifyRestoreSample(reader, latest, restorable);
      assert.equal(result.status, status);
      assert.equal(result.checked, 3);
      assert.equal(result.failures, failures);
      return result;
    }
    await sample('verified', 0);
    const key = objectKey(manifest);
    const copy = await (await bucket.get(key)).arrayBuffer();
    await bucket.delete(key);
    await sample('failed', 1);
    const position = sql(`select position from private.file_backup_snapshot_items
      where snapshot_id = '${later}' and kind = 'file'`);
    assert.deepEqual(await scan(later), {
      status: 'incomplete',
      capturedAt: cutoff(later),
      snapshotId: later,
      verifiedCutoff: null,
      itemCount: 5,
      verifiedVersions: 2,
      errors: 1,
      gapPositions: [Number(position)],
    });
    assert.equal((await scan(snapshotId)).verifiedCutoff, originalCutoff);
    assert.equal((await nightly()).report.status, 'incomplete');
    await bucket.put(key, copy);
    // This copy has no provider SHA-256, so the nightly check has to read it.
    const reread = await nightly();
    assert.equal(reread.report.status, 'verified');
    assert.deepEqual(reread.copies, [key]);
    assert.deepEqual(reread.sources, [manifest.path]);
    const restoreSample = await sample('verified', 0);
    assert.equal((await scan(later)).verifiedCutoff, cutoff(later));
    console.log(
      'Verified both cutoffs and excluded the orphan. R2 loss blocked coverage and the weekly sample'
    );
    return { reconciliation: latest, restoreSample };
  }

  return { versionId, verifyCoverage };
}
