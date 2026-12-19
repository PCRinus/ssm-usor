import { currentUserSchema } from '@ssm-usor/contracts';
import { createClient, isAuthSessionMissingError } from '@supabase/supabase-js';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { decode, verify } from 'hono/jwt';
import { endTime, startTime } from 'hono/timing';

import { requestFetch, supabaseConfig, timedFetch } from './db';
import { type ApiEnv, isProduction } from './env';
import { ApiError } from './errors';
import { refuseChangedIdentity } from './impersonation';
import { later } from './later';

type TokenClaims = ReturnType<typeof decode>['payload'];
type KeepAlive = (work: Promise<void>) => void;

interface ProjectKeys {
  keys: Map<string, CryptoKey>;
  issuer: string | undefined;
  fetchedAt: number;
  attemptedAt: number;
  failed: boolean;
  inFlight?: { startedAt: number; done: Promise<void> };
}

// Per project, for the isolate's life: a warm isolate checks a token without a network call.
const keysByProject = new Map<string, ProjectKeys>();

// A key Supabase revokes leaves its key set; this bounds how long an isolate still trusts it.
const signingKeysMaxAgeMs = 10 * 60_000;
// Otherwise a token naming a made-up key would cost a fetch of the key set every time.
const refetchAfterMs = 30_000;
// While the key set cannot be fetched, a request waits on its timeout at most this often.
const retryAfterFailureMs = 5_000;
const fetchTimeoutMs = 3_000;
const fetchWaitMs = 4_000;

export function forgetSigningKeys() {
  keysByProject.clear();
}

async function fetchSigningKeys(supabaseUrl: string) {
  const fetchWithTimeout = timedFetch(fetchTimeoutMs);
  // Not the request's signal: the key set and issuer outlive the request that fetched them.
  // Behind a custom domain, Supabase Auth still mints tokens with the project's canonical
  // `.supabase.co` issuer, which its OpenID configuration publishes.
  const [jwksResponse, openidResponse] = await Promise.all([
    fetchWithTimeout(`${supabaseUrl}/auth/v1/.well-known/jwks.json`),
    fetchWithTimeout(`${supabaseUrl}/auth/v1/.well-known/openid-configuration`),
  ]);
  if (!jwksResponse.ok || !openidResponse.ok) {
    const cancel = [jwksResponse.body?.cancel()];
    if (openidResponse !== jwksResponse) cancel.push(openidResponse.body?.cancel());
    await Promise.allSettled(cancel);
    if (!jwksResponse.ok) throw new Error(`The signing keys answered ${jwksResponse.status}.`);
    throw new Error(`The OpenID configuration answered ${openidResponse.status}.`);
  }
  const [jwks, openid] = (await Promise.all([jwksResponse.json(), openidResponse.json()])) as [
    { keys?: unknown } | null,
    { issuer?: unknown } | null,
  ];
  const issuer = typeof openid?.issuer === 'string' ? openid.issuer.trim().replace(/\/+$/, '') : '';
  if (!issuer) throw new Error('The OpenID configuration named no issuer.');
  const usable = new Map<string, CryptoKey>();
  for (const jwk of Array.isArray(jwks?.keys) ? (jwks.keys as Record<string, unknown>[]) : []) {
    if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.kid !== 'string') continue;
    if (jwk.alg !== undefined && jwk.alg !== 'ES256') continue;
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      { kty: 'EC', crv: 'P-256', x: jwk.x as string, y: jwk.y as string },
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    usable.set(jwk.kid, publicKey);
  }
  return { keys: usable, issuer };
}

// One fetch at a time per project: a cold isolate's first burst of requests waits on the same one.
async function refresh(
  supabaseUrl: string,
  project: ProjectKeys,
  keepAlive: KeepAlive | undefined
) {
  const now = Date.now();
  if (!project.inFlight || now - project.inFlight.startedAt > fetchWaitMs) {
    const attempt = { startedAt: now, done: Promise.resolve() };
    project.inFlight = attempt;
    project.attemptedAt = now;
    attempt.done = (async () => {
      try {
        const { keys, issuer } = await fetchSigningKeys(supabaseUrl);
        if (project.inFlight !== attempt) return;
        project.keys = keys;
        project.issuer = issuer;
        project.fetchedAt = Date.now();
        project.failed = false;
      } catch (error) {
        if (project.inFlight !== attempt) return;
        project.failed = true;
        console.error(
          `Fetching the token signing keys failed: ${error instanceof Error ? error.message : error}`
        );
      } finally {
        if (project.inFlight === attempt) project.inFlight = undefined;
      }
    })();
    // The Workers runtime rejects waits on a pending promise once its originating request ends.
    keepAlive?.(attempt.done);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    project.inFlight.done,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, fetchWaitMs);
    }),
  ]);
  clearTimeout(timer);
}

async function signingKey(supabaseUrl: string, kid: string, keepAlive: KeepAlive | undefined) {
  let project = keysByProject.get(supabaseUrl);
  if (!project) {
    project = {
      keys: new Map(),
      issuer: undefined,
      fetchedAt: -Infinity,
      attemptedAt: -Infinity,
      failed: false,
    };
    keysByProject.set(supabaseUrl, project);
  }
  const now = Date.now();
  const stale = now - project.fetchedAt > signingKeysMaxAgeMs;
  // A new kid is how a rotated key first shows.
  const wanted = stale || !project.keys.has(kid);
  const due = now - project.attemptedAt > (project.failed ? retryAfterFailureMs : refetchAfterMs);
  if (wanted && (due || project.inFlight)) await refresh(supabaseUrl, project, keepAlive);
  const key = project.keys.get(kid);
  if (key && project.issuer) return { key, issuer: project.issuer };
  if (project.fetchedAt === -Infinity) {
    throw new ApiError('service_unavailable', 'Authentication is temporarily unavailable.');
  }
  return undefined;
}

// A valid token may outlive its session: the lookup each member or participant route makes anyway
// is what refuses an ended one (ADR 053).
export async function verifiedClaims(
  projectUrl: string,
  token: string,
  keepAlive?: KeepAlive
): Promise<TokenClaims> {
  // A configured URL may carry a trailing slash.
  const supabaseUrl = projectUrl.replace(/\/+$/, '');
  let kid: unknown;
  try {
    kid = decode(token).header.kid;
  } catch {
    throw new ApiError('unauthorized');
  }
  if (typeof kid !== 'string') throw new ApiError('unauthorized');
  const signing = await signingKey(supabaseUrl, kid, keepAlive);
  if (!signing) throw new ApiError('unauthorized');
  let claims: TokenClaims;
  try {
    claims = await verify(token, signing.key, {
      alg: 'ES256',
      iss: signing.issuer,
      aud: 'authenticated',
      // A token issued a moment ahead of this clock is still good; its expiry is what counts.
      iat: false,
    });
  } catch {
    throw new ApiError('unauthorized');
  }
  if (typeof claims.exp !== 'number' || typeof claims.sub !== 'string') {
    throw new ApiError('unauthorized');
  }
  // The audience alone would let through a token minted with a database role, as getUser did not.
  if (claims.role !== 'authenticated') throw new ApiError('unauthorized');
  if (claims.is_anonymous === true) throw new ApiError('unauthorized');
  return claims;
}

function bearerToken(c: Context<ApiEnv>) {
  const token = c.req.header('Authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) throw new ApiError('unauthorized');
  return token;
}

function setUser(c: Context<ApiEnv>, id: unknown, email: unknown) {
  // Whitelist the fields; never expose the full Supabase user or token.
  const user = currentUserSchema.safeParse({ id, email: email || null });
  if (!user.success) throw new ApiError('unauthorized');
  c.set('user', user.data);
}

const roleOf = (appMetadata: unknown) => (appMetadata as { role?: unknown } | undefined)?.role;

async function authenticate(c: Context<ApiEnv>) {
  const token = bearerToken(c);
  const config = supabaseConfig(c);

  startTime(c, 'auth');
  const claims = await verifiedClaims(config.SUPABASE_URL, token, (work) => later(c, work));
  endTime(c, 'auth');

  setUser(c, claims.sub, claims.email);
  // Only the secret key writes app_metadata, which the token carries as it was when issued: a
  // role removed since holds here until the token expires, within the hour (ADR 053). As in
  // is_platform_admin(), it gives an admin's power only to a session that passed its second
  // factor (ADR 038).
  const adminClaim = roleOf(claims.app_metadata) === 'admin';
  const aal2 = claims.aal === 'aal2';
  const platformAdmin = adminClaim && aal2;
  c.set('aal2', aal2);
  c.set('adminClaim', adminClaim);
  c.set('platformAdmin', platformAdmin);
  c.set('mayImpersonate', platformAdmin);
  c.set('accessToken', token);
}

// Asks Supabase Auth, which also refuses a token whose session has ended.
export async function authenticatedUser(c: Context<ApiEnv>, token = c.get('accessToken')) {
  const config = supabaseConfig(c);
  const supabase = createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: requestFetch(c, 5_000) },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error) {
    if (
      error.status === 401 ||
      error.status === 403 ||
      error.code === 'bad_jwt' ||
      isAuthSessionMissingError(error)
    ) {
      throw new ApiError('unauthorized');
    }
    console.error(
      `Authentication check failed: ${error.name} (status ${error.status ?? 'none'}, code ${error.code ?? 'none'}${c.req.raw.signal.aborted ? ', caller gone' : ''}): ${error.message}`
    );
    throw new ApiError('service_unavailable', 'Authentication is temporarily unavailable.');
  }
  if (!data.user || data.user.is_anonymous) throw new ApiError('unauthorized');
  return data.user;
}

// For the public app: the page the request comes from was built for whom it acts as (ADR 038).
export const requireAuth = createMiddleware<ApiEnv>(async (c, next) => {
  await authenticate(c);
  await refuseChangedIdentity(c);
  await next();
});

// No page of the admin app is built for a member. Its routes act with the secret key and take no
// membership, so each request asks Supabase Auth, which refuses an ended session at once (ADR 053).
export const requireAuthForAdmin = createMiddleware<ApiEnv>(async (c, next) => {
  const token = bearerToken(c);
  startTime(c, 'auth');
  const user = await authenticatedUser(c, token);
  endTime(c, 'auth');

  setUser(c, user.id, user.email);
  const adminClaim = roleOf(user.app_metadata) === 'admin';
  const claims = tokenClaims(token);
  const aal2 = claims?.aal === 'aal2';
  const platformAdmin = adminClaim && aal2;
  c.set('aal2', aal2);
  c.set('adminClaim', adminClaim);
  c.set('platformAdmin', platformAdmin);
  // is_platform_admin() reads the token's claims, which outlive a role removed since it was
  // issued, so either one may have an impersonation in force.
  c.set('mayImpersonate', platformAdmin || isAdminToken(claims));
  c.set('accessToken', token);
  await next();
});

// Supabase Auth verified the token, so its claims can be read without checking the signature again.
function tokenClaims(token: string): TokenClaims | undefined {
  try {
    return decode(token).payload;
  } catch {
    return undefined;
  }
}

const isAdminToken = (claims: TokenClaims | undefined) =>
  roleOf(claims?.app_metadata) === 'admin' && claims?.aal === 'aal2';

// After requireAuthForAdmin, on the Admin entrypoint (ADR 038).
export const requireAdmin = createMiddleware<ApiEnv>(async (c, next) => {
  if (!c.get('adminClaim')) throw new ApiError('forbidden', 'Admins only.');
  if (!c.get('platformAdmin')) {
    throw new ApiError(
      'forbidden',
      'Sign in with a second factor first.',
      undefined,
      'aal2_required'
    );
  }
  await next();
});

// The debugging aids and the tools for test data: anyone outside production, and in production a
// platform admin only.
export const adminToolsAllowed = (c: Context<ApiEnv>) =>
  !isProduction(c.env) || c.get('platformAdmin');
