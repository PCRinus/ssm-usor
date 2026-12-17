import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { FileBackupManifest, FileBackupRetirement } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { type SnapshotObligation, type SnapshotResult, verifySnapshotCoverage } from './coverage';
import { measureSnapshot, type SnapshotItem } from './measure-snapshot';
import { resolveSheetHistory } from './sheet-history';
import { encodeMetadata, manifestKey, objectKey, retirementKey } from './storage';

const id = (n: number) => '90000000-0000-4000-8000-' + String(n).padStart(12, '0');
const organizationId = id(1);
const cutoff = '2026-12-17T10:00:00.123456Z';
const header = { id: id(2), cutoff, item_count: 1, unknown_buckets: [] };
const committedAt = '2026-12-17T11:00:00Z';
const verifiedAt = '2026-12-17T11:01:00Z';
const contentType = 'application/pdf';
const pdf = (n: number) => '%PDF-1.7\nSynthetic ' + n + '\n%%EOF';
const digest = (n: number) => bytesToHex(sha256(new TextEncoder().encode(pdf(n))));

function fixture() {
  const files = new Map<string, string>();
  const store = {
    async get(key: string) {
      const file = files.get(key);
      return file === undefined ? null : new Blob([file]).stream();
    },
  };
  function add(manifest: FileBackupManifest, n: number): SnapshotObligation {
    files.set(manifestKey(manifest), encodeMetadata(manifest));
    files.set(objectKey(manifest), pdf(n));
    return { manifest, verifiedAt, retirement: null };
  }
  const invoice = {
    organizationId,
    versionId: id(3),
    fileRole: 'invoice',
    sourceId: 'in_Test123',
    revision: 1,
    bucket: 'billing-invoices',
    path: organizationId + '/in_Test123-' + id(4) + '.pdf',
    contentType,
    sizeBytes: pdf(1).length,
    sha256: digest(1),
    committedAt,
  } satisfies FileBackupManifest;
  const obligation = add(invoice, 1);
  const file = {
    kind: 'file',
    gap: null,
    snapshot_id: header.id,
    position: 1,
    organization_id: organizationId,
    source_id: invoice.sourceId,
    file_role: 'invoice',
    bucket: invoice.bucket,
    path: invoice.path,
    revision: 1,
    content_type: contentType,
    sha256: null,
    size_bytes: null,
    measured: {
      object_id: id(5),
      bucket: invoice.bucket,
      path: invoice.path,
      size_bytes: pdf(1).length,
      content_type: contentType,
      sha256: digest(1),
    },
  } satisfies SnapshotResult;
  function verify(results: SnapshotResult[] = [file], obligations = [obligation], count = 1) {
    return verifySnapshotCoverage(store, { ...header, item_count: count }, results, obligations);
  }
  return { store, files, add, invoice, file, obligation, verify };
}

function signedSheet() {
  const { add, ...base } = fixture();
  const source_id = id(6);
  const version_prefix = organizationId + '/signed-sheets/' + id(7) + '/' + id(8) + '/ssm-1/v';
  const shared = {
    snapshot_id: header.id,
    organization_id: organizationId,
    source_id,
    file_role: 'signed-sheet',
    bucket: 'documents',
    content_type: contentType,
    gap: null,
    size_bytes: null,
    signature_id: null,
    digest_before: null,
    path: null,
    version_prefix,
  } as const;
  const candidates = [1, 2].map((n) => ({
    bucket: shared.bucket,
    content_type: shared.content_type,
    object_id: id(10 + n),
    size_bytes: pdf(n).length,
    sha256: digest(n),
    path: version_prefix + n + '-1234abcd.pdf',
  }));
  const history = { ...shared, kind: 'history' as const, revision: 1, position: 3, sha256: null };
  const signature = {
    ...shared,
    kind: 'signature' as const,
    revision: null,
    position: 2,
    signature_id: id(9),
    digest_before: digest(1),
    sha256: digest(2),
  };
  const current = {
    ...shared,
    kind: 'file' as const,
    revision: 2,
    position: 4,
    version_prefix: null,
    path: candidates[1]!.path,
    sha256: digest(2),
  };
  const sheet = {
    kind: 'sheet',
    rows: [current, signature, history],
    candidates,
  } satisfies SnapshotResult;
  const versions = candidates.map((candidate, i) =>
    add(
      {
        organizationId,
        versionId: id(20 + i),
        sourceId: source_id,
        fileRole: shared.file_role,
        revision: i + 1,
        bucket: shared.bucket,
        path: candidate.path,
        contentType,
        sizeBytes: candidate.size_bytes,
        sha256: candidate.sha256,
        committedAt,
      },
      i + 1
    )
  );
  return { ...base, sheet, current, history, signature, versions };
}

describe('verifySnapshotCoverage', () => {
  it('verifies a measured invoice and both sides of a signature registered after capture', async () => {
    const { verify, sheet, file, obligation, versions } = signedSheet();
    expect(await verify([sheet, file], [obligation, ...versions], 4)).toEqual({
      snapshotId: header.id,
      verifiedCutoff: cutoff,
      itemCount: 4,
      verifiedVersions: 3,
      errors: 0,
      gapPositions: [],
    });
  });

  it('measures a paged invoice and signing history before checking their independent copies', async () => {
    const { file, current, history, signature, sheet, verify, versions, obligation } =
      signedSheet();
    const { measured, ...invoice } = file;
    const rows: SnapshotItem[] = [
      { ...invoice, signature_id: null, digest_before: null, version_prefix: null },
      signature,
      history,
      current,
    ];
    const objects = [measured, ...sheet.candidates];
    const pages: number[] = [];
    const results = await measureSnapshot(
      { ...header, visibility: '100:102:101', item_count: rows.length },
      {
        async page(snapshot, after, limit) {
          expect(snapshot).toBe(header.id);
          expect(limit).toBeLessThanOrEqual(1000);
          pages.push(after);
          return rows.slice(after, after + 2);
        },
        async list(prefix, cursor) {
          expect(prefix).toBe(history.version_prefix);
          return cursor === null
            ? { paths: [current.path], next: 'more' }
            : { paths: [sheet.candidates[0]!.path], next: null };
        },
        async metadata(bucket, path) {
          const object = objects.find((o) => o.bucket === bucket && o.path === path)!;
          return { ...object, sha256: undefined };
        },
        async open({ path }) {
          return new Blob([pdf(path === current.path ? 2 : 1)]).stream();
        },
      }
    );
    expect(pages).toEqual([0, 2]);
    expect(results).toContainEqual({ ...rows[0], measured });
    const group = results.find((result) => result.kind === 'sheet')!;
    expect(group.rows).toEqual(rows.slice(1));
    expect(resolveSheetHistory(group.rows, group.candidates)).toMatchObject({
      ok: true,
      signatures: [{ position: 2, before_position: 3, after_position: 4 }],
    });
    expect(await verify(results, [obligation, ...versions], 4)).toMatchObject({
      verifiedCutoff: cutoff,
      verifiedVersions: 3,
      errors: 0,
    });
  });

  it('requires a valid, classified header even for an empty snapshot', async () => {
    const { store, obligation } = fixture();
    const empty = { ...header, item_count: 0 };
    expect((await verifySnapshotCoverage(store, empty, [], [])).verifiedCutoff).toBe(cutoff);
    for (const invalid of [
      null,
      { ...empty, cutoff: 'invalid' },
      { ...empty, item_count: -1 },
      { ...empty, unknown_buckets: ['private-name'] },
    ]) {
      const report = await verifySnapshotCoverage(store, invalid, [], []);
      expect(report.verifiedCutoff).toBeNull();
      expect(JSON.stringify(report)).not.toContain('private-name');
    }
    expect(
      (await verifySnapshotCoverage(store, empty, [], [obligation])).verifiedCutoff
    ).toBeNull();
  });

  it('rejects a truncated page even with every returned version verified and bounds the alert', async () => {
    const { verify, file, obligation } = fixture();
    const report = await verify([file], [obligation], 1001);
    expect(report).toMatchObject({
      verifiedCutoff: null,
      verifiedVersions: 1,
      errors: 1000,
      gapPositions: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    });
    expect((await verify([], [obligation])).verifiedCutoff).toBeNull();
  });

  it('rejects duplicate, missing, wrong-snapshot, out-of-range and unresolved positions', async () => {
    const { verify, file, obligation } = fixture();
    for (const results of [
      [file, file],
      [file, { ...file, position: 2 }],
      [{ ...file, snapshot_id: id(100) }],
      [{ ...file, position: 0 }],
      [{ ...file, position: 1.5 }],
      [{ kind: 'gap', snapshot_id: header.id, position: 1 } as const],
    ])
      expect((await verify(results, [obligation])).verifiedCutoff).toBeNull();
    expect(
      (await verify([file, { ...file, position: 2 }], [obligation], 2)).verifiedCutoff
    ).toBeNull();
  });

  it('requires complete, consistent sheet evidence and a distinct obligation for each revision', async () => {
    const { verify, sheet, file, current, history, signature, obligation, versions } =
      signedSheet();
    const obligations = [obligation, ...versions];
    for (const rows of [
      [current, history],
      [current, { ...signature, sha256: digest(3) }, history],
      [current, { ...signature, source_id: id(100) }, history],
      [current, signature, { ...history, gap: 'invalid_digest' }],
      [current, signature, { ...history, position: 1 }],
    ]) {
      expect((await verify([file, { ...sheet, rows }], obligations, 4)).verifiedCutoff).toBeNull();
    }
    expect((await verify([file, sheet], [obligation, versions[1]!], 4)).verifiedCutoff).toBeNull();
    const duplicate = {
      ...versions[0]!,
      manifest: { ...versions[0]!.manifest, versionId: obligation.manifest.versionId },
    };
    expect(
      (await verify([file, sheet], [obligation, duplicate, versions[1]!], 4)).verifiedCutoff
    ).toBeNull();
  });

  it('detects an omitted signature position even when audit evidence proves every version', async () => {
    const { verify, sheet, file, current, history, obligation, versions } = signedSheet();
    const first = sheet.candidates[0]!;
    const rows = [current, { ...history, path: first.path, sha256: first.sha256 }];
    const report = await verify([file, { ...sheet, rows }], [obligation, ...versions], 4);
    expect(report).toMatchObject({
      verifiedCutoff: null,
      verifiedVersions: 3,
      errors: 1,
      gapPositions: [2],
    });
  });

  it('cannot bypass history resolution by passing a current sheet as an ordinary file', async () => {
    const { verify, sheet, current, versions } = signedSheet();
    const file = {
      ...current,
      kind: 'file' as const,
      position: 1,
      measured: sheet.candidates[1]!,
    };
    expect((await verify([file], [versions[1]!])).verifiedCutoff).toBeNull();
  });

  it('checks independent measurements against both the committed reference and the obligation', async () => {
    const { file, verify } = fixture();
    for (const change of [
      { organization_id: id(40) },
      { file_role: 'issued-pdf' as const },
      { source_id: 'in_Other' },
      { revision: 2 },
      { path: file.path + 'x' },
      { sha256: digest(2) },
      { size_bytes: 5 },
      { content_type: 'text/plain' },
      { bucket: 'documents' as const },
    ])
      expect((await verify([{ ...file, ...change }])).verifiedCutoff).toBeNull();
    for (const change of [
      { path: file.path + 'x' },
      { sha256: digest(2) },
      { size_bytes: 5 },
      { content_type: 'text/plain' },
      { bucket: 'documents' as const },
    ])
      expect(
        (await verify([{ ...file, measured: { ...file.measured, ...change } }])).verifiedCutoff
      ).toBeNull();
  });

  it('rejects missing, duplicate and unverified obligations', async () => {
    const { file, obligation, verify } = fixture();
    for (const obligations of [
      [],
      [obligation, obligation],
      ...[null, 'bad', cutoff].map((verifiedAt) => [{ ...obligation, verifiedAt }]),
    ])
      expect((await verify([file], obligations)).verifiedCutoff).toBeNull();
  });

  it('re-reads the exact manifest and bytes on each pass and suppresses reader details', async () => {
    const { files, store, invoice, verify } = fixture();
    expect((await verify()).verifiedCutoff).toBe(cutoff);
    for (const [key, corrupt] of [
      [objectKey(invoice), pdf(2)],
      [manifestKey(invoice), encodeMetadata({ ...invoice, committedAt: cutoff })],
    ] as const) {
      const original = files.get(key)!;
      files.set(key, corrupt);
      expect((await verify()).verifiedCutoff).toBeNull();
      files.delete(key);
      expect((await verify()).verifiedCutoff).toBeNull();
      files.set(key, original);
    }
    store.get = async () => {
      throw new Error(invoice.path);
    };
    expect(await verify()).toEqual({
      snapshotId: header.id,
      verifiedCutoff: null,
      itemCount: 1,
      verifiedVersions: 0,
      errors: 1,
      gapPositions: [1],
    });
  });

  it('requires matching evidence of a retirement since the cutoff, including microseconds', async () => {
    const { files, file, invoice, obligation, verify } = fixture();
    const event: FileBackupRetirement = {
      organizationId,
      versionId: invoice.versionId,
      reason: 'deleted',
      retiredAt: '2026-12-17T11:30:00Z',
    };
    const key = retirementKey(event);
    files.set(key, encodeMetadata(event));
    expect((await verify()).verifiedCutoff).toBeNull();
    obligation.retirement = event;
    expect((await verify()).verifiedCutoff).toBe(cutoff);
    expect((await verify([{ ...file, measured: null }])).verifiedCutoff).toBeNull();
    files.delete(key);
    expect((await verify()).verifiedCutoff).toBeNull();
    files.set(key, encodeMetadata({ ...event, reason: 'replaced' }));
    expect((await verify()).verifiedCutoff).toBeNull();
    obligation.manifest = { ...invoice, committedAt: '2026-12-16T00:00:00Z' };
    files.set(manifestKey(invoice), encodeMetadata(obligation.manifest));
    event.retiredAt = '2026-12-17T12:00:00.123455+02:00';
    files.set(key, encodeMetadata(event));
    expect((await verify()).verifiedCutoff).toBeNull();
  });

  it('rejects a late marker if the ledger reread changes or contradicts the proof', async () => {
    const { files, store, invoice, obligation, file } = fixture();
    const retirement = {
      organizationId,
      versionId: invoice.versionId,
      reason: 'deleted' as const,
      retiredAt: '2026-12-17T11:30:00Z',
    };
    files.set(retirementKey(retirement), encodeMetadata(retirement));
    const latest = { ...obligation, retirement };
    for (const row of [
      null,
      obligation,
      { ...latest, verifiedAt: null },
      { ...latest, manifest: { ...invoice, versionId: id(87) } },
      { ...latest, manifest: { ...invoice, sha256: digest(2) } },
      { ...latest, retirement: { ...retirement, reason: 'replaced' as const } },
    ]) {
      const report = await verifySnapshotCoverage(
        store,
        header,
        [file],
        [obligation],
        async () => row
      );
      expect(report).toMatchObject({ verifiedCutoff: null, gapPositions: [1] });
    }
  });
});
