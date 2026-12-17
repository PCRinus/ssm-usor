import { afterEach, expect, it, vi } from 'vitest';

import consumer from '../src/consumer.ts';
import { deliverRetirements } from '../src/retirements.ts';
import { encodeMetadata, retirementKey } from '../src/storage.ts';

function claim() {
  return {
    claim_token: crypto.randomUUID(),
    retirement: {
      organizationId: crypto.randomUUID(),
      versionId: crypto.randomUUID(),
      reason: 'deleted',
      retiredAt: '2026-12-17T09:00:00.123456+00:00',
    },
  };
}

function fixture(rows) {
  const part = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
  const jwt = (role) =>
    part({ alg: 'HS256' }) +
    '.' +
    part({ role, exp: Math.floor(Date.now() / 1000) + 600 }) +
    '.test';
  const env = {
    SUPABASE_URL: 'https://db.example.test',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    COPIER_TOKEN: jwt('file_backup_copier'),
  };
  vi.stubGlobal(
    'FixedLengthStream',
    class extends TransformStream {
      constructor() {
        super();
      }
    }
  );
  const objects = new Map();
  const FILES = {
    async put(key, body, options) {
      expect(options.onlyIf.get('If-None-Match')).toBe('*');
      if (objects.has(key)) return null;
      objects.set(key, await new Response(body).text());
      return {};
    },
    async get(key) {
      return { body: new Response(objects.get(key)).body };
    },
  };
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const complete = vi.fn(() => Response.json(true));
  const fetch = vi.fn(async (url, init) => {
    expect(init.headers.Authorization).toBe('Bearer ' + env.COPIER_TOKEN);
    expect(init.redirect).toBe('manual');
    const rpc = env.SUPABASE_URL + '/rest/v1/rpc/';
    if (url === rpc + 'claim_file_backup_retirements') return Response.json(rows);
    expect(url).toBe(rpc + 'complete_file_backup_retirement');
    return complete(JSON.parse(init.body));
  });
  vi.stubGlobal('fetch', fetch);
  return {
    env,
    run: (overrides = {}) => deliverRetirements({ ...env, FILES, ...overrides }),
    objects,
    FILES,
    complete,
    fetch,
    log,
    jwt,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('replays a marker before copy after losing both a write response and a completion response', async () => {
  const row = claim();
  const { run, objects, FILES, complete, log } = fixture([row]);
  const key = retirementKey(row.retirement);
  const put = FILES.put;
  vi.spyOn(FILES, 'put').mockImplementationOnce(async (...args) => {
    await put(...args);
    throw new Error('private storage detail');
  });
  await expect(run()).rejects.toThrow('Retirement delivery incomplete');
  expect(complete).not.toHaveBeenCalled();
  expect([...objects]).toEqual([[key, encodeMetadata(row.retirement)]]);
  row.claim_token = crypto.randomUUID();
  complete.mockRejectedValueOnce(new Error('secret credential'));
  await expect(run()).rejects.toThrow('Retirement delivery incomplete');
  row.claim_token = crypto.randomUUID();
  await run();
  expect(complete).toHaveBeenLastCalledWith({
    p_claim_token: row.claim_token,
    p_version_id: row.retirement.versionId,
  });
  expect([...objects]).toEqual([[key, encodeMetadata(row.retirement)]]);
  expect(log.mock.calls).toEqual(
    Array(2).fill([{ event: 'retirement_failed', versionId: row.retirement.versionId }])
  );
});

it('leaves conflicting, missing and invalid events pending while completing their healthy neighbor', async () => {
  const conflict = claim(),
    missing = claim(),
    valid = claim(),
    invalid = claim();
  invalid.retirement.path = 'private-source';
  const { run, objects, FILES, complete, log } = fixture([conflict, missing, invalid, valid]);
  const key = retirementKey(conflict.retirement);
  const existing = encodeMetadata({
    ...conflict.retirement,
    retiredAt: '2026-12-17T09:00:00.123457+00:00',
  });
  objects.set(key, existing);
  const get = FILES.get;
  FILES.get = async (path) => (path === retirementKey(missing.retirement) ? null : get(path));
  await expect(run()).rejects.toThrow('Retirement delivery incomplete');
  expect(objects.get(key)).toBe(existing);
  expect(objects.size).toBe(3);
  expect(complete).toHaveBeenCalledExactlyOnceWith({
    p_claim_token: valid.claim_token,
    p_version_id: valid.retirement.versionId,
  });
  expect(log).toHaveBeenCalledWith({
    event: 'retirement_mismatch',
    versionId: conflict.retirement.versionId,
  });
  expect(JSON.stringify(log.mock.calls)).not.toContain('private-source');
});

it('reports a lost lease even after successful read-back', async () => {
  const { run, complete } = fixture([claim()]);
  complete.mockReturnValueOnce(Response.json(false));
  await expect(run()).rejects.toThrow('Retirement delivery incomplete');
  expect(complete).toHaveBeenCalledOnce();
});

it('rejects misconfigured credentials and oversized or interrupted claims without exposing details', async () => {
  const { run, fetch, jwt, objects } = fixture(Array.from({ length: 101 }, claim));
  await expect(run({ COPIER_TOKEN: jwt('service_role') })).rejects.toThrow(
    'Retirement claim failed'
  );
  await expect(run({ SUPABASE_PUBLISHABLE_KEY: 'sb_secret_test' })).rejects.toThrow(
    'Retirement claim failed'
  );
  expect(fetch).not.toHaveBeenCalled();
  await expect(run()).rejects.toThrow('Retirement claim failed');
  fetch.mockRejectedValueOnce(new Error('secret request detail'));
  await expect(run()).rejects.toThrow('Retirement claim failed');
  expect(objects.size).toBe(0);
});

it('delivers every marker from a single claim', async () => {
  const { run, fetch, complete, objects } = fixture(Array.from({ length: 100 }, claim));
  await run();
  expect(fetch).toHaveBeenCalledTimes(101);
  expect(complete).toHaveBeenCalledTimes(100);
  expect(objects.size).toBe(100);
});

it('reports a claim HTTP status without logging credentials or the response body', async () => {
  const { run, fetch, log } = fixture([]);
  fetch.mockResolvedValueOnce(new Response('private response', { status: 401 }));
  await expect(run()).rejects.toThrow('Retirement claim failed');
  expect(log.mock.calls).toEqual([[{ event: 'retirement_claim_failed', status: 401 }]]);
});

it('finishes markers and logs only status when dispatch is refused', async () => {
  const { env, FILES, complete, fetch, log } = fixture([claim()]);
  fetch.mockResolvedValueOnce(new Response('private ledger details', { status: 401 }));
  await expect(consumer.scheduled({}, { ...env, FILES })).rejects.toThrow(
    'Scheduled backup delivery incomplete'
  );
  expect(complete).toHaveBeenCalledOnce();
  expect(log.mock.calls).toEqual([[{ event: 'dispatch_failed', status: 401 }]]);
});

it('bounds marker RPCs and leaves the rest of an expiring batch for retry', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  const { fetch, run, complete, objects } = fixture([claim(), claim()]);
  const start = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
  complete.mockImplementationOnce(() => {
    clock.mockReturnValue(start + 270_000);
    return Response.json(true);
  });
  await expect(run()).rejects.toThrow('Backup batch deadline reached');
  expect(objects.size).toBe(1);
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [, init] of fetch.mock.calls) expect(init.signal).toBeInstanceOf(AbortSignal);
  expect(timeout.mock.calls).toEqual([[15_000], [15_000]]);
});

it('leaves a marker pending when its read-back uses up the lease window', async () => {
  const { run, complete, FILES, log } = fixture([claim()]);
  const start = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
  const read = FILES.get;
  FILES.get = async (key) => {
    clock.mockReturnValue(start + 270_000);
    return read(key);
  };
  await expect(run()).rejects.toThrow('Backup batch deadline reached');
  expect(complete).not.toHaveBeenCalled();
  expect(log.mock.calls).toEqual([[{ event: 'retirement_deadline' }]]);
});
