import { describe, expect, it, vi } from 'vitest';

import worker from '../worker/index';

function makeEnv(response: Response) {
  return {
    ASSETS: { fetch: vi.fn(async () => response) },
  };
}

describe('portal worker', () => {
  it('sets immutable Cache-Control on 200 fingerprinted /assets/ responses', async () => {
    const env = makeEnv(
      new Response('console.log(1);', {
        status: 200,
        headers: { 'content-type': 'application/javascript; charset=utf-8' },
      })
    );
    const response = await worker.fetch(
      new Request('https://portal.ssmusor.ro/assets/index-DaRMS15L.js'),
      env
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
  });

  it('sets immutable Cache-Control on 304 fingerprinted /assets/ responses', async () => {
    const env = makeEnv(new Response(null, { status: 304, headers: { etag: '"v1"' } }));
    const response = await worker.fetch(
      new Request('https://portal.ssmusor.ro/assets/index-DaRMS15L.js', {
        headers: { 'If-None-Match': '"v1"' },
      }),
      env
    );
    expect(response.status).toBe(304);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
  });

  it('does not mark unhashed /assets/ files as immutable', async () => {
    const env = makeEnv(
      new Response('{"ok":true}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    const response = await worker.fetch(
      new Request('https://portal.ssmusor.ro/assets/config.json'),
      env
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBeNull();
  });

  it('turns SPA HTML fallbacks for missing /assets/ files into uncached 404 responses', async () => {
    const env = makeEnv(
      new Response('<!doctype html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })
    );
    const response = await worker.fetch(
      new Request('https://portal.ssmusor.ro/assets/gone-abc12345.js'),
      env
    );
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.text()).toBe('Not Found');
  });

  it('returns an empty 404 body for HEAD requests to missing /assets/ files', async () => {
    const env = makeEnv(
      new Response(null, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })
    );
    const response = await worker.fetch(
      new Request('https://portal.ssmusor.ro/assets/gone-abc12345.js', { method: 'HEAD' }),
      env
    );
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.text()).toBe('');
  });
});
