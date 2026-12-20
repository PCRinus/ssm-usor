import type { MailService, OrganizationExportNoticeEmail } from '@ssm-usor/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
import {
  consumeOrganizationExportBatch,
  consumeOrganizationExportDeadLetters,
  lastDelivery,
  type OrganizationExportQueueDeps,
  type OrganizationExportQueueMessage,
} from './queue';

stubFetch();

afterEach(() => {
  vi.useRealTimers();
});

const exportId = '11111111-1111-4111-8111-111111111111';
const partId = '22222222-2222-4222-8222-222222222222';
const successorPartId = '33333333-3333-4333-8333-333333333333';

function queueMessage(
  body: unknown,
  attempts = 1
): OrganizationExportQueueMessage & {
  acked: boolean;
  retried: { delaySeconds?: number }[];
} {
  const state = {
    id: 'msg-1',
    body,
    attempts,
    acked: false,
    retried: [] as { delaySeconds?: number }[],
    ack() {
      state.acked = true;
    },
    retry(options?: { delaySeconds?: number }) {
      state.retried.push(options ?? {});
    },
  };
  return state;
}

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
    env,
    db: adminClient(env),
    files: adminFileStore(env),
    queue,
    alerts,
    mail,
  };
  return { env, deps, sentQueue, sentAlerts, sentEmails };
}

describe('organization export main queue consumer', () => {
  it('acks and logs not built yet with the default stub handler', async () => {
    const logged = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { env, deps } = makeDeps({});
    const slice = queueMessage({ type: 'slice', exportId, partId });
    const join = queueMessage({ type: 'join', exportId });

    await consumeOrganizationExportBatch({ messages: [slice, join] }, env, deps);

    expect(slice.acked).toBe(true);
    expect(join.acked).toBe(true);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('not built yet'));
    logged.mockRestore();
  });

  it('retries failed deliveries before lastDelivery', async () => {
    const errored = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { env, deps, sentAlerts, sentEmails } = makeDeps({});
    const message = queueMessage({ type: 'slice', exportId, partId }, 2);

    await consumeOrganizationExportBatch({ messages: [message] }, env, deps, async () => {
      throw new Error('transient');
    });

    expect(message.acked).toBe(false);
    expect(message.retried).toEqual([{ delaySeconds: 60 }]);
    expect(sentAlerts).toEqual([]);
    expect(sentEmails).toEqual([]);
    errored.mockRestore();
  });

  it('fails the export on the last delivery of a pending slice, sets failed_at, removes parts and archives without stamping parts_cleaned_at', async () => {
    const errored = vi.spyOn(console, 'error').mockImplementation(() => {});
    const removed: string[][] = [];
    const { env, deps, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_export_parts': () => [
        { id: partId, state: 'pending', part_order: 0, continuation: 0 },
      ],
      'PATCH /rest/v1/organization_exports': (call) => {
        const body = call.body as { state?: string; failed_at?: string; parts_cleaned_at?: string };
        expect(body.parts_cleaned_at).toBeUndefined();
        expect(body.failed_at).toEqual(expect.any(String));
        return [
          {
            id: exportId,
            organization_id: testOrganizationId,
            requested_by: testUser.id,
          },
        ];
      },
      'POST /storage/v1/object/list/organization-exports': (call) => {
        const prefix = (call.body as { prefix?: string }).prefix;
        if (prefix === `parts/${exportId}`) {
          return [{ name: '0', id: 'obj-1', metadata: { size: 512 } }];
        }
        if (prefix === `archives/${exportId}`) {
          return [{ name: 'partial.zip', id: 'obj-2', metadata: { size: 1024 } }];
        }
        return [];
      },
      'DELETE /storage/v1/object/organization-exports': (call) => {
        removed.push((call.body as { prefixes: string[] }).prefixes);
        return [];
      },
      'GET /rest/v1/organization_members': () => [{ user_id: testUser.id }],
      'GET /rest/v1/organizations': () => [{ name: 'Prevenire Plus SRL' }],
      [`GET /auth/v1/admin/users/${testUser.id}`]: () => ({
        user: { id: testUser.id, email: 'owner@exemplu.ro' },
      }),
    });

    const message = queueMessage({ type: 'slice', exportId, partId }, lastDelivery);
    await consumeOrganizationExportBatch({ messages: [message] }, env, deps, async () => {
      throw new Error('boom');
    });

    expect(message.acked).toBe(true);
    expect(callsTo('/rest/v1/organization_exports', 'PATCH')).toHaveLength(1);
    expect(removed).toEqual([[`parts/${exportId}/0`], [`archives/${exportId}/partial.zip`]]);
    expect(sentEmails).toEqual([
      {
        to: 'owner@exemplu.ro',
        organizationName: 'Prevenire Plus SRL',
        exportUrl: 'https://app.ssmusor.ro/organizatie/export-date',
        kind: 'failed',
      },
    ]);
    expect(sentAlerts).toEqual([
      {
        severity: 'now',
        title: 'Organization export failed',
        lines: [
          `Export: ${exportId}`,
          `Organization: ${testOrganizationId}`,
          'Reason: slice_failed',
          `Part: ${partId}`,
        ],
      },
    ]);
    errored.mockRestore();
  });

  it('re-sends the next message instead of failing on the last delivery when the slice is already done', async () => {
    const errored = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { env, deps, sentQueue, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_export_parts': (call) => {
        if (call.url.searchParams.get('id') === `eq.${partId}`) {
          return [{ id: partId, state: 'done', part_order: 1, continuation: 0 }];
        }
        return [{ id: successorPartId, state: 'pending', taken_at: null }];
      },
      'GET /rest/v1/organization_exports': () => [
        { id: exportId, state: 'preparing', join_started_at: null, join_lease_holder: null },
      ],
    });

    const message = queueMessage({ type: 'slice', exportId, partId }, lastDelivery);
    await consumeOrganizationExportBatch({ messages: [message] }, env, deps, async () => {
      throw new Error('queue send failed after commit');
    });

    expect(message.acked).toBe(true);
    expect(sentQueue).toEqual([{ type: 'slice', exportId, partId: successorPartId }]);
    expect(sentAlerts).toEqual([]);
    expect(sentEmails).toEqual([]);
    expect(callsTo('/rest/v1/organization_exports', 'PATCH')).toHaveLength(0);
    errored.mockRestore();
  });

  it('does not email when the requester is no longer an owner', async () => {
    const errored = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { env, deps, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          state: 'preparing',
          join_lease_holder: null,
          join_lease_heartbeat_at: null,
        },
      ],
      'PATCH /rest/v1/organization_exports': () => [
        { id: exportId, organization_id: testOrganizationId, requested_by: testUser.id },
      ],
      'POST /storage/v1/object/list/organization-exports': () => [],
      'GET /rest/v1/organization_members': () => [],
      'GET /rest/v1/organizations': () => [{ name: 'Prevenire Plus SRL' }],
    });

    const message = queueMessage({ type: 'join', exportId }, lastDelivery);
    await consumeOrganizationExportBatch({ messages: [message] }, env, deps, async () => {
      throw new Error('boom');
    });

    expect(message.acked).toBe(true);
    expect(sentEmails).toEqual([]);
    expect(sentAlerts).toHaveLength(1);
    errored.mockRestore();
  });
});

describe('organization export dead-letter consumer', () => {
  it('re-sends the follow-on slice when a dead-letter slice is already done', async () => {
    const { env, deps, sentQueue, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_export_parts': (call) => {
        if (call.url.searchParams.get('id') === `eq.${partId}`) {
          return [{ id: partId, state: 'done', part_order: 2, continuation: 0 }];
        }
        expect(call.url.searchParams.get('part_order')).toBe('eq.2');
        expect(call.url.searchParams.get('continuation')).toBe('eq.1');
        return [{ id: successorPartId, state: 'pending', taken_at: null }];
      },
      'GET /rest/v1/organization_exports': () => [
        { id: exportId, state: 'preparing', join_started_at: null, join_lease_holder: null },
      ],
    });

    const message = queueMessage({ type: 'slice', exportId, partId }, 1);
    await consumeOrganizationExportDeadLetters({ messages: [message] }, env, deps);

    expect(message.acked).toBe(true);
    expect(sentQueue).toEqual([{ type: 'slice', exportId, partId: successorPartId }]);
    expect(sentAlerts).toEqual([]);
    expect(sentEmails).toEqual([]);
  });

  it('re-sends the join message when a dead-letter slice is already done and join was started untaken', async () => {
    const { env, deps, sentQueue, sentAlerts } = makeDeps({
      'GET /rest/v1/organization_export_parts': (call) => {
        if (call.url.searchParams.get('id') === `eq.${partId}`) {
          return [{ id: partId, state: 'done', part_order: 2, continuation: 0 }];
        }
        return [];
      },
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          state: 'preparing',
          join_started_at: '2026-12-20T12:00:00Z',
          join_lease_holder: null,
        },
      ],
    });

    const message = queueMessage({ type: 'slice', exportId, partId }, 1);
    await consumeOrganizationExportDeadLetters({ messages: [message] }, env, deps);

    expect(message.acked).toBe(true);
    expect(sentQueue).toEqual([{ type: 'join', exportId }]);
    expect(sentAlerts).toEqual([]);
  });

  it('fails the export when a dead-letter slice is still pending', async () => {
    const { env, deps, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_export_parts': () => [
        { id: partId, state: 'pending', part_order: 0, continuation: 0 },
      ],
      'PATCH /rest/v1/organization_exports': () => [
        { id: exportId, organization_id: testOrganizationId, requested_by: testUser.id },
      ],
      'POST /storage/v1/object/list/organization-exports': () => [],
      'GET /rest/v1/organization_members': () => [{ user_id: testUser.id }],
      'GET /rest/v1/organizations': () => [{ name: 'Prevenire Plus SRL' }],
      [`GET /auth/v1/admin/users/${testUser.id}`]: () => ({
        user: { id: testUser.id, email: 'owner@exemplu.ro' },
      }),
    });

    const message = queueMessage({ type: 'slice', exportId, partId }, 1);
    await consumeOrganizationExportDeadLetters({ messages: [message] }, env, deps);

    expect(message.acked).toBe(true);
    expect(sentEmails).toHaveLength(1);
    expect(sentAlerts[0]?.lines).toContain('Reason: dead_letter_slice');
  });

  it('does nothing when failing an export that is no longer preparing', async () => {
    const { env, deps, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          state: 'ready',
          join_lease_holder: null,
          join_lease_heartbeat_at: null,
        },
      ],
    });

    const message = queueMessage({ type: 'join', exportId }, 1);
    await consumeOrganizationExportDeadLetters({ messages: [message] }, env, deps);

    expect(message.acked).toBe(true);
    expect(callsTo('/rest/v1/organization_exports', 'PATCH')).toHaveLength(0);
    expect(sentAlerts).toEqual([]);
    expect(sentEmails).toEqual([]);
  });

  it('acks and drops a dead-letter join when another holder holds a live lease', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T12:01:30.000Z'));

    const { env, deps, sentAlerts, sentEmails } = makeDeps({
      'GET /rest/v1/organization_exports': () => [
        {
          id: exportId,
          state: 'preparing',
          join_lease_holder: 'holder-2',
          join_lease_heartbeat_at: '2026-12-20T12:00:00.000Z',
        },
      ],
    });

    const superseded = queueMessage({ type: 'join', exportId, leaseHolder: 'holder-1' }, 1);
    const initial = queueMessage({ type: 'join', exportId }, 1);
    await consumeOrganizationExportDeadLetters({ messages: [superseded, initial] }, env, deps);

    expect(superseded.acked).toBe(true);
    expect(initial.acked).toBe(true);
    expect(callsTo('/rest/v1/organization_exports', 'PATCH')).toHaveLength(0);
    expect(sentAlerts).toEqual([]);
    expect(sentEmails).toEqual([]);
  });

  it('fails the export on a dead-letter join when the lease belongs to the same holder or is stale', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T12:05:00.000Z'));

    for (const [leaseHolder, heartbeatAt] of [
      ['holder-1', '2026-12-20T12:04:30.000Z'],
      ['holder-2', '2026-12-20T12:02:59.000Z'],
    ] as const) {
      const { env, deps, sentAlerts, sentEmails } = makeDeps({
        'GET /rest/v1/organization_exports': () => [
          {
            id: exportId,
            state: 'preparing',
            join_lease_holder: leaseHolder,
            join_lease_heartbeat_at: heartbeatAt,
          },
        ],
        'PATCH /rest/v1/organization_exports': () => [
          { id: exportId, organization_id: testOrganizationId, requested_by: testUser.id },
        ],
        'POST /storage/v1/object/list/organization-exports': () => [],
        'GET /rest/v1/organization_members': () => [{ user_id: testUser.id }],
        'GET /rest/v1/organizations': () => [{ name: 'Prevenire Plus SRL' }],
        [`GET /auth/v1/admin/users/${testUser.id}`]: () => ({
          user: { id: testUser.id, email: 'owner@exemplu.ro' },
        }),
      });

      const message = queueMessage({ type: 'join', exportId, leaseHolder: 'holder-1' }, 1);
      await consumeOrganizationExportDeadLetters({ messages: [message] }, env, deps);

      expect(message.acked).toBe(true);
      expect(sentEmails).toHaveLength(1);
      expect(sentAlerts[0]?.lines).toContain('Reason: dead_letter_join');
    }
  });
});
