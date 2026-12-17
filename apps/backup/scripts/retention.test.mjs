import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { Readable, Writable } from 'node:stream';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { encodeMetadata, manifestKey, objectKey, retirementKey } from '../src/storage.ts';
import { previewRetention } from './retention.mjs';

vi.mock('node:child_process', () => ({ spawn: vi.fn() }));

const snapshotId = 'c5b53f45-328c-4c63-8af7-65fbf756ec22';
const cutoff = '2027-01-01T00:00:00.123456+00:00';
const asOf = '2027-02-01T00:00:00Z';
const suspended = { status: 'suspended' };

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubEnv('PGHOST', 'db.invalid');
  vi.stubEnv('PGPORT', '5432');
  vi.stubEnv('PGDATABASE', 'example');
  vi.stubEnv('PGUSER', 'operator');
  vi.stubEnv('PGPASSFILE', 'test-passfile');
  vi.stubEnv('PGSSLROOTCERT', 'test-root');
  vi.stubEnv('PGPASSWORD', 'must-not-be-forwarded');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

function fixture(itemCount = 2) {
  const files = new Map();
  const header = {
    kind: 'header',
    snapshotId,
    cutoff,
    itemCount,
    versionCount: itemCount,
    retirementCount: itemCount ? 1 : 0,
  };
  const report = {
    status: 'verified',
    snapshotId,
    verifiedCutoff: cutoff,
    itemCount,
    verifiedVersions: itemCount - header.retirementCount,
    errors: 0,
    gapPositions: [],
  };
  const positions = [];
  const versions = [];
  for (let i = 1; i <= itemCount; i++) {
    const versionId = `11111111-0000-4000-8000-${String(i).padStart(12, '0')}`;
    const organizationId =
      i === 1 ? 'ab111111-0000-4000-8000-000000000001' : 'ab111111-0000-4000-8000-000000000002';
    const manifest = {
      organizationId,
      versionId,
      sourceId: versionId,
      fileRole: 'signed-sheet',
      revision: 1,
      bucket: 'documents',
      path: `${organizationId}/v${i}.pdf`,
      sha256: createHash('sha256').update('pdf').digest('hex'),
      sizeBytes: 3,
      contentType: 'application/pdf',
      committedAt: '2026-12-01T00:00:00Z',
    };
    const retirement =
      i === 1
        ? {
            organizationId,
            versionId,
            retiredAt: '2027-01-01T00:00:00.123455+00:00',
            reason: 'deleted',
          }
        : null;
    files.set(objectKey(manifest), 'pdf');
    files.set(manifestKey(manifest), encodeMetadata(manifest));
    if (retirement) files.set(retirementKey(manifest), encodeMetadata(retirement));
    positions.push({ kind: 'position', position: i, versionId: retirement ? null : versionId });
    versions.push({
      kind: 'version',
      obligation: { manifest, verifiedAt: '2026-12-02T00:00:00Z', retirement },
    });
  }
  const keys = [...files.keys()];
  const reader = {
    get: async (key) => (files.has(key) ? new Blob([files.get(key)]).stream() : null),
    listPage: vi.fn(async (_, cursor) => {
      const start = Number(cursor);
      const end = start + 1000;
      return { keys: keys.slice(start, end), next: end < keys.length ? String(end) : null };
    }),
  };
  return { reader, report, rows: [header, ...positions, ...versions], files };
}

function output(rows) {
  return rows.map((row) => JSON.stringify(row) + '\n').join('');
}

function psql(text, code = 0, signal = null) {
  const child = new EventEmitter();
  child.kill = vi.fn();
  child.query = '';
  child.stdin = new Writable({
    write(chunk, _, done) {
      child.query += chunk;
      done();
    },
  });
  const bytes = Buffer.from(text);
  child.stdout = Readable.from([bytes.subarray(0, 7), bytes.subarray(7)]);
  spawn.mockImplementationOnce(() => {
    setImmediate(() => child.emit('close', code, signal));
    return child;
  });
  return child;
}

it('reads one scoped statement, then verifies every page and returns only expired retirements', async () => {
  const { reader, report, rows } = fixture(1002);
  const child = psql(output(rows));
  const result = await previewRetention(reader, report, false, asOf);
  const retired = rows.find((row) => row.kind === 'version' && row.obligation.retirement);
  expect(result).toEqual({ status: 'verified', candidates: [retired.obligation.retirement] });
  expect(reader.listPage).toHaveBeenCalledTimes(6);
  expect(spawn).toHaveBeenCalledTimes(1);
  const [command, args, options] = spawn.mock.calls[0];
  expect(command).toBe('psql');
  expect(args).toEqual(['-XqAt', '-w', '-v', 'ON_ERROR_STOP=1']);
  expect(options.shell).toBeFalsy();
  expect(options.stdio).toEqual(['pipe', 'pipe', 'ignore']);
  expect(options.env.PGPASSWORD).toBeUndefined();
  expect(options.env.PGSSLMODE).toBe('verify-full');
  expect(options.env.PGOPTIONS).toBeUndefined();
  expect(options.env.PGCONNECT_TIMEOUT).toBe('15');
  expect(options.env.PGGSSENCMODE).toBe('disable');
  expect(child.query).toBe(
    `begin read only;
set local role file_backup_inventory_reader;
select entry from backup_inventory.file_backup_retention_inventory('${snapshotId}'::uuid) order by position;
commit;
`
  );
});

it('refuses incomplete or injected inputs before starting psql', async () => {
  const { reader, report } = fixture();
  for (const change of [
    { status: 'incomplete' },
    { errors: 1 },
    { gapPositions: [1] },
    { unknown: true },
    { verifiedVersions: -1 },
    { snapshotId: snapshotId + "'); select 1; --" },
  ])
    expect(await previewRetention(reader, { ...report, ...change }, false, asOf)).toEqual(
      suspended
    );
  for (const loss of [true, undefined, null, 0, 'false'])
    expect(await previewRetention(reader, report, loss, asOf)).toEqual(suspended);
  expect(await previewRetention(reader, report, false, '2027-02-01')).toEqual(suspended);
  expect(await previewRetention({}, report, false, asOf)).toEqual(suspended);
  expect(await previewRetention({ ...reader, delete: vi.fn() }, report, false, asOf)).toEqual(
    suspended
  );
  expect(await previewRetention(reader, report, false, '2027-01-01T00:00:00.123455Z')).toEqual(
    suspended
  );
  vi.stubEnv('PGHOST', '/tmp');
  expect(await previewRetention(reader, report, false, asOf)).toEqual(suspended);
  expect(spawn).not.toHaveBeenCalled();
});

it('suspends on a wrong scope, missing, reordered or malformed rows and incomplete framing', async () => {
  const { reader, report, rows } = fixture();
  const [header, signature, live, retired, active] = rows;
  for (const text of [
    '',
    output(rows.slice(1)),
    output(rows.slice(0, -1)),
    output(rows).trimEnd(),
    output(rows) + '\n',
    output(rows) + 'private data\n',
    ' '.repeat(129 * 1024) + output(rows),
    Buffer.concat([Buffer.from(output(rows)), Buffer.of(0xff)]),
    ...[
      { snapshotId: live.versionId },
      { cutoff: asOf },
      { itemCount: 1 },
      { versionCount: 3 },
      { retirementCount: 0 },
      { versionCount: 2 ** 53 },
      { extra: 'private' },
    ].map((change) => output([{ ...header, ...change }, ...rows.slice(1)])),
    output([header, live, retired, active]),
    output([header, live, signature, retired, active]),
    output([header, signature, signature, retired, active]),
    output([header, signature, live, active, retired]),
    output([header, signature, live, retired, retired]),
    output([...rows, active]),
    output([header, signature, live, retired, { ...active, extra: true }]),
    output([
      header,
      signature,
      live,
      retired,
      { ...active, obligation: { ...active.obligation, verifiedAt: null } },
    ]),
    output([
      header,
      signature,
      live,
      { ...retired, obligation: { ...retired.obligation, retirement: null } },
      active,
    ]),
  ]) {
    psql(text);
    expect(await previewRetention(reader, report, false, asOf)).toEqual(suspended);
  }
  expect(reader.listPage).not.toHaveBeenCalled();
});

it('verifies an empty ledger only with a header and two empty bucket listings', async () => {
  const { reader, report, rows } = fixture(0);
  psql('');
  expect(await previewRetention(reader, report, false, asOf)).toEqual(suspended);
  expect(reader.listPage).not.toHaveBeenCalled();

  psql(output(rows));
  expect(await previewRetention(reader, report, false, asOf)).toEqual({
    status: 'verified',
    candidates: [],
  });
  expect(reader.listPage).toHaveBeenCalledTimes(2);

  reader.listPage.mockResolvedValueOnce({ keys: ['files/unexplained'], next: null });
  psql(output(rows));
  expect(await previewRetention(reader, report, false, asOf)).toEqual(suspended);
});

it('requires a clean stream and a confirmed successful close even after the last row', async () => {
  const { reader, report, rows } = fixture();
  for (const [code, signal] of [
    [1, null],
    [null, 'SIGKILL'],
    [null, null],
    [0, 'SIGTERM'],
  ]) {
    psql(output(rows), code, signal);
    expect(await previewRetention(reader, report, false, asOf)).toEqual(suspended);
  }
  const failed = psql(output(rows));
  failed.stdout = Readable.from(
    (async function* () {
      yield Buffer.from(output(rows));
      throw new Error('private data');
    })()
  );
  expect(await previewRetention(reader, report, false, asOf)).toEqual(suspended);
  expect(failed.kill).toHaveBeenCalled();
  const missing = psql(output(rows));
  queueMicrotask(() => missing.emit('error', new Error('private data')));
  expect(await previewRetention(reader, report, false, asOf)).toEqual(suspended);
  expect(reader.listPage).not.toHaveBeenCalled();
});

it('suspends when stored bytes disagree with the complete stream', async () => {
  const { reader, report, rows, files } = fixture();
  psql(output(rows));
  expect(await previewRetention(reader, report, false, cutoff)).toEqual({
    status: 'verified',
    candidates: [],
  });
  reader.listPage.mockClear();
  psql(output(rows));
  files.set(objectKey(rows.at(-1).obligation.manifest), 'bad');
  expect(await previewRetention(reader, report, false, asOf)).toEqual(suspended);
  expect(reader.listPage).toHaveBeenCalledOnce();
});

it('checks retired history even when the capture has no live positions', async () => {
  const { reader, report, rows } = fixture(1);
  psql(output([{ ...rows[0], itemCount: 0 }, rows[2]]));
  expect(
    await previewRetention(
      { ...reader, label: 'inventory' },
      { ...report, itemCount: 0 },
      false,
      asOf
    )
  ).toEqual({
    status: 'verified',
    candidates: [rows[2].obligation.retirement],
  });
});

it('waits for exit after a rejected stream and logs only the failed stage', async () => {
  const { reader, report } = fixture();
  const child = psql('private data\n');
  const closed = vi.fn();
  child.on('close', closed);
  expect(await previewRetention(reader, report, false, asOf)).toEqual(suspended);
  expect(closed).toHaveBeenCalledOnce();
  psql('', 2);
  expect(await previewRetention(reader, report, false, asOf)).toEqual(suspended);
  expect(console.error.mock.calls).toEqual([
    [{ event: 'retention_suspended', stage: 'stream' }],
    [{ event: 'retention_suspended', stage: 'process' }],
  ]);
});
