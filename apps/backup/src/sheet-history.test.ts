import { describe, expect, it, vi } from 'vitest';

import { measureSheetCandidate, resolveSheetHistory } from './sheet-history';
import { BackupIntegrityError } from './storage';

const id = (n: number) => '90000000-0000-4000-8000-' + String(n).padStart(12, '0');
const digest = (n: number) => String(n).padStart(64, '0');
const pdf = { bucket: 'documents', content_type: 'application/pdf' } as const;
const owner = id(1);
const source = id(2);
const prefixes = {
  'signed-sheet': owner + '/signed-sheets/' + id(3) + '/' + id(4) + '/su-10/v',
  'test-sheet': owner + '/test-sheets/' + id(3) + '/' + id(4) + '/' + id(5) + '/v',
  'itm-report': owner + '/itm-reports/2026-2/' + source + '-v',
};

function sheet(file_role: keyof typeof prefixes = 'signed-sheet') {
  const version_prefix = prefixes[file_role];
  const row = {
    ...pdf,
    file_role,
    organization_id: owner,
    source_id: source,
    snapshot_id: id(6),
    size_bytes: null,
    gap: null,
    signature_id: null,
    digest_before: null,
  };
  function candidate(revision: number, bytes = revision, object = revision) {
    const suffix =
      file_role === 'itm-report' && revision === 1
        ? '1.pdf'
        : revision + '-' + String(object).padStart(8, '0') + '.pdf';
    return {
      ...pdf,
      object_id: id(100 + object),
      path: version_prefix + suffix,
      size_bytes: 10,
      sha256: digest(bytes),
    };
  }
  function file(revision: number) {
    return {
      ...row,
      kind: 'file',
      position: 11,
      revision,
      version_prefix: null,
      path: candidate(revision).path,
      sha256: digest(revision),
    };
  }
  function history(revision: number, path: string | null = null) {
    return {
      ...row,
      kind: 'history',
      position: 20 + revision,
      revision,
      version_prefix,
      path,
      sha256: null,
    };
  }
  function signature(before: number, after: number, n = before) {
    return {
      ...row,
      kind: 'signature',
      position: 200 + n,
      signature_id: id(200 + n),
      version_prefix,
      revision: null,
      path: null,
      digest_before: digest(before),
      sha256: digest(after),
    };
  }
  return { file, history, signature, candidate };
}

describe('resolveSheetHistory', () => {
  it.each(['signed-sheet', 'test-sheet', 'itm-report'] as const)(
    'binds unordered %s evidence to positions and exact objects',
    (role) => {
      const { file, history, signature, candidate } = sheet(role);
      const rows = [signature(2, 3), file(3), history(2), signature(1, 2), history(1)];
      const orphans = [
        { ...candidate(1, 1, 9), path: candidate(1).path.replace(owner, id(8)) },
        candidate(2, 9, 8),
        candidate(3, 3, 7),
        candidate(4),
      ];
      const result = resolveSheetHistory(rows, [
        ...orphans,
        candidate(2),
        candidate(1),
        candidate(3),
      ]);
      expect(result).toEqual({
        ok: true,
        snapshot_id: id(6),
        organization_id: owner,
        source_id: source,
        file_role: role,
        versions: expect.arrayContaining([
          { position: 21, revision: 1, ...candidate(1) },
          { position: 22, revision: 2, ...candidate(2) },
          { position: 11, revision: 3, ...candidate(3) },
        ]),
        signatures: expect.arrayContaining([
          { position: 201, signature_id: id(201), before_position: 21, after_position: 22 },
          { position: 202, signature_id: id(202), before_position: 22, after_position: 11 },
        ]),
      });
      if (result.ok) expect(result.versions).toHaveLength(3);
    }
  );

  it('uses the audit path for an unsigned fill or void between signatures', () => {
    const { file, history, signature, candidate } = sheet();
    const rows = [
      file(6),
      history(1),
      history(2),
      history(4),
      history(5),
      signature(1, 2),
      signature(4, 5),
    ];
    const sources = [1, 2, 3, 4, 5, 6].map((n) => candidate(n));
    expect(resolveSheetHistory([...rows, history(3)], sources)).toEqual({
      ok: false,
      gap: 'unproven_history',
      position: 23,
    });
    const pathOnly = history(3, candidate(3).path);
    expect(resolveSheetHistory([...rows, pathOnly], sources)).toEqual({
      ok: false,
      gap: 'missing_digest',
      position: 23,
    });
    const audited = { ...pathOnly, sha256: candidate(3).sha256 };
    const result = resolveSheetHistory([...rows, audited], [...sources, candidate(3, 3, 7)]);
    expect(result).toMatchObject({
      ok: true,
      versions: expect.arrayContaining([expect.objectContaining(candidate(3))]),
    });
    expect(
      resolveSheetHistory(
        [...rows, audited],
        sources.filter((s) => s.path !== audited.path)
      )
    ).toMatchObject({ ok: false, gap: 'missing_source', position: 23 });
  });

  it.each(['signed-sheet', 'test-sheet'] as const)(
    'uses the audited %s file before any signatures',
    (role) => {
      const { file, history, candidate } = sheet(role);
      const original = candidate(1);
      const refill = candidate(2);
      const rows = [
        { ...history(1, original.path), sha256: original.sha256 },
        { ...history(2, refill.path), sha256: refill.sha256 },
        file(3),
      ];
      const others = [candidate(2, 2, 8), candidate(3), original];
      const resolved = resolveSheetHistory(rows, [...others, refill]);
      expect(resolved).toMatchObject({
        ok: true,
        versions: expect.arrayContaining([expect.objectContaining(refill)]),
      });
      expect(resolveSheetHistory(rows, others)).toMatchObject({ ok: false, gap: 'missing_source' });
      expect(
        resolveSheetHistory(rows, [...others, { ...refill, sha256: digest(9) }])
      ).toMatchObject({ ok: false, gap: 'digest_mismatch' });
    }
  );

  it('accepts a test refill between signatures without assuming signature order', () => {
    const { file, history, signature, candidate } = sheet('test-sheet');
    const rows = [signature(3, 4), history(3), file(4), history(1), history(2), signature(1, 2)];
    expect(
      resolveSheetHistory(
        rows,
        [1, 2, 3, 4].map((n) => candidate(n))
      ).ok
    ).toBe(true);
  });

  it('requires an ITM signature for every transition and the exact first path and round', () => {
    const { file, history, signature, candidate } = sheet('itm-report');
    expect(resolveSheetHistory([file(1)], [candidate(1)]).ok).toBe(true);
    const rows = [file(2), history(1), signature(1, 2)];
    for (const path of [
      candidate(1).path.replace('1.pdf', '1-12345678.pdf'),
      candidate(1).path.replace(source, id(9)),
    ]) {
      expect(resolveSheetHistory(rows, [{ ...candidate(1), path }, candidate(2)]).ok).toBe(false);
    }
    expect(
      resolveSheetHistory(
        [file(3), history(1), history(2), signature(1, 2)],
        [candidate(1), candidate(2), candidate(3)]
      )
    ).toMatchObject({ ok: false, gap: 'invalid_itm_signature_count' });
  });

  const { file, history, signature, candidate } = sheet();
  const first = history(1);
  const last = file(2);
  const proof = signature(1, 2);
  const pair = [first, proof, last];
  const sources = [candidate(1), candidate(2)];

  it.each(['..', 'ssm-0', 'su-01', 'su-32768', 'su-10/extra'])(
    'rejects a malformed folder even when all paths agree on %s',
    (folder) => {
      const path = candidate(1).path.replace('su-10', folder);
      expect(
        resolveSheetHistory([{ ...file(1), path }], [{ ...candidate(1), path }])
      ).toMatchObject({
        ok: false,
        gap: 'invalid_folder',
      });
    }
  );

  it('accepts a path without an audit digest when a signature proves the bytes', () => {
    const rows = [history(1, candidate(1).path), proof, last];
    expect(resolveSheetHistory(rows, sources)).toMatchObject({ ok: true });
    expect(resolveSheetHistory(rows, [candidate(1, 8), candidate(2)])).toMatchObject({
      ok: false,
      gap: 'missing_signature_pair',
    });
  });

  it('distinguishes repeated bytes using the other end of the signature', () => {
    const rows = [history(1), history(2), history(3), file(4), proof, signature(1, 4, 3)];
    const result = resolveSheetHistory(rows, [...sources, candidate(3, 1), candidate(4)]);
    expect(result).toMatchObject({
      ok: true,
      signatures: [
        { before_position: 21, after_position: 22 },
        { before_position: 23, after_position: 11 },
      ],
    });
  });

  it('rejects contradictions even when an orphan would satisfy the signature', () => {
    const rows = [history(1, candidate(1, 9, 9).path), proof, last];
    expect(resolveSheetHistory(rows, [...sources, candidate(1, 9, 9)])).toMatchObject({
      ok: false,
      gap: 'missing_signature_pair',
    });
    expect(
      resolveSheetHistory(pair, [candidate(1), candidate(2, 9), candidate(2, 2, 8)])
    ).toMatchObject({ ok: false, gap: 'digest_mismatch' });
  });

  it('rejects incompatible evidence for a shared revision and for the same transition', () => {
    const rows = [history(1), history(2), file(3), proof];
    const candidates = [...sources, candidate(2, 9, 9), candidate(3)];
    for (const other of [signature(9, 3), signature(1, 9, 2), signature(1, 2, 2)]) {
      expect(resolveSheetHistory([...rows, other], candidates)).toMatchObject({
        ok: false,
        gap: 'conflicting_signatures',
      });
    }
  });

  it('rejects pairs that skip a revision or match more than once', () => {
    const rows = [history(1), history(2), history(3), file(4)];
    expect(
      resolveSheetHistory([...rows, signature(1, 3)], [...sources, candidate(3), candidate(4)])
    ).toMatchObject({ ok: false, gap: 'missing_signature_pair' });
    expect(
      resolveSheetHistory(
        [...rows, signature(1, 4)],
        [candidate(1), candidate(2, 4), candidate(3, 1), candidate(4)]
      )
    ).toMatchObject({ ok: false, gap: 'ambiguous_signature' });
    expect(resolveSheetHistory(pair, [...sources, candidate(1, 1, 7)])).toMatchObject({
      ok: false,
      gap: 'ambiguous_signature',
    });
  });

  it.each([
    ['expected_one_file', []],
    ['expected_one_file', [first, proof]],
    ['expected_one_file', [...pair, file(1)]],
    ['missing_revision', [last]],
    ['unproven_history', [first, last]],
    ['duplicate_position', [...pair, first]],
    ['invalid_revision', [...pair, { ...first, position: 30 }]],
    ['duplicate_signature', [...pair, { ...proof, position: 30 }]],
    ['invalid_path', [last, proof, { ...first, path: candidate(2).path }]],
    ['invalid_snapshot', [last, proof, { ...first, version_prefix: null }]],
    ['invalid_snapshot', [last, proof, { ...first, sha256: digest(1) }]],
    ['invalid_folder', [first, proof, { ...last, path: last.path.replace(owner, id(8)) }]],
    ['invalid_snapshot', [first, proof, { ...last, sha256: null }]],
    ['invalid_path', [first, proof, { ...last, revision: 2147483647 }]],
  ] as const)('reports %s for incomplete or inconsistent versions', (reason, rows) => {
    expect(resolveSheetHistory(rows, sources)).toMatchObject({ ok: false, gap: reason });
  });

  it.each([
    { source_id: id(7) },
    { snapshot_id: id(7) },
    { organization_id: id(7) },
    { file_role: 'test-sheet' },
    { version_prefix: prefixes['test-sheet'] },
    { digest_before: 'A'.repeat(64) },
    { digest_before: proof.sha256 },
    { gap: 'unresolved_sheet' },
  ])('identifies the position of invalid signature evidence %o', (change) => {
    expect(resolveSheetHistory([last, first, { ...proof, ...change }], sources)).toMatchObject({
      ok: false,
      position: proof.position,
    });
  });

  it.each([
    { bucket: 'client-files' },
    { object_id: 'bad' },
    { content_type: 'text/plain' },
    { size_bytes: 0 },
    { size_bytes: 1.5 },
    { size_bytes: Number.MAX_SAFE_INTEGER + 1 },
    { sha256: 'a'.repeat(63) },
    ...[
      '01-12345678.pdf',
      '1-DEADBEEF.pdf',
      '1-12345678.pdf/..',
      '1.pdf',
      '1-12345678.pdf.extra',
    ].map((suffix) => ({ path: prefixes['signed-sheet'] + suffix })),
    { path: candidate(1).path.replace('su-10', 'su-11') },
  ])('cannot use an invalid or foreign candidate %o', (change) => {
    expect(
      resolveSheetHistory(pair, [
        { ...candidate(1), ...change } as ReturnType<typeof candidate>,
        candidate(2),
      ]).ok
    ).toBe(false);
  });

  it('rejects duplicate paths and object IDs', () => {
    for (const duplicate of [
      candidate(1),
      { ...candidate(1), object_id: id(8) },
      { ...candidate(1, 9, 8), object_id: candidate(1).object_id },
    ])
      expect(resolveSheetHistory(pair, [...sources, duplicate])).toMatchObject({
        ok: false,
        gap: 'duplicate_candidate',
      });
  });
});

describe('measureSheetCandidate', () => {
  const metadata = { ...pdf, object_id: id(7), path: sheet().candidate(1).path, size_bytes: 3 };
  const sha256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  const bytes = (text: string) => new TextEncoder().encode(text);
  it('hashes every chunk through EOF with or without a known digest', async () => {
    for (const expected of [metadata, { ...metadata, sha256 }]) {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const part of ['a', '', 'bc', '']) controller.enqueue(bytes(part));
          controller.close();
        },
      });
      expect(await measureSheetCandidate(expected, body)).toEqual({ ...metadata, sha256 });
    }
  });

  it.each([
    { size_bytes: 0 },
    { size_bytes: 1.5 },
    { size_bytes: Number.MAX_SAFE_INTEGER + 1 },
    { size_bytes: 4 },
    { sha256: 'bad' },
    { sha256: digest(1) },
  ])('rejects %o', async (change) => {
    await expect(
      measureSheetCandidate({ ...metadata, ...change }, new Blob(['abc']).stream())
    ).rejects.toThrow(BackupIntegrityError);
  });

  it('cancels the source on trailing data and propagates a read error after the last byte', async () => {
    const cancel = vi.fn();
    const trailing = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes('abc'));
      },
      pull(controller) {
        controller.enqueue(bytes('d'));
      },
      cancel,
    });
    await expect(measureSheetCandidate(metadata, trailing)).rejects.toThrow('Oversized');
    expect(cancel).toHaveBeenCalledOnce();
    const broken = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes('abc'));
      },
      pull(controller) {
        controller.error(new Error('interrupted'));
      },
    });
    await expect(measureSheetCandidate(metadata, broken)).rejects.toThrow('interrupted');
  });
});
