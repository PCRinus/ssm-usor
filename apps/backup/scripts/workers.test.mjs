import { afterEach, expect, it, vi } from 'vitest';

import consumer from '../src/consumer.ts';
import dispatcher from '../src/dispatcher.ts';
import { source } from '../src/supabase.ts';

const versionId = 'c1c1c1c1-0000-4000-8000-000000000001';
const env = { SUPABASE_URL: 'https://db.example.test', SUPABASE_PUBLISHABLE_KEY: 'test' };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function deliver(body, queue = 'ssm-usor-backup') {
  const message = { body, ack: vi.fn(), retry: vi.fn() };
  await consumer.queue(
    { queue, messages: [message] },
    { ...env, COPIER_TOKEN: 'copier', FILES: {} }
  );
  return message;
}

it.each([
  ['busy', false],
  ['verified', true],
  [null, false],
])('handles claim status %s without touching the source', async (status, ack) => {
  const fetch = vi.fn(async () => Response.json(status ? [{ status }] : []));
  vi.stubGlobal('fetch', fetch);
  const message = await deliver({ versionId });
  expect(message.ack).toHaveBeenCalledTimes(Number(ack));
  expect(message.retry).toHaveBeenCalledTimes(Number(!ack));
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledWith(
    env.SUPABASE_URL + '/rest/v1/rpc/claim_file_backup',
    expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer copier' }),
      body: JSON.stringify({ p_version_id: versionId }),
      redirect: 'manual',
    })
  );
});

it('retries a mismatched claim and reports an integrity failure', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const organizationId = '11111111-0000-4000-8000-000000000001';
  vi.stubGlobal('fetch', async () =>
    Response.json([
      {
        status: 'claimed',
        claim_token: crypto.randomUUID(),
        claim_until: '2026-12-16T08:35:00Z',
        organization_id: organizationId,
        manifest: {
          organizationId,
          versionId: '22222222-0000-4000-8000-000000000002',
          sourceId: crypto.randomUUID(),
          fileRole: 'signed-sheet',
          revision: 2,
          bucket: 'documents',
          path: organizationId + '/sheet.pdf',
          sha256: 'a'.repeat(64),
          sizeBytes: 120,
          contentType: 'application/pdf',
          committedAt: '2026-12-16T08:30:00Z',
        },
      },
    ])
  );
  const message = await deliver({ versionId });
  expect(message.retry).toHaveBeenCalledOnce();
  expect(message.ack).not.toHaveBeenCalled();
  expect(log).toHaveBeenCalledWith({ event: 'backup_mismatch', versionId, status: undefined });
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
  expect((await deliver({ versionId }, 'ssm-usor-backup-dead-letter')).ack).toHaveBeenCalledOnce();
  expect(fetch).not.toHaveBeenCalled();
  expect(log).toHaveBeenLastCalledWith({ event: 'backup_dead_letter', versionId });
  expect(JSON.stringify(log.mock.calls)).not.toContain('private');
});

it('sends only version IDs from a bounded dispatcher query', async () => {
  const fetch = vi.fn(async () => Response.json([{ version_id: versionId, path: 'private' }]));
  vi.stubGlobal('fetch', fetch);
  const sendBatch = vi.fn();
  await dispatcher.scheduled(
    {},
    { ...env, DISPATCHER_TOKEN: 'dispatcher', FILE_BACKUPS: { sendBatch } }
  );
  expect(fetch).toHaveBeenCalledWith(
    env.SUPABASE_URL + '/rest/v1/rpc/dispatch_file_backups',
    expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer dispatcher' }),
      body: JSON.stringify({ p_limit: 100 }),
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
    const body = await source({ ...env, COPIER_TOKEN: 'copier' }).openSource({ bucket, path });
    expect(await new Response(body).text()).toBe('bytes');
    expect(fetch).toHaveBeenCalledWith(
      env.SUPABASE_URL + '/storage/v1/object/authenticated/' + bucket + '/' + path,
      expect.objectContaining({
        redirect: 'manual',
        headers: expect.objectContaining({ Authorization: 'Bearer copier' }),
      })
    );
  }
);
