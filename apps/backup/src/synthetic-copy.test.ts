import {
  clientContract,
  type ClientFile,
  type FileBackupManifest,
  uploadClientFileQuerySchema,
} from '@ssm-usor/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import api from '../../api/openapi.json';
import { copyFileBackup } from './copy';
import {
  type BackupReader,
  encodeMetadata,
  manifestKey,
  objectKey,
  retirementKey,
} from './storage';
import {
  publishSyntheticCopy,
  type SyntheticUploader,
  verifySyntheticCopy,
} from './synthetic-copy';

const target = {
  synthetic: true,
  organizationId: crypto.randomUUID(),
  clientId: crypto.randomUUID(),
  userId: crypto.randomUUID(),
} as const;
const { organizationId, clientId, userId } = target;
const startedAt = '2026-12-17T10:00:00.000Z';
const checkedAt = '2026-12-17T10:05:00.000Z';
const failed = { status: 'failed', startedAt, checkedAt };
const verified = { ...failed, status: 'verified' };
const immediateFailure = { ...failed, checkedAt: startedAt };
const part = (data: object) => btoa(JSON.stringify(data)).replace(/=+$/, '');
const env = {
  SUPABASE_URL: 'https://db.invalid',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  RECONCILER_TOKEN:
    part({ alg: 'HS256', typ: 'JWT' }) +
    '.' +
    part({ role: 'file_backup_reconciler', exp: Date.parse('2026-12-20T00:00:00Z') / 1000 }) +
    '.test',
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(startedAt);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function fixture(overrides: Partial<ClientFile> = {}) {
  const files = new Map<string, Blob>();
  const store = {
    get: vi.fn(async (key: string) => files.get(key)?.stream() ?? null),
    async createIfAbsent(key: string, body: ReadableStream<Uint8Array>) {
      if (!files.has(key)) files.set(key, await new Response(body).blob());
    },
  };
  const id = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  let pdf: Blob;
  let manifest: Extract<FileBackupManifest, { bucket: 'client-files' }>;
  const upload = vi.fn<SyntheticUploader['upload']>(async (path, init) => {
    const url = new URL(path, 'https://app.invalid');
    const { fileName } = uploadClientFileQuerySchema.parse(Object.fromEntries(url.searchParams));
    pdf = await new Response(init.body).blob();
    const hash = await crypto.subtle.digest('SHA-256', await pdf.arrayBuffer());
    const sha256 = Array.from(new Uint8Array(hash), (byte) =>
      byte.toString(16).padStart(2, '0')
    ).join('');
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
      sha256,
      sizeBytes: pdf.size,
      createdAt: startedAt,
      updatedAt: startedAt,
      importId: null,
      importPath: null,
      importKind: null,
      importReason: null,
      importRead: null,
      ...overrides,
    };
    manifest = {
      organizationId,
      versionId,
      sourceId: id,
      bucket: 'client-files',
      fileRole: 'client-file',
      revision: 1,
      path: `${organizationId}/${clientId}/${id}.pdf`,
      contentType: file.mimeType,
      sha256: file.sha256,
      sizeBytes: file.sizeBytes,
      committedAt: '2026-12-17T10:00:00.000001+00:00',
    };
    return Response.json({ file }, { status: 201 });
  });
  const uploader = { scope: target, upload };
  const rpc = vi.fn<typeof fetch>(async () =>
    Response.json({ manifest, verifiedAt: checkedAt, retirement: null })
  );
  vi.stubGlobal('fetch', rpc);
  async function publish() {
    const published = await publishSyntheticCopy(target, uploader);
    if (published.status !== 'published') throw new Error('Unexpected publication failure');
    const saved = JSON.stringify(published);
    vi.setSystemTime(checkedAt);
    const check = (reader: BackupReader = store) =>
      verifySyntheticCopy(target, JSON.parse(saved), env, reader);
    return { published, check, manifest, pdf };
  }
  async function copy() {
    const result = await copyFileBackup(
      { versionId },
      {
        store,
        openSource: async () => pdf.stream(),
        ledger: {
          claim: async () => ({ organizationId, manifest, token: 'lease' }),
          complete: async () => true,
        },
      }
    );
    expect(result).toBe('verified');
    store.get.mockClear();
  }
  return { uploader, publish, copy, files, store, rpc };
}

it('posts the app upload contract once and verifies only after the normal copy arrives', async () => {
  const { uploader, publish, copy, store, rpc } = fixture();
  const { check, manifest, pdf } = await publish();
  const [path, init] = uploader.upload.mock.calls[0]!;
  const route = '/clients/{clientId}/files';
  const operation = api.paths[route].post;
  expect(operation.operationId).toBe('uploadClientFile');
  expect(operation.security).toEqual([{ bearerAuth: [] }]);
  expect(operation.requestBody.content).toHaveProperty('application/octet-stream');
  expect(operation.responses[201].content['application/json'].schema.$ref).toBe(
    '#/components/schemas/ClientFileResponse'
  );
  const url = new URL(path, 'https://app.invalid');
  expect(url.pathname).toBe(route.replace('{clientId}', clientId));
  expect(Object.fromEntries(url.searchParams)).toEqual({
    fileName: expect.stringMatching(/^synthetic-backup-[a-f0-9-]+\.pdf$/),
    ownersOnly: 'false',
  });
  expect(init).toMatchObject({
    method: 'POST',
    redirect: 'manual',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/octet-stream',
      'X-Client-Contract': clientContract('app'),
      'X-Acting-As': 'self',
    },
  });
  expect(pdf.size).toBeLessThan(1024);
  expect(await pdf.text()).toMatch(/^%PDF-1\.4\n[\s\S]*%%EOF\n$/);
  rpc.mockResolvedValueOnce(Response.json(null));
  expect(await check()).toEqual(failed);
  expect(store.get).not.toHaveBeenCalled();
  await copy();
  expect(await check()).toEqual(verified);
  expect(rpc).toHaveBeenCalledTimes(2);
  const [endpoint, request] = rpc.mock.calls[1]!;
  expect(endpoint).toBe(env.SUPABASE_URL + '/rest/v1/rpc/synthetic_file_obligation');
  expect(request?.signal).toBeInstanceOf(AbortSignal);
  expect(JSON.parse(String(request?.body))).toEqual({
    p_organization_id: organizationId,
    p_client_id: clientId,
    p_file_id: manifest.sourceId,
    p_sha256: manifest.sha256,
    p_size_bytes: pdf.size,
  });
  expect(store.get.mock.calls.flat()).toEqual([
    manifestKey(manifest),
    objectKey(manifest),
    retirementKey(manifest),
  ]);
  expect(uploader.upload).toHaveBeenCalledTimes(1);
});

it('generates different bytes even at the same instant and ignores a previous successful run', async () => {
  const first = fixture();
  const prior = await first.publish();
  await first.copy();
  vi.setSystemTime(startedAt);
  const next = await fixture().publish();
  expect(next.manifest.sha256).not.toBe(prior.manifest.sha256);
  expect(await next.check(first.store)).toEqual(failed);
});

it.each([
  { organizationId: crypto.randomUUID() },
  { clientId: crypto.randomUUID() },
  { userId: crypto.randomUUID() },
  { synthetic: false },
  { clientId: '../other' },
])('refuses mismatched or unapproved scope before upload (%o)', async (change) => {
  const { uploader, store } = fixture();
  const result = await publishSyntheticCopy(target, {
    ...uploader,
    scope: Object.assign({}, target, change),
  });
  expect(result).toEqual(immediateFailure);
  expect(uploader.upload).not.toHaveBeenCalled();
  expect(store.get).not.toHaveBeenCalled();
});

it.each([
  { originalFileName: 'previous.pdf' },
  { employee: { id: crypto.randomUUID(), firstName: 'Ana', lastName: 'Pop' } },
  { importId: crypto.randomUUID() },
  { id: 'invalid' },
  { uploadedBy: { id: crypto.randomUUID(), fullName: null } },
  { mimeType: 'image/png' },
  { sha256: '0'.repeat(64) },
  { sizeBytes: 1 },
] satisfies Partial<ClientFile>[])('rejects a conflicting upload receipt (%o)', async (change) => {
  const { uploader, rpc } = fixture(change);
  expect(await publishSyntheticCopy(target, uploader)).toEqual(immediateFailure);
  expect(rpc).not.toHaveBeenCalled();
});

it('contains upload failures, redirects and malformed responses', async () => {
  const { uploader } = fixture();
  uploader.upload
    .mockRejectedValueOnce(new Error('private request details'))
    .mockResolvedValueOnce(new Response('private response', { status: 307 }))
    .mockResolvedValueOnce(Response.json({}, { status: 201 }));
  for (let i = 0; i < 3; i++) {
    expect(await publishSyntheticCopy(target, uploader)).toEqual(immediateFailure);
  }
});

it.each([
  { fileRole: 'accident-evidence' },
  { sourceId: crypto.randomUUID() },
  { path: `${organizationId}/other/file.pdf` },
  { contentType: 'image/png' },
  { sha256: '0'.repeat(64) },
  { sizeBytes: 1 },
  { committedAt: '2026-12-17T09:59:59.999999Z' },
  { committedAt: '2026-12-17T10:05:00.000001Z' },
  { committedAt: '2026-12-17T11:01:00+01:00' },
] as const)('rejects manifest disagreement before recovery (%o)', async (change) => {
  const { publish, store, files } = fixture();
  const { check, manifest } = await publish();
  files.set(manifestKey(manifest), new Blob([encodeMetadata({ ...manifest, ...change })]));
  expect(await check()).toEqual(failed);
  expect(store.get).toHaveBeenCalledTimes(1);
});

it('rejects invalid or altered private evidence before any lookup', async () => {
  const { publish, rpc, store } = fixture();
  const { published } = await publish();
  for (const change of [
    { status: 'verified' },
    { extra: 'private' },
    { scope: { ...target, userId: crypto.randomUUID() } },
    { scope: { ...target, clientId: crypto.randomUUID() } },
    { scope: { ...target, organizationId: crypto.randomUUID() } },
    { scope: { ...target, synthetic: false } },
    { scope: { ...target, extra: true } },
    { fileId: '../other' },
    { nonce: crypto.randomUUID() },
    { digest: '0'.repeat(64) },
    { sizeBytes: published.sizeBytes + 1 },
    { startedAt: '2026-12-17T11:00:00.000+01:00' },
    { startedAt: '2026-12-17T10:05:00.001Z' },
  ]) {
    const receipt = await verifySyntheticCopy(target, { ...published, ...change }, env, store);
    expect(receipt.status).toBe('failed');
    expect(Object.keys(receipt).sort()).toEqual(['checkedAt', 'startedAt', 'status']);
  }
  expect(rpc).not.toHaveBeenCalled();
  expect(store.get).not.toHaveBeenCalled();
});

it('requires a valid scoped credential and verified, live, matching ledger evidence', async () => {
  const { publish, store, rpc } = fixture();
  const { check, published, manifest } = await publish();
  expect(
    await verifySyntheticCopy(target, published, { ...env, RECONCILER_TOKEN: '' }, store)
  ).toEqual(failed);
  expect(rpc).not.toHaveBeenCalled();
  const obligation = { manifest, verifiedAt: checkedAt, retirement: null };
  for (const change of [
    { verifiedAt: null },
    { verifiedAt: startedAt },
    { verifiedAt: '2026-12-17T10:06:00.000001Z' },
    { verifiedAt: '2026-12-17T11:05:00+01:00' },
    {
      retirement: {
        organizationId,
        versionId: manifest.versionId,
        reason: 'deleted',
        retiredAt: checkedAt,
      },
    },
    ...[
      { sourceId: crypto.randomUUID() },
      { organizationId: crypto.randomUUID() },
      { fileRole: 'accident-evidence' },
      { path: organizationId + '/different.pdf' },
      { sha256: '0'.repeat(64) },
      { sizeBytes: 123 },
      { contentType: 'image/png' },
      { committedAt: '2026-12-17T09:58:59.999999Z' },
      { committedAt: '2026-12-17T11:00:00+01:00' },
    ].map((fields) => ({ manifest: { ...manifest, ...fields } })),
  ]) {
    rpc.mockResolvedValueOnce(Response.json({ ...obligation, ...change }));
    expect(await check()).toEqual(failed);
  }
  rpc.mockRejectedValueOnce(new Error('private rpc details'));
  expect(await check()).toEqual(failed);
  expect(store.get).not.toHaveBeenCalled();
});

it('allows a minute of database skew without extending the monitor lifetime', async () => {
  const { publish, rpc, copy } = fixture();
  const { check, manifest } = await publish();
  manifest.committedAt = '2026-12-17T09:59:00.000Z';
  await copy();
  rpc.mockResolvedValueOnce(
    Response.json({
      manifest,
      verifiedAt: '2026-12-17T10:06:00.000Z',
      retirement: null,
    })
  );
  expect(await check()).toEqual(verified);
  vi.setSystemTime('2026-12-18T12:00:00.000Z');
  expect((await check()).status).toBe('verified');
});

it('fails on a read error after the last expected byte', async () => {
  const { publish, store, copy } = fixture();
  const { check, manifest, pdf } = await publish();
  await copy();
  const bytes = new Uint8Array(await pdf.arrayBuffer());
  const get = async (key: string) => {
    if (key !== objectKey(manifest)) return store.get(key);
    return new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
      },
      pull() {
        throw new Error('private read details');
      },
    });
  };
  expect(await check({ ...store, get })).toEqual(failed);
});

it('fails on missing, corrupted or extended bytes and retirement, ignoring unrelated keys', async () => {
  const { publish, store, files } = fixture();
  const { check, manifest, pdf } = await publish();
  files.set(manifestKey(manifest), new Blob([encodeMetadata(manifest)]));
  expect(await check()).toEqual(failed);
  for (const body of [
    new Blob([new Uint8Array(pdf.size)]),
    pdf.slice(1),
    new Blob([pdf, 'extra']),
  ]) {
    files.set(objectKey(manifest), body);
    expect(await check()).toEqual(failed);
  }
  files.set(objectKey(manifest), pdf);
  expect(await check()).toEqual(verified);
  const retired = {
    organizationId,
    versionId: manifest.versionId,
    reason: 'deleted',
    retiredAt: checkedAt,
  } as const;
  files.set(retirementKey(manifest), new Blob([encodeMetadata(retired)]));
  expect(await check()).toEqual(failed);
  files.delete(retirementKey(manifest));
  const duplicate = { ...manifest, versionId: crypto.randomUUID() };
  files.set(objectKey(duplicate), pdf);
  files.set(manifestKey(duplicate), new Blob(['unreadable']));
  store.get.mockClear();
  expect(await check()).toEqual(verified);
  expect(store.get).not.toHaveBeenCalledWith(manifestKey(duplicate));
});

it('cannot refresh an expired run by rereading its intact copy', async () => {
  const { publish, copy, rpc, store } = fixture();
  const { check, manifest } = await publish();
  await copy();
  const expired = '2026-12-18T12:00:00.001Z';
  const get = async (key: string) => {
    if (key === retirementKey(manifest)) vi.setSystemTime(expired);
    return store.get(key);
  };
  expect(await check({ get })).toEqual({ ...failed, checkedAt: expired });
  expect(await check()).toEqual({ ...failed, checkedAt: expired });
  expect(rpc).toHaveBeenCalledTimes(1);
});
