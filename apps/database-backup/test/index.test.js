import { describe, expect, it, vi } from 'vitest';

import worker from '../src/index';

const { Response, TransformStream, ReadableStream } = globalThis;

vi.mock('@cloudflare/containers', () => ({ Container: class {} }));

vi.stubGlobal(
  'FixedLengthStream',
  class extends TransformStream {
    constructor() {
      super();
    }
  }
);

const event = { scheduledTime: Date.parse('2026-12-16T01:17:00Z') };
const sha256 = 'a'.repeat(64);

function fixture() {
  const put = vi.fn(async (_key, body) => {
    const data = await new Response(body).text();
    return { size: data.length, data };
  });
  const fetch = vi.fn(
    async () =>
      new Response('ciphertext', {
        headers: { 'x-archive-sha256': sha256, 'x-archive-size': '10' },
      })
  );
  const jurisdiction = vi.fn().mockReturnValue({ getByName: () => ({ fetch }) });
  const env = {
    ARCHIVES: { put },
    EXPORTER: { jurisdiction },
    ENVIRONMENT: 'production',
    EXPORT_ROOT_CA: 'test CA',
    EXPORT_PASSWORD: 'test password',
    AGE_RECIPIENT: 'age1test',
  };
  return { env, put, fetch, jurisdiction };
}

describe('nightly database export', () => {
  it('does nothing outside production, even if bindings or event fields are present', async () => {
    const { env, jurisdiction, put } = fixture();
    await worker.scheduled(event, {});
    await worker.scheduled(
      { ...event, ENVIRONMENT: 'production' },
      { ...env, ENVIRONMENT: 'non-prod' }
    );
    expect(jurisdiction).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it.each(['ARCHIVES', 'EXPORTER', 'EXPORT_ROOT_CA', 'EXPORT_PASSWORD', 'AGE_RECIPIENT'])(
    'fails before starting the container without %s',
    async (key) => {
      const { env, jurisdiction } = fixture();
      delete env[key];
      await expect(worker.scheduled(event, env)).rejects.toThrow('configuration');
      expect(jurisdiction).not.toHaveBeenCalled();
    }
  );

  it('streams to a new key with checksum and create-only conditions', async () => {
    const { env, put, jurisdiction } = fixture();
    await worker.scheduled(event, env);
    expect(jurisdiction).toHaveBeenCalledWith('eu');
    const [key, body, options] = put.mock.calls[0];
    expect(key).toMatch(/^database\/v1\/2026-12-16T01:17:00\.000Z-[\da-f-]{36}\.dump\.age$/);
    expect(body).toBeInstanceOf(ReadableStream);
    expect((await put.mock.results[0].value).data).toBe('ciphertext');
    expect(options.sha256).toBe(sha256);
    expect(options.onlyIf.get('If-None-Match')).toBe('*');
    await worker.scheduled(event, env);
    expect(put.mock.calls[1][0]).not.toBe(key);
  });

  it.each([
    new Response('sensitive error', { status: 500 }),
    new Response('missing checksum'),
    new Response('bad checksum', { headers: { 'x-archive-sha256': 'x', 'x-archive-size': '12' } }),
    new Response(null, { headers: { 'x-archive-sha256': sha256, 'x-archive-size': '0' } }),
  ])('does not publish an invalid export', async (response) => {
    const { env, fetch, put } = fixture();
    fetch.mockResolvedValue(response);
    await expect(worker.scheduled(event, env)).rejects.toThrow(/^Database export failed$/);
    expect(put).not.toHaveBeenCalled();
  });

  it('releases the exporter on rejection without leaking cleanup errors', async () => {
    const { env, fetch, put } = fixture();
    const cancel = vi.fn(() => {
      throw new Error('sensitive cleanup error');
    });
    fetch.mockResolvedValue(new Response(new ReadableStream({ cancel }), { status: 500 }));
    await expect(worker.scheduled(event, env)).rejects.toThrow(/^Database export failed$/);
    expect(cancel).toHaveBeenCalledOnce();
    expect(put).not.toHaveBeenCalled();
  });

  it('surfaces collisions, size mismatches and R2 failures', async () => {
    const { env, put } = fixture();
    put
      .mockImplementationOnce(async (_, body) => {
        await new Response(body).text();
        return null;
      })
      .mockImplementationOnce(async (_, body) => {
        await new Response(body).text();
        return { size: 9 };
      })
      .mockRejectedValueOnce(new Error('R2'));
    await expect(worker.scheduled(event, env)).rejects.toThrow('write failed');
    await expect(worker.scheduled(event, env)).rejects.toThrow('write failed');
    await expect(worker.scheduled(event, env)).rejects.toThrow('R2');
  });
});
