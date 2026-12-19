import { describe, expect, it } from 'vitest';

import worker from './worker';

function envAnswering(response: Response) {
  return {
    ASSETS: { fetch: async () => response },
    SEARCH_INDEXING: 'allow',
  };
}

function redirect(location: string, status = 307) {
  return new Response(null, { status, headers: { location } });
}

function expectSecurityHeaders(response: Response) {
  expect(response.headers.get('Strict-Transport-Security')).toBe('max-age=31536000');
  expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(response.headers.get('X-Frame-Options')).toBe('DENY');
  expect(response.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
  expect(response.headers.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
}

describe('marketing worker', () => {
  it('makes the trailing-slash redirect permanent and keeps the query', async () => {
    const response = await worker.fetch(
      new Request('https://ssmusor.ro/preturi?x=1'),
      envAnswering(redirect('/preturi/?x=1'))
    );

    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('/preturi/?x=1');
    expectSecurityHeaders(response);
  });

  it('leaves any other temporary redirect as it is', async () => {
    const response = await worker.fetch(
      new Request('https://ssmusor.ro/preturi/'),
      envAnswering(redirect('/preturi'))
    );

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('/preturi');
    expectSecurityHeaders(response);
  });

  it('passes a page through with security headers', async () => {
    const response = await worker.fetch(
      new Request('https://ssmusor.ro/preturi/'),
      envAnswering(new Response('<h1>Prețuri</h1>', { headers: { 'content-type': 'text/html' } }))
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('<h1>Prețuri</h1>');
    expectSecurityHeaders(response);
  });

  it('applies security headers to www redirects, http redirects, and robots.txt', async () => {
    const env = envAnswering(new Response('unused'));

    const www = await worker.fetch(new Request('https://www.ssmusor.ro/preturi/'), env);
    expect(www.status).toBe(308);
    expect(www.headers.get('location')).toBe('https://ssmusor.ro/preturi/');
    expectSecurityHeaders(www);

    const http = await worker.fetch(new Request('http://ssmusor.ro/preturi/'), env);
    expect(http.status).toBe(308);
    expect(http.headers.get('location')).toBe('https://ssmusor.ro/preturi/');
    expectSecurityHeaders(http);

    const robots = await worker.fetch(new Request('https://ssmusor.ro/robots.txt'), env);
    expect(robots.status).toBe(200);
    expectSecurityHeaders(robots);
  });
});
