import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { FileBackupManifest } from '@ssm-usor/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SnapshotObligation } from './coverage';
import type { SnapshotItem } from './measure-snapshot';
import { readRestoreInventory, reconcileSnapshot } from './reconcile';
import { verifyRestoreSample } from './restore-sample';
import { encodeMetadata, manifestKey, objectKey, retirementKey } from './storage';
import { BackupRequestError, supabase } from './supabase';

const id = (n: number) => '90000000-0000-4000-8000-' + String(n).padStart(12, '0');
const organizationId = id(1);
const snapshotId = id(2);
const cutoff = '2026-12-17T10:00:00.123456+00:00';
const header = { id: snapshotId, cutoff, item_count: 4, unknown_buckets: [] };
const prefix = organizationId + '/itm-reports/2026-1/' + id(3) + '-v';
const draft = organizationId + '/' + id(4) + '/' + id(5) + '/1-' + 'a'.repeat(32) + '.pdf';
const contentType = 'application/pdf';
const pdf = (position: number) => '%PDF-1.7\nSynthetic ' + position + '\n%%EOF';
const digest = (position: number) => bytesToHex(sha256(new TextEncoder().encode(pdf(position))));

function token(role: string, exp = Math.floor(Date.now() / 1000) + 600) {
  const part = (data: object) => btoa(JSON.stringify(data)).replace(/=+$/, '');
  return part({ alg: 'HS256', typ: 'JWT' }) + '.' + part({ role, exp }) + '.test';
}

const env = {
  SUPABASE_URL: 'https://db.example.test',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  RECONCILER_TOKEN: token('file_backup_reconciler'),
};
const failed = {
  startedAt: expect.any(String),
  capturedAt: cutoff,
  status: 'failed',
  snapshotId,
  verifiedCutoff: null,
} as const;
const verified = {
  startedAt: expect.any(String),
  status: 'verified',
  snapshotId,
  verifiedCutoff: cutoff,
  itemCount: 4,
  verifiedVersions: 3,
  errors: 0,
  gapPositions: [],
};

function fixture() {
  const base = {
    snapshot_id: snapshotId,
    organization_id: organizationId,
    bucket: 'documents',
    source_id: id(3),
    file_role: 'itm-report',
    version_prefix: prefix,
    content_type: contentType,
    size_bytes: null,
    signature_id: null,
    digest_before: null,
    gap: null,
    path: null,
  };
  const items: SnapshotItem[] = [
    {
      ...base,
      kind: 'file',
      position: 1,
      revision: 1,
      file_role: 'draft-pdf',
      source_id: id(6),
      path: draft,
      sha256: digest(1),
      version_prefix: null,
    },
    { ...base, kind: 'history', position: 2, revision: 1, sha256: null },
    {
      ...base,
      kind: 'signature',
      position: 3,
      revision: null,
      signature_id: id(7),
      digest_before: digest(2),
      sha256: digest(4),
    },
    {
      ...base,
      kind: 'file',
      position: 4,
      revision: 2,
      path: prefix + '2-deadbeef.pdf',
      sha256: digest(4),
      version_prefix: null,
    },
  ];
  const paths = new Map([
    [1, draft],
    [2, prefix + '1.pdf'],
    [4, prefix + '2-deadbeef.pdf'],
  ]);
  const copies = new Map<string, string>();
  const reader = {
    async get(key: string) {
      const file = copies.get(key);
      return file === undefined ? null : new Blob([file]).stream();
    },
  };
  const ledger = new Map<number, SnapshotObligation>();
  function register(position: number) {
    const manifest: FileBackupManifest = {
      versionId: id(20 + position),
      organizationId,
      sourceId: position === 1 ? id(6) : id(3),
      fileRole: position === 1 ? 'draft-pdf' : 'itm-report',
      revision: position === 4 ? 2 : 1,
      bucket: 'documents',
      path: paths.get(position)!,
      contentType,
      sizeBytes: pdf(position).length,
      sha256: digest(position),
      committedAt: '2026-12-17T10:00:00.123457+00:00',
    };
    if (!ledger.has(position))
      ledger.set(position, { manifest, verifiedAt: null, retirement: null });
    return { item_position: position, version_id: manifest.versionId };
  }
  function deliver() {
    for (const [position, row] of ledger) {
      copies.set(manifestKey(row.manifest), encodeMetadata(row.manifest));
      copies.set(objectKey(row.manifest), pdf(position));
      row.verifiedAt = '2026-12-17T10:01:00.000001+00:00';
    }
  }

  const downloads = new Map([...paths].map(([n, path]) => [path, () => new Response(pdf(n))]));
  const rpc: Record<string, (args: Record<string, unknown>) => unknown> = {
    capture_file_backup_snapshot: () => header,
    file_backup_snapshot_page: ({ p_after }) => items.slice(Number(p_after), Number(p_after) + 2),
    snapshot_sheet_paths: ({ p_after }) =>
      p_after === null
        ? { paths: [paths.get(2)], next: paths.get(2) }
        : { paths: [paths.get(4)], next: null },
    snapshot_object_metadata: ({ p_path }) => {
      const position = [...paths].find(([, path]) => path === p_path)![0];
      return {
        object_id: id(10 + position),
        bucket: 'documents',
        path: p_path,
        content_type: contentType,
        size_bytes: pdf(position).length,
      };
    },
    snapshot_file_obligations: ({ p_after, p_limit }) =>
      items
        .slice(Number(p_after), Number(p_after) + Math.min(Number(p_limit), 2))
        .map(({ position }) => ({
          position,
          obligation: ledger.get(position) ?? null,
        })),
    register_snapshot_file: () => register(1).version_id,
    register_snapshot_sheet: () => [register(4), register(2)],
  };
  const post = vi.fn((name: string, args: Record<string, unknown>) =>
    Response.json(rpc[name]!(args))
  );
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    if (init.method === 'POST')
      return post(path.slice('/rest/v1/rpc/'.length), JSON.parse(String(init.body)));
    return downloads.get(path.split('/').slice(6).join('/'))!();
  });
  vi.stubGlobal('fetch', fetch);
  return {
    run: () => reconcileSnapshot(env, snapshotId, reader),
    reader,
    ledger,
    copies,
    register,
    deliver,
    downloads,
    rpc,
    post,
    fetch,
    items,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('reconcileSnapshot', () => {
  it('stops at a disabled capture and rejects an invalid ID or credentials before sending them', async () => {
    const { run, rpc, reader, fetch } = fixture();
    for (const credentials of [
      { RECONCILER_TOKEN: token('service_role') },
      { RECONCILER_TOKEN: token('file_backup_reconciler', 1) },
      { SUPABASE_PUBLISHABLE_KEY: 'sb_secret_test' },
    ])
      expect(await reconcileSnapshot({ ...env, ...credentials }, snapshotId, reader)).toEqual({
        ...failed,
        capturedAt: null,
      });
    expect(await reconcileSnapshot(env, draft, reader)).toEqual({
      ...failed,
      capturedAt: null,
      snapshotId: null,
    });
    expect(fetch).not.toHaveBeenCalled();
    rpc.capture_file_backup_snapshot = () => null;
    expect(await run()).toEqual({
      status: 'disabled',
      startedAt: expect.any(String),
      snapshotId,
      verifiedCutoff: null,
    });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('registers measured files and a complete paged signature chain, then waits for independent copies', async () => {
    const { run, post, fetch, deliver, ledger } = fixture();
    expect(await run()).toEqual({
      ...verified,
      status: 'incomplete',
      capturedAt: cutoff,
      verifiedCutoff: null,
      verifiedVersions: 0,
      errors: 3,
      gapPositions: [1, 2, 4],
    });
    expect(post).toHaveBeenCalledWith('capture_file_backup_snapshot', { p_id: snapshotId });
    expect(post).toHaveBeenCalledWith('file_backup_snapshot_page', {
      p_id: snapshotId,
      p_after: 2,
      p_limit: 2,
    });
    expect(post).toHaveBeenCalledWith('snapshot_sheet_paths', {
      p_id: snapshotId,
      p_prefix: prefix,
      p_after: prefix + '1.pdf',
    });
    expect(post).toHaveBeenCalledWith('snapshot_object_metadata', {
      p_id: snapshotId,
      p_bucket: 'documents',
      p_path: draft,
    });
    expect(post).toHaveBeenCalledWith('register_snapshot_file', {
      p_snapshot_id: snapshotId,
      p_position: 1,
      p_object_id: id(11),
      p_size_bytes: pdf(1).length,
      p_content_type: contentType,
      p_sha256: digest(1),
    });
    expect(post).toHaveBeenCalledWith('register_snapshot_sheet', {
      p_resolution: {
        ok: true,
        snapshot_id: snapshotId,
        organization_id: organizationId,
        file_role: 'itm-report',
        source_id: id(3),
        versions: [2, 4].map((position, i) => ({
          position,
          revision: i + 1,
          bucket: 'documents',
          path: ledger.get(position)!.manifest.path,
          content_type: contentType,
          size_bytes: pdf(position).length,
          object_id: id(10 + position),
          sha256: digest(position),
        })),
        signatures: [{ position: 3, signature_id: id(7), before_position: 2, after_position: 4 }],
      },
    });
    expect(post.mock.calls.filter(([name]) => name === 'snapshot_file_obligations')).toHaveLength(
      4
    );
    for (const [url, init] of fetch.mock.calls) {
      expect(url.startsWith(env.SUPABASE_URL + '/')).toBe(true);
      expect(init.headers).toMatchObject({
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: 'Bearer ' + env.RECONCILER_TOKEN,
      });
      expect(init.redirect).toBe('manual');
      if (init.method !== 'POST') expect(init.cache).toBe('no-store');
    }
    deliver();
    post.mockClear();
    expect(await run()).toEqual(verified);
    expect(post.mock.calls.some(([name]) => name.startsWith('register_'))).toBe(false);
    expect(post.mock.calls.filter(([name]) => name === 'snapshot_file_obligations')).toHaveLength(
      2
    );
  });

  it('refuses a failed report or a truncated restore inventory', async () => {
    const { run, deliver, ledger, fetch } = fixture();
    await expect(readRestoreInventory(env, failed)).rejects.toThrow(
      'Restore inventory unavailable'
    );
    expect(fetch).not.toHaveBeenCalled();
    await run();
    deliver();
    const report = await run();
    ledger.delete(1);
    await expect(readRestoreInventory(env, report)).rejects.toThrow('Incomplete inventory');
  });

  it('restores a synthetic draft and both sides of a signature, then detects lost history', async () => {
    const { run, ledger, copies, reader, deliver, fetch } = fixture();
    await run();
    deliver();
    const report = await run();
    fetch.mockClear();
    const inventory = await readRestoreInventory(env, report);
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [, init] of fetch.mock.calls) expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(inventory).toEqual([ledger.get(1), ledger.get(2), ledger.get(4)]);
    fetch.mockClear();
    const checkedAt = '2026-12-17T10:02:00.000Z';
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(checkedAt));
      const sample = () => verifyRestoreSample(reader, report, inventory);
      expect(await sample()).toEqual({ status: 'verified', checkedAt, checked: 3, failures: 0 });
      copies.delete(objectKey(ledger.get(2)!.manifest));
      expect(await sample()).toEqual({ status: 'failed', checkedAt, checked: 3, failures: 1 });
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('resumes the same capture after losing a registration response without replaying the committed file', async () => {
    const { run, rpc, register, post, deliver } = fixture();
    rpc.register_snapshot_file = () => {
      register(1);
      throw new Error(draft);
    };
    expect(await run()).toEqual(failed);
    expect(await run()).toMatchObject({ status: 'incomplete', verifiedCutoff: null });
    expect(post.mock.calls.filter(([name]) => name === 'register_snapshot_file')).toHaveLength(1);
    deliver();
    expect(await run()).toEqual(verified);
  });

  it('verifies a superseded draft only with its original bytes and matching post-capture retirement', async () => {
    const { run, ledger, copies, deliver, downloads } = fixture();
    await run();
    const row = ledger.get(1)!;
    row.retirement = {
      organizationId,
      versionId: row.manifest.versionId,
      reason: 'replaced',
      retiredAt: '2026-12-17T10:00:00.123458+00:00',
    };
    deliver();
    expect(await run()).toMatchObject({ verifiedCutoff: null, gapPositions: [1] });
    copies.set(retirementKey(row.retirement), encodeMetadata(row.retirement));
    expect(await run()).toEqual(verified);
    downloads.set(draft, () => new Response(pdf(9)));
    expect(await run()).toMatchObject({ verifiedCutoff: null, gapPositions: [1] });
    downloads.set(draft, () => new Response(pdf(1)));
    copies.set(objectKey(row.manifest), pdf(9));
    expect(await run()).toMatchObject({ verifiedCutoff: null, gapPositions: [1] });
  });

  it('verifies the captured draft after replacement releases the primary object', async () => {
    const { run, ledger, copies, deliver, rpc, post, items, downloads } = fixture();
    await run();
    deliver();
    const row = ledger.get(1)!;
    const event = {
      organizationId,
      versionId: row.manifest.versionId,
      reason: 'replaced' as const,
      retiredAt: '2026-12-17T10:02:00.000001+00:00',
    };
    const metadata = rpc.snapshot_object_metadata!;
    rpc.snapshot_object_metadata = (args) => (args.p_path === draft ? null : metadata(args));
    post.mockClear();
    const gap = { status: 'incomplete', verifiedCutoff: null, gapPositions: [1] };
    expect(await run()).toMatchObject(gap);
    row.retirement = event;
    expect(await run()).toMatchObject(gap);
    copies.set(retirementKey(event), encodeMetadata(event));
    expect(await run()).toEqual(verified);
    let removed = false;
    rpc.snapshot_object_metadata = (args) =>
      args.p_path === draft && removed ? null : metadata(args);
    downloads.set(draft, () => {
      removed = true;
      return new Response(null, { status: 404 });
    });
    expect(await run()).toEqual(verified);
    copies.set(objectKey(row.manifest), pdf(9));
    expect(await run()).toMatchObject(gap);
    deliver();
    items[0]!.sha256 = digest(9);
    expect(await run()).toMatchObject(gap);
    items[0]!.sha256 = digest(1);
    row.verifiedAt = null;
    expect(await run()).toMatchObject(gap);
    ledger.delete(1);
    expect(await run()).toMatchObject(gap);
    expect(post.mock.calls.some(([name]) => name.startsWith('register_'))).toBe(false);
  });

  it('confirms a retirement delivered after the ledger page against that same version', async () => {
    const { run, ledger, copies, deliver, reader, post } = fixture();
    await run();
    deliver();
    const row = ledger.get(1)!;
    const event = {
      organizationId,
      versionId: row.manifest.versionId,
      reason: 'deleted' as const,
      retiredAt: '2026-12-17T10:02:00.000001+00:00',
    };
    const get = reader.get;
    reader.get = async (key) => {
      if (key === retirementKey(event)) {
        row.retirement = event;
        copies.set(key, encodeMetadata(event));
      }
      return get(key);
    };
    post.mockClear();
    expect(await run()).toEqual(verified);
    expect(post).toHaveBeenCalledWith('snapshot_file_obligations', {
      p_id: snapshotId,
      p_after: 0,
      p_limit: 1,
    });
    row.retirement = null;
    reader.get = get;
    expect(await run()).toMatchObject({ verifiedCutoff: null, gapPositions: [1] });
  });

  it('refuses a newer save returned in place of the captured draft on the second ledger read', async () => {
    const { run, ledger, rpc, register, deliver } = fixture();
    register(1);
    deliver();
    const read = rpc.snapshot_file_obligations!;
    let passes = 0;
    rpc.snapshot_file_obligations = (args) => {
      if (args.p_after === 0 && ++passes === 2) {
        const row = ledger.get(1)!;
        row.manifest = {
          ...row.manifest,
          bucket: 'documents',
          fileRole: 'draft-pdf',
          versionId: id(90),
          revision: 2,
          path: draft.replace('a'.repeat(32), 'b'.repeat(32)),
        };
        deliver();
      }
      return read(args);
    };
    expect(await run()).toEqual(failed);
    expect(passes).toBe(2);
  });

  it('never opens an object whose metadata the database misreports', async () => {
    const { run, rpc, fetch } = fixture();
    const read = rpc.snapshot_object_metadata!;
    for (const bad of [{ object_id: 'bad' }, { size_bytes: 0 }, { extra: draft }]) {
      rpc.snapshot_object_metadata = (args) => ({ ...(read(args) as object), ...bad });
      expect(await run()).toMatchObject({ verifiedCutoff: null, gapPositions: [1, 2, 3, 4] });
    }
    expect(fetch.mock.calls.every(([, init]) => init.method === 'POST')).toBe(true);
  });

  it('rejects missing signature evidence and interrupted listings without registering a partial group', async () => {
    const { run, items, ledger, rpc } = fixture();
    items[2]!.digest_before = digest(99);
    expect(await run()).toMatchObject({ verifiedCutoff: null, gapPositions: [1, 2, 3, 4] });
    items[2]!.digest_before = digest(2);
    rpc.snapshot_sheet_paths = () => ({
      paths: [prefix + '1.pdf'],
      next: prefix + '2-deadbeef.pdf',
    });
    expect(await run()).toMatchObject({ verifiedCutoff: null, gapPositions: [1, 2, 3, 4] });
    expect([...ledger.keys()]).toEqual([1]);
  });

  it.each([
    ['P0001', 'file_backup_snapshot_stale'],
    ['P0001', 'file_backup_snapshot_path_conflict'],
    ['P0001', 'file_backup_snapshot_object_mismatch'],
    ['55P03', 'lock unavailable'],
  ])('continues past a refused file (%s %s) and reports the gap', async (code, message) => {
    const { run, post, ledger, rpc, deliver } = fixture();
    post.mockImplementation((name, args) =>
      name === 'register_snapshot_file'
        ? Response.json({ code, message }, { status: code === '55P03' ? 500 : 400 })
        : Response.json(rpc[name]!(args))
    );
    expect(await run()).toMatchObject({ status: 'incomplete', verifiedCutoff: null });
    expect([...ledger.keys()].sort()).toEqual([2, 4]);
    deliver();
    expect(await run()).toMatchObject({
      status: 'incomplete',
      capturedAt: cutoff,
      gapPositions: [1],
      verifiedVersions: 2,
    });
  });

  it('keeps a locked sheet group unresolved and verifies the unrelated draft', async () => {
    const { run, post, register, rpc, deliver } = fixture();
    register(1);
    deliver();
    post.mockImplementation((name, args) =>
      name === 'register_snapshot_sheet'
        ? Response.json({ code: '55P03', message: draft }, { status: 500 })
        : Response.json(rpc[name]!(args))
    );
    expect(await run()).toMatchObject({
      status: 'incomplete',
      capturedAt: cutoff,
      verifiedCutoff: null,
      gapPositions: [2, 4],
      verifiedVersions: 1,
    });
  });

  it('stops on an ambiguous or unexpected registration error', async () => {
    for (const [status, code, message] of [
      [503, 'P0001', 'file_backup_snapshot_stale'],
      [500, 'P0001', 'file_backup_snapshot_stale'],
      [500, 'XX000', 'server error'],
      [400, 'P0001', 'unexpected_failure'],
      [403, '42501', 'permission denied'],
    ] as const) {
      const { run, post, rpc, ledger } = fixture();
      post.mockImplementation((name, args) =>
        name === 'register_snapshot_file'
          ? Response.json({ code, message }, { status })
          : Response.json(rpc[name]!(args))
      );
      expect(await run()).toEqual(failed);
      expect(ledger.size).toBe(0);
    }
  });

  it('accepts cached bytes only when the captured digest matches', async () => {
    const { run, downloads, deliver } = fixture();
    await run();
    deliver();
    for (const status of ['HIT', 'EXPIRED', 'REVALIDATED']) {
      const headers = { 'CF-Cache-Status': status, Age: '10' };
      downloads.set(draft, () => new Response(pdf(1), { headers }));
      expect(await run()).toEqual(verified);
      downloads.set(draft, () => new Response(pdf(9), { headers }));
      expect(await run()).toMatchObject({ status: 'incomplete', gapPositions: [1] });
    }
  });

  it('requires a fresh response for invoices with no independent digest', async () => {
    const { run, items, downloads, rpc, post, fetch, register, ledger, deliver } = fixture();
    const path = organizationId + '/in_Test-' + id(30) + '.pdf';
    Object.assign(items[0]!, {
      bucket: 'billing-invoices',
      path,
      source_id: 'in_Test',
      file_role: 'invoice',
      sha256: null,
    });
    const read = rpc.snapshot_object_metadata!;
    rpc.snapshot_object_metadata = (args) =>
      args.p_path === path
        ? {
            object_id: id(11),
            bucket: 'billing-invoices',
            path,
            content_type: contentType,
            size_bytes: pdf(1).length,
          }
        : read(args);
    rpc.register_snapshot_file = () => {
      const { version_id } = register(1);
      const entry = ledger.get(1)!;
      entry.manifest = {
        ...entry.manifest,
        bucket: 'billing-invoices',
        fileRole: 'invoice',
        sourceId: 'in_Test',
        path,
        revision: 1,
      };
      return version_id;
    };
    downloads.set(path, () => new Response(pdf(1), { headers: { 'CF-Cache-Status': 'HIT' } }));
    expect(await run()).toMatchObject({ status: 'incomplete', verifiedCutoff: null });
    expect(post.mock.calls.some(([name]) => name === 'register_snapshot_file')).toBe(false);
    const url = fetch.mock.calls.find(([url]) => url.includes(path))![0];
    expect(new URL(url).searchParams.get('cacheNonce')).toBeTruthy();
    downloads.set(
      path,
      () => new Response(pdf(1), { headers: { 'CF-Cache-Status': 'MISS', Age: '0' } })
    );
    expect(await run()).toMatchObject({ status: 'incomplete', verifiedCutoff: null });
    deliver();
    expect(await run()).toEqual(verified);
    expect(post).toHaveBeenCalledWith(
      'register_snapshot_file',
      expect.objectContaining({
        p_position: 1,
        p_sha256: digest(1),
        p_size_bytes: pdf(1).length,
      })
    );
  });

  it('preserves the error type on a non-JSON registration failure', async () => {
    const { fetch } = fixture();
    fetch.mockResolvedValueOnce(new Response('gateway failure', { status: 500 }));
    const db = supabase(env, env.RECONCILER_TOKEN);
    await expect(db.rpc('register_snapshot_file', {})).rejects.toBeInstanceOf(BackupRequestError);
  });

  it('rejects partial, redirected and truncated source downloads even after delivery', async () => {
    const { run, downloads, deliver } = fixture();
    await run();
    deliver();
    const responses: ResponseInit[] = [
      { status: 206 },
      { status: 302 },
      { headers: { 'Content-Range': 'bytes 0-5/100' } },
      { headers: { 'Content-Length': '1' } },
    ];
    for (const init of responses) {
      downloads.set(draft, () => new Response(pdf(1), init));
      expect(await run()).toMatchObject({ verifiedCutoff: null, gapPositions: [1] });
    }
    downloads.set(draft, () => new Response(pdf(1).slice(1)));
    expect(await run()).toMatchObject({ verifiedCutoff: null, gapPositions: [1] });
  });

  it('refuses partial registrations and lost or misplaced obligations, including on the final read', async () => {
    const { run, rpc, register, ledger, deliver } = fixture();
    register(2);
    rpc.register_snapshot_sheet = () => [register(4)];
    expect(await run()).toEqual(failed);
    deliver();
    expect(await run()).toEqual(verified);
    const original = rpc.snapshot_file_obligations!;
    for (const bad of [
      null,
      [],
      [{ position: 2, obligation: null }],
      [{ position: 1, obligation: ledger.get(2) }],
      [{ position: 1, obligation: { ...ledger.get(1), extra: draft } }],
      [{ position: 1, obligation: { ...ledger.get(1), verifiedAt: 'bad' } }],
    ]) {
      ledger.delete(1);
      let reads = 0;
      rpc.snapshot_file_obligations = (args) => (++reads === 3 ? bad : original(args));
      expect(await run()).toEqual(failed);
    }
    rpc.snapshot_file_obligations = original;
    ledger.delete(1);
    rpc.register_snapshot_file = () => id(21);
    expect(await run()).toEqual(failed);
  });

  it('withholds the cutoff on an unknown bucket, invalid header or truncated snapshot', async () => {
    const { run, rpc, fetch, items } = fixture();
    for (const bad of [
      { id: id(90) },
      { cutoff: '2026-12-17T11:00:00+01:00' },
      { item_count: null },
      { item_count: 1.5 },
      { item_count: -1 },
    ]) {
      rpc.capture_file_backup_snapshot = () => ({ ...header, ...bad });
      expect(await run()).toEqual({ ...failed, capturedAt: null });
    }
    expect(fetch).toHaveBeenCalledTimes(5);
    rpc.capture_file_backup_snapshot = () => ({
      ...header,
      item_count: 0,
      unknown_buckets: [draft],
    });
    expect(await run()).toEqual({
      ...verified,
      status: 'incomplete',
      capturedAt: cutoff,
      itemCount: 0,
      verifiedVersions: 0,
      errors: 1,
      verifiedCutoff: null,
    });
    rpc.capture_file_backup_snapshot = () => header;
    const [first, second] = items;
    for (const page of [
      null,
      [],
      [second],
      [first, first],
      [...items, { ...first, position: 5 }],
      [{ ...first, snapshot_id: id(90) }],
      [{ ...first, extra: draft }],
    ]) {
      fetch.mockClear();
      rpc.file_backup_snapshot_page = () => page;
      expect(await run()).toEqual(failed);
      expect(fetch).toHaveBeenCalledTimes(2);
    }
  });
});

describe('nightly reconcileSnapshot', () => {
  const previous = '2026-12-17T12:00:00.000001+00:00';
  const later = '2026-12-18T10:00:00.000001+00:00';
  const passed = { ...verified, verifiedCutoff: later };

  function covered() {
    const context = fixture();
    const { reader, copies, ledger, rpc, fetch } = context;
    for (const position of [1, 2, 4]) context.register(position);
    context.deliver();
    rpc.capture_file_backup_snapshot = () => ({ ...header, cutoff: later });
    const head = vi.fn(async (key: string) => {
      const file = copies.get(key);
      if (file === undefined) return null;
      const bytes = new TextEncoder().encode(file);
      return {
        size: bytes.length,
        checksums: { sha256: new Uint8Array(sha256(bytes)).buffer } as { sha256?: ArrayBuffer },
      };
    });
    const get = vi.fn(reader.get);
    const opened = () => ({
      primary: [...ledger]
        .filter(([, { manifest }]) =>
          fetch.mock.calls.some(
            ([url, init]) => init.method !== 'POST' && url.includes(manifest.path)
          )
        )
        .map(([position]) => position),
      backup: [...ledger]
        .filter(([, { manifest }]) => get.mock.calls.some(([key]) => key === objectKey(manifest)))
        .map(([position]) => position),
    });
    const check = (mode: 'full' | 'nightly', cutoff?: string | null) =>
      reconcileSnapshot(env, snapshotId, { get, head }, mode, cutoff);
    return { ...context, head, get, opened, check, nightly: () => check('nightly', previous) };
  }

  it('checks unchanged copies against the provider digest without reading either file', async () => {
    const { nightly, opened, get, ledger, post } = covered();
    expect(await nightly()).toEqual(passed);
    expect(opened()).toEqual({ primary: [], backup: [] });
    for (const { manifest } of ledger.values()) {
      expect(get).toHaveBeenCalledWith(manifestKey(manifest));
      expect(get).toHaveBeenCalledWith(retirementKey(manifest));
    }
    expect(post.mock.calls.some(([name]) => name.startsWith('register_'))).toBe(false);
  });

  it('reads every file in a full run or without an earlier verified cutoff', async () => {
    for (const [mode, cutoff] of [
      ['full', previous],
      ['nightly', undefined],
      ['nightly', null],
      ['nightly', later],
      ['nightly', '2026-12-19T10:00:00Z'],
    ] as const) {
      const { check, opened, head } = covered();
      expect(await check(mode, cutoff)).toEqual(passed);
      expect(opened()).toEqual({ primary: [1, 2, 4], backup: [1, 2, 4] });
      expect(head).not.toHaveBeenCalled();
    }
    const { get, opened } = covered();
    expect(await reconcileSnapshot(env, snapshotId, { get }, 'nightly', previous)).toEqual(passed);
    expect(opened()).toEqual({ primary: [1, 2, 4], backup: [1, 2, 4] });
  });

  it('refuses a malformed cutoff before any request', async () => {
    const { check, fetch } = covered();
    expect(await check('nightly', '2026-12-17')).toEqual({ ...failed, capturedAt: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['no SHA-256', { checksums: {}, etag: digest(1), customMetadata: { sha256: digest(1) } }],
    ['another length', { size: 1 }],
    ['another digest', { checksums: { sha256: new ArrayBuffer(32) } }],
  ])('checks missing or contradictory provider evidence: %s', async (kind, change) => {
    const { nightly, head, ledger, opened } = covered();
    const read = head.getMockImplementation()!;
    head.mockImplementation(async (key) => {
      const object = await read(key);
      return object && key === objectKey(ledger.get(1)!.manifest)
        ? { ...object, ...change }
        : object;
    });
    const report = await nightly();
    if (kind === 'no SHA-256') {
      expect(report).toEqual(passed);
      expect(opened()).toEqual({ primary: [1], backup: [1] });
    } else {
      expect(report).toMatchObject({ verifiedCutoff: null, gapPositions: [1] });
    }
  });

  it('never borrows a proven draft path to register an unmeasured issued file', async () => {
    const { nightly, items, ledger, post, downloads } = covered();
    items[1] = { ...items[0]!, position: 2, file_role: 'issued-pdf' };
    ledger.delete(2);
    downloads.set(draft, () => new Response(pdf(9)));
    expect((await nightly()).verifiedCutoff).toBeNull();
    expect(post.mock.calls.some(([name]) => name === 'register_snapshot_file')).toBe(false);
  });

  it('hashes versions verified since the previous cutoff, including the rest of their signature chain', async () => {
    const { nightly, ledger, opened } = covered();
    ledger.get(4)!.verifiedAt = previous;
    expect(await nightly()).toEqual(passed);
    expect(opened()).toEqual({ primary: [2, 4], backup: [2, 4] });
  });

  it('registers a newly found file only after measuring it', async () => {
    const { nightly, ledger, opened, post } = covered();
    ledger.delete(1);
    expect(await nightly()).toMatchObject({ status: 'incomplete', gapPositions: [1] });
    expect(opened().primary).toEqual([1]);
    expect(post).toHaveBeenCalledWith(
      'register_snapshot_file',
      expect.objectContaining({ p_position: 1, p_sha256: digest(1) })
    );
  });

  it('always reads an invoice, which has no captured digest', async () => {
    const { nightly, items, ledger, rpc, downloads, opened, deliver } = covered();
    const path = organizationId + '/in_Test-' + id(30) + '.pdf';
    const invoice = { bucket: 'billing-invoices', path } as const;
    Object.assign(items[0]!, {
      ...invoice,
      source_id: 'in_Test',
      file_role: 'invoice',
      sha256: null,
    });
    const row = ledger.get(1)!;
    row.manifest = {
      ...row.manifest,
      ...invoice,
      fileRole: 'invoice',
      sourceId: 'in_Test',
      revision: 1,
    };
    deliver();
    const read = rpc.snapshot_object_metadata!;
    rpc.snapshot_object_metadata = (args) =>
      args.p_path === path
        ? { ...(read({ ...args, p_path: draft }) as object), ...invoice }
        : read(args);
    downloads.set(path, () => new Response(pdf(1)));
    expect(await nightly()).toEqual(passed);
    expect(opened()).toEqual({ primary: [1], backup: [1] });
  });

  it('keeps a lost copy, manifest, source, ledger entry or signature proof as a gap', async () => {
    const breaks: [number[], (context: ReturnType<typeof covered>) => void][] = [
      [[1], ({ copies, ledger }) => copies.delete(objectKey(ledger.get(1)!.manifest))],
      [[1], ({ copies, ledger }) => copies.set(objectKey(ledger.get(1)!.manifest), pdf(9))],
      [[1], ({ copies, ledger }) => copies.delete(manifestKey(ledger.get(1)!.manifest))],
      [[1], ({ items }) => (items[0]!.sha256 = digest(9))],
      [
        [1],
        ({ rpc }) => {
          const read = rpc.snapshot_object_metadata!;
          rpc.snapshot_object_metadata = (args) => (args.p_path === draft ? null : read(args));
        },
      ],
      [[2, 3, 4], ({ items }) => (items[2]!.digest_before = digest(9))],
      [[2], ({ ledger }) => (ledger.get(2)!.manifest.sha256 = digest(9))],
    ];
    for (const [gapPositions, damage] of breaks) {
      const context = covered();
      damage(context);
      expect(await context.nightly()).toMatchObject({ verifiedCutoff: null, gapPositions });
    }
  });

  it('confirms the provider digest again after measuring and reads a copy that lost it', async () => {
    const { nightly, head, ledger, copies, opened } = covered();
    const key = objectKey(ledger.get(1)!.manifest);
    const read = head.getMockImplementation()!;
    let checks = 0;
    head.mockImplementation(async (path) => {
      if (path === key && ++checks === 2) copies.delete(key);
      return read(path);
    });
    expect(await nightly()).toMatchObject({ verifiedCutoff: null, gapPositions: [1] });
    expect(opened()).toEqual({ primary: [], backup: [1] });
  });

  it('fails if an unread version leaves or changes in the ledger during the run', async () => {
    for (const change of [
      (ledger: Map<number, SnapshotObligation>) => ledger.delete(1),
      (ledger: Map<number, SnapshotObligation>) =>
        ledger.set(1, { ...ledger.get(1)!, verifiedAt: null }),
      (ledger: Map<number, SnapshotObligation>) => {
        const row = ledger.get(1)!;
        ledger.set(1, { ...row, manifest: { ...row.manifest, versionId: id(90) } });
      },
    ]) {
      const { nightly, ledger, rpc, post } = covered();
      const read = rpc.snapshot_file_obligations!;
      let passes = 0;
      rpc.snapshot_file_obligations = (args) => {
        if (args.p_after === 0 && ++passes === 2) change(ledger);
        return read(args);
      };
      expect(await nightly()).toEqual({ ...failed, capturedAt: later });
      expect(post.mock.calls.some(([name]) => name.startsWith('register_'))).toBe(false);
    }
  });

  it('rechecks skipped receipts after registering an unrelated missing version', async () => {
    const { nightly, ledger, rpc } = covered();
    ledger.delete(2);
    const register = rpc.register_snapshot_sheet!;
    rpc.register_snapshot_sheet = (args) => {
      const result = register(args);
      ledger.get(1)!.verifiedAt = later;
      ledger.get(2)!.verifiedAt = later;
      return result;
    };
    expect(await nightly()).toEqual({ ...failed, capturedAt: later });
  });

  it('requires the retirement marker and hashes the last copy once the source is gone', async () => {
    const { nightly, ledger, copies, rpc, opened } = covered();
    const row = ledger.get(1)!;
    const event = {
      organizationId,
      versionId: row.manifest.versionId,
      reason: 'replaced' as const,
      retiredAt: '2026-12-18T10:01:00+00:00',
    };
    row.retirement = event;
    expect(await nightly()).toMatchObject({ verifiedCutoff: null, gapPositions: [1] });
    copies.set(retirementKey(event), encodeMetadata(event));
    expect(await nightly()).toEqual(passed);
    expect(opened()).toEqual({ primary: [], backup: [] });
    const read = rpc.snapshot_object_metadata!;
    rpc.snapshot_object_metadata = (args) => (args.p_path === draft ? null : read(args));
    expect(await nightly()).toEqual(passed);
    expect(opened()).toEqual({ primary: [], backup: [1] });
  });

  it('leaves silent damage behind an intact provider digest to the full run and restore sample', async () => {
    const { nightly, check, head, get, ledger, copies } = covered();
    const key = objectKey(ledger.get(1)!.manifest);
    const read = head.getMockImplementation()!;
    const intact = await read(key);
    head.mockImplementation(async (path) => (path === key ? intact : read(path)));
    copies.set(key, pdf(9));
    const report = await nightly();
    expect(report).toEqual(passed);
    expect(await check('full')).toMatchObject({ verifiedCutoff: null, gapPositions: [1] });
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-18T10:02:00Z'));
      expect(await verifyRestoreSample({ get, head }, report, [...ledger.values()])).toMatchObject({
        status: 'failed',
        checked: 3,
        failures: 1,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
