import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { ClientFile } from '@ssm-usor/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { runVerification, type VerificationDeps } from './checks';
import type { SnapshotObligation } from './coverage';
import { readRestoreInventory, reconcileSnapshot } from './reconcile';
import { encodeMetadata, manifestKey, objectKey, retirementKey } from './storage';
import { syntheticPdf } from './synthetic-copy';

vi.mock('./reconcile');

const now = '2026-12-17T02:00:00.000Z';
const cutoff = '2026-12-17T01:59:00.123456+00:00';
const previousVerifiedCutoff = '2026-12-16T01:59:00.654321+00:00';
const snapshotId = crypto.randomUUID();
const target = {
  synthetic: true,
  organizationId: crypto.randomUUID(),
  clientId: crypto.randomUUID(),
  userId: crypto.randomUUID(),
} as const;
const { organizationId, clientId, userId } = target;
const realOrganization = crypto.randomUUID();
const nightly = {
  mode: 'nightly',
  snapshotId,
  previousVerifiedCutoff,
  fullVerifiedAt: previousVerifiedCutoff,
  restoreVerifiedAt: '2026-12-14T02:05:00.000Z',
} as const;
const part = (data: object) => btoa(JSON.stringify(data)).replace(/=+$/, '');
const env = {
  SUPABASE_URL: 'https://db.invalid',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  RECONCILER_TOKEN: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({
    role: 'file_backup_reconciler',
    exp: Date.parse('2026-12-20T00:00:00Z') / 1000,
  })}.test`,
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] });
  vi.setSystemTime(now);
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function fixture() {
  const files = new Map<string, Blob>();
  const inventory: SnapshotObligation[] = [];
  const order: string[] = [];

  function store(
    body: Uint8Array<ArrayBuffer>,
    fields: { organizationId?: string; clientId?: string; sourceId?: string; committedAt: string }
  ) {
    const organization = fields.organizationId ?? realOrganization;
    const sourceId = fields.sourceId ?? crypto.randomUUID();
    const manifest = {
      organizationId: organization,
      versionId: crypto.randomUUID(),
      sourceId,
      bucket: 'client-files',
      fileRole: 'client-file',
      revision: 1,
      path: `${organization}/${fields.clientId ?? clientId}/${sourceId}.pdf`,
      contentType: 'application/pdf',
      sha256: bytesToHex(sha256(body)),
      sizeBytes: body.byteLength,
      committedAt: fields.committedAt,
    } as const;
    files.set(manifestKey(manifest), new Blob([encodeMetadata(manifest)]));
    files.set(objectKey(manifest), new Blob([body]));
    return { manifest, verifiedAt: fields.committedAt, retirement: null };
  }
  function add(...args: Parameters<typeof store>) {
    const version = store(...args);
    inventory.push(version);
    return version;
  }
  const addReal = (committedAt: string, name = committedAt) =>
    add(new TextEncoder().encode(name), { committedAt });
  const addSynthetic = (committedAt: string) =>
    add(syntheticPdf(crypto.randomUUID()), { organizationId, committedAt });

  const reader = {
    get: vi.fn(async (key: string) => files.get(key)?.stream() ?? null),
  };
  const archive = {
    key: 'database/v1/2026-12-17T01:17:00.000Z-11111111-1111-4111-8111-111111111111.dump.age',
    version: 'v1',
    etag: 'etag',
    size: 1,
    uploaded: new Date('2026-12-17T01:18:00Z'),
    checksums: { sha256: new ArrayBuffer(32) },
  };
  const archives = {
    list: vi.fn(async () => ({ objects: [archive], delimitedPrefixes: [], truncated: false })),
    head: vi.fn(async () => archive),
  };

  let polls = 0;
  let deliverAfter = 0;
  let uploaded: SnapshotObligation | undefined;
  const rpc = vi.fn<typeof fetch>(async () =>
    Response.json(polls++ >= deliverAfter ? uploaded : null)
  );
  vi.stubGlobal('fetch', rpc);
  const upload = vi.fn(async (path: string, init: RequestInit) => {
    order.push('upload');
    const body = new Uint8Array(await new Response(init.body).arrayBuffer());
    const id = crypto.randomUUID();
    uploaded = store(body, { organizationId, sourceId: id, committedAt: new Date().toISOString() });
    const fileName = new URL(path, 'https://app.invalid').searchParams.get('fileName')!;
    const file: ClientFile = {
      id,
      name: fileName.slice(0, -4),
      originalFileName: fileName,
      note: null,
      employee: null,
      ownersOnly: false,
      uploadedBy: { id: userId, fullName: null },
      canChange: true,
      mimeType: 'application/pdf',
      sha256: uploaded.manifest.sha256,
      sizeBytes: body.byteLength,
      createdAt: now,
      updatedAt: now,
      importId: null,
      importPath: null,
      importKind: null,
      importReason: null,
      importRead: null,
    };
    return Response.json({ file }, { status: 201 });
  });
  const release = vi.fn<VerificationDeps['synthetic']['account']['release']>(async () => {
    order.push('release');
  });
  const record = vi.fn<VerificationDeps['monitor']['record']>(async (results) => {
    order.push(...Object.keys(results));
  });

  vi.mocked(reconcileSnapshot).mockImplementation(async () => {
    order.push('scan');
    return {
      status: 'verified',
      startedAt: now,
      snapshotId,
      verifiedCutoff: cutoff,
      itemCount: inventory.length,
      verifiedVersions: inventory.length,
      errors: 0,
      gapPositions: [],
    };
  });
  vi.mocked(readRestoreInventory).mockImplementation(async () => [...inventory]);

  const deps = {
    env,
    reader,
    archives: archives as unknown as VerificationDeps['archives'],
    monitor: { record },
    synthetic: { target, account: { scope: target, upload, release } },
  } satisfies VerificationDeps;
  async function run(input: Parameters<typeof runVerification>[1] = nightly) {
    let running = true;
    const result = runVerification(deps, input).finally(() => (running = false));
    while (running) {
      await vi.runAllTimersAsync();
      // Streams settle outside the fake clock and can schedule the next poll late.
      await new Promise((resolve) => setImmediate(resolve));
    }
    return result;
  }
  return {
    ...{ files, inventory, order, reader, archives, rpc, upload, release, record, deps },
    ...{ addReal, addSynthetic, add, run },
    deliverAfter: (count: number) => (deliverAfter = count),
  };
}

const submitted = (record: ReturnType<typeof fixture>['record']) =>
  Object.assign({}, ...record.mock.calls.map(([results]) => results)) as Parameters<
    typeof record
  >[0];

it('proves a recent real delivery without an upload and reports each result once', async () => {
  const { addReal, run, order, upload, record, reader } = fixture();
  addReal('2026-12-10T10:00:00.000Z');
  const { manifest } = addReal('2026-12-17T01:30:00.000001Z');
  const result = await run();
  expect(result).toMatchObject({
    status: 'verified',
    copySource: 'publication',
    unsubmitted: {},
    cleanup: { released: 0, failures: 0 },
    next: { previousVerifiedCutoff: cutoff, restoreVerifiedAt: nightly.restoreVerifiedAt },
  });
  expect(reconcileSnapshot).toHaveBeenCalledExactlyOnceWith(
    env,
    snapshotId,
    expect.anything(),
    'nightly',
    previousVerifiedCutoff
  );
  expect(order).toEqual(['exports', 'scan', 'reconciliation', 'delivery']);
  expect(record).toHaveBeenLastCalledWith({
    delivery: { status: 'verified', startedAt: manifest.committedAt, checkedAt: now },
  });
  expect(reader.get.mock.calls.flat()).toEqual([
    manifestKey(manifest),
    objectKey(manifest),
    retirementKey(manifest),
  ]);
  expect(upload).not.toHaveBeenCalled();
});

it.each([undefined, null, 'bad', '2026-12-17T02:00:00.000001Z'])(
  'scans in full and samples without a usable earlier result (%s)',
  async (value) => {
    const { addReal, run } = fixture();
    addReal('2026-12-17T01:30:00.000Z');
    const result = await run({
      mode: 'nightly',
      snapshotId,
      previousVerifiedCutoff: value,
      restoreVerifiedAt: value,
    });
    expect(vi.mocked(reconcileSnapshot).mock.calls[0]!.slice(3)).toEqual(['full']);
    expect(result.results.restoreSample).toEqual({
      status: 'verified',
      checkedAt: now,
      checked: 1,
      failures: 0,
    });
    expect(result).toMatchObject({
      status: 'verified',
      next: { previousVerifiedCutoff: cutoff, restoreVerifiedAt: now },
    });
  }
);

it.each([
  ['2026-12-10T02:05:00.000Z', true],
  ['2026-12-11T02:05:00.000Z', false],
])('samples every seventh night even if it starts early (%s)', async (restoreVerifiedAt, due) => {
  const { addReal, run } = fixture();
  addReal('2026-12-17T01:30:00.000Z');
  const { results } = await run({ ...nightly, restoreVerifiedAt });
  expect('restoreSample' in results).toBe(due);
});

it.each([
  { committedAt: '2026-12-17T00:59:59.999999Z' },
  { committedAt: '2026-12-17T01:30:00.000Z', verifiedAt: null },
  { committedAt: '2026-12-17T01:30:00.000Z', verifiedAt: '2026-12-17T02:00:00.000001Z' },
  { committedAt: '2026-12-17T01:30:00.000Z', retired: true },
  { committedAt: '2026-12-17T01:30:00.000Z', marker: true },
])('uploads a synthetic file when no real delivery qualifies (%o)', async (change) => {
  const { addReal, inventory, files, run, upload, deliverAfter } = fixture();
  const version = addReal(change.committedAt);
  const retirement = {
    organizationId: realOrganization,
    versionId: version.manifest.versionId,
    reason: 'deleted',
    retiredAt: '2026-12-17T01:59:30.000Z',
  } as const;
  inventory[0] = {
    ...version,
    ...('verifiedAt' in change ? { verifiedAt: change.verifiedAt ?? null } : {}),
    ...(change.retired ? { retirement } : {}),
  };
  if (change.marker) files.set(retirementKey(retirement), new Blob([encodeMetadata(retirement)]));
  deliverAfter(3);
  const result = await run();
  expect(result).toMatchObject({ status: 'verified', copySource: 'synthetic' });
  expect(result.results.delivery).toEqual({
    status: 'verified',
    startedAt: now,
    checkedAt: '2026-12-17T02:01:30.000Z',
  });
  expect(upload).toHaveBeenCalledTimes(1);
});

it('does not count a synthetic file as a real delivery', async () => {
  const { addSynthetic, run, upload, release } = fixture();
  addSynthetic('2026-12-16T02:00:00.000Z');
  expect(await run()).toMatchObject({ status: 'verified', copySource: 'synthetic' });
  expect(upload).toHaveBeenCalledTimes(1);
  expect(release).not.toHaveBeenCalled();
});

it('reports an unreadable real copy as a failed restore even when the synthetic copy passes', async () => {
  const { addReal, files, run, record } = fixture();
  const { manifest } = addReal('2026-12-17T01:30:00.000Z');
  files.delete(objectKey(manifest));
  const result = await run();
  expect(result).toMatchObject({
    status: 'failed',
    copySource: 'synthetic',
    next: { previousVerifiedCutoff: null, restoreVerifiedAt: null },
  });
  expect(submitted(record)).toMatchObject({
    restoreSample: { status: 'failed', checkedAt: now, checked: 1, failures: 1 },
    delivery: { status: 'verified' },
  });
});

it('reports the full sample failure before trying a synthetic upload', async () => {
  const { addReal, files, run, order } = fixture();
  for (const at of ['2026-12-17T01:15:00Z', '2026-12-17T01:30:00Z'])
    files.delete(objectKey(addReal(at).manifest));
  const result = await run({ ...nightly, restoreVerifiedAt: null });
  expect(result.results.restoreSample).toMatchObject({ status: 'failed', checked: 2, failures: 2 });
  expect(order.slice(-3)).toEqual(['restoreSample', 'upload', 'delivery']);
});

it('submits one failed receipt for the same upload when delivery never arrives', async () => {
  const { run, upload, rpc, record, deliverAfter } = fixture();
  deliverAfter(Infinity);
  const result = await run({ mode: 'smoke' });
  const delivery = {
    status: 'failed',
    startedAt: now,
    checkedAt: '2026-12-17T02:20:00.000Z',
  };
  expect(result).toEqual({
    status: 'failed',
    results: { delivery },
    copySource: 'synthetic',
    unsubmitted: {},
  });
  expect(upload).toHaveBeenCalledTimes(1);
  expect(new Set(rpc.mock.calls.map(([, init]) => init?.body)).size).toBe(1);
  expect(record.mock.calls).toEqual([[{ delivery }]]);
});

it('limits a deploy smoke to the synthetic copy', async () => {
  const { run, archives, order, release } = fixture();
  expect(await run({ mode: 'smoke' })).toMatchObject({ status: 'verified' });
  expect(order).toEqual(['upload', 'delivery']);
  expect(archives.list).not.toHaveBeenCalled();
  expect(reconcileSnapshot).not.toHaveBeenCalled();
  expect(release).not.toHaveBeenCalled();
});

it('does not wait for delivery after a refused upload', async () => {
  const { run, upload, rpc } = fixture();
  upload.mockResolvedValue(new Response(null, { status: 426 }));
  const { results } = await run({ mode: 'smoke' });
  expect(results.delivery).toEqual({ status: 'failed', startedAt: now, checkedAt: now });
  expect(rpc).not.toHaveBeenCalled();
});

it('keeps the earlier cutoff and still checks delivery after failed coverage', async () => {
  const { addReal, addSynthetic, run, release, record } = fixture();
  addReal('2026-12-17T01:30:00.000Z');
  addSynthetic('2026-12-15T02:00:00.000Z');
  addSynthetic('2026-12-16T02:00:00.000Z');
  const failure = {
    status: 'failed',
    startedAt: now,
    capturedAt: null,
    snapshotId,
    verifiedCutoff: null,
  } as const;
  vi.mocked(reconcileSnapshot).mockResolvedValue(failure);
  const result = await run({ ...nightly, restoreVerifiedAt: null });
  expect(result).toMatchObject({
    status: 'failed',
    copySource: 'synthetic',
    next: { previousVerifiedCutoff, restoreVerifiedAt: null },
  });
  expect(submitted(record)).toEqual({
    exports: expect.objectContaining({ status: 'healthy' }),
    reconciliation: failure,
    delivery: expect.objectContaining({ status: 'verified' }),
  });
  expect(readRestoreInventory).not.toHaveBeenCalled();
  expect(release).not.toHaveBeenCalled();
});

it('never moves the verified cutoff backwards when an older snapshot is retried', async () => {
  const { addReal, run } = fixture();
  addReal('2026-12-17T01:30:00.000Z');
  const newer = '2026-12-17T01:59:00.123457+00:00';
  const { next } = await run({ ...nightly, previousVerifiedCutoff: newer });
  expect(next?.previousVerifiedCutoff).toBe(newer);
});

it('uploads nothing while recording is off', async () => {
  const { run, upload, order } = fixture();
  vi.mocked(reconcileSnapshot).mockResolvedValue({
    status: 'disabled',
    startedAt: now,
    snapshotId,
    verifiedCutoff: null,
  });
  expect(await run()).toMatchObject({ status: 'failed', copySource: null });
  expect(order).toEqual(['exports', 'reconciliation']);
  expect(upload).not.toHaveBeenCalled();
});

it('fails the sample when the inventory is unreadable, even before it is due', async () => {
  const { addReal, run, release } = fixture();
  addReal('2026-12-17T01:30:00.000Z');
  vi.mocked(readRestoreInventory).mockRejectedValue(new Error('private details'));
  const result = await run();
  expect(result).toMatchObject({
    status: 'failed',
    copySource: 'synthetic',
    results: {
      restoreSample: { status: 'failed', checked: 0 },
      delivery: { status: 'verified' },
    },
    next: { previousVerifiedCutoff: null, restoreVerifiedAt: null },
  });
  expect(release).not.toHaveBeenCalled();
});

it('continues after a refused submission, retries it at the end and returns what is left', async () => {
  const { addReal, run, record } = fixture();
  addReal('2026-12-17T01:30:00.000Z');
  record.mockRejectedValueOnce(new Error('private details'));
  const recovered = await run();
  expect(recovered).toMatchObject({ status: 'verified', unsubmitted: {} });
  expect(record).toHaveBeenLastCalledWith({ exports: recovered.results.exports });

  record.mockRejectedValue(new Error('private details'));
  const lost = await run();
  expect(lost.status).toBe('failed');
  expect(lost.unsubmitted).toEqual(lost.results);
  expect(Object.keys(lost.results)).toEqual(['exports', 'reconciliation', 'delivery']);
});

it('reports a missing export and still runs the other checks', async () => {
  const { addReal, run, archives } = fixture();
  addReal('2026-12-17T01:30:00.000Z');
  archives.list.mockRejectedValue(new Error('private details'));
  expect(await run()).toMatchObject({
    status: 'failed',
    results: { exports: { status: 'unavailable' }, delivery: { status: 'verified' } },
  });
});

it('releases only older verified synthetic files of the exact client', async () => {
  const { addReal, addSynthetic, add, inventory, run, release, order } = fixture();
  addReal('2026-12-17T01:30:00.000Z');
  const newest = addSynthetic('2026-12-16T09:00:00.000Z');
  const old = addSynthetic('2026-12-15T02:00:00.000Z');
  const oldest = addSynthetic('2026-12-14T02:00:00.000Z');
  const committedAt = '2026-12-13T02:00:00.000Z';
  add(syntheticPdf(crypto.randomUUID()), { committedAt });
  add(syntheticPdf(crypto.randomUUID()), {
    organizationId,
    clientId: crypto.randomUUID(),
    committedAt,
  });
  const lookalike = syntheticPdf(crypto.randomUUID());
  lookalike[lookalike.length - 2] = 0;
  add(lookalike, { organizationId, committedAt });
  const retired = addSynthetic(committedAt);
  inventory[inventory.length - 1] = {
    ...retired,
    retirement: {
      organizationId,
      versionId: retired.manifest.versionId,
      reason: 'deleted',
      retiredAt: '2026-12-17T01:59:30.000Z',
    },
  };
  const result = await run();
  expect(result).toMatchObject({ status: 'verified', cleanup: { released: 2, failures: 0 } });
  expect(release.mock.calls.flat()).toEqual(
    [oldest, old].map(({ manifest }) => ({ organizationId, clientId, fileId: manifest.sourceId }))
  );
  expect(release).not.toHaveBeenCalledWith(
    expect.objectContaining({ fileId: newest.manifest.sourceId })
  );
  expect(order.slice(-3)).toEqual(['delivery', 'release', 'release']);
});

it('leaves files from a check that may still be running', async () => {
  const { addReal, addSynthetic, run, release } = fixture();
  addReal('2026-12-17T01:30:00.000Z');
  addSynthetic('2026-12-17T01:00:00.000Z');
  addSynthetic('2026-12-17T01:30:00.000Z');
  await run();
  expect(release).not.toHaveBeenCalled();
});

it('caps releases and reports failures without changing the receipt', async () => {
  const { addReal, addSynthetic, run, release } = fixture();
  addReal('2026-12-17T01:30:00.000Z');
  for (let i = 0; i < 12; i++) addSynthetic(`2026-12-15T02:00:${10 + i}.000Z`);
  release.mockRejectedValueOnce(new Error('private details'));
  expect(await run()).toMatchObject({
    status: 'failed',
    results: { delivery: { status: 'verified' } },
    cleanup: { released: 4, failures: 1 },
  });
  expect(release).toHaveBeenCalledTimes(5);
});

it.each([{ clientId: crypto.randomUUID() }, { clientId: 'malformed' }])(
  'refuses to release through an account with another scope (%o)',
  async (change) => {
    const { addReal, addSynthetic, run, release, deps } = fixture();
    addReal('2026-12-17T01:30:00.000Z');
    addSynthetic('2026-12-14T02:00:00.000Z');
    addSynthetic('2026-12-15T02:00:00.000Z');
    Object.assign(deps.synthetic.account, { scope: { ...target, ...change } });
    expect(await run()).toMatchObject({
      status: 'failed',
      cleanup: { released: 0, failures: 1 },
      next: { previousVerifiedCutoff: cutoff },
    });
    expect(release).not.toHaveBeenCalled();
  }
);

it('keeps every synthetic file when delivery or a restore fails', async () => {
  const { addReal, addSynthetic, files, run, release, deliverAfter } = fixture();
  addSynthetic('2026-12-14T02:00:00.000Z');
  addSynthetic('2026-12-15T02:00:00.000Z');
  const { manifest } = addReal('2026-12-17T01:30:00.000Z');
  files.delete(objectKey(manifest));
  expect(await run()).toMatchObject({ results: { delivery: { status: 'verified' } } });
  files.clear();
  deliverAfter(Infinity);
  expect(await run()).toMatchObject({ results: { delivery: { status: 'failed' } } });
  expect(release).not.toHaveBeenCalled();
});

it('keeps the original when a synthetic backup has been damaged since the scan', async () => {
  const { addReal, addSynthetic, files, run, release } = fixture();
  addReal('2026-12-17T01:30:00.000Z');
  const old = addSynthetic('2026-12-14T02:00:00.000Z');
  addSynthetic('2026-12-15T02:00:00.000Z');
  const key = objectKey(old.manifest);
  const bytes = new Uint8Array(await files.get(key)!.arrayBuffer());
  bytes[bytes.length - 2] = 0;
  files.set(key, new Blob([bytes]));
  expect(await run()).toMatchObject({
    status: 'failed',
    cleanup: { released: 0, failures: 1 },
    results: { restoreSample: { status: 'failed', failures: 1 } },
    next: { previousVerifiedCutoff: null, restoreVerifiedAt: null },
  });
  expect(release).not.toHaveBeenCalled();
});

it('checks all bytes again after 30 days and keeps the full scan due until it passes', async () => {
  const { addReal, run } = fixture();
  addReal('2026-12-17T01:30:00.000Z');
  const fullVerifiedAt = '2026-11-17T02:00:00.000Z';
  vi.mocked(reconcileSnapshot).mockResolvedValueOnce({
    status: 'failed',
    startedAt: now,
    capturedAt: null,
    snapshotId,
    verifiedCutoff: null,
  });
  const first = await run({ ...nightly, fullVerifiedAt });
  expect(first.next?.fullVerifiedAt).toBe(fullVerifiedAt);
  const retry = await run({ ...nightly, ...first.next });
  expect(retry.next?.fullVerifiedAt).toBe(cutoff);
  expect(vi.mocked(reconcileSnapshot).mock.calls.map((call) => call[3])).toEqual(['full', 'full']);
});

it('refuses to count a test upload when the pinned organization is malformed', async () => {
  const { addSynthetic, run, deps, upload } = fixture();
  addSynthetic('2026-12-17T01:30:00.000Z');
  Object.assign(deps.synthetic, {
    target: { ...target, organizationId: organizationId.toUpperCase() },
  });
  expect(await run()).toMatchObject({
    status: 'failed',
    results: { delivery: { status: 'failed' } },
  });
  expect(upload).not.toHaveBeenCalled();
});
