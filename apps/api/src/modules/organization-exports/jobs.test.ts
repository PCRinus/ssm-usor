import type { MailService, OrganizationExportNoticeEmail } from '@ssm-usor/contracts';
import { describe, expect, it, vi } from 'vitest';

import { adminClient } from '../../lib/admin-db';
import type { AlertMessage, AlertSender } from '../../lib/alerts';
import type { ApiEnv, OrganizationExportMessage, OrganizationExportQueue } from '../../lib/env';
import { adminFileStore } from '../../lib/files';
import {
  callsTo,
  routeUpstream,
  stubFetch,
  testEnv,
  testOrganizationId,
  testSecretKey,
  testUser,
  type UpstreamRoutes,
} from '../../test/upstream';
import { cleanUpOrganizationExports, runOrganizationExportWatchdog } from './jobs';
import { sendExportReadyEmail } from './notifications';
import type { OrganizationExportQueueDeps } from './queue';

stubFetch();

const exportId = '11111111-1111-4111-8111-111111111111';
const export2Id = '11111111-1111-4111-8111-111111111112';
const readOnlyExpiredId = '11111111-1111-4111-8111-111111111114';
const failedExportId = '11111111-1111-4111-8111-111111111113';
const replacedExpiredId = '11111111-1111-4111-8111-111111111115';
const readyToSweepId = '11111111-1111-4111-8111-111111111116';
const expiredToSweepId = '11111111-1111-4111-8111-111111111117';
const readOnlyOrgId = '44444444-0000-4000-8000-000000000004';
const part1Id = '22222222-2222-4222-8222-222222222221';
const part2Id = '22222222-2222-4222-8222-222222222222';

function makeDeps(routes: UpstreamRoutes) {
  routeUpstream(routes);
  const env: ApiEnv['Bindings'] = testEnv({
    SUPABASE_SECRET_KEY: testSecretKey,
    APP_ORIGIN: 'https://app.ssmusor.ro',
  });
  const sentQueue: OrganizationExportMessage[] = [];
  const sentAlerts: AlertMessage[] = [];
  const sentEmails: OrganizationExportNoticeEmail[] = [];
  const queue: OrganizationExportQueue = {
    send: async (body) => {
      sentQueue.push(body);
    },
    sendBatch: async (messages) => {
      for (const entry of messages) sentQueue.push(entry.body);
    },
  };
  const alerts: AlertSender = {
    enabled: true,
    send: async (message) => {
      sentAlerts.push(message);
      return true;
    },
  };
  const mail = {
    sendOrganizationExportNotice: async (input: OrganizationExportNoticeEmail) => {
      sentEmails.push(input);
      return { id: 'mail-1' };
    },
  } as unknown as MailService;
  const deps: OrganizationExportQueueDeps = {
    env: { ...env, MAIL: mail },
    db: adminClient(env),
    files: adminFileStore(env),
    queue,
    alerts,
    mail,
  };
  return { env: deps.env, deps, sentQueue, sentAlerts, sentEmails };
}

describe('nightly organization export clean-up', () => {
  it('expires ready archives past retention and read-only deletion by deleting the whole archives/<id>/ prefix, and sweeps terminal rows older than 1 day while keeping a ready row’s storage_path', async () => {
    const now = new Date('2026-12-20T02:41:00.000Z');
    const removed: string[][] = [];
    const readyArchivePath = `archives/${readyToSweepId}/final.zip`;

    const { deps } = makeDeps({
      'GET /rest/v1/organization_exports': (call) => {
        const state = call.url.searchParams.get('state');
        if (state === 'eq.ready' && call.url.searchParams.get('expires_at')?.startsWith('lte.')) {
          expect(call.url.searchParams.get('order')).toBe('expires_at.asc,id.asc');
          return [{ id: exportId }, { id: export2Id }];
        }
        if (state === 'eq.ready' && call.url.searchParams.get('organization_id')) {
          expect(call.url.searchParams.get('order')).toBe('expires_at.asc,id.asc');
          return [{ id: readOnlyExpiredId }];
        }
        if (state === 'eq.expired') return [];
        if (state === 'in.(ready,expired)') {
          expect(call.url.searchParams.get('swept_at')).toBe('is.null');
          expect(call.url.searchParams.get('ready_at')).toBe('lte.2026-12-19T02:41:00.000Z');
          return [
            { id: readyToSweepId, state: 'ready', storage_path: readyArchivePath },
            {
              id: expiredToSweepId,
              state: 'expired',
              storage_path: `archives/${expiredToSweepId}/old.zip`,
            },
          ];
        }
        if (state === 'eq.failed') {
          expect(call.url.searchParams.get('swept_at')).toBe('is.null');
          expect(call.url.searchParams.get('failed_at')).toBe('lte.2026-12-19T02:41:00.000Z');
          return [{ id: failedExportId, state: 'failed', storage_path: null }];
        }
        return [];
      },
      'GET /rest/v1/subscriptions': (call) => {
        expect(call.url.searchParams.get('access_until')).toBe('lte.2026-11-20T02:41:00.000Z');
        return [{ organization_id: readOnlyOrgId }];
      },
      'POST /storage/v1/object/list/organization-exports': (call) => {
        const prefix = (call.body as { prefix?: string }).prefix ?? '';
        if (prefix === `archives/${exportId}`) {
          return [
            { name: 'archive.zip', id: 'obj-a1', metadata: { size: 100 } },
            { name: 'orphaned-attempt.zip', id: 'obj-a2', metadata: { size: 100 } },
          ];
        }
        if (prefix === `archives/${export2Id}`) {
          return [{ name: 'archive.zip', id: 'obj-a3', metadata: { size: 100 } }];
        }
        if (prefix === `archives/${readOnlyExpiredId}`) {
          return [{ name: 'archive.zip', id: 'obj-a4', metadata: { size: 100 } }];
        }
        if (prefix === `parts/${readyToSweepId}`) {
          return [{ name: 'late-chunk-0', id: 'obj-r1', metadata: { size: 50 } }];
        }
        if (prefix === `archives/${readyToSweepId}`) {
          return [
            { name: 'final.zip', id: 'obj-r2', metadata: { size: 500 } },
            { name: 'lost-finalize.zip', id: 'obj-r3', metadata: { size: 500 } },
          ];
        }
        if (prefix === `parts/${expiredToSweepId}`) {
          return [{ name: 'expired-chunk-0', id: 'obj-e1', metadata: { size: 50 } }];
        }
        if (prefix === `archives/${expiredToSweepId}`) {
          return [{ name: 'old.zip', id: 'obj-e2', metadata: { size: 500 } }];
        }
        if (prefix === `parts/${failedExportId}`) {
          return [{ name: 'chunk-0', id: 'obj-1', metadata: { size: 100 } }];
        }
        if (prefix === `archives/${failedExportId}`) {
          return [{ name: 'unfinished.zip', id: 'obj-2', metadata: { size: 200 } }];
        }
        return [];
      },
      'DELETE /storage/v1/object/organization-exports': (call) => {
        removed.push((call.body as { prefixes: string[] }).prefixes);
        return [];
      },
      'PATCH /rest/v1/organization_exports': () => [],
    });

    const result = await cleanUpOrganizationExports(deps, now);

    expect(result).toEqual({ expired: 3, filesRemoved: 0, swept: 3, errors: 0 });
    expect(removed).toEqual([
      [`archives/${exportId}/archive.zip`, `archives/${exportId}/orphaned-attempt.zip`],
      [`archives/${export2Id}/archive.zip`],
      [`archives/${readOnlyExpiredId}/archive.zip`],
      [`parts/${readyToSweepId}/late-chunk-0`],
      [`archives/${readyToSweepId}/lost-finalize.zip`],
      [`parts/${expiredToSweepId}/expired-chunk-0`],
      [`archives/${expiredToSweepId}/old.zip`],
      [`parts/${failedExportId}/chunk-0`],
      [`archives/${failedExportId}/unfinished.zip`],
    ]);
    expect(removed.flat()).not.toContain(readyArchivePath);

    const patches = callsTo('/rest/v1/organization_exports', 'PATCH');
    expect(patches).toHaveLength(6);
    expect(patches[0]?.body).toEqual({ state: 'expired', file_deleted_at: now.toISOString() });
    expect(patches[1]?.body).toEqual({ state: 'expired', file_deleted_at: now.toISOString() });
    expect(patches[2]?.body).toEqual({ state: 'expired', file_deleted_at: now.toISOString() });
    expect(patches[3]?.body).toEqual({ swept_at: now.toISOString() });
    expect(patches[4]?.body).toEqual({ swept_at: now.toISOString() });
    expect(patches[5]?.body).toEqual({ swept_at: now.toISOString() });
  });

  it('removes the whole archives/<id>/ prefix of a replaced expired archive and stamps file_deleted_at', async () => {
    const now = new Date('2026-12-20T02:41:00.000Z');
    const removed: string[][] = [];

    const { deps } = makeDeps({
      'GET /rest/v1/organization_exports': (call) => {
        if (call.url.searchParams.get('state') === 'eq.expired') {
          expect(call.url.searchParams.get('file_deleted_at')).toBe('is.null');
          return [{ id: replacedExpiredId }];
        }
        return [];
      },
      'GET /rest/v1/subscriptions': () => [],
      'POST /storage/v1/object/list/organization-exports': (call) => {
        if ((call.body as { prefix?: string }).prefix === `archives/${replacedExpiredId}`) {
          return [
            { name: 'archive.zip', id: 'obj-1', metadata: { size: 100 } },
            { name: 'retry.zip', id: 'obj-2', metadata: { size: 100 } },
          ];
        }
        return [];
      },
      'DELETE /storage/v1/object/organization-exports': (call) => {
        removed.push((call.body as { prefixes: string[] }).prefixes);
        return [];
      },
      'PATCH /rest/v1/organization_exports': () => [],
    });

    const result = await cleanUpOrganizationExports(deps, now);

    expect(result).toEqual({ expired: 0, filesRemoved: 1, swept: 0, errors: 0 });
    expect(removed).toEqual([
      [`archives/${replacedExpiredId}/archive.zip`, `archives/${replacedExpiredId}/retry.zip`],
    ]);
    const patches = callsTo('/rest/v1/organization_exports', 'PATCH');
    expect(patches).toHaveLength(1);
    expect(patches[0]?.url.searchParams.get('id')).toBe(`eq.${replacedExpiredId}`);
    expect(patches[0]?.body).toEqual({ file_deleted_at: now.toISOString() });
  });
});

describe('hourly organization export watchdog', () => {
  it('re-sends pending slice messages after 2 hours without progress and stamps watchdog_resent_at', async () => {
    const now = new Date('2026-12-20T14:17:00.000Z');
    const { deps, sentQueue, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          last_progressed_at: '2026-12-20T12:10:00.123456+00:00',
          join_started_at: null,
          watchdog_resent_at: null,
        },
      ],
      'GET /rest/v1/organization_export_parts': () => [{ id: part1Id }, { id: part2Id }],
      'PATCH /rest/v1/organization_exports': () => [{ id: exportId }],
    });

    const result = await runOrganizationExportWatchdog(deps, now);

    expect(result).toEqual({ resent: 1, failed: 0, errors: 0 });
    expect(sentQueue).toEqual([
      { type: 'slice', exportId, partId: part1Id },
      { type: 'slice', exportId, partId: part2Id },
    ]);
    expect(sentAlerts).toEqual([]);
    expect(sentEmails).toEqual([]);
  });

  it('records the re-send before sending, so a queue that refuses it still ends in a failure', async () => {
    const errored = vi.spyOn(console, 'error').mockImplementation(() => {});
    const rawProgress = '2026-12-20T12:10:00.123456+00:00';
    const { deps } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          last_progressed_at: rawProgress,
          join_started_at: '2026-12-20T12:10:00+00:00',
          watchdog_resent_at: null,
        },
      ],
      'PATCH /rest/v1/organization_exports': () => [{ id: exportId }],
    });
    deps.queue = {
      send: () => Promise.reject(new Error('queue is down')),
      sendBatch: () => Promise.reject(new Error('queue is down')),
    } as unknown as typeof deps.queue;
    const now = new Date('2026-12-20T14:17:00.000Z');

    const result = await runOrganizationExportWatchdog(deps, now);

    expect(result).toEqual({ resent: 0, failed: 0, errors: 1 });
    const patches = callsTo('/rest/v1/organization_exports', 'PATCH');
    expect(patches).toHaveLength(1);
    expect(patches[0]?.body).toEqual({ watchdog_resent_at: now.toISOString() });
    expect(patches[0]?.url.searchParams.get('last_progressed_at')).toBe(`eq.${rawProgress}`);
    errored.mockRestore();
  });

  it('ignores a preparing export whose last_progressed_at is less than 2 hours old', async () => {
    const now = new Date('2026-12-20T13:59:00.000Z');
    const { deps, sentQueue, sentAlerts } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          last_progressed_at: '2026-12-20T12:00:00+00:00',
          join_started_at: null,
          watchdog_resent_at: null,
        },
      ],
    });

    const result = await runOrganizationExportWatchdog(deps, now);

    expect(result).toEqual({ resent: 0, failed: 0, errors: 0 });
    expect(sentQueue).toEqual([]);
    expect(sentAlerts).toEqual([]);
  });

  it('fails the stalled export on the next check via fail_organization_export with the raw last_progressed_at string', async () => {
    const now = new Date('2026-12-20T15:17:00.000Z');
    const rawProgress = '2026-12-20T12:10:00.123456+00:00';
    let rpcArgs: unknown;
    const { deps, sentQueue, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_exports': (call) => {
        if (call.url.searchParams.get('state') === 'eq.preparing') {
          return [
            {
              id: exportId,
              last_progressed_at: rawProgress,
              join_started_at: null,
              watchdog_resent_at: '2026-12-20T14:17:00Z',
            },
          ];
        }
        return [{ id: exportId, organization_id: testOrganizationId, requested_by: testUser.id }];
      },
      'POST /rest/v1/rpc/fail_organization_export': (call) => {
        rpcArgs = call.body;
        return true;
      },
      'POST /storage/v1/object/list/organization-exports': () => [],
      'GET /rest/v1/organization_members': () => [{ user_id: testUser.id }],
      'GET /rest/v1/organizations': () => [{ name: 'Prevenire Plus SRL' }],
      [`GET /auth/v1/admin/users/${testUser.id}`]: () => ({
        user: { id: testUser.id, email: 'owner@exemplu.ro' },
      }),
    });

    const result = await runOrganizationExportWatchdog(deps, now);

    expect(result).toEqual({ resent: 0, failed: 1, errors: 0 });
    expect(rpcArgs).toEqual({
      p_export_id: exportId,
      p_max_last_progressed_at: rawProgress,
    });
    expect(sentQueue).toEqual([]);
    expect(sentEmails).toHaveLength(1);
    expect(sentAlerts[0]?.lines).toContain('Reason: watchdog_stalled');
  });

  it('does not fail a stalled export when fail_organization_export rejects due to newer progress', async () => {
    const now = new Date('2026-12-20T15:17:00.000Z');
    const { deps, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          last_progressed_at: '2026-12-20T12:10:00+00:00',
          join_started_at: null,
          watchdog_resent_at: '2026-12-20T14:17:00Z',
        },
      ],
      'POST /rest/v1/rpc/fail_organization_export': () => false,
    });

    const result = await runOrganizationExportWatchdog(deps, now);

    expect(result).toEqual({ resent: 0, failed: 0, errors: 0 });
    expect(sentAlerts).toEqual([]);
    expect(sentEmails).toEqual([]);
  });

  it('re-sends the join message when stalled during join', async () => {
    const now = new Date('2026-12-20T15:00:00.000Z');
    const { deps, sentQueue } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          last_progressed_at: '2026-12-20T12:00:00+00:00',
          join_started_at: '2026-12-20T12:00:00+00:00',
          watchdog_resent_at: null,
        },
      ],
      'PATCH /rest/v1/organization_exports': () => [{ id: exportId }],
    });

    const result = await runOrganizationExportWatchdog(deps, now);

    expect(result).toEqual({ resent: 1, failed: 0, errors: 0 });
    expect(sentQueue).toEqual([{ type: 'join', exportId }]);
  });
});

describe('sendExportReadyEmail', () => {
  it('emails the requester with the clamped expiry date and the export tab link', async () => {
    const now = new Date('2026-12-20T12:00:00.000Z');
    const { env, deps, sentEmails } = makeDeps({
      'GET /rest/v1/organization_members': () => [{ user_id: testUser.id }],
      'GET /rest/v1/organizations': () => [{ name: 'Prevenire Plus SRL' }],
      [`GET /auth/v1/admin/users/${testUser.id}`]: () => ({
        user: { id: testUser.id, email: 'owner@exemplu.ro' },
      }),
      'GET /rest/v1/subscriptions': () => [{ access_until: '2026-11-22T12:00:00Z' }],
    });

    const sent = await sendExportReadyEmail(
      env,
      deps.db,
      {
        id: exportId,
        organization_id: testOrganizationId,
        requested_by: testUser.id,
        kinds: ['client_documentation', 'library'],
        include_archived: false,
        expires_at: '2026-12-27T11:30:00Z',
        size_bytes: 12_500_000,
      },
      now
    );

    expect(sent).toBe(true);
    expect(sentEmails).toEqual([
      {
        to: 'owner@exemplu.ro',
        organizationName: 'Prevenire Plus SRL',
        exportUrl: 'https://app.ssmusor.ro/organizatie/export-date',
        kind: 'ready',
        kinds: ['client_documentation', 'library'],
        includeArchived: false,
        sizeBytes: 12_500_000,
        expiresOn: '2026-12-22',
      },
    ]);
  });
});
