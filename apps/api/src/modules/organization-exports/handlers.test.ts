import {
  type AccessLevel,
  apiErrorResponseSchema,
  defaultOrganizationExportKinds,
  type OrganizationRole,
} from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { apiRequest } from '../../test/request';
import {
  membershipRow,
  mockUpstream,
  routeUpstream,
  signedInUserRoutes,
  stubFetch,
  testOrganizationId,
  testUser,
} from '../../test/upstream';

stubFetch();

const exportId = '11111111-1111-4111-8111-111111111111';
const employeeParticipantId = '88888888-0000-4000-8000-000000000001';
const administratorParticipantId = '88888888-0000-4000-8000-000000000002';
const administratorEmployeeParticipantId = '88888888-0000-4000-8000-000000000003';
const strangerParticipantId = '88888888-0000-4000-8000-000000000009';
const clientId = 'c1c1c1c1-0000-4000-8000-000000000001';
const employeeId = 'e1e1e1e1-0000-4000-8000-000000000001';

const validBody = { kinds: [...defaultOrganizationExportKinds] };

function mockMember({
  role = 'owner',
  access = 'full',
  userId = testUser.id,
}: {
  role?: OrganizationRole;
  access?: AccessLevel;
  userId?: string;
} = {}) {
  mockUpstream({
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

describe('organization exports routes', () => {
  it.each([
    ['GET', '/organization/exports/current', undefined],
    ['POST', '/organization/exports', validBody],
    ['GET', `/organization/exports/${exportId}/download`, undefined],
  ] as const)('refuses a specialist on %s %s with 403', async (method, path, body) => {
    mockMember({ role: 'specialist' });

    const response = await apiRequest(path, { method, body });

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

      const response = await apiRequest(path, { method, body });

      expect(response.status).toBe(403);
    }
  );

  it.each([
    ['GET', '/organization/exports/current', undefined],
    ['POST', '/organization/exports', validBody],
    ['GET', `/organization/exports/${exportId}/download`, undefined],
  ] as const)('answers 501 not_implemented for an owner on %s %s', async (method, path, body) => {
    mockMember({ role: 'owner' });

    const response = await apiRequest(path, { method, body });

    expect(response.status).toBe(501);
    expect(apiErrorResponseSchema.parse(await response.json())).toMatchObject({
      error: 'not_implemented',
      reason: 'not_implemented',
    });
  });

  it('validates the request body before reaching the stub handler', async () => {
    mockMember({ role: 'owner' });

    const response = await apiRequest('/organization/exports', {
      method: 'POST',
      body: { kinds: [] },
    });

    expect(response.status).toBe(400);
    expect(apiErrorResponseSchema.parse(await response.json()).error).toBe('validation_error');
  });

  it('allows an owner in read-only access to request an export (501, not read_only)', async () => {
    mockMember({ role: 'owner', access: 'read_only' });

    const response = await apiRequest('/organization/exports', {
      method: 'POST',
      body: validBody,
    });

    expect(response.status).toBe(501);
    const body = apiErrorResponseSchema.parse(await response.json());
    expect(body.reason).toBe('not_implemented');
    expect(body.reason).not.toBe('read_only');
  });

  it('refuses requesting and downloading during impersonation, while allowing reads', async () => {
    mockMember({ role: 'owner', userId: '22222222-2222-4222-8222-222222222222' });

    const requestResponse = await apiRequest('/organization/exports', {
      method: 'POST',
      body: validBody,
    });
    expect(requestResponse.status).toBe(403);
    expect(apiErrorResponseSchema.parse(await requestResponse.json()).reason).toBe(
      'impersonation_refused'
    );

    const downloadResponse = await apiRequest(`/organization/exports/${exportId}/download`, {
      method: 'GET',
    });
    expect(downloadResponse.status).toBe(403);
    expect(apiErrorResponseSchema.parse(await downloadResponse.json()).reason).toBe(
      'impersonation_refused'
    );

    const currentResponse = await apiRequest('/organization/exports/current', { method: 'GET' });
    expect(currentResponse.status).toBe(501);
    expect(apiErrorResponseSchema.parse(await currentResponse.json()).reason).toBe(
      'not_implemented'
    );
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
