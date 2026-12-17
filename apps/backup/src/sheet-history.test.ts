import { describe, expect, it } from 'vitest';

import { readSheet, resolveSheet, type SheetObject } from './sheet-history';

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

function resolve(rows: readonly unknown[], objects: readonly SheetObject[]) {
  return resolveSheet(readSheet(rows), objects);
}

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

describe('resolveSheet', () => {
  it.each(['signed-sheet', 'test-sheet', 'itm-report'] as const)(
    'binds unordered %s evidence to positions and exact objects',
    (role) => {
      const { file, history, signature, candidate } = sheet(role);
      const rows = [signature(2, 3), file(3), history(2), signature(1, 2), history(1)];
      const { slotFor } = readSheet(rows);
      for (const { path } of [
        { path: candidate(1).path.replace(owner, id(8)) },
        candidate(3, 3, 7),
        candidate(4),
      ])
        expect(slotFor(path)).toBeNull();
      const result = resolve(rows, [candidate(2, 9, 8), candidate(2), candidate(1), candidate(3)]);
      expect(result).toEqual({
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
      expect(result.versions).toHaveLength(3);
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
    const pathOnly = history(3, candidate(3).path);
    for (const unproven of [history(3), pathOnly])
      expect(() => resolve([...rows, unproven], sources)).toThrow('Unproven sheet revision');
    const audited = { ...pathOnly, sha256: candidate(3).sha256 };
    expect(readSheet([...rows, audited]).slotFor(candidate(3, 3, 7).path)).toBeNull();
    expect(resolve([...rows, audited], sources).versions).toContainEqual(
      expect.objectContaining(candidate(3))
    );
    expect(() =>
      resolve(
        [...rows, audited],
        sources.filter((s) => s.path !== audited.path)
      )
    ).toThrow('Unproven sheet revision');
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
      const others = [candidate(3), original];
      expect(resolve(rows, [...others, refill]).versions).toContainEqual(
        expect.objectContaining(refill)
      );
      expect(() => resolve(rows, others)).toThrow('Unproven sheet revision');
      expect(() => resolve(rows, [...others, { ...refill, sha256: digest(9) }])).toThrow(
        'Sheet digest mismatch'
      );
    }
  );

  it('accepts a test refill between signatures without assuming signature order', () => {
    const { file, history, signature, candidate } = sheet('test-sheet');
    const rows = [signature(3, 4), history(3), file(4), history(1), history(2), signature(1, 2)];
    const result = resolve(
      rows,
      [1, 2, 3, 4].map((n) => candidate(n))
    );
    expect(result.signatures).toHaveLength(2);
  });

  it('requires an ITM signature for every transition and the exact first path and round', () => {
    const { file, history, signature, candidate } = sheet('itm-report');
    expect(resolve([file(1)], [candidate(1)]).versions).toHaveLength(1);
    const { slotFor } = readSheet([file(2), history(1), signature(1, 2)]);
    expect(slotFor(candidate(1).path)).not.toBeNull();
    for (const path of [
      candidate(1).path.replace('1.pdf', '1-12345678.pdf'),
      candidate(1).path.replace(source, id(9)),
    ])
      expect(slotFor(path)).toBeNull();
    expect(() => readSheet([file(2), history(1, candidate(1).path), signature(1, 2)])).toThrow(
      'Invalid sheet path'
    );
    expect(() => readSheet([file(3), history(1), history(2), signature(1, 2)])).toThrow(
      'Missing ITM signature'
    );
  });

  const { file, history, signature, candidate } = sheet();
  const first = history(1);
  const last = file(2);
  const proof = signature(1, 2);
  const pair = [first, proof, last];
  const sources = [candidate(1), candidate(2)];

  it.each(['..', 'ssm-0', 'su-01', 'su-100000', 'su-10/extra'])(
    'rejects a malformed folder even when all paths agree on %s',
    (folder) => {
      const path = candidate(1).path.replace('su-10', folder);
      expect(() => readSheet([{ ...file(1), path }])).toThrow('Invalid sheet folder');
    }
  );

  it('accepts a path without an audit digest when a signature proves the bytes', () => {
    const rows = [history(1, candidate(1).path), proof, last];
    expect(resolve(rows, sources).versions).toHaveLength(2);
    expect(() => resolve(rows, [candidate(1, 8), candidate(2)])).toThrow('Missing signature pair');
  });

  it('distinguishes repeated bytes using the other end of the signature', () => {
    const rows = [history(1), history(2), history(3), file(4), proof, signature(1, 4, 3)];
    expect(resolve(rows, [...sources, candidate(3, 1), candidate(4)])).toMatchObject({
      signatures: [
        { before_position: 21, after_position: 22 },
        { before_position: 23, after_position: 11 },
      ],
    });
  });

  it('never replaces a recorded path with an orphan that would satisfy the signature', () => {
    const recorded = candidate(1, 9, 9);
    const rows = [history(1, recorded.path), proof, last];
    expect(() => resolve(rows, [recorded, candidate(2)])).toThrow('Missing signature pair');
    expect(() => resolve(rows, [...sources, recorded])).toThrow('Unexpected sheet path');
    expect(() => resolve(pair, [candidate(1), candidate(2, 9)])).toThrow('Sheet digest mismatch');
  });

  it('rejects incompatible evidence for a shared revision and for the same transition', () => {
    const rows = [history(1), history(2), file(3), proof];
    const candidates = [...sources, candidate(2, 9, 9), candidate(3)];
    for (const other of [signature(9, 3), signature(1, 9, 2), signature(1, 2, 2)])
      expect(() => resolve([...rows, other], candidates)).toThrow('Conflicting signatures');
  });

  it('rejects pairs that skip a revision or match more than once', () => {
    const rows = [history(1), history(2), history(3), file(4)];
    expect(() =>
      resolve([...rows, signature(1, 3)], [...sources, candidate(3), candidate(4)])
    ).toThrow('Missing signature pair');
    expect(() =>
      resolve(
        [...rows, signature(1, 4)],
        [candidate(1), candidate(2, 4), candidate(3, 1), candidate(4)]
      )
    ).toThrow('Ambiguous signature');
    expect(() => resolve(pair, [...sources, candidate(1, 1, 7)])).toThrow('Ambiguous signature');
  });

  it.each([
    ['Expected one current sheet', []],
    ['Expected one current sheet', [first, proof]],
    ['Expected one current sheet', [...pair, file(1)]],
    ['Missing sheet revision', [last]],
    ['Unproven sheet revision', [first, last]],
    ['Invalid sheet revision', [...pair, { ...first, position: 30 }]],
    ['Conflicting signatures', [...pair, { ...proof, position: 30 }]],
    ['Unchanged signature', [last, first, { ...proof, digest_before: proof.sha256 }]],
    ['Wrong sheet folder', [last, first, { ...proof, version_prefix: prefixes['test-sheet'] }]],
    ['Invalid sheet path', [last, proof, { ...first, path: candidate(2).path }]],
    ['Invalid sheet path', [last, proof, { ...first, sha256: digest(1) }]],
    ['Invalid sheet path', [first, proof, { ...last, revision: 2147483647 }]],
    ['Invalid sheet folder', [first, proof, { ...last, path: last.path.replace(owner, id(8)) }]],
    ['version_prefix', [last, proof, { ...first, version_prefix: null }]],
    ['sha256', [first, proof, { ...last, sha256: null }]],
    ['digest_before', [last, first, { ...proof, digest_before: 'A'.repeat(64) }]],
    ['gap', [last, first, { ...proof, gap: 'unresolved_sheet' }]],
  ] as const)('reports %s for incomplete or inconsistent evidence', (reason, rows) => {
    expect(() => resolve(rows, sources)).toThrow(reason);
  });

  it.each([
    prefixes['signed-sheet'] + '01-12345678.pdf',
    prefixes['signed-sheet'] + '1-DEADBEEF.pdf',
    prefixes['signed-sheet'] + '1-12345678.pdf/..',
    prefixes['signed-sheet'] + '1.pdf',
    prefixes['signed-sheet'] + '1-12345678xpdf',
    prefixes['signed-sheet'] + '1-12345678.pdf.extra',
    candidate(1).path.replace('su-10', 'su-11'),
  ])('cannot use an invalid or foreign path %s', (path) => {
    expect(readSheet(pair).slotFor(path)).toBeNull();
    expect(() => resolve(pair, [{ ...candidate(1), path }, candidate(2)])).toThrow(
      'Unexpected sheet path'
    );
  });
});
