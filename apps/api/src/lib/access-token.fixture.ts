import { generateKeyPairSync, sign } from 'node:crypto';

export const testSupabaseUrl = 'https://example.supabase.co';
export const testUserId = '0f7c8d96-479c-47b3-b49e-01f4555a0221';
export const testSessionId = '9d0f3c62-2b1a-4c5e-8f7a-6b5c4d3e2f10';
export const testSigningKeyId = 'test-signing-key';

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function signingKeyPair(kid: string) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return { kid, privateKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256' } };
}

const testKey = signingKeyPair(testSigningKeyId);

export const testJwks = { keys: [testKey.jwk] };
export const testOpenIdConfiguration = { issuer: `${testSupabaseUrl}/auth/v1` };

export type TestClaims = Record<string, unknown>;

export function accessTokenClaims(overrides: TestClaims = {}): TestClaims {
  return {
    iss: `${testSupabaseUrl}/auth/v1`,
    aud: 'authenticated',
    sub: testUserId,
    email: 'ana@example.ro',
    role: 'authenticated',
    aal: 'aal1',
    session_id: testSessionId,
    is_anonymous: false,
    app_metadata: { provider: 'email' },
    iat: 1_767_225_600,
    exp: 4_102_444_800,
    ...overrides,
  };
}

// A JWS signature is the raw r||s, not Node's default DER.
export function signAccessToken(
  claims: TestClaims = accessTokenClaims(),
  key: Pick<ReturnType<typeof signingKeyPair>, 'kid' | 'privateKey'> = testKey,
  header: TestClaims = {}
) {
  const signed = `${encode({ alg: 'ES256', typ: 'JWT', kid: key.kid, ...header })}.${encode(claims)}`;
  const signature = sign('sha256', Buffer.from(signed), {
    key: key.privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${signed}.${signature.toString('base64url')}`;
}

export const accessTokenAt = (aal: 'aal1' | 'aal2', sub = testUserId, overrides: TestClaims = {}) =>
  signAccessToken(accessTokenClaims({ sub, aal, ...overrides }));

export const adminAccessToken = (sub: string, aal: 'aal1' | 'aal2' = 'aal2') =>
  accessTokenAt(aal, sub, { app_metadata: { provider: 'email', role: 'admin' } });
