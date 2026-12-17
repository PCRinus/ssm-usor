import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { FileBackupManifest, FileBackupRetirement } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { type SnapshotObligation, verifySnapshotCoverage } from './coverage';
import type { MeasuredSnapshot } from './measure-snapshot';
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
    position: 1,
    file_role: 'invoice',
    bucket: invoice.bucket,
    path: invoice.path,
    object_id: id(5),
    size_bytes: pdf(1).length,
    content_type: contentType,
    sha256: digest(1),
  } satisfies MeasuredSnapshot['files'][number];
  function verify(
    measured: Partial<MeasuredSnapshot> = { files: [file] },
    obligations = [obligation],
    count = obligations.length,
    reread: Parameters<typeof verifySnapshotCoverage>[4] = async () => null
  ) {
    return verifySnapshotCoverage(
      store,
      { ...header, item_count: count },
      { files: [], sheets: [], ...measured },
      new Map(obligations.map((row, i) => [i + 1, row])),
      reread
    );
  }
  return { store, files, add, invoice, file, obligation, verify };
}

function signedSheet() {
  const { add, obligation, ...base } = fixture();
  const source_id = id(6);
  const objects = [1, 2].map((n) => ({
    position: n + 1,
    revision: n,
    bucket: 'documents' as const,
    content_type: contentType,
    object_id: id(10 + n),
    size_bytes: pdf(n).length,
    sha256: digest(n),
    path: `${organizationId}/signed-sheets/${id(7)}/${id(8)}/ssm-1/v${n}-1234abcd.pdf`,
  }));
  const sheet = {
    snapshot_id: header.id,
    organization_id: organizationId,
    source_id,
    file_role: 'signed-sheet' as const,
    versions: objects,
    signatures: [{ position: 4, signature_id: id(9), before_position: 2, after_position: 3 }],
  };
  const versions = objects.map((object, i) =>
    add(
      {
        organizationId,
        versionId: id(20 + i),
        sourceId: source_id,
        fileRole: sheet.file_role,
        revision: object.revision,
        bucket: object.bucket,
        path: object.path,
        contentType,
        sizeBytes: object.size_bytes,
        sha256: object.sha256,
        committedAt,
      },
      i + 1
    )
  );
  return { ...base, sheet, obligations: [obligation, ...versions] };
}

describe('verifySnapshotCoverage', () => {
  it('verifies a measured invoice and both sides of a signature registered after capture', async () => {
    const { verify, sheet, file, obligations } = signedSheet();
    expect(await verify({ files: [file], sheets: [sheet] }, obligations, 4)).toEqual({
      snapshotId: header.id,
      verifiedCutoff: cutoff,
      itemCount: 4,
      verifiedVersions: 3,
      errors: 0,
      gapPositions: [],
    });
  });

  it('withholds the cutoff on an unclassified bucket without naming it', async () => {
    const { store } = fixture();
    const nothing = { files: [], sheets: [] };
    for (const [unknown_buckets, verifiedCutoff] of [
      [[], cutoff],
      [['private-name'], null],
    ] as const) {
      const empty = { ...header, item_count: 0, unknown_buckets: [...unknown_buckets] };
      const report = await verifySnapshotCoverage(
        store,
        empty,
        nothing,
        new Map(),
        async () => null
      );
      expect(report).toMatchObject({ verifiedCutoff, errors: unknown_buckets.length });
      expect(JSON.stringify(report)).not.toContain('private-name');
    }
  });

  it('reports every position without a verified result and bounds the alert', async () => {
    const { verify, file, obligation } = fixture();
    expect(await verify({ files: [file] }, [obligation], 1001)).toMatchObject({
      verifiedCutoff: null,
      verifiedVersions: 1,
      errors: 1000,
      gapPositions: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    });
    expect(await verify({}, [obligation])).toMatchObject({ verifiedCutoff: null, errors: 1 });
  });

  it('refuses a result outside the captured positions', async () => {
    const { verify, sheet, obligations } = signedSheet();
    const misplaced = { ...sheet, signatures: [{ ...sheet.signatures[0]!, position: 5 }] };
    await expect(verify({ sheets: [misplaced] }, obligations, 4)).rejects.toThrow(
      'Unexpected position'
    );
  });

  it('rejects two uploads claiming the same source revision', async () => {
    const { verify, add, file, invoice, obligation } = fixture();
    const path = organizationId + '/in_Test123-' + id(6) + '.pdf';
    const retry = add({ ...invoice, versionId: id(7), path }, 1);
    const files = [file, { ...file, position: 2, path, object_id: id(8) }];
    expect(await verify({ files }, [obligation, retry])).toMatchObject({
      verifiedCutoff: null,
      gapPositions: [2],
    });
  });

  it('requires a distinct version, path, object and signature at every position', async () => {
    const { verify, sheet, file, obligations } = signedSheet();
    const [invoice, first, last] = obligations as [
      SnapshotObligation,
      SnapshotObligation,
      SnapshotObligation,
    ];
    const measured = { files: [file], sheets: [sheet] };
    const reused = {
      ...first,
      manifest: { ...first.manifest, versionId: invoice.manifest.versionId },
    };
    expect(await verify(measured, [invoice, reused, last], 4)).toMatchObject({
      verifiedCutoff: null,
      gapPositions: [2],
    });
    expect(
      await verify({ files: [file, { ...file, position: 2 }] }, [invoice, invoice])
    ).toMatchObject({ verifiedCutoff: null, gapPositions: [2] });
    const object = { ...sheet.versions[0]!, object_id: file.object_id };
    expect(
      await verify(
        { files: [file], sheets: [{ ...sheet, versions: [object, sheet.versions[1]!] }] },
        obligations,
        4
      )
    ).toMatchObject({ verifiedCutoff: null, gapPositions: [2] });
    const proof = sheet.signatures[0]!;
    expect(
      await verify(
        { files: [file], sheets: [{ ...sheet, signatures: [proof, { ...proof, position: 5 }] }] },
        obligations,
        5
      )
    ).toMatchObject({ verifiedCutoff: null, verifiedVersions: 3, gapPositions: [5] });
  });

  it('reports a signature that no resolved sheet accounts for', async () => {
    const { verify, sheet, file, obligations } = signedSheet();
    expect(
      await verify({ files: [file], sheets: [{ ...sheet, signatures: [] }] }, obligations, 4)
    ).toMatchObject({ verifiedCutoff: null, verifiedVersions: 3, errors: 1, gapPositions: [4] });
  });

  it('checks the measurement against the obligation', async () => {
    const { file, verify } = fixture();
    for (const change of [
      { path: file.path + 'x' },
      { sha256: digest(2) },
      { sha256: null },
      { size_bytes: 5 },
      { content_type: 'text/plain' },
      { bucket: 'documents' as const },
    ])
      expect((await verify({ files: [{ ...file, ...change }] })).verifiedCutoff).toBeNull();
  });

  it('rejects missing, unverified and prematurely verified obligations', async () => {
    const { file, obligation, verify } = fixture();
    const files = [file];
    expect((await verify({ files }, [], 1)).verifiedCutoff).toBeNull();
    for (const verifiedAt of [null, cutoff])
      expect((await verify({ files }, [{ ...obligation, verifiedAt }])).verifiedCutoff).toBeNull();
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
    const absent = { files: [{ ...file, object_id: null }] };
    expect((await verify(absent)).verifiedCutoff).toBe(cutoff);
    expect(
      (await verify({ files: [{ ...absent.files[0]!, sha256: null }] })).verifiedCutoff
    ).toBeNull();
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
    const { files, invoice, obligation, file, verify } = fixture();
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
      const report = await verify({ files: [file] }, [obligation], 1, async () => row);
      expect(report).toMatchObject({ verifiedCutoff: null, gapPositions: [1] });
    }
  });
});
