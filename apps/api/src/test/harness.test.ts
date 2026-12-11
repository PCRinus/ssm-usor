import { clientContract, clientContractHeader } from '@ssm-usor/contracts';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';

import { testJwks } from '../lib/access-token.fixture';
import { apiRequest, type ApiRequestInit, testAccessToken } from './request';
import {
  authUserRoutes,
  callsTo,
  fetchMock,
  membershipRow,
  mockUpstream,
  routeUpstream,
  stubFetch,
  testOrganizationId,
  testSecretKey,
  testUser,
  upstreamCalls,
} from './upstream';

stubFetch();

describe('mockUpstream', () => {
  it('answers the signing keys and a writable membership unless a layer replaces them', async () => {
    mockUpstream();

    const keys = await (
      await fetch('https://example.supabase.co/auth/v1/.well-known/jwks.json')
    ).json();
    const membership = await (
      await fetch('https://example.supabase.co/rest/v1/rpc/current_membership', { method: 'POST' })
    ).json();

    expect(keys).toEqual(testJwks);
    expect(membership).toEqual([
      {
        user_id: testUser.id,
        organization_id: testOrganizationId,
        role: 'specialist',
        access: 'full',
      },
    ]);
  });

  it('lets an earlier layer win, even a bare path over a later layer’s method route', async () => {
    mockUpstream(
      { '/rest/v1/clients': () => ['test'] },
      { 'GET /rest/v1/clients': () => ['module'], 'GET /rest/v1/employees': () => ['module'] }
    );

    expect(await (await fetch('https://example.supabase.co/rest/v1/clients')).json()).toEqual([
      'test',
    ]);
    expect(await (await fetch('https://example.supabase.co/rest/v1/employees')).json()).toEqual([
      'module',
    ]);
  });

  it('routes a path under a prefix, preferring an exact path, then the longest prefix, then a method', async () => {
    mockUpstream({
      'POST /storage/v1/object/*': () => ['post'],
      '/storage/v1/object/*': () => ['any'],
      '/storage/v1/object/sign/*': () => ['sign'],
      '/storage/v1/object/sign/a.pdf': () => ['exact'],
    });
    const answer = async (path: string, method = 'GET') =>
      (await fetch(`https://example.supabase.co${path}`, { method })).json();

    expect(await answer('/storage/v1/object/sign/a.pdf', 'POST')).toEqual(['exact']);
    expect(await answer('/storage/v1/object/sign/b.pdf', 'POST')).toEqual(['sign']);
    expect(await answer('/storage/v1/object/files/b.pdf', 'POST')).toEqual(['post']);
    expect(await answer('/storage/v1/object/files/b.pdf')).toEqual(['any']);
    await expect(fetch('https://example.supabase.co/storage/v1/objects')).rejects.toThrow(
      'Unexpected upstream request'
    );
  });

  it('leaves a call a route answers undefined to the later layers', async () => {
    mockUpstream(
      { '/*': ({ url }) => (url.pathname === '/rest/v1/clients' ? ['test'] : undefined) },
      { '/rest/v1/employees': () => ['module'] }
    );
    const answer = async (path: string) =>
      (await fetch(`https://example.supabase.co${path}`)).json();

    expect(await answer('/rest/v1/clients')).toEqual(['test']);
    expect(await answer('/rest/v1/employees')).toEqual(['module']);
    expect(await answer('/auth/v1/.well-known/jwks.json')).toEqual(testJwks);
    await expect(fetch('https://example.supabase.co/rest/v1/sites')).rejects.toThrow(
      'Unexpected upstream request: GET https://example.supabase.co/rest/v1/sites'
    );
  });

  it('refuses an exact route that answers undefined, rather than falling through', async () => {
    mockUpstream({ '/rest/v1/rpc/current_membership': () => undefined });

    await expect(
      fetch('https://example.supabase.co/rest/v1/rpc/current_membership', { method: 'POST' })
    ).rejects.toThrow('The route for POST /rest/v1/rpc/current_membership answered undefined');
  });

  it('hands a route the request init as the caller sent it', async () => {
    const form = new FormData();
    mockUpstream({ 'POST /storage/v1/object/files': ({ init }) => [init?.body === form] });

    const response = await fetch('https://example.supabase.co/storage/v1/object/files', {
      method: 'POST',
      body: form,
    });

    expect(await response.json()).toEqual([true]);
  });

  it('answers one object when supabase-js asks for one, and PGRST116 when there is none', async () => {
    mockUpstream({
      '/rest/v1/clients': () => [{ id: 'a' }, { id: 'b' }],
      '/rest/v1/employees': () => [],
    });
    const asOne = { headers: { Accept: 'application/vnd.pgrst.object+json' } };

    const one = await fetch('https://example.supabase.co/rest/v1/clients', asOne);
    const none = await fetch('https://example.supabase.co/rest/v1/employees', asOne);
    const list = await fetch('https://example.supabase.co/rest/v1/employees');

    expect(await one.json()).toEqual({ id: 'a' });
    expect(none.status).toBe(406);
    expect(await none.json()).toMatchObject({ code: 'PGRST116' });
    expect(await list.json()).toEqual([]);
  });

  it('answers only the given layers through routeUpstream', async () => {
    routeUpstream(authUserRoutes);

    expect(await (await fetch('https://example.supabase.co/auth/v1/user')).json()).toEqual(
      testUser
    );
    await expect(
      fetch('https://example.supabase.co/rest/v1/rpc/current_membership', { method: 'POST' })
    ).rejects.toThrow('Unexpected upstream request');
  });

  it('does not answer Supabase Auth’s user, which the public app never asks for', async () => {
    mockUpstream();

    await expect(fetch('https://example.supabase.co/auth/v1/user')).rejects.toThrow(
      'Unexpected upstream request'
    );
  });

  it('refuses a request no layer routes', async () => {
    mockUpstream();

    await expect(fetch('https://example.supabase.co/rest/v1/clients')).rejects.toThrow(
      'Unexpected upstream request: GET https://example.supabase.co/rest/v1/clients'
    );
  });

  it('records each call with its parsed body and whether it used the secret key', async () => {
    mockUpstream({ 'POST /rest/v1/clients': () => new Response(null, { status: 201 }) });

    await fetch('https://example.supabase.co/rest/v1/clients', {
      method: 'POST',
      headers: { Authorization: `Bearer ${testSecretKey}` },
      body: JSON.stringify({ name: 'Ana' }),
    });
    await fetch('https://example.supabase.co/rest/v1/clients', { method: 'POST', body: 'a=b' });

    const calls = callsTo('/rest/v1/clients', 'POST');
    expect(calls.map(({ body, secret }) => ({ body, secret }))).toEqual([
      { body: { name: 'Ana' }, secret: true },
      { body: 'a=b', secret: false },
    ]);
    expect(callsTo('/rest/v1/clients', 'GET')).toEqual([]);
    expect(upstreamCalls().map(({ method, url }) => `${method} ${url.pathname}`)).toEqual([
      'POST /rest/v1/clients',
      'POST /rest/v1/clients',
    ]);
  });

  it('reads the method and URL of a Request', async () => {
    mockUpstream({ 'DELETE /rest/v1/clients': () => new Response(null, { status: 204 }) });

    await fetch(new Request('https://example.supabase.co/rest/v1/clients', { method: 'DELETE' }));

    expect(callsTo('/rest/v1/clients', 'DELETE')).toHaveLength(1);
  });
});

describe('membershipRow', () => {
  it('takes the role and access a test needs', () => {
    expect(membershipRow({ role: 'owner', access: 'read_only' })).toMatchObject({
      role: 'owner',
      access: 'read_only',
    });
  });
});

describe('apiRequest', () => {
  const echoed = async (init: ApiRequestInit = {}) => {
    const app = new Hono();
    app.post('/echo', async (c) =>
      c.json({
        authorization: c.req.header('Authorization') ?? null,
        contract: c.req.header(clientContractHeader) ?? null,
        contentType: c.req.header('Content-Type') ?? null,
        body: await c.req.text(),
      })
    );
    return (await apiRequest('/echo', { method: 'POST', app, ...init })).json();
  };

  it('sends the token, the app contract and a plain object as JSON', async () => {
    expect(await echoed({ body: { name: 'Ana' } })).toEqual({
      authorization: `Bearer ${testAccessToken}`,
      contract: clientContract('app'),
      contentType: 'application/json',
      body: '{"name":"Ana"}',
    });
  });

  it('sends the portal contract for the portal, and leaves out what a test turns off', async () => {
    expect(await echoed({ client: 'portal' })).toMatchObject({
      contract: clientContract('portal'),
    });
    expect(await echoed({ client: null, token: null })).toMatchObject({
      authorization: null,
      contract: null,
    });
  });

  it('sends a string body as it is, with the content type the test gives', async () => {
    expect(await echoed({ body: 'a=b', headers: { 'Content-Type': 'text/plain' } })).toMatchObject({
      contentType: 'text/plain',
      body: 'a=b',
    });
  });

  it('reaches a handler, which forwards the access token upstream', async () => {
    mockUpstream({
      '/rest/v1/dashboard_summary': () => [],
      '/rest/v1/rpc/dashboard_employees_at_month_ends': () => [],
      '/rest/v1/signature_requests': () => [],
      '/rest/v1/work_accident_cases': () => [],
      '/rest/v1/organizations': () => [{ created_at: new Date().toISOString() }],
      '/rest/v1/itm_reports': () => [],
    });

    const response = await apiRequest('/dashboard/summary');

    expect(response.status).toBe(200);
    expect(callsTo('/auth/v1/user')).toEqual([]);
    const [membership] = callsTo('/rest/v1/rpc/current_membership');
    expect(membership!.headers.get('Authorization')).toBe(`Bearer ${testAccessToken}`);
  });

  it('lets a test send its own contract header', async () => {
    const response = await apiRequest('/me', {
      headers: { [clientContractHeader]: 'app:0000000000000000' },
    });

    expect(response.status).toBe(426);
  });

  it('sends no token when a test asks for none', async () => {
    const response = await apiRequest('/me', { token: null });

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
