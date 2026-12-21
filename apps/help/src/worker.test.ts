import { describe, expect, it, vi } from 'vitest';

import worker from './worker';

function makeEnv(response: Response) {
  return {
    ASSETS: { fetch: vi.fn(async () => response) },
  };
}

describe('help worker', () => {
  it('redirects HTTP requests to HTTPS', async () => {
    const env = makeEnv(new Response('ok'));
    const response = await worker.fetch(new Request('http://help.ssmusor.ro/primii-pasi/'), env);
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('https://help.ssmusor.ro/primii-pasi/');
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it('sets immutable Cache-Control on 200 and 304 fingerprinted /_astro/ assets while keeping X-Robots-Tag', async () => {
    const env = makeEnv(new Response('body{}', { status: 200 }));
    const response = await worker.fetch(
      new Request('https://help.ssmusor.ro/_astro/index.abc123.css'),
      env
    );
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow, noarchive');

    const revalidated = await worker.fetch(
      new Request('https://help.ssmusor.ro/_astro/index.abc123.css', {
        headers: { 'If-None-Match': '"v1"' },
      }),
      makeEnv(new Response(null, { status: 304, headers: { etag: '"v1"' } }))
    );
    expect(revalidated.status).toBe(304);
    expect(revalidated.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(revalidated.headers.get('X-Robots-Tag')).toBe('noindex, nofollow, noarchive');
  });

  it('does not mark HTML pages, unhashed /_astro/ files, or failed responses as immutable', async () => {
    const htmlResponse = await worker.fetch(
      new Request('https://help.ssmusor.ro/primii-pasi/'),
      makeEnv(new Response('<!doctype html>', { status: 200 }))
    );
    expect(htmlResponse.headers.get('Cache-Control')).toBeNull();
    expect(htmlResponse.headers.get('X-Robots-Tag')).toBe('noindex, nofollow, noarchive');

    const unhashedResponse = await worker.fetch(
      new Request('https://help.ssmusor.ro/_astro/config.json'),
      makeEnv(new Response('{"ok":true}', { status: 200 }))
    );
    expect(unhashedResponse.headers.get('Cache-Control')).toBeNull();

    const missingResponse = await worker.fetch(
      new Request('https://help.ssmusor.ro/_astro/missing.abc123.css'),
      makeEnv(new Response('Not found', { status: 404 }))
    );
    expect(missingResponse.headers.get('Cache-Control')).toBeNull();
  });
});
