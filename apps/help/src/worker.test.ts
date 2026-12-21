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

  it('sets immutable Cache-Control on /_astro/ assets while keeping X-Robots-Tag', async () => {
    const env = makeEnv(new Response('body{}', { status: 200 }));
    const response = await worker.fetch(
      new Request('https://help.ssmusor.ro/_astro/index.abc123.css'),
      env
    );
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow, noarchive');
  });

  it('does not mark HTML pages or failed /_astro/ responses as immutable', async () => {
    const htmlResponse = await worker.fetch(
      new Request('https://help.ssmusor.ro/primii-pasi/'),
      makeEnv(new Response('<!doctype html>', { status: 200 }))
    );
    expect(htmlResponse.headers.get('Cache-Control')).toBeNull();
    expect(htmlResponse.headers.get('X-Robots-Tag')).toBe('noindex, nofollow, noarchive');

    const missingResponse = await worker.fetch(
      new Request('https://help.ssmusor.ro/_astro/missing.css'),
      makeEnv(new Response('Not found', { status: 404 }))
    );
    expect(missingResponse.headers.get('Cache-Control')).toBeNull();
  });
});
