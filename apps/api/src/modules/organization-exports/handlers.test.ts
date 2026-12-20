import {
  type AccessLevel,
  apiErrorResponseSchema,
  currentOrganizationExportResponseSchema,
  defaultOrganizationExportKinds,
  organizationExportDownloadSchema,
  organizationExportResponseSchema,
  type OrganizationRole,
} from '@ssm-usor/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { auditActorHeader } from '../../lib/admin-db';
import type { OrganizationExportMessage, OrganizationExportQueue } from '../../lib/env';
import { apiRequest } from '../../test/request';
import {
  callsTo,
  databaseError,
  membershipRow,
  mockUpstream,
  routeUpstream,
  signedInUserRoutes,
  stubFetch,
  testEnv,
  testOrganizationId,
  testSecretKey,
  testUser,
  type UpstreamRoutes,
} from '../../test/upstream';

stubFetch();

afterEach(() => {
  vi.useRealTimers();
});

const exportId = '11111111-1111-4111-8111-111111111111';
const oldExportId = '11111111-1111-4111-8111-111111111110';
const otherOwnerId = '22222222-2222-4222-8222-222222222222';
const employeeParticipantId = '88888888-0000-4000-8000-000000000001';
const administratorParticipantId = '88888888-0000-4000-8000-000000000002';
const administratorEmployeeParticipantId = '88888888-0000-4000-8000-000000000003';
const strangerParticipantId = '88888888-0000-4000-8000-000000000009';
const clientId = 'c1c1c1c1-0000-4000-8000-000000000001';
const client2Id = 'c1c1c1c1-0000-4000-8000-000000000002';
const employeeId = 'e1e1e1e1-0000-4000-8000-000000000001';

const validBody = { kinds: [...defaultOrganizationExportKinds] };

function makeQueue() {
  const sent: OrganizationExportMessage[] = [];
  const queue: OrganizationExportQueue = {
    send: async (body) => {
      sent.push(body);
    },
    sendBatch: async (messages) => {
      for (const entry of messages) sent.push(entry.body);
    },
  };
  return { queue, sent };
}

function ownerBindings(queue?: OrganizationExportQueue) {
  return testEnv({
    SUPABASE_SECRET_KEY: testSecretKey,
    EXPORT_QUEUE: queue ?? makeQueue().queue,
  });
}

function mockMember(
  {
    role = 'owner',
    access = 'full',
    userId = testUser.id,
  }: {
    role?: OrganizationRole;
    access?: AccessLevel;
    userId?: string;
  } = {},
  routes: UpstreamRoutes = {}
) {
  mockUpstream(routes, {
    '/rest/v1/rpc/current_membership': () => [membershipRow({ role, access, user_id: userId })],
  });
}

function mockParticipations(rows: Record<string, unknown>[]) {
  routeUpstream(
    {
      '/rest/v1/rpc/accept_participant_invitations': () => null,
      '/rest/v1/rpc/current_participations': () => rows,
    },
    signedInUserRoutes
  );
}

const participation = (
  participantId: string,
  kind: 'employee' | 'client_administrator',
  linkedEmployeeId: string | null,
  access: AccessLevel = 'full'
) => ({
  participant_id: participantId,
  organization_id: testOrganizationId,
  organization_name: 'Protect SSM',
  client_id: clientId,
  client_name: 'S.C. Client S.R.L.',
  kind,
  employee_id: linkedEmployeeId,
  full_name: 'Popescu Ion',
  notice_version: null,
  language: null,
  access,
});

function exportRowsRoute(
  rows: Array<{
    id: string;
    kinds: string[];
    include_archived: boolean;
    requested_by: string | null;
    requested_at: string;
    state: 'preparing' | 'ready' | 'failed' | 'expired';
    ready_at: string | null;
    expires_at: string | null;
    size_bytes: number | null;
  }>
) {
  return (call: { url: URL }) => {
    const stateFilter = call.url.searchParams.get('state');
    if (stateFilter === 'in.(preparing,ready)') {
      return rows.filter((row) => row.state === 'preparing' || row.state === 'ready');
    }
    const sorted = [...rows].sort(
      (a, b) => Date.parse(b.requested_at) - Date.parse(a.requested_at) || b.id.localeCompare(a.id)
    );
    const limit = call.url.searchParams.get('limit');
    return limit ? sorted.slice(0, Number(limit)) : sorted;
  };
}

describe('organization exports routes', () => {
  it.each([
    ['GET', '/organization/exports/current', undefined],
    ['POST', '/organization/exports', validBody],
    ['GET', `/organization/exports/${exportId}/download`, undefined],
  ] as const)('refuses a specialist on %s %s with 403', async (method, path, body) => {
    mockMember({ role: 'specialist' });

    const response = await apiRequest(path, { method, body }, ownerBindings());

    expect(response.status).toBe(403);
    expect(apiErrorResponseSchema.parse(await response.json()).error).toBe('forbidden');
  });

  it.each([
    ['GET', '/organization/exports/current', undefined],
    ['POST', '/organization/exports', validBody],
    ['GET', `/organization/exports/${exportId}/download`, undefined],
  ] as const)(
    'refuses an account with no membership on %s %s with 403',
    async (method, path, body) => {
      mockUpstream({ '/rest/v1/rpc/current_membership': () => [] });

      const response = await apiRequest(path, { method, body }, ownerBindings());

      expect(response.status).toBe(403);
    }
  );

  it('validates the request body', async () => {
    mockMember({ role: 'owner' });

    const response = await apiRequest(
      '/organization/exports',
      { method: 'POST', body: { kinds: [] } },
      ownerBindings()
    );

    expect(response.status).toBe(400);
    expect(apiErrorResponseSchema.parse(await response.json()).error).toBe('validation_error');
  });

  it('refuses requesting and downloading during impersonation, while allowing reads', async () => {
    mockMember(
      { role: 'owner', userId: '22222222-2222-4222-8222-222222222222' },
      {
        '/rest/v1/organization_exports': () => [],
        '/rest/v1/subscriptions': () => [],
      }
    );

    const requestResponse = await apiRequest(
      '/organization/exports',
      { method: 'POST', body: validBody },
      ownerBindings()
    );
    expect(requestResponse.status).toBe(403);
    expect(apiErrorResponseSchema.parse(await requestResponse.json()).reason).toBe(
      'impersonation_refused'
    );

    const downloadResponse = await apiRequest(
      `/organization/exports/${exportId}/download`,
      { method: 'GET' },
      ownerBindings()
    );
    expect(downloadResponse.status).toBe(403);
    expect(apiErrorResponseSchema.parse(await downloadResponse.json()).reason).toBe(
      'impersonation_refused'
    );

    const currentResponse = await apiRequest(
      '/organization/exports/current',
      { method: 'GET' },
      ownerBindings()
    );
    expect(currentResponse.status).toBe(200);
    expect(currentOrganizationExportResponseSchema.parse(await currentResponse.json())).toEqual({
      archive: null,
    });
  });

  describe('GET /organization/exports/current', () => {
    it('returns null when no export exists or the latest one is expired', async () => {
      mockMember(
        { role: 'owner' },
        {
          '/rest/v1/organization_exports': () => [
            {
              id: exportId,
              kinds: ['library'],
              include_archived: false,
              requested_by: testUser.id,
              requested_at: '2026-12-10T10:00:00Z',
              state: 'expired',
              ready_at: '2026-12-10T10:05:00Z',
              expires_at: '2026-12-17T10:05:00Z',
              size_bytes: 1200,
            },
          ],
          '/rest/v1/subscriptions': () => [],
        }
      );

      const response = await apiRequest('/organization/exports/current', {}, ownerBindings());
      expect(response.status).toBe(200);
      expect(currentOrganizationExportResponseSchema.parse(await response.json())).toEqual({
        archive: null,
      });
    });

    it('returns a ready export clamped to the organization deletion date while read-only', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-20T12:00:00.000Z'));

      mockMember(
        { role: 'owner', access: 'read_only' },
        {
          '/rest/v1/organization_exports': () => [
            {
              id: exportId,
              kinds: ['client_documentation', 'library'],
              include_archived: true,
              requested_by: testUser.id,
              requested_at: '2026-12-20T10:00:00Z',
              state: 'ready',
              ready_at: '2026-12-20T10:15:00Z',
              expires_at: '2026-12-27T10:15:00Z',
              size_bytes: 4_200_000,
            },
          ],
          // Access ended 28 days ago, so deletion is in 2 days (earlier than the 7-day retention).
          '/rest/v1/subscriptions': () => [{ access_until: '2026-11-22T12:00:00Z' }],
          '/rest/v1/profiles': () => [{ full_name: 'Olga Popescu' }],
        }
      );

      const response = await apiRequest('/organization/exports/current', {}, ownerBindings());
      expect(response.status).toBe(200);
      expect(currentOrganizationExportResponseSchema.parse(await response.json())).toEqual({
        archive: {
          id: exportId,
          state: 'ready',
          choice: { kinds: ['client_documentation', 'library'], includeArchived: true },
          requestedByName: 'Olga Popescu',
          requestedByMe: true,
          requestedAt: '2026-12-20T10:00:00.000Z',
          readyAt: '2026-12-20T10:15:00.000Z',
          expiresAt: '2026-12-22T12:00:00.000Z',
          sizeBytes: 4_200_000,
          replacementFailed: false,
        },
      });
    });

    it('reads a ready export past its clamped expiry as null', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-23T00:00:00.000Z'));

      mockMember(
        { role: 'owner', access: 'read_only' },
        {
          '/rest/v1/organization_exports': () => [
            {
              id: exportId,
              kinds: ['library'],
              include_archived: false,
              requested_by: testUser.id,
              requested_at: '2026-12-20T10:00:00Z',
              state: 'ready',
              ready_at: '2026-12-20T10:15:00Z',
              expires_at: '2026-12-27T10:15:00Z',
              size_bytes: 1000,
            },
          ],
          '/rest/v1/subscriptions': () => [{ access_until: '2026-11-22T12:00:00Z' }],
        }
      );

      const response = await apiRequest('/organization/exports/current', {}, ownerBindings());
      expect(response.status).toBe(200);
      expect(currentOrganizationExportResponseSchema.parse(await response.json())).toEqual({
        archive: null,
      });
    });

    it('returns a failed export with its previous choice', async () => {
      mockMember(
        { role: 'owner' },
        {
          '/rest/v1/organization_exports': () => [
            {
              id: exportId,
              kinds: ['offers'],
              include_archived: true,
              requested_by: testUser.id,
              requested_at: '2026-12-20T09:00:00Z',
              state: 'failed',
              ready_at: null,
              expires_at: null,
              size_bytes: null,
            },
          ],
          '/rest/v1/subscriptions': () => [],
          '/rest/v1/profiles': () => [{ full_name: 'Olga Popescu' }],
        }
      );

      const response = await apiRequest('/organization/exports/current', {}, ownerBindings());
      expect(response.status).toBe(200);
      expect(currentOrganizationExportResponseSchema.parse(await response.json())).toEqual({
        archive: {
          id: exportId,
          state: 'failed',
          choice: { kinds: ['offers'], includeArchived: true },
          requestedByName: 'Olga Popescu',
          requestedByMe: true,
          requestedAt: '2026-12-20T09:00:00.000Z',
        },
      });
    });

    it('returns the preparing archive when an older ready archive also exists', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-20T12:00:00.000Z'));

      mockMember(
        { role: 'owner' },
        {
          '/rest/v1/organization_exports': exportRowsRoute([
            {
              id: oldExportId,
              kinds: ['library'],
              include_archived: false,
              requested_by: testUser.id,
              requested_at: '2026-12-19T10:00:00Z',
              state: 'ready',
              ready_at: '2026-12-19T10:05:00Z',
              expires_at: '2026-12-26T10:05:00Z',
              size_bytes: 2048,
            },
            {
              id: exportId,
              kinds: ['client_documentation', 'library'],
              include_archived: true,
              requested_by: otherOwnerId,
              requested_at: '2026-12-20T11:30:00Z',
              state: 'preparing',
              ready_at: null,
              expires_at: null,
              size_bytes: null,
            },
          ]),
          '/rest/v1/subscriptions': () => [],
          '/rest/v1/profiles': (call) => {
            expect(call.url.searchParams.get('user_id')).toBe(`eq.${otherOwnerId}`);
            return [{ full_name: 'Mihai Ionescu' }];
          },
        }
      );

      const response = await apiRequest('/organization/exports/current', {}, ownerBindings());
      expect(response.status).toBe(200);
      expect(currentOrganizationExportResponseSchema.parse(await response.json())).toEqual({
        archive: {
          id: exportId,
          state: 'preparing',
          choice: { kinds: ['client_documentation', 'library'], includeArchived: true },
          requestedByName: 'Mihai Ionescu',
          requestedByMe: false,
          requestedAt: '2026-12-20T11:30:00.000Z',
        },
      });
    });

    it('falls back to a live older ready archive with replacementFailed when the latest attempt failed', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-20T12:00:00.000Z'));

      mockMember(
        { role: 'owner' },
        {
          '/rest/v1/organization_exports': exportRowsRoute([
            {
              id: oldExportId,
              kinds: ['library'],
              include_archived: false,
              requested_by: otherOwnerId,
              requested_at: '2026-12-19T10:00:00Z',
              state: 'ready',
              ready_at: '2026-12-19T10:05:00Z',
              expires_at: '2026-12-26T10:05:00Z',
              size_bytes: 2048,
            },
            {
              id: exportId,
              kinds: ['offers'],
              include_archived: true,
              requested_by: testUser.id,
              requested_at: '2026-12-20T11:30:00Z',
              state: 'failed',
              ready_at: null,
              expires_at: null,
              size_bytes: null,
            },
          ]),
          '/rest/v1/subscriptions': () => [],
          '/rest/v1/profiles': (call) => {
            expect(call.url.searchParams.get('user_id')).toBe(`eq.${otherOwnerId}`);
            return [{ full_name: 'Mihai Ionescu' }];
          },
        }
      );

      const response = await apiRequest('/organization/exports/current', {}, ownerBindings());
      expect(response.status).toBe(200);
      expect(currentOrganizationExportResponseSchema.parse(await response.json())).toEqual({
        archive: {
          id: oldExportId,
          state: 'ready',
          choice: { kinds: ['library'], includeArchived: false },
          requestedByName: 'Mihai Ionescu',
          requestedByMe: false,
          requestedAt: '2026-12-19T10:00:00.000Z',
          readyAt: '2026-12-19T10:05:00.000Z',
          expiresAt: '2026-12-26T10:05:00.000Z',
          sizeBytes: 2048,
          replacementFailed: true,
        },
      });
    });

    it('returns the failed attempt when the older ready archive is past expiry', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-27T12:00:00.000Z'));

      mockMember(
        { role: 'owner' },
        {
          '/rest/v1/organization_exports': exportRowsRoute([
            {
              id: oldExportId,
              kinds: ['library'],
              include_archived: false,
              requested_by: otherOwnerId,
              requested_at: '2026-12-19T10:00:00Z',
              state: 'ready',
              ready_at: '2026-12-19T10:05:00Z',
              expires_at: '2026-12-26T10:05:00Z',
              size_bytes: 2048,
            },
            {
              id: exportId,
              kinds: ['offers'],
              include_archived: true,
              requested_by: testUser.id,
              requested_at: '2026-12-27T11:30:00Z',
              state: 'failed',
              ready_at: null,
              expires_at: null,
              size_bytes: null,
            },
          ]),
          '/rest/v1/subscriptions': () => [],
          '/rest/v1/profiles': (call) => {
            expect(call.url.searchParams.get('user_id')).toBe(`eq.${testUser.id}`);
            return [{ full_name: 'Olga Popescu' }];
          },
        }
      );

      const response = await apiRequest('/organization/exports/current', {}, ownerBindings());
      expect(response.status).toBe(200);
      expect(currentOrganizationExportResponseSchema.parse(await response.json())).toEqual({
        archive: {
          id: exportId,
          state: 'failed',
          choice: { kinds: ['offers'], includeArchived: true },
          requestedByName: 'Olga Popescu',
          requestedByMe: true,
          requestedAt: '2026-12-27T11:30:00.000Z',
        },
      });
    });
  });

  describe('POST /organization/exports', () => {
    it('refuses with 409 export_in_progress when an archive is already preparing', async () => {
      mockMember(
        { role: 'owner' },
        {
          'GET /rest/v1/clients': () => [],
          'POST /rest/v1/rpc/create_organization_export': () =>
            databaseError('23505', 'duplicate key value violates unique constraint', 409),
        }
      );

      const response = await apiRequest(
        '/organization/exports',
        { method: 'POST', body: validBody },
        ownerBindings()
      );

      expect(response.status).toBe(409);
      expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('export_in_progress');
    });

    it('leaves any existing ready archive intact, attributes x-audit-actor, plans slices and sends queue messages (including while read-only)', async () => {
      const { queue, sent } = makeQueue();
      let rpcArgs: Record<string, unknown> | undefined;
      const partIds = [
        'aaaaaaaa-0000-4000-8000-000000000001',
        'aaaaaaaa-0000-4000-8000-000000000002',
        'aaaaaaaa-0000-4000-8000-000000000003',
        'aaaaaaaa-0000-4000-8000-000000000004',
      ];

      mockMember(
        { role: 'owner', access: 'read_only' },
        {
          'GET /rest/v1/clients': (call) => {
            expect(call.url.searchParams.get('stage')).toBe('eq.client');
            expect(call.url.searchParams.get('archived_at')).toBe('is.null');
            return [
              { id: client2Id, legal_name: 'Zeta S.R.L.', cui: '222', archived_at: null },
              { id: clientId, legal_name: 'Alfa S.R.L.', cui: '111', archived_at: null },
            ];
          },
          'POST /rest/v1/rpc/create_organization_export': (call) => {
            expect(call.secret).toBe(true);
            expect(call.headers.get(auditActorHeader)).toBe(testUser.id);
            rpcArgs = call.body as Record<string, unknown>;
            return [
              {
                export_id: exportId,
                requested_at: '2026-12-20T12:00:00Z',
                part_ids: partIds,
              },
            ];
          },
          'GET /rest/v1/profiles': () => [{ full_name: 'Olga Popescu' }],
        }
      );

      const response = await apiRequest(
        '/organization/exports',
        {
          method: 'POST',
          body: { kinds: ['client_documentation', 'library', 'invoices'], includeArchived: false },
        },
        ownerBindings(queue)
      );

      expect(response.status).toBe(202);
      expect(organizationExportResponseSchema.parse(await response.json())).toEqual({
        archive: {
          id: exportId,
          state: 'preparing',
          choice: {
            kinds: ['client_documentation', 'library', 'invoices'],
            includeArchived: false,
          },
          requestedByName: 'Olga Popescu',
          requestedByMe: true,
          requestedAt: '2026-12-20T12:00:00.000Z',
        },
      });

      expect(rpcArgs).toEqual({
        p_organization_id: testOrganizationId,
        p_kinds: ['client_documentation', 'library', 'invoices'],
        p_include_archived: false,
        p_requested_by: testUser.id,
        p_parts: [
          {
            slice_kind: 'client',
            client_id: clientId,
            folder_name: 'Clienți/Alfa S.R.L',
            part_order: 0,
          },
          {
            slice_kind: 'client',
            client_id: client2Id,
            folder_name: 'Clienți/Zeta S.R.L',
            part_order: 1,
          },
          { slice_kind: 'library', client_id: null, folder_name: null, part_order: 2 },
          { slice_kind: 'invoices', client_id: null, folder_name: null, part_order: 3 },
        ],
      });
      expect(callsTo('/storage/v1/object/organization-exports', 'DELETE')).toHaveLength(0);
      expect(callsTo('/rest/v1/organization_exports', 'PATCH')).toHaveLength(0);
      expect(sent).toEqual(partIds.map((partId) => ({ type: 'slice', exportId, partId })));
    });

    it('sends a join message directly when there are zero slices to process', async () => {
      const { queue, sent } = makeQueue();

      mockMember(
        { role: 'owner' },
        {
          'GET /rest/v1/clients': () => [],
          'POST /rest/v1/rpc/create_organization_export': () => [
            {
              export_id: exportId,
              requested_at: '2026-12-20T12:00:00Z',
              part_ids: [],
            },
          ],
          'GET /rest/v1/profiles': () => [],
        }
      );

      const response = await apiRequest(
        '/organization/exports',
        { method: 'POST', body: { kinds: ['client_documentation'], includeArchived: false } },
        ownerBindings(queue)
      );

      expect(response.status).toBe(202);
      expect(sent).toEqual([{ type: 'join', exportId }]);
    });

    it('still answers 202 when queue publishing fails after the database commit', async () => {
      const errored = vi.spyOn(console, 'error').mockImplementation(() => {});
      const brokenQueue: OrganizationExportQueue = {
        send: async () => {
          throw new Error('queue unavailable');
        },
        sendBatch: async () => {
          throw new Error('queue unavailable');
        },
      };

      mockMember(
        { role: 'owner' },
        {
          'POST /rest/v1/rpc/create_organization_export': () => [
            {
              export_id: exportId,
              requested_at: '2026-12-20T12:00:00Z',
              part_ids: ['aaaaaaaa-0000-4000-8000-000000000001'],
            },
          ],
          'GET /rest/v1/profiles': () => [{ full_name: 'Olga Popescu' }],
        }
      );

      const response = await apiRequest(
        '/organization/exports',
        { method: 'POST', body: { kinds: ['library'], includeArchived: false } },
        ownerBindings(brokenQueue)
      );

      expect(response.status).toBe(202);
      expect(errored).toHaveBeenCalledWith(expect.stringContaining('not sent immediately'));
      errored.mockRestore();
    });
  });

  describe('GET /organization/exports/:exportId/download', () => {
    it('returns 404 when the export does not exist', async () => {
      mockMember(
        { role: 'owner' },
        {
          '/rest/v1/organization_exports': () => [],
          '/rest/v1/subscriptions': () => [],
          '/rest/v1/organizations': () => [{ name: 'Prevenire Plus SRL' }],
        }
      );

      const response = await apiRequest(
        `/organization/exports/${exportId}/download`,
        {},
        ownerBindings()
      );
      expect(response.status).toBe(404);
    });

    it('returns 409 export_not_ready while preparing', async () => {
      mockMember(
        { role: 'owner' },
        {
          '/rest/v1/organization_exports': () => [
            {
              id: exportId,
              state: 'preparing',
              ready_at: null,
              expires_at: null,
              storage_path: null,
            },
          ],
          '/rest/v1/subscriptions': () => [],
          '/rest/v1/organizations': () => [{ name: 'Prevenire Plus SRL' }],
        }
      );

      const response = await apiRequest(
        `/organization/exports/${exportId}/download`,
        {},
        ownerBindings()
      );
      expect(response.status).toBe(409);
      expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('export_not_ready');
    });

    it('returns 409 export_expired for a replaced (expired) archive', async () => {
      mockMember(
        { role: 'owner' },
        {
          '/rest/v1/organization_exports': () => [
            {
              id: oldExportId,
              state: 'expired',
              ready_at: '2026-12-20T10:15:00Z',
              expires_at: '2026-12-27T10:15:00Z',
              storage_path: `archives/${oldExportId}/archive.zip`,
            },
          ],
          '/rest/v1/subscriptions': () => [],
          '/rest/v1/organizations': () => [{ name: 'Prevenire Plus SRL' }],
        }
      );

      const response = await apiRequest(
        `/organization/exports/${oldExportId}/download`,
        {},
        ownerBindings()
      );
      expect(response.status).toBe(409);
      expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('export_expired');
    });

    it('returns 409 export_expired when past the read-only deletion date at request time', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-22T12:00:01.000Z'));

      mockMember(
        { role: 'owner', access: 'read_only' },
        {
          '/rest/v1/organization_exports': () => [
            {
              id: exportId,
              state: 'ready',
              ready_at: '2026-12-20T10:15:00Z',
              expires_at: '2026-12-27T10:15:00Z',
              storage_path: `archives/${exportId}/archive.zip`,
            },
          ],
          '/rest/v1/subscriptions': () => [{ access_until: '2026-11-22T12:00:00Z' }],
          '/rest/v1/organizations': () => [{ name: 'Prevenire Plus SRL' }],
        }
      );

      const response = await apiRequest(
        `/organization/exports/${exportId}/download`,
        {},
        ownerBindings()
      );
      expect(response.status).toBe(409);
      expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('export_expired');
    });

    it('returns a 60-second signed Storage download URL under the archive file name', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-21T09:00:00.000Z'));

      let signedPayload: unknown;
      mockMember(
        { role: 'owner' },
        {
          '/rest/v1/organization_exports': (call) => {
            expect(call.secret).toBe(true);
            return [
              {
                id: exportId,
                state: 'ready',
                ready_at: '2026-12-20T10:15:00Z',
                expires_at: '2026-12-27T10:15:00Z',
                storage_path: `archives/${exportId}/archive.zip`,
              },
            ];
          },
          '/rest/v1/subscriptions': () => [],
          '/rest/v1/organizations': () => [{ name: 'Prevenire Plus S.R.L.' }],
          [`POST /storage/v1/object/sign/organization-exports/archives/${exportId}/archive.zip`]: (
            call
          ) => {
            expect(call.secret).toBe(true);
            signedPayload = call.body;
            return {
              signedURL: `/object/sign/organization-exports/archives/${exportId}/archive.zip?token=tok`,
            };
          },
        }
      );

      const response = await apiRequest(
        `/organization/exports/${exportId}/download`,
        {},
        ownerBindings()
      );

      expect(response.status).toBe(200);
      const parsed = organizationExportDownloadSchema.parse(await response.json());
      expect(parsed.fileName).toBe('Prevenire Plus S.R.L - arhivă 20.12.2026.zip');
      const signedUrl = new URL(parsed.url);
      expect(signedUrl.searchParams.get('token')).toBe('tok');
      expect(parsed.url).not.toContain('%25');
      expect(signedUrl.searchParams.get('download')).toBe(
        'Prevenire Plus S.R.L - arhivă 20.12.2026.zip'
      );
      expect(signedPayload).toEqual({ expiresIn: 60 });
    });
  });
});

describe('portal employee archive route', () => {
  it('refuses an account that is not a participant with 403', async () => {
    mockParticipations([]);

    const response = await apiRequest(`/portal/participants/${employeeParticipantId}/archive`, {
      client: 'portal',
    });

    expect(response.status).toBe(403);
  });

  it('refuses a client administrator who is not an employee with 404', async () => {
    mockParticipations([participation(administratorParticipantId, 'client_administrator', null)]);

    const response = await apiRequest(
      `/portal/participants/${administratorParticipantId}/archive`,
      { client: 'portal' }
    );

    expect(response.status).toBe(404);
  });

  it('refuses a participation belonging to someone else with 404', async () => {
    mockParticipations([participation(employeeParticipantId, 'employee', employeeId)]);

    const response = await apiRequest(`/portal/participants/${strangerParticipantId}/archive`, {
      client: 'portal',
    });

    expect(response.status).toBe(404);
  });

  it('answers 501 not_implemented for an employee participant (including while read-only)', async () => {
    mockParticipations([participation(employeeParticipantId, 'employee', employeeId, 'read_only')]);

    const response = await apiRequest(`/portal/participants/${employeeParticipantId}/archive`, {
      client: 'portal',
    });

    expect(response.status).toBe(501);
    expect(apiErrorResponseSchema.parse(await response.json())).toMatchObject({
      error: 'not_implemented',
      reason: 'not_implemented',
    });
  });

  it('answers 501 not_implemented for a client administrator who is also an employee', async () => {
    mockParticipations([
      participation(administratorEmployeeParticipantId, 'client_administrator', employeeId),
    ]);

    const response = await apiRequest(
      `/portal/participants/${administratorEmployeeParticipantId}/archive`,
      { client: 'portal' }
    );

    expect(response.status).toBe(501);
    expect(apiErrorResponseSchema.parse(await response.json())).toMatchObject({
      error: 'not_implemented',
      reason: 'not_implemented',
    });
  });
});
