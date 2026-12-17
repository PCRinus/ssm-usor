import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { clientFileExtensions } from '@ssm-usor/contracts';
import { describe, expect, it, vi } from 'vitest';

import { measureSnapshot, type SnapshotItem, type SnapshotSource } from './measure-snapshot';
import { measureSource } from './storage';

const id = (n: number) => '90000000-0000-4000-8000-' + String(n).padStart(12, '0');
const digest = (text: string) => bytesToHex(sha256(new TextEncoder().encode(text)));
const owner = id(1);
const client = id(2);
const source = id(3);
const snapshotId = id(4);
const pdf = 'application/pdf';
const file = {
  snapshot_id: snapshotId,
  position: 1,
  kind: 'file',
  organization_id: owner,
  file_role: 'client-file',
  source_id: source,
  revision: 1,
  bucket: 'client-files',
  path: owner + '/' + client + '/' + source + '.pdf',
  size_bytes: 3,
  content_type: pdf,
  sha256: digest('abc'),
  signature_id: null,
  digest_before: null,
  version_prefix: null,
  gap: null,
} satisfies SnapshotItem;
const object = {
  bucket: file.bucket,
  path: file.path,
  object_id: id(5),
  content_type: pdf,
  size_bytes: 3,
};
const nothing = { files: [], sheets: [] };
const statement = [owner, client, 'work-accidents', id(6), 'statements', source].join('/') + '/';
const paper = {
  ...file,
  bucket: 'work-accident-statements',
  file_role: 'paper-original',
  path: statement + 'paper-original-' + 'a'.repeat(32),
  size_bytes: null,
  content_type: null,
};

function fixture(rows: SnapshotItem[] = [file]) {
  const adapter: SnapshotSource = {
    async list() {
      throw new Error('unexpected listing');
    },
    metadata: vi.fn(async () => object),
    open: vi.fn(async () => new Blob(['abc']).stream()),
  };
  return {
    adapter,
    scan: () => measureSnapshot(rows, adapter),
  };
}

describe('measureSnapshot', () => {
  it('leaves unsafe, unclassified and unresolved references unopened', async () => {
    const rows = [
      { ...file, gap: 'invalid_reference' },
      { ...file, path: file.path.replace('.pdf', '.jpeg'), content_type: 'image/jpeg' },
      { ...file, organization_id: id(88) },
      { ...file, source_id: id(89) },
      { ...file, bucket: 'documents' },
      { ...file, file_role: 'other' },
      { ...file, path: file.path.replace(client, '..') },
      { ...file, path: file.path.replace(client, '%2e%2e') },
      { ...paper, path: statement + 'id-photo' },
      { ...paper, path: paper.path.replace(source, id(90)) },
      { ...paper, source_id: null },
      { ...file, size_bytes: null },
      { ...file, sha256: null },
      { ...file, revision: 2 },
      { ...file, path: file.path.replace('.pdf', 'xpdf') },
      { ...paper, path: paper.path.replace(client, 'ABCDEF12-0000-4000-8000-000000000002') },
    ].map((row, i) => ({ ...row, position: i + 1 }));
    const { adapter, scan } = fixture(rows);
    expect(await scan()).toEqual(nothing);
    expect(adapter.metadata).not.toHaveBeenCalled();
    expect(adapter.open).not.toHaveBeenCalled();
  });

  it('preserves the captured digest without inventing a measurement for an absent object', async () => {
    const { adapter, scan } = fixture();
    const absent = expect.objectContaining({
      position: 1,
      sha256: file.sha256,
      object_id: null,
    });
    adapter.metadata = async () => null;
    expect(await scan()).toEqual({ files: [absent], sheets: [] });
    expect(adapter.open).not.toHaveBeenCalled();
    adapter.metadata = vi.fn().mockResolvedValueOnce(object).mockResolvedValue(null);
    expect(await scan()).toEqual({ files: [absent], sheets: [] });
    adapter.metadata = vi.fn().mockResolvedValueOnce(object).mockResolvedValue(null);
    adapter.open = async () => new Blob(['xyz']).stream();
    expect(await scan()).toEqual(nothing);
  });

  it('rejects inconsistent, replaced and corrupt objects without exposing adapter errors', async () => {
    const { adapter, scan } = fixture();
    for (const value of [
      { ...object, bucket: 'documents' },
      { ...object, path: file.path + 'x' },
      { ...object, size_bytes: 2 },
      { ...object, content_type: 'text/plain' },
    ]) {
      adapter.metadata = async () => value;
      expect(await scan()).toEqual(nothing);
    }
    expect(adapter.open).not.toHaveBeenCalled();
    adapter.metadata = vi
      .fn()
      .mockResolvedValueOnce(object)
      .mockResolvedValue({ ...object, object_id: id(90) });
    expect(await scan()).toEqual(nothing);
    adapter.metadata = async () => object;
    for (const text of [null, 'ab', 'xyz', 'abcd']) {
      adapter.open = async () => (text === null ? null : new Blob([text]).stream());
      expect(await scan()).toEqual(nothing);
    }
    adapter.open = async () =>
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('abc'));
        },
        pull(controller) {
          controller.error(new Error(file.path));
        },
      });
    expect(await scan()).toEqual(nothing);
  });

  it('rejects oversized uploads before opening their bodies', async () => {
    const doc = { ...file, bucket: 'documents', size_bytes: null };
    const plan = {
      ...doc,
      file_role: 'evacuation-plan',
      path: [owner, client, 'evacuation-plans', id(6), source, id(7) + '.pdf'].join('/'),
    };
    const signed = {
      ...doc,
      file_role: 'signed-copy',
      path: [owner, client, id(6), '2-' + 'b'.repeat(32) + '.signed.pdf'].join('/'),
    };
    for (const [row, size_bytes] of [
      [{ ...file, size_bytes: 26214401 }, 26214401],
      [paper, 26214401],
      [signed, 15728641],
      [plan, 6000001],
    ] as const) {
      const { adapter, scan } = fixture([row]);
      adapter.metadata = async (bucket, path) => ({ ...object, bucket, path, size_bytes });
      expect(await scan()).toEqual(nothing);
      expect(adapter.open).not.toHaveBeenCalled();
    }
  });

  it('accepts each ordinary publication shape and preserves null evidence', async () => {
    const document = [owner, client, id(6), '2-' + 'b'.repeat(32)].join('/');
    const doc = { ...file, bucket: 'documents', size_bytes: null };
    const rows = [
      file,
      { ...file, path: file.path.replace('.pdf', '.jpg'), content_type: 'image/jpeg' },
      {
        ...file,
        file_role: 'accident-evidence',
        path: [owner, client, 'work-accidents', id(6), source].join('/'),
      },
      paper,
      ...['signed', 'typed-copy', 'attested-original'].map((role) => ({
        ...paper,
        file_role: role,
        path: statement + role + '-12345678.pdf',
        content_type: pdf,
      })),
      {
        ...doc,
        file_role: 'signing-agreement',
        path: [owner, 'signing-agreements', client, id(6), 'v1-12345678.pdf'].join('/'),
      },
      {
        ...doc,
        file_role: 'evacuation-plan',
        path: [owner, client, 'evacuation-plans', id(6), source, id(7) + '.pdf'].join('/'),
      },
      { ...doc, file_role: 'signed-copy', path: document + '.signed.pdf' },
      ...['draft', 'issued'].flatMap((role) => [
        { ...doc, file_role: role + '-pdf', path: document + '.pdf' },
        {
          ...doc,
          file_role: role + '-word',
          path: document + '.docx',
          content_type: clientFileExtensions.docx,
        },
      ]),
    ];
    for (const row of rows) {
      const { adapter, scan } = fixture([row]);
      const metadata = {
        ...object,
        bucket: row.bucket,
        path: row.path,
        content_type: row.content_type ?? 'image/png',
      };
      adapter.metadata = async () => metadata;
      expect(await scan()).toEqual({
        files: [expect.objectContaining({ ...metadata, position: 1, sha256: file.sha256 })],
        sheets: [],
      });
    }
    const { adapter, scan } = fixture([paper]);
    adapter.metadata = async () => ({
      ...object,
      bucket: paper.bucket,
      path: paper.path,
      content_type: 'text/html',
    });
    expect(await scan()).toEqual(nothing);
    expect(adapter.open).not.toHaveBeenCalled();
  });
});

function rounds() {
  function round(n: number) {
    const prefix = owner + '/itm-reports/2026-2/' + id(n) + '-v';
    const base = {
      ...file,
      bucket: 'documents',
      file_role: 'itm-report',
      source_id: id(n),
      size_bytes: null,
    };
    const first = prefix + '1.pdf';
    const second = prefix + '2-12345678.pdf';
    const history = {
      ...base,
      kind: 'history' as const,
      version_prefix: prefix,
      path: null,
      sha256: null,
    };
    const signature = {
      ...history,
      kind: 'signature' as const,
      revision: null,
      signature_id: id(100 + n),
      digest_before: file.sha256,
      sha256: digest('def'),
    };
    const current = { ...base, revision: 2, path: second, sha256: signature.sha256 };
    return { prefix, first, second, history, signature, current };
  }
  const a = round(11),
    b = round(12);
  const items: SnapshotItem[] = [
    a.history,
    b.signature,
    b.current,
    a.current,
    a.signature,
    b.history,
  ].map((row, i) => ({ ...row, position: i + 1 }));
  const { adapter, scan } = fixture(items);
  const paths = [a.first, a.second, b.first, b.second];
  adapter.list = async (prefix) => ({
    paths: paths.filter((path) => path.startsWith(prefix)),
    next: null,
  });
  adapter.metadata = vi.fn(async (bucket, path) => ({
    ...object,
    bucket,
    path,
    object_id: id(20 + paths.indexOf(path)),
  }));
  adapter.open = vi.fn(async ({ path }) =>
    new Blob([path.endsWith('1.pdf') ? 'abc' : 'def']).stream()
  );
  return { a, b, items, adapter, scan };
}

describe('scoped sheet listings', () => {
  it('opens known sheet paths without listing the folder', async () => {
    const prefix = [owner, 'test-sheets', client, id(5), id(6), 'v'].join('/');
    const first = {
      ...file,
      bucket: 'documents',
      file_role: 'test-sheet',
      size_bytes: null,
      path: prefix + '1-12345678.pdf',
    };
    const history = { ...first, kind: 'history' as const, version_prefix: prefix };
    const next = { ...first, position: 2, revision: 2, path: prefix + '2-12345678.pdf' };
    for (const rows of [[first], [history, next]]) {
      const { adapter, scan } = fixture(rows);
      adapter.list = vi.fn(adapter.list);
      adapter.metadata = async (bucket, path) => ({
        ...object,
        bucket,
        path,
        object_id: path === first.path ? id(20) : id(21),
      });
      expect((await scan()).sheets).toMatchObject([
        { versions: rows.map(({ position, path }) => ({ position, path })) },
      ]);
      expect(adapter.list).not.toHaveBeenCalled();
      expect(adapter.open).toHaveBeenCalledTimes(rows.length);
    }
  });

  it('separates interleaved rounds in the same folder', async () => {
    const { a, b, adapter, scan } = rounds();
    const { files, sheets } = await scan();
    expect(files).toEqual([]);
    expect(sheets).toHaveLength(2);
    for (const [index, round] of [a, b].entries()) {
      expect(sheets[index]).toMatchObject({
        source_id: round.current.source_id,
        versions: expect.arrayContaining([
          expect.objectContaining({ revision: 1, path: round.first }),
          expect.objectContaining({ revision: 2, path: round.second }),
        ]),
        signatures: [{ signature_id: round.signature.signature_id }],
      });
    }
    expect(adapter.metadata).toHaveBeenCalledTimes(8);
    expect(adapter.open).toHaveBeenCalledTimes(4);
  });

  it.each(['3-12345678.pdf', '2-aaaaaaaa.pdf', '1-12345678.pdf', '2-../../../x'])(
    'opens nothing when the listing names an upload outside the history: %s',
    async (name) => {
      const { a, b, adapter, scan } = rounds();
      const list = adapter.list;
      adapter.list = async (prefix, cursor) =>
        prefix === a.prefix
          ? { paths: [a.first, prefix + name].sort(), next: null }
          : list(prefix, cursor);
      expect((await scan()).sheets).toMatchObject([{ source_id: b.current.source_id }]);
      expect(adapter.metadata).toHaveBeenCalledTimes(4);
    }
  );

  it('rejects a foreign prefix before listing and a changed PDF after reading', async () => {
    const { a, b, items, adapter, scan } = rounds();
    const list = vi.fn(adapter.list);
    adapter.list = list;
    items[0]!.version_prefix = a.prefix.replace(owner, id(99));
    const other = [{ source_id: b.current.source_id }];
    expect((await scan()).sheets).toMatchObject(other);
    expect(list).toHaveBeenCalledTimes(1);
    expect(adapter.open).toHaveBeenCalledTimes(2);
    items[0]!.version_prefix = a.prefix;
    const open = adapter.open;
    adapter.open = async (object) =>
      object.path === a.second ? new Blob(['xyz']).stream() : open(object);
    expect((await scan()).sheets).toMatchObject(other);
    expect(list).toHaveBeenCalledTimes(3);
  });

  it('reads every candidate for a digest-only revision, including a later ambiguous match', async () => {
    const { a } = rounds();
    const prefix = [owner, 'test-sheets', client, id(5), id(6), 'v'].join('/');
    const current = prefix + '2-12345678.pdf';
    const rows = [a.history, a.signature, a.current].map((row, i) => ({
      ...row,
      position: i + 1,
      file_role: 'test-sheet',
      path: row.kind === 'file' ? current : null,
      version_prefix: row.kind === 'file' ? null : prefix,
    }));
    const first = prefix + '1-12345678.pdf';
    const other = prefix + '1-aaaaaaaa.pdf';
    const { adapter, scan } = fixture(rows);
    adapter.list = async (_, cursor) =>
      cursor === null ? { paths: [first, other], next: other } : { paths: [current], next: null };
    adapter.metadata = async (bucket, path) => ({
      ...object,
      bucket,
      path,
      object_id: id(20 + [first, current, other].indexOf(path)),
    });
    adapter.open = vi.fn(async ({ path }) => new Blob([path === current ? 'def' : 'abc']).stream());
    expect(await scan()).toEqual(nothing);
    expect(adapter.open).toHaveBeenCalledTimes(3);
  });

  it('discards the whole round on failed pagination or missing, repeated or unordered paths', async () => {
    const { a, b, adapter, scan } = rounds();
    const rest = { paths: [a.second], next: null };
    for (const [first, second] of [
      [{ paths: [a.first], next: a.first }, null],
      [{ paths: [a.first], next: a.second }, rest],
      [{ paths: [], next: a.first }, rest],
      [{ paths: [a.second], next: null }, rest],
      [{ paths: [a.second, a.first], next: null }, rest],
      [
        { paths: [a.first, a.second], next: a.second },
        { paths: [a.second], next: a.second },
      ],
    ]) {
      vi.mocked(adapter.open).mockClear();
      adapter.list = async (prefix, cursor) => {
        if (prefix === b.prefix) return { paths: [b.first, b.second], next: null };
        const page = cursor === null ? first : second;
        if (!page) throw new Error(a.first);
        return page;
      };
      expect((await scan()).sheets).toMatchObject([{ source_id: b.current.source_id }]);
    }
    expect(adapter.open).toHaveBeenCalledTimes(2);
  });
});

describe('measureSource', () => {
  const bytes = (text: string) => new TextEncoder().encode(text);

  it('hashes every chunk through EOF', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of ['a', '', 'bc', '']) controller.enqueue(bytes(part));
        controller.close();
      },
    });
    expect(await measureSource(object, body)).toEqual({ ...object, sha256: digest('abc') });
  });

  it('cancels the source on trailing data', async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes('abc'));
      },
      pull(controller) {
        controller.enqueue(bytes('d'));
      },
      cancel,
    });
    await expect(measureSource(object, body)).rejects.toThrow('Oversized');
    expect(cancel).toHaveBeenCalledOnce();
  });
});
