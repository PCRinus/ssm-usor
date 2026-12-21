import { afterEach, expect, it, vi } from 'vitest';

import { testEnv } from '../../test/upstream';
import {
  createResumableUpload,
  getResumableUploadOffset,
  patchResumableUploadChunk,
} from './resumable-upload';

const env = testEnv({ SUPABASE_SECRET_KEY: 'sb_secret_test_key' });
const uploadUrl = `${env.SUPABASE_URL}/storage/v1/upload/resumable/tus-1`;

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['create', () => createResumableUpload({ env, objectName: 'a.zip', totalLength: 1 })],
  ['offset', () => getResumableUploadOffset(env, uploadUrl)],
  ['chunk', () => patchResumableUploadChunk(env, uploadUrl, 0, new Uint8Array(1))],
])('fails on a redirect instead of following it: %s', async (_name, request) => {
  const fetchMock = vi.fn<typeof fetch>(
    async () =>
      new Response(null, { status: 307, headers: { Location: 'https://elsewhere.example/' } })
  );
  vi.stubGlobal('fetch', fetchMock);

  await expect(request()).rejects.toThrow('failed with status 307');
  // Node accepts `redirect: 'error'`; the Workers runtime throws on it before sending.
  expect(fetchMock.mock.calls.map(([, init]) => init?.redirect)).toEqual(['manual']);
});
