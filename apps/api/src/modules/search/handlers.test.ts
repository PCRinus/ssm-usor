import { apiErrorResponseSchema, searchResponseSchema } from '@ssm-usor/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiRequest, testAccessToken } from '../../test/request';
import {
  callsTo,
  databaseError,
  membershipRow,
  mockUpstream as mockSignedInUpstream,
  stubFetch,
  testEnv,
  type UpstreamCall,
} from '../../test/upstream';

const env = testEnv({ CORS_ORIGINS: 'http://localhost:5173, https://app.ssmusor.ro' });

const clientId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const offerId = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e';
const employeeId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

const rpcPayload = {
  clients: {
    items: [
      {
        id: clientId,
        legal_name: 'Șantierul Naval SA',
        cui: '1590082',
        vat_payer: true,
        locality: 'Constanța',
        current_employee_count: 14,
        archived: false,
      },
    ],
    more: true,
  },
  offers: {
    items: [
      {
        id: offerId,
        legal_name: 'Șantierul Nord SRL',
        cui: '14399840',
        vat_payer: false,
        locality: null,
        archived: true,
      },
    ],
    more: false,
  },
  employees: {
    items: [
      {
        id: employeeId,
        client_id: clientId,
        client_legal_name: 'Șantierul Naval SA',
        last_name: 'Țăranu',
        first_name: 'Ștefan',
        job_title: 'Sudor',
        employee_number: 'A-17',
        former: true,
        client_archived: false,
      },
    ],
    more: false,
  },
};

type Handler = (call: UpstreamCall) => unknown;

function mockUpstream(handlers: Partial<Record<'membership' | 'searchRecords', Handler>> = {}) {
  mockSignedInUpstream({
    '/rest/v1/rpc/current_membership': (call) =>
      handlers.membership?.(call) ?? [membershipRow({ role: 'owner' })],
    '/rest/v1/rpc/search_records': (call) => handlers.searchRecords?.(call) ?? rpcPayload,
  });
}

const request = (path: string, token: string | null = testAccessToken) =>
  apiRequest(path, { token }, env);

stubFetch();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /search', () => {
  it('folds client and worker terms separately, calls search_records with the caller token, and maps the result', async () => {
    mockUpstream();
    const response = await request(
      `/search?q=${encodeURIComponent('  S.C. Șantierul  RO 1590082 SRL ')}`
    );
    expect(response.status).toBe(200);
    expect(searchResponseSchema.parse(await response.json())).toEqual({
      clients: {
        items: [
          {
            id: clientId,
            legalName: 'Șantierul Naval SA',
            cui: '1590082',
            vatPayer: true,
            locality: 'Constanța',
            currentEmployeeCount: 14,
            archived: false,
          },
        ],
        more: true,
      },
      offers: {
        items: [
          {
            id: offerId,
            legalName: 'Șantierul Nord SRL',
            cui: '14399840',
            vatPayer: false,
            locality: null,
            archived: true,
          },
        ],
        more: false,
      },
      employees: {
        items: [
          {
            id: employeeId,
            clientId,
            clientLegalName: 'Șantierul Naval SA',
            lastName: 'Țăranu',
            firstName: 'Ștefan',
            jobTitle: 'Sudor',
            employeeNumber: 'A-17',
            former: true,
            clientArchived: false,
          },
        ],
        more: false,
      },
    });
    const [call] = callsTo('/rest/v1/rpc/search_records', 'POST');
    expect(call).toBeDefined();
    expect(call!.secret).toBe(false);
    expect(call!.headers.get('Authorization')).toBe(`Bearer ${testAccessToken}`);
    expect(call!.body).toEqual({
      p_client_terms: ['santierul', '1590082'],
      p_employee_terms: ['s', 'c', 'santierul', 'ro', '1590082', 'srl'],
    });
  });

  it('returns empty groups without calling the database when the query folds to no terms', async () => {
    mockUpstream();
    const response = await request(`/search?q=${encodeURIComponent('---')}`);
    expect(response.status).toBe(200);
    expect(searchResponseSchema.parse(await response.json())).toEqual({
      clients: { items: [], more: false },
      offers: { items: [], more: false },
      employees: { items: [], more: false },
    });
    expect(callsTo('/rest/v1/rpc/search_records', 'POST')).toHaveLength(0);
  });

  it('refuses queries shorter than 3 characters or longer than 100', async () => {
    mockUpstream();
    const short = await request('/search?q=ab');
    expect(short.status).toBe(400);
    expect(apiErrorResponseSchema.parse(await short.json()).error).toBe('validation_error');

    const long = await request(`/search?q=${'a'.repeat(101)}`);
    expect(long.status).toBe(400);
    expect(apiErrorResponseSchema.parse(await long.json()).error).toBe('validation_error');

    expect(callsTo('/rest/v1/rpc/search_records', 'POST')).toHaveLength(0);
  });

  it('requires authentication and a membership', async () => {
    const unauthenticated = await request('/search?q=popescu', null);
    expect(unauthenticated.status).toBe(401);

    mockUpstream({ membership: () => [] });
    const noMember = await request('/search?q=popescu');
    expect(noMember.status).toBe(403);
  });

  it('translates database errors without leaking details', async () => {
    mockUpstream({
      searchRecords: () =>
        databaseError('57014', 'canceling statement due to statement timeout', 500),
    });
    const response = await request('/search?q=popescu');
    expect(response.status).toBe(500);
    expect(apiErrorResponseSchema.parse(await response.json()).error).toBe('internal_error');
  });
});
