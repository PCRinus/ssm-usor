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
const failedExportId = '11111111-1111-4111-8111-111111111113';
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
  it('deletes expired archives, marks them expired and cleans leftover parts of failed exports', async () => {
    const now = new Date('2026-12-20T02:41:00.000Z');
    const removed: string[][] = [];

    const { deps } = makeDeps({
      'GET /rest/v1/organization_exports': (call) => {
        const state = call.url.searchParams.get('state');
        if (state === 'eq.ready') {
          return [
            {
              id: exportId,
              organization_id: testOrganizationId,
              ready_at: '2026-12-10T10:00:00Z',
              expires_at: '2026-12-17T10:00:00Z',
              storage_path: `archives/${exportId}/archive.zip`,
            },
            {
              id: export2Id,
              organization_id: '44444444-0000-4000-8000-000000000004',
              ready_at: '2026-12-19T10:00:00Z',
              expires_at: '2026-12-26T10:00:00Z',
              storage_path: `archives/${export2Id}/archive.zip`,
            },
          ];
        }
        if (state === 'eq.expired') return [];
        if (state === 'eq.failed') return [{ id: failedExportId }];
        return [];
      },
      'GET /rest/v1/subscriptions': () => [],
      'POST /storage/v1/object/list/organization-exports': (call) => {
        if ((call.body as { prefix?: string }).prefix === `parts/${failedExportId}`) {
          return [{ name: 'chunk-0', id: 'obj-1', metadata: { size: 100 } }];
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

    expect(result).toEqual({ expired: 1, filesRemoved: 0, partsCleaned: 1, errors: 0 });
    expect(removed).toEqual([
      [`archives/${exportId}/archive.zip`],
      [`parts/${failedExportId}/chunk-0`],
    ]);

    const patches = callsTo('/rest/v1/organization_exports', 'PATCH');
    expect(patches).toHaveLength(2);
    expect(patches[0]?.body).toEqual({
      state: 'expired',
      file_deleted_at: now.toISOString(),
    });
    expect(patches[1]?.body).toEqual({
      parts_cleaned_at: now.toISOString(),
    });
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
          organization_id: testOrganizationId,
          kinds: ['library'],
          include_archived: false,
          requested_at: '2026-12-20T12:00:00Z',
          first_slice_taken_at: '2026-12-20T12:05:00Z',
          last_progressed_at: '2026-12-20T12:10:00Z',
          join_started_at: null,
          join_lease_holder: null,
          join_lease_heartbeat_at: null,
          watchdog_resent_at: '2026-12-20T14:17:00Z',
        },
      ],
      'PATCH /rest/v1/organization_exports': (call) =>
        (call.body as { state?: string }).state === 'failed'
          ? [{ id: exportId, organization_id: testOrganizationId, requested_by: testUser.id }]
          : [],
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
      'PATCH /rest/v1/organization_exports': (call) =>
        (call.body as { state?: string }).state === 'failed'
          ? [{ id: exportId, organization_id: testOrganizationId, requested_by: testUser.id }]
          : [],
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
        ready_at: '2026-12-20T11:30:00Z',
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
