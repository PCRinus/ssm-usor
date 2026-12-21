import { afterEach, describe, expect, it, vi } from 'vitest';

import { routeUpstream, stubFetch, testEnv, testSecretKey } from '../test/upstream';
import { adminFileStore, clearBuiltInTemplateCache, isImmutableBuiltInTemplatePath } from './files';

stubFetch();

const fileName = 'Protecția Muncii - arhivă.zip';

describe('signed download links', () => {
  it.each([
    {
      name: 'clientFileDownloadLink',
      bucket: 'client-files',
      path: 'org/client/file.pdf',
      call: (store: ReturnType<typeof adminFileStore>) =>
        store.clientFileDownloadLink('org/client/file.pdf', fileName, 60),
    },
    {
      name: 'billingInvoiceLink',
      bucket: 'billing-invoices',
      path: 'org/SSM-001.pdf',
      call: (store: ReturnType<typeof adminFileStore>) =>
        store.billingInvoiceLink('org/SSM-001.pdf', fileName, 60),
    },
    {
      name: 'statementObjectLink',
      bucket: 'work-accident-statements',
      path: 'org/case/statement.pdf',
      call: (store: ReturnType<typeof adminFileStore>) =>
        store.statementObjectLink('org/case/statement.pdf', fileName, 60),
    },
    {
      name: 'organizationExportDownloadLink',
      bucket: 'organization-exports',
      path: 'archives/exp-1/archive.zip',
      call: (store: ReturnType<typeof adminFileStore>) =>
        store.organizationExportDownloadLink('archives/exp-1/archive.zip', fileName, 60),
    },
  ])(
    '$name encodes diacritics and spaces once without double-encoding',
    async ({ bucket, path, call }) => {
      let signedBody: unknown;
      routeUpstream({
        [`POST /storage/v1/object/sign/${bucket}/${path}`]: (request) => {
          signedBody = request.body;
          return { signedURL: `/object/sign/${bucket}/${path}?token=tok` };
        },
      });

      const store = adminFileStore(testEnv({ SUPABASE_SECRET_KEY: testSecretKey }));
      const url = await call(store);
      const parsed = new URL(url);

      expect(signedBody).toEqual({ expiresIn: 60 });
      expect(url).not.toContain('%25');
      expect(parsed.searchParams.get('token')).toBe('tok');
      expect(parsed.searchParams.get('download')).toBe(fileName);
    }
  );
});

function streamOf(chunks: Uint8Array[], onCancel?: () => void): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (index >= chunks.length) {
          controller.close();
          return;
        }
        controller.enqueue(chunks[index++]!);
      },
      cancel() {
        onCancel?.();
      },
    },
    { highWaterMark: 0 }
  );
}

function storeFor(responseFactory: () => Response) {
  routeUpstream({
    'POST /storage/v1/object/sign/*': (call) => {
      const rest = call.url.pathname.slice('/storage/v1/object/sign/'.length);
      return { signedURL: `/object/sign/${rest}?token=tok` };
    },
    'GET /storage/v1/object/sign/*': responseFactory,
  });
  return adminFileStore(testEnv({ SUPABASE_SECRET_KEY: testSecretKey }));
}

describe('fileStore bounded read', () => {
  it('rejects up front when Content-Length exceeds maxBytes without reading the stream', async () => {
    let pulled = false;
    let cancelled = false;
    const store = storeFor(
      () =>
        new Response(
          new ReadableStream<Uint8Array>(
            {
              pull(controller) {
                pulled = true;
                controller.enqueue(new Uint8Array(1024));
                controller.close();
              },
              cancel() {
                cancelled = true;
              },
            },
            { highWaterMark: 0 }
          ),
          { status: 200, headers: { 'content-length': '200' } }
        )
    );

    await expect(store.readClientFile('org/c/big.pdf', 100)).rejects.toMatchObject({
      reason: 'dossier_too_large',
    });
    expect(pulled).toBe(false);
    expect(cancelled).toBe(true);
  });

  it('reads into one preallocated buffer when Content-Length is within maxBytes', async () => {
    const store = storeFor(
      () =>
        new Response(streamOf([new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])]), {
          status: 200,
          headers: { 'content-length': '5' },
        })
    );

    const bytes = await store.readClientFile('org/c/exact.bin', 10);
    expect(bytes).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
    expect(bytes.buffer.byteLength).toBe(5);
  });

  it('trims when the body ends before Content-Length and rejects when it exceeds maxBytes', async () => {
    const shortStore = storeFor(
      () =>
        new Response(streamOf([new Uint8Array([10, 20])]), {
          status: 200,
          headers: { 'content-length': '5' },
        })
    );
    expect(await shortStore.readClientFile('org/c/short.bin', 10)).toEqual(
      new Uint8Array([10, 20])
    );

    let cancelled = false;
    const lyingStore = storeFor(
      () =>
        new Response(
          streamOf([new Uint8Array(4), new Uint8Array(8), new Uint8Array(8)], () => {
            cancelled = true;
          }),
          {
            status: 200,
            headers: { 'content-length': '4' },
          }
        )
    );
    await expect(lyingStore.readClientFile('org/c/lying.bin', 10)).rejects.toMatchObject({
      reason: 'dossier_too_large',
    });
    expect(cancelled).toBe(true);
  });

  it('uses the chunked path and enforces maxBytes when Content-Length is absent', async () => {
    const okStore = storeFor(
      () => new Response(streamOf([new Uint8Array([7, 8]), new Uint8Array([9])]), { status: 200 })
    );
    expect(await okStore.readClientFile('org/c/chunked.bin', 5)).toEqual(new Uint8Array([7, 8, 9]));

    let cancelled = false;
    const overStore = storeFor(
      () =>
        new Response(
          streamOf([new Uint8Array(4), new Uint8Array(4), new Uint8Array(4)], () => {
            cancelled = true;
          }),
          { status: 200 }
        )
    );
    await expect(overStore.readClientFile('org/c/over.bin', 6)).rejects.toMatchObject({
      reason: 'dossier_too_large',
    });
    expect(cancelled).toBe(true);
  });
});

describe('batch reads', () => {
  it('signs a hundred files in one request, and one the batch refused on its own', async () => {
    const paths = Array.from({ length: 101 }, (_, index) => `org/client/${index}.pdf`);
    const batches: string[][] = [];
    const signedAlone: string[] = [];
    routeUpstream({
      'POST /storage/v1/object/sign/client-files': (request) => {
        const batch = (request.body as { paths: string[] }).paths;
        batches.push(batch);
        return batch.map((path) =>
          path === paths[7]
            ? { path, error: 'Either the object does not exist or you do not have access to it' }
            : { path, error: null, signedURL: `/object/sign/client-files/${path}?token=tok` }
        );
      },
      'POST /storage/v1/object/sign/client-files/*': (request) => {
        signedAlone.push(request.url.pathname);
        return Response.json(
          { statusCode: '404', error: 'not_found', message: 'Object not found' },
          { status: 400 }
        );
      },
      'GET /storage/v1/object/sign/client-files/*': (request) =>
        new Response(request.url.pathname.split('/').at(-1)),
    });
    const reader = adminFileStore(
      testEnv({ SUPABASE_SECRET_KEY: testSecretKey })
    ).clientFileBatch();
    const reads = paths.map((path) => reader(path, 1024));

    const results = await Promise.allSettled(reads.map((read) => read()));

    expect(batches).toEqual([paths.slice(0, 100), paths.slice(100)]);
    expect(signedAlone).toEqual([`/storage/v1/object/sign/client-files/${paths[7]}`]);
    expect(results[7]).toMatchObject({ reason: { diagnosticCode: 'storage.404' } });
    const read = results.flatMap((result) =>
      result.status === 'fulfilled' ? [new TextDecoder().decode(result.value)] : []
    );
    expect(read).toEqual(
      paths.filter((_, index) => index !== 7).map((path) => path.split('/').at(-1))
    );
  });
});

describe('built-in template caching and import folder search', () => {
  const sha = 'a'.repeat(64);
  const shaPath = `built-in/decision_first_aid/${sha}.docx`;

  afterEach(() => {
    clearBuiltInTemplateCache();
    vi.unstubAllGlobals();
  });

  it('recognizes only content-addressed built-in template paths as immutable', () => {
    expect(isImmutableBuiltInTemplatePath(shaPath)).toBe(true);
    expect(isImmutableBuiltInTemplatePath('built-in/decision_first_aid/v1.docx')).toBe(false);
    expect(
      isImmutableBuiltInTemplatePath(`built-in/decision_first_aid/${'A'.repeat(64)}.docx`)
    ).toBe(false);
    expect(isImmutableBuiltInTemplatePath(`org-123/custom/${sha}.docx`)).toBe(false);
    expect(isImmutableBuiltInTemplatePath(`built-in/../org/${sha}.docx`)).toBe(false);
    expect(isImmutableBuiltInTemplatePath(`built-in/decision_first_aid/${sha}.pdf`)).toBe(false);
  });

  it('caches immutable built-in templates and returns isolated copies per read', async () => {
    let signCalls = 0;
    let fetchCalls = 0;
    routeUpstream({
      [`POST /storage/v1/object/sign/document-templates/${shaPath}`]: () => {
        signCalls += 1;
        return { signedURL: `/object/sign/document-templates/${shaPath}?token=tok` };
      },
      [`GET /storage/v1/object/sign/document-templates/${shaPath}`]: () => {
        fetchCalls += 1;
        return new Response(new Uint8Array([1, 2, 3, 4]));
      },
    });

    const store = adminFileStore(testEnv({ SUPABASE_SECRET_KEY: testSecretKey }));
    const first = await store.readTemplate(shaPath);
    first[0] = 99;
    const second = await store.readTemplate(shaPath);

    expect(signCalls).toBe(1);
    expect(fetchCalls).toBe(1);
    expect(second).toEqual(new Uint8Array([1, 2, 3, 4]));
  });

  it('never caches non-built-in, mutable, or document paths', async () => {
    let templateReads = 0;
    let documentReads = 0;
    const orgPath = `org-123/custom/${sha}.docx`;
    const draftPath = 'org-123/client-1/draft.docx';
    routeUpstream({
      [`POST /storage/v1/object/sign/document-templates/${orgPath}`]: () => ({
        signedURL: `/object/sign/document-templates/${orgPath}?token=tok`,
      }),
      [`GET /storage/v1/object/sign/document-templates/${orgPath}`]: () => {
        templateReads += 1;
        return new Response(new Uint8Array([templateReads]));
      },
      [`POST /storage/v1/object/sign/documents/${draftPath}`]: () => ({
        signedURL: `/object/sign/documents/${draftPath}?token=tok`,
      }),
      [`GET /storage/v1/object/sign/documents/${draftPath}`]: () => {
        documentReads += 1;
        return new Response(new Uint8Array([documentReads]));
      },
    });

    const store = adminFileStore(testEnv({ SUPABASE_SECRET_KEY: testSecretKey }));
    expect(await store.readTemplate(orgPath)).toEqual(new Uint8Array([1]));
    expect(await store.readTemplate(orgPath)).toEqual(new Uint8Array([2]));
    expect(await store.readDocument(draftPath)).toEqual(new Uint8Array([1]));
    expect(await store.readDocument(draftPath)).toEqual(new Uint8Array([2]));
    expect(templateReads).toBe(2);
    expect(documentReads).toBe(2);
  });

  it('reads from and populates caches.default when available in Workers', async () => {
    const edgeStore = new Map<string, Response>();
    vi.stubGlobal('caches', {
      default: {
        match: vi.fn(async (req: Request) => edgeStore.get(req.url)?.clone()),
        put: vi.fn(async (req: Request, res: Response) => {
          edgeStore.set(req.url, res);
        }),
      },
    });

    let fetches = 0;
    routeUpstream({
      [`POST /storage/v1/object/sign/document-templates/${shaPath}`]: () => ({
        signedURL: `/object/sign/document-templates/${shaPath}?token=tok`,
      }),
      [`GET /storage/v1/object/sign/document-templates/${shaPath}`]: () => {
        fetches += 1;
        return new Response(new Uint8Array([5, 6, 7]));
      },
    });

    const store = adminFileStore(testEnv({ SUPABASE_SECRET_KEY: testSecretKey }));
    expect(await store.readTemplate(shaPath)).toEqual(new Uint8Array([5, 6, 7]));
    clearBuiltInTemplateCache();
    expect(await store.readTemplate(shaPath)).toEqual(new Uint8Array([5, 6, 7]));
    expect(fetches).toBe(1);
  });

  it('awaits delayed cache.put writes when no waitUntil context is provided and ignores rejections', async () => {
    let finishedPut = false;
    const edgeStore = new Map<string, Response>();
    vi.stubGlobal('caches', {
      default: {
        match: vi.fn(async (req: Request) => edgeStore.get(req.url)?.clone()),
        put: vi.fn(async (req: Request, res: Response) => {
          await new Promise((resolve) => setTimeout(resolve, 20));
          edgeStore.set(req.url, res);
          finishedPut = true;
        }),
      },
    });
    routeUpstream({
      [`POST /storage/v1/object/sign/document-templates/${shaPath}`]: () => ({
        signedURL: `/object/sign/document-templates/${shaPath}?token=tok`,
      }),
      [`GET /storage/v1/object/sign/document-templates/${shaPath}`]: () =>
        new Response(new Uint8Array([8, 9])),
    });

    const store = adminFileStore(testEnv({ SUPABASE_SECRET_KEY: testSecretKey }));
    expect(await store.readTemplate(shaPath)).toEqual(new Uint8Array([8, 9]));
    expect(finishedPut).toBe(true);

    clearBuiltInTemplateCache();
    vi.stubGlobal('caches', {
      default: {
        match: vi.fn(async () => undefined),
        put: vi.fn(async () => {
          throw new Error('cache write failed');
        }),
      },
    });
    expect(await store.readTemplate(shaPath)).toEqual(new Uint8Array([8, 9]));
  });

  it('registers delayed and rejected cache.put writes with waitUntil when provided', async () => {
    let resolvePut!: () => void;
    let finishedPut = false;
    const pending: Promise<unknown>[] = [];
    vi.stubGlobal('caches', {
      default: {
        match: vi.fn(async () => undefined),
        put: vi.fn(
          () =>
            new Promise<void>((resolve) => {
              resolvePut = () => {
                finishedPut = true;
                resolve();
              };
            })
        ),
      },
    });
    routeUpstream({
      [`POST /storage/v1/object/sign/document-templates/${shaPath}`]: () => ({
        signedURL: `/object/sign/document-templates/${shaPath}?token=tok`,
      }),
      [`GET /storage/v1/object/sign/document-templates/${shaPath}`]: () =>
        new Response(new Uint8Array([1, 2, 3])),
    });

    const store = adminFileStore(
      testEnv({ SUPABASE_SECRET_KEY: testSecretKey }),
      undefined,
      (work) => {
        pending.push(work);
      }
    );
    expect(await store.readTemplate(shaPath)).toEqual(new Uint8Array([1, 2, 3]));
    expect(finishedPut).toBe(false);
    expect(pending).toHaveLength(1);
    resolvePut();
    await Promise.all(pending);
    expect(finishedPut).toBe(true);

    clearBuiltInTemplateCache();
    pending.length = 0;
    vi.stubGlobal('caches', {
      default: {
        match: vi.fn(async () => undefined),
        put: vi.fn(async () => {
          throw new Error('edge cache rejected');
        }),
      },
    });
    expect(await store.readTemplate(shaPath)).toEqual(new Uint8Array([1, 2, 3]));
    expect(pending).toHaveLength(1);
    await expect(pending[0]).resolves.toBeUndefined();
  });

  it('passes search prefix and paginates Storage listImportFolder requests', async () => {
    const requests: unknown[] = [];
    routeUpstream({
      'POST /storage/v1/object/list/imports': (request) => {
        const body = request.body as { offset?: number };
        requests.push(body);
        if ((body.offset ?? 0) === 0) {
          return Array.from({ length: 1000 }, (_, i) => ({
            name: `file-1.page-${i + 1}.json`,
            metadata: { size: i + 1 },
          }));
        }
        return [{ name: 'file-1.page-1001.json', metadata: { size: 1001 } }];
      },
    });

    const store = adminFileStore(testEnv({ SUPABASE_SECRET_KEY: testSecretKey }));
    const listed = await store.listImportFolder('org-1/imp-1', { search: 'file-1.page-' });

    expect(requests).toEqual([
      expect.objectContaining({
        prefix: 'org-1/imp-1',
        search: 'file-1.page-',
        limit: 1000,
        offset: 0,
      }),
      expect.objectContaining({
        prefix: 'org-1/imp-1',
        search: 'file-1.page-',
        limit: 1000,
        offset: 1000,
      }),
    ]);
    expect(listed).toHaveLength(1001);
    expect(listed[0]).toEqual({ name: 'file-1.page-1.json', size: 1 });
    expect(listed[1000]).toEqual({ name: 'file-1.page-1001.json', size: 1001 });
  });
});
