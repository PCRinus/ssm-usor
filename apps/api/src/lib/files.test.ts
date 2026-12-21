import { describe, expect, it } from 'vitest';

import { routeUpstream, stubFetch, testEnv, testSecretKey } from '../test/upstream';
import { adminFileStore } from './files';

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
