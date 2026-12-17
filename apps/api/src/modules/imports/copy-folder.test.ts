import { createHash } from 'node:crypto';

import { maxClientFileBytes } from '@ssm-usor/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../lib/errors';
import {
  callsTo,
  databaseError,
  routeUpstream,
  stubFetch,
  testEnv,
  testSecretKey,
  type UpstreamRoutes,
} from '../../test/upstream';
import { copyFolder } from './pipeline-files';
import { consumeImportBatch, lastDelivery, pipelineDeps } from './queue';

const env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey });
const source = '/storage/v1/object/sign/imports';
const target = '/storage/v1/object/sign/client-files';
const copy = '/storage/v1/object/copy';
const publish = '/rest/v1/rpc/publish_import_file';
const complete = '/rest/v1/rpc/complete_import_folder_copy';
const duplicate = () => Response.json({ statusCode: '409', message: 'Duplicate' }, { status: 400 });

const fileId = (i: number) => '10000000-0000-4000-8000-' + String(i).padStart(12, '0');

function folder(overrides: UpstreamRoutes = {}, count = 1, bindings = env) {
  const copies = Array.from({ length: count }, (_, i) => ({
    client_file_id: fileId(i),
    source_path: `org/import/${i}.pdf`,
    target_path: `org/client/${i}.pdf`,
  }));
  routeUpstream(overrides, {
    'GET /rest/v1/imports': () => [{ status: 'confirmed', files_copied_at: null }],
    '/rest/v1/rpc/pending_import_copies': ({ url }) => {
      const after = url.searchParams.get('client_file_id')?.slice(3) ?? '';
      return copies
        .filter((file) => file.client_file_id > after)
        .slice(0, Number(url.searchParams.get('limit') ?? 100));
    },
    [publish]: ({ body }) => {
      const index = copies.findIndex(
        (item) => item.client_file_id === (body as { p_file_id: string }).p_file_id
      );
      if (index < 0) throw new Error('Republished file');
      copies.splice(index, 1);
      return null;
    },
    [complete]: () => copies.length === 0,
    'POST /storage/v1/object/sign/*': ({ url }) => ({
      signedURL: url.pathname.slice('/storage/v1'.length) + '?token=private',
    }),
    [copy]: () => ({ Key: 'client-files/object' }),
    [`GET ${source}/*`]: () => new Response('abc'),
    [`GET ${target}/*`]: () => new Response('abc'),
  });
  const deps = pipelineDeps(bindings);
  const markCopied = vi.spyOn(deps.store, 'markCopied');
  const next = vi.fn().mockResolvedValue(undefined);
  deps.queue = { send: next, sendBatch: vi.fn() };
  async function deliver(
    body: unknown = { type: 'copy', importId: crypto.randomUUID() },
    attempts = 1
  ) {
    const message = { id: crypto.randomUUID(), body, attempts, ack: vi.fn(), retry: vi.fn() };
    await consumeImportBatch({ messages: [message] }, bindings, deps);
    return message;
  }
  return {
    run: () => copyFolder(deps, 'import'),
    deliver,
    markCopied,
    objects: deps.objects,
    next,
  };
}

function stream(bytes: number, cancel = vi.fn()) {
  const chunk = new Uint8Array(64 * 1024);
  return new Response(
    new ReadableStream({
      pull(controller) {
        if (!bytes) return controller.close();
        const part = chunk.subarray(0, bytes);
        controller.enqueue(part);
        bytes -= part.length;
      },
      cancel,
    })
  );
}

class TestDigestStream extends WritableStream<Uint8Array> {
  private readonly hash;

  constructor(algorithm: string) {
    const hash = createHash(algorithm);
    super({
      write(chunk) {
        hash.update(chunk);
      },
    });
    this.hash = hash;
  }

  get digest() {
    return Promise.resolve(this.hash.digest().buffer);
  }
}

stubFetch();
beforeEach(() => {
  vi.stubGlobal('crypto', {
    randomUUID: crypto.randomUUID.bind(crypto),
    subtle: crypto.subtle,
    DigestStream: TestDigestStream,
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('confirmed import copies', () => {
  it('streams both objects up to the client file limit without buffering them', async () => {
    const { objects } = folder({
      [`GET ${source}/*`]: () => stream(maxClientFileBytes),
      [`GET ${target}/*`]: () => stream(maxClientFileBytes),
    });
    await expect(objects.copyToClient('org/import/0.pdf', 'org/client/0.pdf')).resolves.toEqual({
      sha256: '394c345f0b0c63ee652627a62eed069244d35c4d5134e4f07d4eabb51afda47e',
      sizeBytes: maxClientFileBytes,
    });
    expect(callsTo(copy)[0]?.body).toMatchObject({
      bucketId: 'imports',
      sourceKey: 'org/import/0.pdf',
      destinationBucket: 'client-files',
      destinationKey: 'org/client/0.pdf',
    });
  });

  it('queues a bounded continuation and resumes with the unverified files', async () => {
    const { deliver, next, objects } = folder({}, 1001);
    const verify = vi
      .spyOn(objects, 'copyToClient')
      .mockResolvedValue({ sha256: 'a'.repeat(64), sizeBytes: 3 });
    const first = await deliver();
    for (let i = 0; i < 10; i++) {
      const continuation = next.mock.calls[i]![0];
      expect(continuation).toEqual({
        ...(first.body as object),
        afterId: fileId((i + 1) * 100 - 1),
      });
      expect((await deliver(continuation)).ack).toHaveBeenCalledOnce();
    }
    expect(next).toHaveBeenCalledTimes(10);
    expect(verify).toHaveBeenCalledTimes(1001);
    expect(callsTo(publish)).toHaveLength(1001);
  });

  it('passes a full page of rejected publications and leaves only those files for cleanup', async () => {
    let reject = true;
    const { deliver, next, objects, markCopied } = folder(
      {
        [publish + '*']: ({ body }) => {
          if (reject && (body as { p_file_id: string }).p_file_id < fileId(100)) {
            return databaseError('23514', 'import_object_mismatch');
          }
        },
      },
      250
    );
    const verify = vi
      .spyOn(objects, 'copyToClient')
      .mockResolvedValue({ sha256: 'a'.repeat(64), sizeBytes: 3 });
    const first = await deliver();
    expect(first.ack).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledTimes(1);
    await deliver(next.mock.calls[0]![0]);
    await deliver(next.mock.calls[1]![0]);
    expect(next).toHaveBeenCalledTimes(2);
    expect(verify).toHaveBeenCalledTimes(250);
    expect(await markCopied.mock.results.at(-1)?.value).toBe(false);
    reject = false;
    await deliver(first.body);
    expect(verify).toHaveBeenCalledTimes(350);
    expect(await markCopied.mock.results.at(-1)?.value).toBe(true);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('retries a later transient error before advancing past an exhausted page', async () => {
    const { deliver, next, objects } = folder(
      {
        [publish]: () => databaseError('23514', 'import_object_mismatch'),
      },
      250
    );
    vi.spyOn(objects, 'copyToClient').mockImplementation(async (source) => {
      if (source.endsWith('/0.pdf')) return { sha256: 'a'.repeat(64), sizeBytes: 3 };
      throw new ApiError('service_unavailable');
    });
    const first = await deliver();
    expect(first.retry).toHaveBeenCalledOnce();
    expect(next).not.toHaveBeenCalled();
    const last = await deliver(first.body, lastDelivery);
    expect(last.ack).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledExactlyOnceWith({
      ...(first.body as object),
      afterId: fileId(99),
    });
  });

  it.each([
    ['/rest/v1/rpc/pending_import_copies', 'PGRST000', 503],
    [publish, 'PGRST001', 503],
    [complete, 'PGRST002', 503],
    ['GET /rest/v1/imports', 'PGRST003', 504],
    ['/rest/v1/rpc/pending_import_copies', '57014', 500],
    [publish, '40P01', 500],
    [publish, '55P03', 500],
    [complete, '53300', 503],
    [publish, '57P01', 500],
  ] as const)('bounds retries for %s after database error %s', async (route, code, status) => {
    const { deliver, next } = folder({
      [route]: () => databaseError(code, 'database busy', status),
    });
    const first = await deliver();
    expect(first.retry).toHaveBeenCalledOnce();
    expect(first.ack).not.toHaveBeenCalled();
    const last = await deliver(first.body, lastDelivery);
    expect(last.retry).not.toHaveBeenCalled();
    expect(last.ack).toHaveBeenCalledOnce();
    expect(next).not.toHaveBeenCalled();
  });

  it('reaches the last page after one missing source exhausts its retries', async () => {
    const { deliver, next, objects, markCopied } = folder({}, 500);
    vi.spyOn(objects, 'copyToClient').mockImplementation(async (source) => {
      if (source.endsWith('/0.pdf')) throw new ApiError('service_unavailable');
      return { sha256: 'a'.repeat(64), sizeBytes: 3 };
    });
    const body = { type: 'copy', importId: crypto.randomUUID() };
    for (let attempt = 1; attempt < lastDelivery; attempt++) {
      expect((await deliver(body, attempt)).retry).toHaveBeenCalledOnce();
      expect(next).not.toHaveBeenCalled();
    }
    expect((await deliver(body, lastDelivery)).ack).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledTimes(1);
    await deliver(next.mock.calls[0]![0]);
    await deliver(next.mock.calls[1]![0]);
    expect(next).toHaveBeenCalledTimes(2);
    expect(callsTo(publish)).toHaveLength(499);
    expect(await markCopied.mock.results.at(-1)?.value).toBe(false);
  });

  it('leaves a missing source mapping for cleanup without retrying the same query', async () => {
    const { deliver, next } = folder({ '/rest/v1/rpc/pending_import_copies': () => [] });
    const message = await deliver();
    expect(message.ack).toHaveBeenCalledOnce();
    expect(message.retry).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['production', 'non-prod'])(
    'sends the committed backup ID only in production (%s)',
    async (environment) => {
      const versionId = crypto.randomUUID();
      const send = vi.fn().mockRejectedValue(new Error('queue down'));
      const { run } = folder({ [publish]: () => versionId, [complete]: () => true }, 1, {
        ...env,
        ENVIRONMENT: environment,
        FILE_BACKUPS: { send },
      });
      await run();
      expect(callsTo(publish)[0]?.body).toEqual({
        p_import_id: 'import',
        p_file_id: fileId(0),
        p_source_path: 'org/import/0.pdf',
        p_target_path: 'org/client/0.pdf',
        p_sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
        p_size_bytes: 3,
      });
      expect(send.mock.calls).toEqual(environment === 'production' ? [[{ versionId }]] : []);
    }
  );

  it('keeps both objects and leaves the folder pending if publication is inconclusive', async () => {
    const { run, markCopied } = folder({ [publish]: () => new Response(null, { status: 504 }) });
    await expect(run()).rejects.toThrow();
    expect(markCopied).not.toHaveBeenCalled();
    expect(callsTo('/storage/v1/object/client-files', 'DELETE')).toHaveLength(0);
  });

  it('rejects a truncated source even if the destination has the same prefix', async () => {
    const { run, markCopied } = folder({
      [`GET ${source}/*`]: () => new Response('abc', { headers: { 'Content-Length': '4' } }),
    });
    await expect(run()).rejects.toMatchObject({ code: 'service_unavailable' });
    expect(callsTo(copy)).toHaveLength(0);
    expect(markCopied).not.toHaveBeenCalled();
  });

  it('cancels an oversized source before attempting to copy it', async () => {
    const cancel = vi.fn();
    const { run, markCopied } = folder({
      [`GET ${source}/*`]: () => stream(maxClientFileBytes + 1024 * 1024, cancel),
    });
    await expect(run()).rejects.toMatchObject({ code: 'service_unavailable' });
    expect(cancel).toHaveBeenCalledOnce();
    expect(callsTo(copy)).toHaveLength(0);
    expect(markCopied).not.toHaveBeenCalled();
  });

  it.each([
    ['empty', () => new Response('')],
    ['missing', () => new Response(null)],
    ['short', () => new Response('ab')],
    ['overlong', () => new Response('abcd')],
    ['wrong digest', () => new Response('abd')],
    ['redirected', () => Response.redirect('https://example.test/other.pdf')],
    ['partial', () => new Response('abc', { status: 206 })],
    ['failed', () => new Response('abc', { status: 503 })],
    ['truncated', () => new Response('abc', { headers: { 'Content-Length': '4' } })],
    [
      'interrupted',
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new Error('token=private'));
            },
          })
        ),
    ],
  ] as const)('leaves the folder incomplete on a %s destination', async (_, response) => {
    const { run, markCopied } = folder({ [`GET ${target}/*`]: response });
    await expect(run()).rejects.toMatchObject({ code: 'service_unavailable' });
    expect(markCopied).not.toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('private');
  });

  it('retries an uncertain copy before verifying the existing destination', async () => {
    let calls = 0;
    const { run, markCopied } = folder({
      [copy]: () =>
        ++calls === 1
          ? Response.json({ statusCode: '503', message: 'Unavailable' }, { status: 400 })
          : duplicate(),
    });
    await expect(run()).rejects.toMatchObject({ diagnosticCode: 'storage.503' });
    expect(markCopied).not.toHaveBeenCalled();
    expect(callsTo(`${target}/org/client/0.pdf`, 'POST')).toHaveLength(0);
    await run();
    expect(markCopied).toHaveBeenCalledExactlyOnceWith('import');
    expect(callsTo(`${target}/org/client/0.pdf`, 'GET')).toHaveLength(1);
  });

  it('publishes the rest of the delivery when the first copy fails', async () => {
    const { run, markCopied, next } = folder(
      {
        [`GET ${source}/org/import/0.pdf`]: () => new Response(null, { status: 404 }),
      },
      40
    );
    await expect(run()).rejects.toMatchObject({ diagnosticCode: 'storage.404' });
    expect(callsTo(publish)).toHaveLength(39);
    expect(markCopied).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('requires every existing destination to match, including on retry', async () => {
    let mismatch = true;
    const { run, markCopied } = folder(
      {
        [copy]: duplicate,
        [`GET ${target}/org/client/4.pdf`]: () => new Response(mismatch ? 'xyz' : 'abc'),
      },
      5
    );
    await expect(run()).rejects.toMatchObject({ diagnosticCode: 'storage.copy_mismatch' });
    expect(markCopied).not.toHaveBeenCalled();
    expect(callsTo(publish)).toHaveLength(4);
    mismatch = false;
    await run();
    expect(markCopied).toHaveBeenCalledExactlyOnceWith('import');
    expect(callsTo(publish)).toHaveLength(5);
    for (const path of [`${source}/org/import/4.pdf`, `${target}/org/client/4.pdf`]) {
      expect(callsTo(path, 'POST')).toHaveLength(2);
      const downloads = callsTo(path, 'GET');
      expect(new Set(downloads.map(({ url }) => url.href)).size).toBe(2);
      expect(downloads.every(({ secret }) => !secret)).toBe(true);
      expect(downloads.every(({ init }) => init?.redirect === 'manual')).toBe(true);
    }
  });
});
