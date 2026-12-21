import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface AdminWorkerEnv {
  ASSETS: Fetcher;
  // The API Worker's `Admin` entrypoint (ADR 038).
  API: Fetcher;
  ACCESS_TEAM_DOMAIN?: string;
  // The Access application's audience tag, one per environment.
  ACCESS_AUD?: string;
  // "off" skips the Access check, but only for a request to localhost or 127.0.0.1 (`wrangler dev`),
  // so the var set by mistake on a deployed Worker turns nothing off.
  ACCESS_CHECK?: string;
}

// jose keeps the fetched keys and refetches them only for a key id it does not know, so the
// sets live as long as the isolate.
const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function keySetOf(teamDomain: string) {
  let keySet = keySets.get(teamDomain);
  if (!keySet) {
    keySet = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
    keySets.set(teamDomain, keySet);
  }
  return keySet;
}

const localHosts = new Set(['localhost', '127.0.0.1']);

async function passedAccess(request: Request, env: AdminWorkerEnv) {
  if (env.ACCESS_CHECK === 'off' && localHosts.has(new URL(request.url).hostname)) return true;
  const teamDomain = env.ACCESS_TEAM_DOMAIN?.trim();
  const audience = env.ACCESS_AUD?.trim();
  if (!teamDomain || !audience) {
    console.error('ACCESS_TEAM_DOMAIN or ACCESS_AUD is not set; refusing every request.');
    return false;
  }
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return false;
  try {
    await jwtVerify(token, keySetOf(teamDomain), {
      issuer: `https://${teamDomain}`,
      audience,
      algorithms: ['RS256'],
    });
    return true;
  } catch {
    return false;
  }
}

// Cookies and Cloudflare's own headers stay here: the API reads the bearer token and nothing
// else the browser sends.
const forwardedHeaders = ['Authorization', 'Content-Type', 'Accept', 'cf-ray'];

function forwardToApi(request: Request, url: URL, env: AdminWorkerEnv) {
  const target = new URL(url);
  target.pathname = `/admin${url.pathname.slice('/api'.length)}`;
  const headers = new Headers();
  for (const name of forwardedHeaders) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  return env.API.fetch(new Request(new Request(target, request), { headers, redirect: 'manual' }));
}

const fingerprintedAsset = /^\/assets\/.+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/i;

function isImmutableAsset(pathname: string, response: Response) {
  if (!fingerprintedAsset.test(pathname)) return false;
  if (response.status !== 200 && response.status !== 304) return false;
  return !(response.headers.get('content-type') ?? '').toLowerCase().includes('text/html');
}

function withSecurityHeaders(response: Response, cacheControl?: string) {
  const body = response.status === 204 || response.status === 304 ? null : response.body;
  const secured = new Response(body, response);
  secured.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  secured.headers.set('X-Frame-Options', 'DENY');
  secured.headers.set('Referrer-Policy', 'no-referrer');
  secured.headers.set('X-Content-Type-Options', 'nosniff');
  if (cacheControl) secured.headers.set('Cache-Control', cacheControl);
  return secured;
}

export default {
  async fetch(request, env) {
    if (!(await passedAccess(request, env))) {
      return withSecurityHeaders(new Response('Forbidden', { status: 403 }));
    }
    const url = new URL(request.url);
    const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
    const response = isApi
      ? await forwardToApi(request, url, env)
      : await env.ASSETS.fetch(request);
    const cacheControl = isApi
      ? undefined
      : isImmutableAsset(url.pathname, response)
        ? 'private, max-age=31536000, immutable'
        : 'private, no-cache';
    return withSecurityHeaders(response, cacheControl);
  },
} satisfies ExportedHandler<AdminWorkerEnv>;
