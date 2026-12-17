import { afterEach, expect, it, vi } from 'vitest';

import worker from '../src/cleanup.ts';

function token(role = 'file_removal_worker', exp = Date.now() / 1000 + 300) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return part({ alg: 'HS256' }) + '.' + part({ role, exp: Math.floor(exp) }) + '.test';
}

const env = {
  SUPABASE_URL: 'https://db.example.test',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  REMOVAL_TOKEN: token(),
};

function claim() {
  const organization_id = crypto.randomUUID();
  return {
    organization_id,
    bucket: 'client-files',
    path: organization_id + '/' + crypto.randomUUID() + '/' + crypto.randomUUID() + '.pdf',
    object_id: crypto.randomUUID(),
    object_version: crypto.randomUUID(),
    claim_token: crypto.randomUUID(),
  };
}

function fixture(rows) {
  const request = vi.fn().mockResolvedValueOnce(Response.json(rows));
  vi.stubGlobal('fetch', request);
  return { request, run: (overrides = {}) => worker.scheduled({}, { ...env, ...overrides }) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it('deletes only an exact version using the lease in a header', async () => {
  const row = claim();
  const { run, request } = fixture([row]);
  request.mockResolvedValueOnce(new Response('{}'));
  await run();
  const headers = {
    apikey: env.SUPABASE_PUBLISHABLE_KEY,
    Authorization: 'Bearer ' + env.REMOVAL_TOKEN,
  };
  expect(request.mock.calls).toEqual([
    [
      env.SUPABASE_URL + '/rest/v1/rpc/claim_deferred_file_removals',
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: '{}',
        redirect: 'manual',
      },
    ],
    [
      env.SUPABASE_URL +
        '/storage/v1/object/client-files/' +
        row.path +
        '?versionId=' +
        row.object_version,
      {
        method: 'DELETE',
        headers: {
          ...headers,
          'x-removal-claim': row.claim_token,
          'x-removal-object': row.object_id,
        },
        redirect: 'manual',
      },
    ],
  ]);
});

it('makes no request with a service credential, foreign role or expired JWT', async () => {
  const { request, run } = fixture([]);
  for (const overrides of [
    { SUPABASE_PUBLISHABLE_KEY: 'sb_secret_no' },
    { REMOVAL_TOKEN: token('service_role') },
    { REMOVAL_TOKEN: token('file_backup_reconciler') },
    { REMOVAL_TOKEN: token('file_removal_worker', 1) },
  ])
    await expect(run(overrides)).rejects.toThrow('Removal claim failed');
  expect(request).not.toHaveBeenCalled();
  await run();
  expect(request).toHaveBeenCalledOnce();
});

it('rejects uncertain claims without exposing the response or touching Storage', async () => {
  const row = claim();
  const { run, request } = fixture([
    { ...row, bucket: 'billing-invoices' },
    { ...row, path: row.organization_id + '/../private' },
    { ...row, organization_id: crypto.randomUUID() },
    { ...row, object_version: 'secret' },
    { ...row, object_id: null },
    { ...row, claim_token: null },
    { ...row, bucket: 'work-accident-statements', path: row.path + '/id-photo' },
    { ...row, extra: 'private' },
  ]);
  await expect(run()).rejects.toThrow(/^Deferred file removal incomplete$/);
  expect(request).toHaveBeenCalledOnce();
});

it('leaves uncertain outcomes to the database and finishes the other leases', async () => {
  const { request, run } = fixture([claim(), claim(), claim(), claim()]);
  request
    .mockRejectedValueOnce(new Error('private path'))
    .mockResolvedValueOnce(new Response('secret', { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 307 }))
    .mockResolvedValueOnce(new Response('{}'));
  await expect(run()).rejects.toThrow(/^Deferred file removal incomplete$/);
  expect(request).toHaveBeenCalledTimes(5);
  request.mockRejectedValueOnce(new Error('private response'));
  await expect(run()).rejects.toThrow(/^Removal claim failed$/);
});
