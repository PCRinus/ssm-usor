import type { AdminNumbers } from '@ssm-usor/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAdminApp } from '../../admin-app';
import { accessTokenAt } from '../../lib/access-token.fixture';
import { apiRequest } from '../../test/request';
import {
  routeUpstream,
  stubFetch,
  testEnv,
  testSecretKey,
  testUser,
  upstreamCalls,
} from '../../test/upstream';

const admin = { ...testUser, app_metadata: { provider: 'email', role: 'admin' } };
const env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey });
const token = accessTokenAt('aal2', admin.id);

const numbers: AdminNumbers = {
  tests: 4,
  organizations: {
    trial: 3,
    planChosen: 1,
    paying: 2,
    pastDue: 0,
    trialOver: 1,
    canceled: 0,
    noSubscription: 0,
  },
  payingByPlan: { start: 1, profesional: 1, enterprise: 0 },
  newByWeek: [{ week: '2026-12-21', created: 2, observed: 0, started: 0 }],
  trials: { ended: 3, converted: 2, paidLater: 0 },
  repeatUse: [{ feature: 'documents', usedBefore: 3, usedAgain: 2, usedRecently: 5 }],
  signing: { signed: 9, partlySigned: 1, nothingSigned: 0, wrongCode: 1, notEntered: 2 },
};

let user: object = admin;
let answer: unknown = numbers;

const request = (path: string) =>
  apiRequest(path, { app: createAdminApp(), token, client: null }, env);
const rpcCalls = () =>
  upstreamCalls().filter((call) => call.url.pathname === '/rest/v1/rpc/admin_business_numbers');

stubFetch();

beforeEach(() => {
  user = admin;
  answer = numbers;
  routeUpstream({
    '/auth/v1/user': () => Response.json(user),
    '/rest/v1/rpc/admin_business_numbers': () => Response.json(answer),
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /admin/numbers', () => {
  it('refuses a member without the admin claim before reading anything', async () => {
    user = { ...admin, app_metadata: { provider: 'email' } };
    expect((await request('/admin/numbers')).status).toBe(403);
    expect(rpcCalls()).toEqual([]);
  });

  it('answers the totals without the test organizations', async () => {
    const response = await request('/admin/numbers');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(numbers);
    expect(rpcCalls()).toMatchObject([{ secret: true, body: { p_include_tests: false } }]);
  });

  it('counts the test organizations when asked, and refuses another value', async () => {
    expect((await request('/admin/numbers?includeTests=true')).status).toBe(200);
    expect(rpcCalls()).toMatchObject([{ body: { p_include_tests: true } }]);
    expect((await request('/admin/numbers?includeTests=maybe')).status).toBe(400);
  });

  it('fails rather than pass on an answer of another shape', async () => {
    answer = { ...numbers, trials: { ended: 3 } };
    expect((await request('/admin/numbers')).status).toBe(500);
  });
});
