import {
  clientContract,
  type ClientFile,
  type FileBackupManifest,
  uploadClientFileQuerySchema,
} from '@ssm-usor/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import api from '../../api/openapi.json';
import { copyFileBackup } from './copy';
import { encodeMetadata, manifestKey, objectKey, retirementKey } from './storage';
import { publishSyntheticCopy, type SyntheticUploader } from './synthetic-copy';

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

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(startedAt);
});
afterEach(() => {
  vi.useRealTimers();
});

function fixture(overrides: Partial<ClientFile> = {}) {
  const files = new Map<string, Blob>();
  const store = {
    async *list(prefix: string) {
      for (const key of files.keys()) if (key.startsWith(prefix)) yield key;
    },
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
  async function publish() {
    const check = await publishSyntheticCopy(target, uploader);
    vi.setSystemTime(checkedAt);
    return { check, manifest, pdf };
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
  return { uploader, publish, copy, files, store };
}

it('posts the app upload contract once and verifies only after the normal copy arrives', async () => {
  const { uploader, publish, copy, store } = fixture();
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
  expect(await check(store)).toEqual(failed);
  await copy();
  expect(await check(store)).toEqual(verified);
  expect(store.get.mock.calls.flat()).toEqual([
    manifestKey(manifest),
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
  const check = await publishSyntheticCopy(target, {
    ...uploader,
    scope: Object.assign({}, target, change),
  });
  vi.setSystemTime(checkedAt);
  expect(await check(store)).toEqual(failed);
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
  const { publish, store } = fixture(change);
  const { check } = await publish();
  const list = vi.fn(store.list);
  expect(await check({ ...store, list })).toEqual(failed);
  expect(list).not.toHaveBeenCalled();
});

it('contains upload failures, redirects and malformed responses', async () => {
  const { uploader, store } = fixture();
  uploader.upload
    .mockRejectedValueOnce(new Error('private request details'))
    .mockResolvedValueOnce(new Response('private response', { status: 307 }))
    .mockResolvedValueOnce(Response.json({}, { status: 201 }));
  for (let i = 0; i < 3; i++) {
    vi.setSystemTime(startedAt);
    const check = await publishSyntheticCopy(target, uploader);
    vi.setSystemTime(checkedAt);
    expect(await check(store)).toEqual(failed);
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
  expect(await check(store)).toEqual(failed);
  expect(store.get).toHaveBeenCalledTimes(1);
});

it('never reads another organization even if the listing returns a foreign key', async () => {
  const { publish, store } = fixture();
  const { check, manifest } = await publish();
  const list = vi.fn(async function* () {
    yield manifestKey({ ...manifest, organizationId: crypto.randomUUID() });
  });
  expect(await check({ ...store, list })).toEqual(failed);
  expect(list).toHaveBeenCalledWith(`files/${organizationId}/manifests/`);
  expect(store.get).not.toHaveBeenCalled();
});

it('fails on an interrupted listing or a read error after the last expected byte', async () => {
  const { publish, store, copy } = fixture();
  const { check, manifest, pdf } = await publish();
  await copy();
  const list = async function* () {
    yield manifestKey(manifest);
    throw new Error('private listing details');
  };
  expect(await check({ ...store, list })).toEqual(failed);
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

it('fails on missing, corrupted or extended bytes, retirement and duplicate manifests', async () => {
  const { publish, store, files } = fixture();
  const { check, manifest, pdf } = await publish();
  files.set(manifestKey(manifest), new Blob([encodeMetadata(manifest)]));
  expect(await check(store)).toEqual(failed);
  for (const body of [
    new Blob([new Uint8Array(pdf.size)]),
    pdf.slice(1),
    new Blob([pdf, 'extra']),
  ]) {
    files.set(objectKey(manifest), body);
    expect(await check(store)).toEqual(failed);
  }
  files.set(objectKey(manifest), pdf);
  expect(await check(store)).toEqual(verified);
  const retired = {
    organizationId,
    versionId: manifest.versionId,
    reason: 'deleted',
    retiredAt: checkedAt,
  } as const;
  files.set(retirementKey(manifest), new Blob([encodeMetadata(retired)]));
  expect(await check(store)).toEqual(failed);
  files.delete(retirementKey(manifest));
  const duplicate = { ...manifest, versionId: crypto.randomUUID() };
  files.set(objectKey(duplicate), pdf);
  files.set(manifestKey(duplicate), new Blob(['unreadable']));
  expect(await check(store)).toEqual(failed);
  files.set(manifestKey(duplicate), new Blob([encodeMetadata(duplicate)]));
  store.get.mockClear();
  expect(await check(store)).toEqual(failed);
  expect(store.get).not.toHaveBeenCalledWith(objectKey(manifest));
});

it('cannot refresh an expired run by rereading its intact copy', async () => {
  const { publish, store, copy } = fixture();
  const { check } = await publish();
  await copy();
  const expired = '2026-12-18T12:00:00.001Z';
  vi.setSystemTime(expired);
  expect(await check(store)).toEqual({ ...failed, checkedAt: expired });
});
