import { afterEach, expect, it, vi } from 'vitest';

import consumer from '../src/consumer.ts';
import { dispatchCopies } from '../src/dispatcher.ts';
import { source } from '../src/supabase.ts';

const versionId = 'c1c1c1c1-0000-4000-8000-000000000001';
const env = {
  COPIER_TOKEN: token(),
  SUPABASE_URL: 'https://db.example.test',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
};
const webhook = 'https://alerts.example.test/secret';
const deadLetter = 'ssm-usor-backup-dead-letter';

function token(role = 'file_backup_copier') {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 300;
  return part({ alg: 'HS256' }) + '.' + part({ role, exp }) + '.test';
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function deliverBatch(bodies, { queue = 'ssm-usor-backup', attempts = 1, ...bindings } = {}) {
  const messages = bodies.map((body) => ({ body, attempts, ack: vi.fn(), retry: vi.fn() }));
  await consumer.queue({ queue, messages }, { ...env, FILES: {}, ...bindings });
  return messages;
}

async function deliver(body, queue) {
  return (await deliverBatch([body], { queue }))[0];
}

it.each([
  ['busy', false],
  ['verified', true],
  [null, false],
])('handles claim status %s without touching the source', async (status, ack) => {
  const fetch = vi.fn(async () => Response.json(status ? [{ status }] : []));
  vi.stubGlobal('fetch', fetch);
  const [message] = await deliverBatch([{ versionId }], { DISCORD_BACKUP_WEBHOOK: webhook });
  expect(message.ack).toHaveBeenCalledTimes(Number(ack));
  expect(message.retry).toHaveBeenCalledTimes(Number(!ack));
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledWith(
    env.SUPABASE_URL + '/rest/v1/rpc/claim_file_backup',
    expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer ' + env.COPIER_TOKEN }),
      body: JSON.stringify({ p_version_id: versionId }),
      redirect: 'manual',
    })
  );
});

function claimed(id) {
  const organizationId = '11111111-0000-4000-8000-000000000001';
  return Response.json([
    {
      status: 'claimed',
      claim_token: crypto.randomUUID(),
      claim_until: '2026-12-16T08:35:00Z',
      organization_id: organizationId,
      manifest: {
        organizationId,
        versionId: id,
        sourceId: crypto.randomUUID(),
        fileRole: 'signed-sheet',
        revision: 2,
        bucket: 'documents',
        path: organizationId + '/sheet.pdf',
        sha256: 'a'.repeat(64),
        sizeBytes: 3,
        contentType: 'application/pdf',
        committedAt: '2026-12-16T08:30:00Z',
      },
    },
  ]);
}

it('retries a mismatched claim and reports an integrity failure without a webhook', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const fetch = vi.fn(async () => claimed(crypto.randomUUID()));
  vi.stubGlobal('fetch', fetch);
  const message = await deliver({ versionId });
  expect(fetch).toHaveBeenCalledOnce();
  expect(message.retry).toHaveBeenCalledOnce();
  expect(message.ack).not.toHaveBeenCalled();
  expect(log).toHaveBeenCalledWith({ event: 'backup_mismatch', versionId, status: undefined });
});

it('alerts immediately on a malformed claimed manifest without leaking its contents', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const claim = await claimed(versionId).json();
  claim[0].manifest.sha256 = 'private content';
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(claim))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetch);
  const [message] = await deliverBatch([{ versionId }], { DISCORD_BACKUP_WEBHOOK: webhook });
  expect(message.retry).toHaveBeenCalledOnce();
  expect(log).toHaveBeenCalledWith({ event: 'backup_mismatch', versionId, status: undefined });
  expect(fetch).toHaveBeenCalledTimes(2);
  const [url, init] = fetch.mock.calls[1];
  expect(url).toBe(webhook);
  expect(init.body).toContain(versionId);
  expect(init.body).not.toContain('private content');
});

it('alerts once for a bad digest and a mismatched claim, excluding ordinary retries', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const second = crypto.randomUUID();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(claimed(versionId))
    .mockResolvedValueOnce(claimed(crypto.randomUUID()))
    .mockResolvedValueOnce(new Response('private', { status: 403 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetch);
  const messages = await deliverBatch(
    [
      { versionId },
      { versionId: second },
      { versionId: crypto.randomUUID() },
      { versionId, path: 'private' },
    ],
    {
      DISCORD_BACKUP_WEBHOOK: webhook,
      FILES: { get: async (key) => (key.includes('/objects/') ? new Response('bad') : null) },
    }
  );
  for (const message of messages) {
    expect(message.retry).toHaveBeenCalledOnce();
    expect(message.ack).not.toHaveBeenCalled();
  }
  expect(log).toHaveBeenCalledWith({ event: 'backup_mismatch', versionId, status: undefined });
  expect(fetch).toHaveBeenCalledTimes(4);
  const [url, init] = fetch.mock.calls.at(-1);
  expect(url).toBe(webhook);
  expect(init).toMatchObject({ method: 'POST', redirect: 'manual' });
  expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
  expect(JSON.parse(init.body)).toEqual({
    content: `🔴 **Backup integrity failures**\nDeliveries: 2\nVersion IDs: ${versionId}, ${second}`,
    allowed_mentions: { parse: [] },
  });
});

it('counts every dead letter but includes only a bounded sample of distinct validated IDs', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const fetch = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetch);
  const ids = Array.from({ length: 60 }, () => crypto.randomUUID());
  const messages = await deliverBatch(
    [
      { versionId: 'private' },
      { versionId, path: 'private' },
      { versionId: ids[0] },
      ...ids.map((versionId) => ({ versionId })),
    ],
    { queue: deadLetter, DISCORD_BACKUP_WEBHOOK: webhook }
  );
  for (const message of messages) {
    expect(message.ack).toHaveBeenCalledOnce();
    expect(message.retry).not.toHaveBeenCalled();
  }
  expect(log).toHaveBeenCalledTimes(messages.length);
  expect(JSON.stringify(log.mock.calls)).not.toContain('private');
  expect(fetch).toHaveBeenCalledOnce();
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe(webhook);
  expect(JSON.parse(init.body)).toEqual({
    content: `🔴 **Backup retries exhausted**\nDeliveries: 63\nVersion IDs: ${ids.slice(0, 10).join(', ')}`,
    allowed_mentions: { parse: [] },
  });
});

it.each([deadLetter, 'ssm-usor-backup'])(
  'keeps %s delivery decisions and logs safe when the webhook fails',
  async (queue) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetch = vi.fn(async (url) => {
      if (url === webhook) throw new Error(`${url} private`);
      return claimed(crypto.randomUUID());
    });
    vi.stubGlobal('fetch', fetch);
    const dead = queue === deadLetter;
    const [message] = await deliverBatch([dead ? { versionId: 'private' } : { versionId }], {
      queue,
      DISCORD_BACKUP_WEBHOOK: webhook,
    });
    expect(message.ack).toHaveBeenCalledTimes(Number(dead));
    expect(message.retry).toHaveBeenCalledTimes(Number(!dead));
    expect(fetch).toHaveBeenCalledTimes(dead ? 1 : 2);
    expect(fetch.mock.calls.at(-1)[0]).toBe(webhook);
    if (dead)
      expect(JSON.parse(fetch.mock.calls[0][1].body).content).toBe(
        '🔴 **Backup retries exhausted**\nDeliveries: 1'
      );
    expect(log.mock.calls).toEqual([
      [
        dead
          ? { event: 'backup_dead_letter', versionId: undefined }
          : { event: 'backup_mismatch', versionId, status: undefined },
      ],
      ['A backup alert was not posted: Webhook request failed.'],
    ]);
  }
);

it('drops a refused alert without logging the response body or retrying the dead letter', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const fetch = vi.fn(async () => new Response('private', { status: 403 }));
  vi.stubGlobal('fetch', fetch);
  const [message] = await deliverBatch([{ versionId }], {
    queue: deadLetter,
    DISCORD_BACKUP_WEBHOOK: webhook,
  });
  expect(message.ack).toHaveBeenCalledOnce();
  expect(message.retry).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledOnce();
  expect(log.mock.calls).toEqual([
    [{ event: 'backup_dead_letter', versionId }],
    ['A backup alert was not posted: Discord answered 403.'],
  ]);
});

it('cancels a denied response and only logs the status and opaque ID', async () => {
  const cancel = vi.fn();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async () => new Response(new ReadableStream({ cancel }), { status: 403 }));
  const message = await deliver({ versionId });
  expect(cancel).toHaveBeenCalledOnce();
  expect(log).toHaveBeenCalledWith({ event: 'backup_failed', versionId, status: 403 });
  expect(message.retry).toHaveBeenCalledOnce();
});

it('never opens the ledger for malformed or dead-letter messages', async () => {
  const fetch = vi.fn();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', fetch);
  expect((await deliver({ versionId, path: 'private' })).retry).toHaveBeenCalledOnce();
  expect((await deliver({ versionId }, deadLetter)).ack).toHaveBeenCalledOnce();
  expect(fetch).not.toHaveBeenCalled();
  expect(log).toHaveBeenLastCalledWith({ event: 'backup_dead_letter', versionId });
  expect(JSON.stringify(log.mock.calls)).not.toContain('private');
});

it('sends only version IDs from a bounded dispatcher query', async () => {
  const fetch = vi.fn(async () => Response.json([{ version_id: versionId, path: 'private' }]));
  vi.stubGlobal('fetch', fetch);
  const sendBatch = vi.fn();
  const COPIER_TOKEN = token();
  const bindings = { ...env, COPIER_TOKEN, FILE_BACKUPS: { sendBatch } };
  await expect(
    dispatchCopies({ ...bindings, COPIER_TOKEN: token('service_role') })
  ).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
  await dispatchCopies(bindings);
  expect(fetch).toHaveBeenCalledWith(
    env.SUPABASE_URL + '/rest/v1/rpc/dispatch_file_backups',
    expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer ' + COPIER_TOKEN }),
      body: JSON.stringify({ p_limit: 100 }),
      signal: expect.any(AbortSignal),
    })
  );
  expect(sendBatch).toHaveBeenCalledWith([{ body: { versionId }, contentType: 'json' }]);
});

it.each(['documents', 'billing-invoices', 'client-files', 'work-accident-statements'])(
  'uses the claimed %s bucket when opening a source',
  async (bucket) => {
    const fetch = vi.fn(async () => new Response('bytes'));
    vi.stubGlobal('fetch', fetch);
    const path = versionId + '/a/file.pdf';
    const body = await source(env).openSource({ bucket, path });
    expect(await new Response(body).text()).toBe('bytes');
    expect(fetch).toHaveBeenCalledWith(
      env.SUPABASE_URL + '/storage/v1/object/authenticated/' + bucket + '/' + path,
      expect.objectContaining({
        redirect: 'manual',
        headers: expect.objectContaining({ Authorization: 'Bearer ' + env.COPIER_TOKEN }),
      })
    );
  }
);

it('logs and retries a repeated mismatch without paging again for this delivery', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const fetch = vi.fn(async () => claimed(crypto.randomUUID()));
  vi.stubGlobal('fetch', fetch);
  const [message] = await deliverBatch([{ versionId }], {
    attempts: 2,
    DISCORD_BACKUP_WEBHOOK: webhook,
  });
  expect(message.retry).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledOnce();
  expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: 'backup_mismatch' }));
});

it('finishes dispatch even if retirement claims fail', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url) =>
    url.endsWith('/dispatch_file_backups')
      ? Response.json([{ version_id: versionId }])
      : new Response(null, { status: 503 })
  );
  const sendBatch = vi.fn();
  await expect(
    consumer.scheduled({}, { ...env, COPIER_TOKEN: token(), FILE_BACKUPS: { sendBatch } })
  ).rejects.toThrow('Scheduled backup delivery incomplete');
  expect(sendBatch).toHaveBeenCalledWith([{ body: { versionId }, contentType: 'json' }]);
});

it('refuses a wrong-role delivery credential without blocking dead letters', async () => {
  const fetch = vi.fn(async () => Response.json([{ status: 'verified' }]));
  vi.stubGlobal('fetch', fetch);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const wrong = { COPIER_TOKEN: token('service_role') };
  const [delivery] = await deliverBatch([{ versionId }], wrong);
  const [exhausted] = await deliverBatch([{ versionId }], { ...wrong, queue: deadLetter });
  expect(delivery.retry).toHaveBeenCalledOnce();
  expect(exhausted.ack).toHaveBeenCalledOnce();
  expect(fetch).not.toHaveBeenCalled();
});
