import { statementIdReadLimits, trialCredits } from '@ssm-usor/contracts';
import { describe, expect, it, vi } from 'vitest';

import { apiRequest, type ApiRequestInit } from '../../test/request';
import {
  callsTo,
  routeUpstream,
  signedInUserRoutes,
  stubFetch,
  testEnv,
  testSecretKey,
  type UpstreamRoutes,
} from '../../test/upstream';

const participantId = 'c0d8cdbb-4115-4def-b437-335738d3eebb';
const organizationId = '5ecccfa5-c44c-4877-b435-7441f0a35042';
const employeeId = '6b3ee49d-9e22-4e15-8393-5fc91a0b0fc2';
const clientId = '15474c08-1517-4ce3-b18b-474fa595307a';
const statementId = 'e972a167-b091-4337-97ed-bc59c5ee5571';

const statementPath = '/rest/v1/work_accident_statements';
const chargePath = '/rest/v1/rpc/charge_credits';
const refundPath = '/rest/v1/rpc/refund_id_read_credits';
const storagePrefix = `${organizationId}/${clientId}/work-accidents/case/statements/${statementId}`;
const photoPath = `${storagePrefix}/id-photo`;
const storagePath = `/storage/v1/object/work-accident-statements/${photoPath}`;
const gateway = 'https://gateway.example/v1/account/ssm-usor';
const modelPath = '/v1/account/ssm-usor/compat/chat/completions';

const env = testEnv({
  SUPABASE_SECRET_KEY: testSecretKey,
  AI_GATEWAY_URL: gateway,
  AI_GATEWAY_TOKEN: 'gateway-token',
});

const participation = {
  participant_id: participantId,
  employee_id: employeeId,
  organization_id: organizationId,
  client_id: clientId,
  access: 'full',
  kind: 'employee',
};

const statement = {
  id: statementId,
  storage_prefix: storagePrefix,
  id_photo_path: null,
  id_document_type: null,
};

const oldCard = {
  format: 'old',
  series: ' zz ',
  number: '000321',
  issuer: ' SPCLEP Cluj-Napoca ',
  issuedOn: '2021-08-07',
};

const ok = (content = oldCard) =>
  Response.json({
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }],
  });

function mockUpstream(routes: UpstreamRoutes = {}) {
  routeUpstream(routes, signedInUserRoutes, {
    '/rest/v1/rpc/accept_participant_invitations': () => 0,
    '/rest/v1/rpc/current_participations': () => [participation],
    [statementPath]: () => [statement],
    [storagePath]: () => ({ Key: `work-accident-statements/${photoPath}` }),
    '/rest/v1/subscriptions': () => [],
    [chargePath]: () => [{ charged: 1, refused: false, balance: null, gift_left: 0 }],
    [refundPath]: () => 1,
    [modelPath]: () => ok(),
  });
}

const jpegSignature = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const heicSignature = Uint8Array.from([
  0,
  0,
  0,
  20,
  ...new TextEncoder().encode('ftypheic'),
  0,
  0,
  0,
  0,
  ...new TextEncoder().encode('heic'),
]);

const read = (init: ApiRequestInit = {}, bindings = env) =>
  apiRequest(
    `/portal/participants/${participantId}/work-accident-statements/${statementId}/read-id`,
    {
      client: 'portal',
      method: 'POST',
      body: jpegSignature,
      headers: { 'Content-Type': 'application/octet-stream' },
      ...init,
    },
    bindings
  );

stubFetch();

describe('readPortalStatementId', () => {
  it('requires a valid portal session', async () => {
    mockUpstream();
    expect((await read({ token: null })).status).toBe(401);
    expect(callsTo(statementPath)).toHaveLength(0);
    expect(callsTo(chargePath)).toHaveLength(0);
  });

  it('refuses a member account without a participation', async () => {
    mockUpstream({ '/rest/v1/rpc/current_participations': () => [] });
    expect((await read()).status).toBe(403);
    expect(callsTo(statementPath)).toHaveLength(0);
    expect(callsTo(chargePath)).toHaveLength(0);
  });

  it('refuses a client administrator without an employee record', async () => {
    mockUpstream({
      '/rest/v1/rpc/current_participations': () => [
        { ...participation, kind: 'client_administrator', employee_id: null },
      ],
    });
    expect((await read()).status).toBe(404);
    expect(callsTo(statementPath)).toHaveLength(0);
  });

  it('only looks up an open statement for the participant’s employee, client and organization', async () => {
    mockUpstream({ [statementPath]: () => [] });
    expect((await read()).status).toBe(404);
    expect(Object.fromEntries(callsTo(statementPath)[0]!.url.searchParams)).toMatchObject({
      id: `eq.${statementId}`,
      employee_id: `eq.${employeeId}`,
      organization_id: `eq.${organizationId}`,
      state: 'eq.requested',
      client_id: `eq.${clientId}`,
      id_photo_deleted_at: 'is.null',
      'work_accident_cases.start': 'eq.event',
      'work_accident_cases.ending': 'eq.none',
      'work_accident_cases.deleting_at': 'is.null',
      'work_accident_cases.itm_approval_received_on': 'is.null',
      'work_accident_cases.clients.archived_at': 'is.null',
    });
    expect(callsTo(chargePath)).toHaveLength(0);
    expect(callsTo(modelPath)).toHaveLength(0);
  });

  it.each(['passport', 'residence_permit'])('refuses to read a %s', async (idDocumentType) => {
    mockUpstream({ [statementPath]: () => [{ ...statement, id_document_type: idDocumentType }] });
    expect((await read()).status).toBe(422);
    expect(callsTo(chargePath)).toHaveLength(0);
    expect(callsTo(modelPath)).toHaveLength(0);
    expect(callsTo(storagePath)).toHaveLength(0);
  });

  it('charges a trial organization from its trial credits', async () => {
    const trialEndsAt = new Date(Date.now() + 10 * 86_400_000).toISOString();
    mockUpstream({
      '/rest/v1/subscriptions': () => [
        {
          plan: 'profesional',
          status: 'trialing',
          created_at: new Date(Date.now() - 86_400_000).toISOString(),
          trial_ends_at: trialEndsAt,
          stripe_subscription_id: null,
          stripe_customer_id: null,
          tester_allowances: false,
          first_paid_at: null,
          billing_anchor_at: null,
          current_period_end: null,
          employee_step: null,
        },
      ],
    });
    expect((await read()).status).toBe(200);
    expect(callsTo(chargePath)[0]?.body).toMatchObject({
      p_kind: 'id_read',
      p_allowance: trialCredits,
      p_period_end: trialEndsAt,
    });
  });

  it('charges one organization credit and reads the old card without logging or caching its payload', async () => {
    mockUpstream();
    const response = await read();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({
      documentType: 'ci',
      format: 'old',
      series: 'ZZ',
      number: '000321',
      issuer: 'SPCLEP Cluj-Napoca',
      issuedOn: '2021-08-07',
    });
    expect(callsTo(chargePath)).toHaveLength(1);
    expect(callsTo(chargePath)[0]?.body).toMatchObject({
      p_organization_id: organizationId,
      p_kind: 'id_read',
      p_credits: 1,
      p_import_id: null,
      p_require: true,
    });
    expect(callsTo(refundPath)).toHaveLength(0);
    const model = callsTo(modelPath)[0]!;
    expect(model.headers.get('cf-aig-collect-log')).toBe('false');
    expect(model.headers.get('cf-aig-collect-log-payload')).toBe('false');
    expect(model.headers.get('cf-aig-skip-cache')).toBe('true');
    expect(model.headers.get('cf-aig-metadata')).toBeNull();
    expect(model.body).toMatchObject({
      model: 'google-ai-studio/gemini-3.1-flash-lite',
      response_format: { type: 'json_schema' },
    });
    expect(callsTo(storagePath, 'POST')).toHaveLength(1);
    expect(callsTo(storagePath, 'POST')[0]).toMatchObject({ secret: true });
    expect(callsTo(statementPath, 'PATCH')[0]?.body).toEqual({ id_photo_path: photoPath });
  });

  it('replaces the statement photo in its existing slot', async () => {
    mockUpstream({ [statementPath]: () => [{ ...statement, id_photo_path: photoPath }] });
    expect((await read()).status).toBe(200);
    expect(callsTo(storagePath, 'POST')[0]?.headers.get('x-upsert')).toBe('true');
    expect(callsTo(statementPath, 'PATCH')).toHaveLength(0);
  });

  it('refunds the read if the statement closes while the model is reading', async () => {
    let lookups = 0;
    mockUpstream({ [statementPath]: () => (lookups++ === 0 ? [statement] : []) });
    expect((await read()).status).toBe(503);
    expect(callsTo(storagePath)).toHaveLength(0);
    expect(callsTo(refundPath)).toHaveLength(1);
  });

  it('maps the electronic card’s complete number and keeps unseen fields null', async () => {
    mockUpstream({
      [modelPath]: () =>
        ok({
          format: 'electronic',
          series: 'ZZ',
          number: 'RO 0000123',
          issuer: '',
          issuedOn: '',
        }),
    });
    const response = await read({ body: heicSignature, headers: { 'Content-Type': 'image/heic' } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      documentType: 'ci',
      format: 'electronic',
      series: null,
      number: 'RO0000123',
      issuer: null,
      issuedOn: null,
    });
    expect(JSON.stringify(callsTo(modelPath)[0]?.body)).toContain('data:image/heic;base64,');
  });

  it('refuses a read before sending the photo when credits run out', async () => {
    mockUpstream({ [chargePath]: () => [{ charged: 0, refused: true, balance: 0, gift_left: 0 }] });
    const response = await read();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      reason: 'credits_insufficient',
      credits: { needed: 1, left: 0 },
    });
    expect(callsTo(modelPath)).toHaveLength(0);
  });

  it('refuses oversized and unsupported uploads before charging', async () => {
    mockUpstream();
    const oversized = await read({ body: new Uint8Array(statementIdReadLimits.maxBytes + 1) });
    expect(oversized.status).toBe(422);
    expect(await oversized.json()).toMatchObject({ reason: 'statement_id_photo_too_large' });
    const notAnImage = await read({ body: 'not an image' });
    expect(notAnImage.status).toBe(422);
    expect(await notAnImage.json()).toMatchObject({ reason: 'statement_id_invalid_photo' });
    expect(callsTo(chargePath)).toHaveLength(0);
  });

  it('reports an unreadable card and gives back the credit', async () => {
    mockUpstream({
      [modelPath]: () => ok({ format: '', series: '', number: '', issuer: '', issuedOn: '' }),
    });
    const response = await read();
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      reason: 'statement_id_unreadable',
      creditsRefunded: true,
    });
    expect(callsTo(refundPath)[0]?.body).toEqual({ p_key: expect.stringMatching(/^id-read:/) });
    expect(callsTo(chargePath)[0]?.body).toMatchObject({
      p_key: (callsTo(refundPath)[0]?.body as { p_key: string }).p_key,
    });
  });

  it('gives back the credit without exposing a gateway error that quotes the photo', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mockUpstream({ [modelPath]: () => new Response('private mock payload', { status: 500 }) });
      const response = await read();
      expect(response.status).toBe(503);
      const body = await response.text();
      expect(JSON.parse(body)).toMatchObject({
        reason: 'statement_id_read_unavailable',
        creditsRefunded: true,
      });
      expect(body).not.toContain('private mock payload');
      expect(JSON.stringify(log.mock.calls)).not.toContain('private mock payload');
    } finally {
      log.mockRestore();
    }
  });
});
