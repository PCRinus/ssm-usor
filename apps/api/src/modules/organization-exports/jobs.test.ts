import type { MailService, OrganizationExportNoticeEmail } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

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
const readyUncleanedId = '11111111-1111-4111-8111-111111111116';
const expiredUncleanedId = '11111111-1111-4111-8111-111111111117';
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
  it('pages expired archives ordered by expires_at, expires read-only organizations past deletion, cleans parts of ready/expired rows without touching archives/, and sweeps failed exports older than 15 minutes', async () => {
    const now = new Date('2026-12-20T02:41:00.000Z');
    const removed: string[][] = [];
    const listedPrefixes: string[] = [];
    const retentionPages = [
      [{ id: exportId, storage_path: `archives/${exportId}/archive.zip` }],
      [{ id: export2Id, storage_path: `archives/${export2Id}/archive.zip` }],
      [],
    ];
    const uncleanedCompletedPages = [[{ id: readyUncleanedId }], [{ id: expiredUncleanedId }], []];
    let retentionPage = 0;
    let subscriptionPage = 0;
    let readOnlyReadyPage = 0;
    let uncleanedCompletedPage = 0;
    let failedPage = 0;

    const { deps } = makeDeps({
      'GET /rest/v1/organization_exports': (call) => {
        const state = call.url.searchParams.get('state');
        if (state === 'eq.ready' && call.url.searchParams.get('expires_at')?.startsWith('lte.')) {
          expect(call.url.searchParams.get('order')).toBe('expires_at.asc,id.asc');
          return retentionPages[retentionPage++] ?? [];
        }
        if (state === 'eq.ready' && call.url.searchParams.get('organization_id')) {
          expect(call.url.searchParams.get('order')).toBe('expires_at.asc,id.asc');
          return readOnlyReadyPage++ === 0
            ? [{ id: readOnlyExpiredId, storage_path: `archives/${readOnlyExpiredId}/archive.zip` }]
            : [];
        }
        if (state === 'eq.expired') return [];
        if (state === 'in.(ready,expired)') {
          expect(call.url.searchParams.get('parts_cleaned_at')).toBe('is.null');
          return uncleanedCompletedPages[uncleanedCompletedPage++] ?? [];
        }
        if (state === 'eq.failed') {
          expect(call.url.searchParams.get('failed_at')).toBe('lte.2026-12-20T02:26:00.000Z');
          return failedPage++ === 0 ? [{ id: failedExportId }] : [];
        }
        return [];
      },
      'GET /rest/v1/subscriptions': (call) => {
        expect(call.url.searchParams.get('access_until')).toBe('lte.2026-11-20T02:41:00.000Z');
        return subscriptionPage++ === 0 ? [{ organization_id: readOnlyOrgId }] : [];
      },
      'POST /storage/v1/object/list/organization-exports': (call) => {
        const prefix = (call.body as { prefix?: string }).prefix ?? '';
        listedPrefixes.push(prefix);
        if (prefix === `parts/${readyUncleanedId}`) {
          return [{ name: 'ready-chunk-0', id: 'obj-r1', metadata: { size: 50 } }];
        }
        if (prefix === `parts/${expiredUncleanedId}`) {
          return [{ name: 'expired-chunk-0', id: 'obj-e1', metadata: { size: 50 } }];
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

    const result = await cleanUpOrganizationExports(deps, now, { pageSize: 1 });

    expect(result).toEqual({ expired: 3, filesRemoved: 0, partsCleaned: 3, errors: 0 });
    expect(listedPrefixes).not.toContain(`archives/${readyUncleanedId}`);
    expect(listedPrefixes).not.toContain(`archives/${expiredUncleanedId}`);
    expect(removed).toEqual([
      [`archives/${exportId}/archive.zip`],
      [`archives/${export2Id}/archive.zip`],
      [`archives/${readOnlyExpiredId}/archive.zip`],
      [`parts/${readyUncleanedId}/ready-chunk-0`],
      [`parts/${expiredUncleanedId}/expired-chunk-0`],
      [`parts/${failedExportId}/chunk-0`],
      [`archives/${failedExportId}/unfinished.zip`],
    ]);

    const patches = callsTo('/rest/v1/organization_exports', 'PATCH');
    expect(patches).toHaveLength(6);
    expect(patches[0]?.body).toEqual({ state: 'expired', file_deleted_at: now.toISOString() });
    expect(patches[1]?.body).toEqual({ state: 'expired', file_deleted_at: now.toISOString() });
    expect(patches[2]?.body).toEqual({ state: 'expired', file_deleted_at: now.toISOString() });
    expect(patches[3]?.body).toEqual({ parts_cleaned_at: now.toISOString() });
    expect(patches[4]?.body).toEqual({ parts_cleaned_at: now.toISOString() });
    expect(patches[5]?.body).toEqual({ parts_cleaned_at: now.toISOString() });
  });

  it('removes the unremoved file of a replaced expired archive and stamps file_deleted_at', async () => {
    const now = new Date('2026-12-20T02:41:00.000Z');
    const removed: string[][] = [];
    const replacedPath = `archives/${replacedExpiredId}/archive.zip`;

    const { deps } = makeDeps({
      'GET /rest/v1/organization_exports': (call) => {
        if (call.url.searchParams.get('state') === 'eq.expired') {
          expect(call.url.searchParams.get('file_deleted_at')).toBe('is.null');
          return [{ id: replacedExpiredId, storage_path: replacedPath }];
        }
        return [];
      },
      'GET /rest/v1/subscriptions': () => [],
      'DELETE /storage/v1/object/organization-exports': (call) => {
        removed.push((call.body as { prefixes: string[] }).prefixes);
        return [];
      },
      'PATCH /rest/v1/organization_exports': () => [],
    });

    const result = await cleanUpOrganizationExports(deps, now);

    expect(result).toEqual({ expired: 0, filesRemoved: 1, partsCleaned: 0, errors: 0 });
    expect(removed).toEqual([[replacedPath]]);
    const patches = callsTo('/rest/v1/organization_exports', 'PATCH');
    expect(patches).toHaveLength(1);
    expect(patches[0]?.url.searchParams.get('id')).toBe(`eq.${replacedExpiredId}`);
    expect(patches[0]?.body).toEqual({ file_deleted_at: now.toISOString() });
  });
});

describe('hourly organization export watchdog', () => {
  it('re-sends pending slice messages after 2 hours of no progress since first slice was taken', async () => {
    const now = new Date('2026-12-20T14:17:00.000Z');
    const { deps, sentQueue, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          organization_id: testOrganizationId,
          kinds: ['client_documentation', 'library'],
          include_archived: false,
          requested_at: '2026-12-20T12:00:00Z',
          first_slice_taken_at: '2026-12-20T12:05:00Z',
          last_progressed_at: '2026-12-20T12:10:00Z',
          join_started_at: null,
          join_lease_holder: null,
          join_lease_heartbeat_at: null,
          watchdog_resent_at: null,
        },
      ],
      'GET /rest/v1/organization_export_parts': () => [{ id: part1Id }, { id: part2Id }],
      'PATCH /rest/v1/organization_exports': () => [],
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

  it('fails the stalled export on the next check when there is still no progress after resending', async () => {
    const now = new Date('2026-12-20T15:17:00.000Z');
    const { deps, sentQueue, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          requested_at: '2026-12-20T12:00:00Z',
          first_slice_taken_at: '2026-12-20T12:05:00Z',
          last_progressed_at: '2026-12-20T12:10:00.123456+00:00',
          join_started_at: null,
          join_lease_holder: null,
          join_lease_heartbeat_at: null,
          watchdog_resent_at: '2026-12-20T14:17:00Z',
        },
      ],
      'PATCH /rest/v1/organization_exports': (call) => {
        expect(call.url.searchParams.get('last_progressed_at')).toBe(
          'lte.2026-12-20T12:10:00.123456+00:00'
        );
        return [{ id: exportId, organization_id: testOrganizationId, requested_by: testUser.id }];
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
    expect(sentQueue).toEqual([]);
    expect(sentEmails).toHaveLength(1);
    expect(sentAlerts[0]?.lines).toContain('Reason: watchdog_stalled');
  });

  it('does not fail a stalled export when progress was recorded after the watchdog read it', async () => {
    const now = new Date('2026-12-20T15:17:00.000Z');
    const { deps, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          requested_at: '2026-12-20T12:00:00Z',
          first_slice_taken_at: '2026-12-20T12:05:00Z',
          last_progressed_at: '2026-12-20T12:10:00.123456+00:00',
          join_started_at: null,
          join_lease_holder: null,
          join_lease_heartbeat_at: null,
          watchdog_resent_at: '2026-12-20T14:17:00Z',
        },
      ],
      'PATCH /rest/v1/organization_exports': (call) => {
        expect(call.url.searchParams.get('last_progressed_at')).toBe(
          'lte.2026-12-20T12:10:00.123456+00:00'
        );
        return [];
      },
    });

    const result = await runOrganizationExportWatchdog(deps, now);

    expect(result).toEqual({ resent: 0, failed: 0, errors: 0 });
    expect(sentAlerts).toEqual([]);
    expect(sentEmails).toEqual([]);
  });

  it('re-sends an untaken export after 2 hours without failing it before 24 hours', async () => {
    const now = new Date('2026-12-20T15:00:00.000Z');
    const { deps, sentQueue, sentAlerts } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          organization_id: testOrganizationId,
          kinds: ['library'],
          include_archived: false,
          requested_at: '2026-12-20T10:00:00Z',
          first_slice_taken_at: null,
          last_progressed_at: null,
          join_started_at: null,
          join_lease_holder: null,
          join_lease_heartbeat_at: null,
          watchdog_resent_at: null,
        },
      ],
      'GET /rest/v1/organization_export_parts': () => [{ id: part1Id }],
      'PATCH /rest/v1/organization_exports': () => [],
    });

    const result = await runOrganizationExportWatchdog(deps, now);

    expect(result).toEqual({ resent: 1, failed: 0, errors: 0 });
    expect(sentQueue).toEqual([{ type: 'slice', exportId, partId: part1Id }]);
    expect(sentAlerts).toEqual([]);
  });

  it('fails an export whose first slice is never taken after 24 hours', async () => {
    const now = new Date('2026-12-21T10:01:00.000Z');
    const { deps, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          organization_id: testOrganizationId,
          kinds: ['library'],
          include_archived: false,
          requested_at: '2026-12-20T10:00:00Z',
          first_slice_taken_at: null,
          last_progressed_at: null,
          join_started_at: null,
          join_lease_holder: null,
          join_lease_heartbeat_at: null,
          watchdog_resent_at: '2026-12-20T14:00:00Z',
        },
      ],
      'PATCH /rest/v1/organization_exports': (call) => {
        expect(call.url.searchParams.get('last_progressed_at')).toBe('is.null');
        return [{ id: exportId, organization_id: testOrganizationId, requested_by: testUser.id }];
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
    expect(sentEmails).toHaveLength(1);
    expect(sentAlerts[0]?.lines).toContain('Reason: watchdog_untaken_24h');
  });

  it('re-sends the join message when stalled during join', async () => {
    const now = new Date('2026-12-20T15:00:00.000Z');
    const { deps, sentQueue } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          organization_id: testOrganizationId,
          kinds: ['library'],
          include_archived: false,
          requested_at: '2026-12-20T10:00:00Z',
          first_slice_taken_at: '2026-12-20T10:05:00Z',
          last_progressed_at: '2026-12-20T12:00:00Z',
          join_started_at: '2026-12-20T12:00:00Z',
          join_lease_holder: 'holder-1',
          join_lease_heartbeat_at: '2026-12-20T12:15:00Z',
          watchdog_resent_at: null,
        },
      ],
      'PATCH /rest/v1/organization_exports': () => [],
    });

    const result = await runOrganizationExportWatchdog(deps, now);

    expect(result).toEqual({ resent: 1, failed: 0, errors: 0 });
    expect(sentQueue).toEqual([{ type: 'join', exportId, leaseHolder: 'holder-1' }]);
  });

  it('gives an export created with no slices the 24-hour untaken window until its join takes a lease', async () => {
    const afterResend = new Date('2026-12-20T15:00:00.000Z');
    const emptyRow = {
      id: exportId,
      requested_at: '2026-12-20T10:00:00Z',
      first_slice_taken_at: null,
      last_progressed_at: null,
      join_started_at: '2026-12-20T10:00:00Z',
      join_lease_holder: null,
      join_lease_heartbeat_at: null,
      watchdog_resent_at: '2026-12-20T12:30:00Z',
    };

    const {
      deps: resendDeps,
      sentQueue,
      sentAlerts,
    } = makeDeps({
      'GET /rest/v1/organization_exports': () => [emptyRow],
      'PATCH /rest/v1/organization_exports': () => [],
    });

    const resendResult = await runOrganizationExportWatchdog(resendDeps, afterResend);
    expect(resendResult).toEqual({ resent: 1, failed: 0, errors: 0 });
    expect(sentQueue).toEqual([{ type: 'join', exportId }]);
    expect(sentAlerts).toEqual([]);

    const after24h = new Date('2026-12-21T10:01:00.000Z');
    const {
      deps: failDeps,
      sentAlerts: failAlerts,
      sentEmails,
    } = makeDeps({
      'GET /rest/v1/organization_exports': () => [emptyRow],
      'PATCH /rest/v1/organization_exports': (call) => {
        expect(call.url.searchParams.get('last_progressed_at')).toBe('is.null');
        return [{ id: exportId, organization_id: testOrganizationId, requested_by: testUser.id }];
      },
      'POST /storage/v1/object/list/organization-exports': () => [],
      'GET /rest/v1/organization_members': () => [{ user_id: testUser.id }],
      'GET /rest/v1/organizations': () => [{ name: 'Prevenire Plus SRL' }],
      [`GET /auth/v1/admin/users/${testUser.id}`]: () => ({
        user: { id: testUser.id, email: 'owner@exemplu.ro' },
      }),
    });

    const failResult = await runOrganizationExportWatchdog(failDeps, after24h);
    expect(failResult).toEqual({ resent: 0, failed: 1, errors: 0 });
    expect(sentEmails).toHaveLength(1);
    expect(failAlerts[0]?.lines).toContain('Reason: watchdog_untaken_24h');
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
