import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { verifyRestoreSample } from './restore-sample';
import { encodeMetadata, manifestKey, objectKey, retirementKey } from './storage';

const checkedAt = '2026-12-20T23:59:59.999Z';
const cutoff = '2026-12-19T21:59:59.999+00:00';
const id = (n: number) => 'aa000000-0000-4000-8000-' + String(n).padStart(12, '0');
const organizationId = id(100);
const failed = { status: 'failed', checkedAt, checked: 0, failures: 0 };

function fixture(count: number) {
  const files = new Map<string, string>();
  const obligations = Array.from({ length: count }, (_, i) => {
    const revision = i + 1;
    const pdf = '%PDF-1.7\nSynthetic ' + revision + '\n%%EOF';
    const manifest = {
      organizationId,
      versionId: id(revision),
      sourceId: id(101),
      fileRole: 'signed-sheet',
      revision,
      bucket: 'documents',
      path: organizationId + '/signed-sheets/v' + revision + '-deadbeef.pdf',
      sha256: bytesToHex(sha256(new TextEncoder().encode(pdf))),
      sizeBytes: pdf.length,
      contentType: 'application/pdf',
      committedAt: '2025-01-01T10:00:00.000001Z',
    } as const;
    files.set(manifestKey(manifest), encodeMetadata(manifest));
    files.set(objectKey(manifest), pdf);
    return { manifest, verifiedAt: '2025-01-01T10:01:00Z', retirement: null };
  });
  const reader = {
    get: vi.fn(async (key: string) => {
      const file = files.get(key);
      return file === undefined ? null : new Blob([file]).stream();
    }),
  };
  const report = {
    status: 'verified' as const,
    startedAt: cutoff,
    snapshotId: id(102),
    verifiedCutoff: cutoff,
    verifiedVersions: count,
    itemCount: count,
    errors: 0,
    gapPositions: [] as number[],
  };
  const run = () => verifyRestoreSample(reader, report, obligations);
  return { reader, files, obligations, report, run };
}

describe('weekly restore sample', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(checkedAt));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('repeats the same ten distinct reads until UTC Monday and rotates across the wrap', async () => {
    const { reader, report, obligations, run } = fixture(23);
    async function sample(at: string) {
      vi.setSystemTime(new Date(at));
      reader.get.mockClear();
      expect(await run()).toEqual({ status: 'verified', checkedAt: at, checked: 10, failures: 0 });
      expect(reader.get).toHaveBeenCalledTimes(30);
      const objects = reader.get.mock.calls
        .map(([key]) => key)
        .filter((key) => key.includes('/objects/'));
      expect(new Set(objects).size).toBe(10);
      return objects;
    }
    const original = [...obligations];
    const first = await sample(checkedAt);
    expect(obligations).toEqual(original);
    obligations.reverse();
    expect(await sample('2026-12-20T00:00:00.000Z')).toEqual(first);
    report.verifiedCutoff = '2026-12-21T00:00:00Z';
    const second = await sample('2026-12-21T00:00:00.000Z');
    expect(new Set([...first, ...second]).size).toBe(20);
    report.verifiedCutoff = '2026-12-28T00:00:00Z';
    const third = await sample('2026-12-28T00:00:00.000Z');
    expect(new Set([...first, ...second, ...third]).size).toBe(23);
  });

  it('refuses empty, partial, unresolved, stale or future coverage before any read', async () => {
    expect(await fixture(0).run()).toEqual(failed);
    const { reader, report, obligations } = fixture(2);
    for (const change of [
      { verifiedVersions: 1 },
      { itemCount: 1 },
      { errors: 1 },
      { gapPositions: [1] },
      { verifiedCutoff: '2026-12-19T21:59:59.998999Z' },
      { verifiedCutoff: '2026-12-20T23:59:59.999001Z' },
      { verifiedCutoff: 'bad time' },
    ])
      expect(await verifyRestoreSample(reader, { ...report, ...change }, obligations)).toEqual(
        failed
      );
    expect(reader.get).not.toHaveBeenCalled();
  });

  it('requires a valid live inventory even outside the selected window', async () => {
    const { reader, report, obligations } = fixture(25);
    const first = obligations[0]!;
    const last = obligations.pop()!;
    const { manifest } = last;
    const retirement = {
      organizationId,
      versionId: manifest.versionId,
      reason: 'deleted' as const,
      retiredAt: '2026-12-19T21:59:59.998999Z',
    };
    for (const change of [
      { verifiedAt: null },
      { verifiedAt: '2025-01-01T10:00:00Z' },
      { verifiedAt: '2026-12-20T23:59:59.999001Z' },
      { retirement },
      { manifest: { ...manifest, versionId: first.manifest.versionId } },
      { manifest: { ...manifest, revision: first.manifest.revision } },
      { manifest: { ...manifest, path: first.manifest.path } },
      { manifest: { ...manifest, sha256: 'bad digest' } },
    ])
      expect(
        await verifyRestoreSample(reader, report, [...obligations, { ...last, ...change }])
      ).toEqual(failed);
    expect(reader.get).not.toHaveBeenCalled();
  });

  it('restores a version retired after capture with either a fresh or an earlier ledger read', async () => {
    const { reader, files, obligations, report, run } = fixture(1);
    const row = obligations[0]!;
    const retirement = {
      organizationId,
      versionId: row.manifest.versionId,
      reason: 'deleted' as const,
      retiredAt: '2026-12-19T21:59:59.999001Z',
    };
    const current = [{ ...row, retirement }];
    const verify = () => verifyRestoreSample(reader, report, current);
    expect(await verify()).toEqual({ ...failed, checked: 1, failures: 1 });
    files.set(retirementKey(row.manifest), encodeMetadata(retirement));
    const success = { status: 'verified', checkedAt, checked: 1, failures: 0 };
    expect(await verify()).toEqual(success);
    expect(await run()).toEqual(success);
    files.delete(objectKey(row.manifest));
    expect(await run()).toEqual({ ...failed, checked: 1, failures: 1 });
  });

  it('checks a late marker at read time while dating the receipt at the start', async () => {
    const { reader, files, obligations, run } = fixture(2);
    const versionId = obligations[1]!.manifest.versionId;
    const key = retirementKey({ organizationId, versionId });
    const get = reader.get.getMockImplementation()!;
    reader.get.mockImplementation(async (name) => {
      if (name === key) vi.setSystemTime(new Date('2026-12-21T00:01:00Z'));
      return get(name);
    });
    const marker = {
      organizationId,
      versionId,
      reason: 'deleted' as const,
      retiredAt: '2026-12-21T00:01:05Z',
    };
    files.set(key, encodeMetadata(marker));
    expect(await run()).toEqual({ status: 'verified', checkedAt, checked: 2, failures: 0 });
    vi.setSystemTime(new Date(checkedAt));
    files.set(key, encodeMetadata({ ...marker, retiredAt: '2026-12-21T00:01:05.000001Z' }));
    expect(await run()).toEqual({ ...failed, checked: 2, failures: 1 });
  });

  it('tolerates a small retirement clock lead but requires distinct paths at capture', async () => {
    const { reader, files, obligations, report } = fixture(2);
    const [first, second] = obligations;
    const retirement = {
      organizationId,
      versionId: first!.manifest.versionId,
      reason: 'deleted' as const,
      retiredAt: '2026-12-21T00:00:00.399Z',
    };
    files.set(retirementKey(first!.manifest), encodeMetadata(retirement));
    const retired = { ...first!, retirement };
    expect(await verifyRestoreSample(reader, report, [retired, second!])).toEqual({
      status: 'verified',
      checkedAt,
      checked: 2,
      failures: 0,
    });
    const reused = { ...second!, manifest: { ...second!.manifest, path: first!.manifest.path } };
    reader.get.mockClear();
    expect(await verifyRestoreSample(reader, report, [retired, reused])).toEqual(failed);
    expect(reader.get).not.toHaveBeenCalled();
  });

  it('counts failures per attempt and keeps reading after corrupt, missing and inaccessible evidence', async () => {
    const { reader, files, obligations, run } = fixture(8);
    const manifest = (i: number) => obligations[i]!.manifest;
    files.delete(manifestKey(manifest(0)));
    files.set(manifestKey(manifest(1)), encodeMetadata({ ...manifest(1), sha256: 'a'.repeat(64) }));
    files.set(objectKey(manifest(2)), files.get(objectKey(manifest(3)))!);
    files.set(objectKey(manifest(3)), 'short');
    files.set(
      retirementKey(manifest(4)),
      encodeMetadata({
        organizationId,
        versionId: manifest(4).versionId,
        reason: 'deleted',
        retiredAt: '2026-12-19T21:59:59.998999Z',
      })
    );
    const get = reader.get.getMockImplementation()!;
    reader.get.mockImplementation(async (key) => {
      if (key === retirementKey(manifest(5))) throw new Error('private storage error ' + key);
      if (key === objectKey(manifest(6))) {
        let sent = false;
        return new ReadableStream<Uint8Array<ArrayBuffer>>({
          pull(controller) {
            if (sent) throw new Error('private failure after last byte');
            controller.enqueue(new TextEncoder().encode(files.get(key)));
            sent = true;
          },
        });
      }
      return get(key);
    });
    expect(await run()).toEqual({ ...failed, checked: 8, failures: 7 });
    expect(reader.get).toHaveBeenCalledWith(retirementKey(manifest(7)));
  });
});
