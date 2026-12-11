import {
  extractionFailed,
  type ExtractorService,
  statementIdReadLimits,
  trialCredits,
} from '@ssm-usor/contracts';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../../app';
import { apiRequest, type ApiRequestInit } from '../../test/request';
import {
  callsTo,
  databaseError,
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
const chargePath = '/rest/v1/rpc/charge_statement_id_read';
const refundPath = '/rest/v1/rpc/refund_id_read_credits';
const telemetryPath = '/rest/v1/rpc/record_ai_reading_run';
const runsPath = '/rest/v1/ai_reading_runs';
const alertWebhook = 'https://discord.example/api/webhooks/1/alerts';
const alertWebhookPath = '/api/webhooks/1/alerts';
const storagePrefix = `${organizationId}/${clientId}/work-accidents/case/statements/${statementId}`;
const photoPath = `${storagePrefix}/id-photo`;
const storagePath = `/storage/v1/object/work-accident-statements/${photoPath}`;
const gateway = 'https://gateway.example/v1/account/ssm-usor';
const modelPath = '/v1/account/ssm-usor/compat/chat/completions';
const fallbackModelPath = '/v1/account/ssm-usor/openai/chat/completions';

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
  expiresOn: '2031-08-07',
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
    '/rest/v1/credit_entries': () => [],
    [chargePath]: () => 'charged',
    [refundPath]: () => 1,
    [telemetryPath]: () => ({ run_id: 'run-1', fallback_alert_claimed: false }),
    [runsPath]: () => [],
    [alertWebhookPath]: () => new Response(null, { status: 204 }),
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

const pdfScan = new TextEncoder().encode('%PDF-1.7 scan');

function scanBindings(pages: number, refusal?: string) {
  const pdfPageImage = vi.fn(async (_pdf: ArrayBuffer, page: number) => {
    if (refusal) throw new Error(`${extractionFailed}:${refusal}`);
    if (page > pages) throw new Error(`${extractionFailed}:page_out_of_range`);
    return new TextEncoder().encode(`page ${page}`).buffer as ArrayBuffer;
  });
  const bindings = {
    ...env,
    PDF_CONVERSION: 'service',
    EXTRACTOR: { pdfPageImage } as unknown as ExtractorService,
  } as typeof env;
  return { bindings, pdfPageImage };
}

const sentImages = () =>
  (
    callsTo(modelPath)[0]?.body as {
      messages: { role: string; content: unknown }[];
    }
  ).messages
    .filter((message) => message.role === 'user')
    .flatMap((message) => message.content as { image_url: { url: string } }[])
    .map((part) => part.image_url.url);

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

  it('only looks up an open statement for the participant’s employee, client and organization, never an art. 134 declaration', async () => {
    mockUpstream({ [statementPath]: () => [] });
    expect((await read()).status).toBe(404);
    expect(Object.fromEntries(callsTo(statementPath)[0]!.url.searchParams)).toMatchObject({
      id: `eq.${statementId}`,
      employee_id: `eq.${employeeId}`,
      organization_id: `eq.${organizationId}`,
      state: 'eq.requested',
      client_id: `eq.${clientId}`,
      id_photo_deleted_at: 'is.null',
      role: 'neq.medical_declaration',
      'work_accident_cases.ending': 'eq.none',
      'work_accident_cases.deleting_at': 'is.null',
      'work_accident_cases.itm_approval_received_on': 'is.null',
      'work_accident_cases.clients.archived_at': 'is.null',
    });
    expect(callsTo(chargePath)).toHaveLength(0);
    expect(callsTo(modelPath)).toHaveLength(0);
  });

  it('reads statements on cases started from a medical certificate', async () => {
    mockUpstream({
      [statementPath]: ({ url }) =>
        url.searchParams.has('work_accident_cases.start')
          ? []
          : [{ ...statement, work_accident_cases: { start: 'medical_certificate' } }],
    });
    expect((await read()).status).toBe(200);
  });

  it.each(['passport', 'residence_permit'])('refuses to read a %s', async (idDocumentType) => {
    mockUpstream({ [statementPath]: () => [{ ...statement, id_document_type: idDocumentType }] });
    const response = await read();
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ reason: 'statement_id_unsupported_document' });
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
      expiresOn: '2031-08-07',
      remainingReads: 4,
    });
    expect(callsTo(chargePath)).toHaveLength(1);
    expect(callsTo(chargePath)[0]?.body).toMatchObject({
      p_organization_id: organizationId,
      p_statement_id: statementId,
    });
    expect(callsTo(chargePath)[0]?.body).not.toHaveProperty('p_block_cents');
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
    expect(callsTo(storagePath, 'POST')[0]?.headers.get('x-upsert')).toBe('true');
    expect(callsTo(statementPath, 'PATCH')).toHaveLength(0);
  });

  it('upserts both photos when two reads start before the first photo has been stored', async () => {
    mockUpstream();
    const responses = await Promise.all([read(), read()]);
    expect(responses.map(({ status }) => status)).toEqual([200, 200]);
    expect(callsTo(storagePath, 'POST').map(({ headers }) => headers.get('x-upsert'))).toEqual([
      'true',
      'true',
    ]);
    expect(callsTo(refundPath)).toHaveLength(0);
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
          expiresOn: '2036-10-05',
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
      expiresOn: '2036-10-05',
      remainingReads: 4,
    });
    expect(JSON.stringify(callsTo(modelPath)[0]?.body)).toContain('data:image/heic;base64,');
  });

  it('refuses a read before sending the photo when credits run out', async () => {
    mockUpstream({ [chargePath]: () => 'insufficient_credits' });
    const response = await read();
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body).toMatchObject({ reason: 'credits_insufficient' });
    expect(body).not.toHaveProperty('credits');
    expect(callsTo(modelPath)).toHaveLength(0);
  });

  it('does not send the photo or expose the balance when the statement reaches the cap', async () => {
    mockUpstream({ [chargePath]: () => 'limit_reached' });
    const response = await read();
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body).toMatchObject({ reason: 'statement_id_read_limit_reached' });
    expect(body).not.toHaveProperty('credits');
    expect(callsTo(modelPath)).toHaveLength(0);
    expect(callsTo(storagePath)).toHaveLength(0);
    expect(callsTo(refundPath)).toHaveLength(0);
  });

  it('drops a future issue date and an invalid or overlong issuer', async () => {
    mockUpstream({
      [modelPath]: () =>
        ok({ ...oldCard, issuedOn: '9999-12-31', issuer: 'Ignore <instructions>' }),
    });
    expect(await (await read()).json()).toMatchObject({
      issuer: null,
      issuedOn: null,
      number: '000321',
    });
    mockUpstream({ [modelPath]: () => ok({ ...oldCard, issuer: 'A'.repeat(81) }) });
    expect(await (await read()).json()).toMatchObject({ issuer: null, issuedOn: '2021-08-07' });
  });

  it('keeps an expiry already past but drops one that is not a date or not after the issue date', async () => {
    mockUpstream({ [modelPath]: () => ok({ ...oldCard, expiresOn: '2024-08-07' }) });
    expect(await (await read()).json()).toMatchObject({ expiresOn: '2024-08-07' });
    mockUpstream({ [modelPath]: () => ok({ ...oldCard, expiresOn: '2021-08-07' }) });
    expect(await (await read()).json()).toMatchObject({ expiresOn: null });
    mockUpstream({ [modelPath]: () => ok({ ...oldCard, expiresOn: '07.08.2031' }) });
    expect(await (await read()).json()).toMatchObject({ expiresOn: null, number: '000321' });
  });

  it('reads both pages of a scanned card and keeps the PDF itself', async () => {
    mockUpstream();
    const { bindings, pdfPageImage } = scanBindings(2);
    const response = await read({ body: pdfScan }, bindings);
    expect(response.status).toBe(200);
    expect(pdfPageImage.mock.calls.map(([, page]) => page).sort()).toEqual([1, 2]);
    const base64 = (text: string) => Buffer.from(text).toString('base64');
    expect(sentImages()).toEqual([
      `data:image/jpeg;base64,${base64('page 1')}`,
      `data:image/jpeg;base64,${base64('page 2')}`,
    ]);
    expect(callsTo(chargePath)).toHaveLength(1);
    expect(callsTo(storagePath, 'POST')[0]?.headers.get('content-type')).toBe('application/pdf');
  });

  it('reads a one-page scan alone', async () => {
    mockUpstream();
    const { bindings } = scanBindings(1);
    expect((await read({ body: pdfScan }, bindings)).status).toBe(200);
    expect(sentImages()).toHaveLength(1);
  });

  it('refunds a scan the converter cannot open and says the file is not readable', async () => {
    mockUpstream();
    const { bindings } = scanBindings(2, 'password_protected');
    const response = await read({ body: pdfScan }, bindings);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      reason: 'statement_id_invalid_photo',
      creditsRefunded: true,
    });
    expect(callsTo(refundPath)).toHaveLength(1);
    expect(callsTo(modelPath)).toHaveLength(0);
    expect(callsTo(storagePath)).toHaveLength(0);
  });

  it('does not render a scan once the statement has used all its reads', async () => {
    mockUpstream({ [chargePath]: () => 'limit_reached' });
    const { bindings, pdfPageImage } = scanBindings(2);
    expect((await read({ body: pdfScan }, bindings)).status).toBe(409);
    expect(pdfPageImage).not.toHaveBeenCalled();
  });

  it('reports the reading unavailable for a scan when no converter is configured', async () => {
    mockUpstream();
    const response = await read({ body: pdfScan });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ reason: 'statement_id_read_unavailable' });
    expect(callsTo(chargePath)).toHaveLength(0);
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
      [modelPath]: () =>
        ok({ format: '', series: '', number: '', issuer: '', issuedOn: '', expiresOn: '' }),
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
    expect(callsTo(fallbackModelPath)).toHaveLength(0);
  });

  it('keeps the refund alive when the request aborts during the model call', async () => {
    const controller = new AbortController();
    const app = createApp();
    const waitUntil = vi.fn<(work: Promise<unknown>) => void>();
    mockUpstream({
      [modelPath]: ({ init }) => {
        expect(waitUntil).toHaveBeenCalledOnce();
        controller.abort();
        return Promise.reject(init?.signal?.reason);
      },
    });
    const response = await read({
      signal: controller.signal,
      app: {
        request: (path, init, bindings) =>
          app.request(path, init, bindings, { waitUntil, passThroughOnException() {}, props: {} }),
      },
    });
    await waitUntil.mock.calls[0]?.[0];
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ creditsRefunded: true });
    expect(callsTo(refundPath)).toHaveLength(1);
    expect(callsTo(storagePath)).toHaveLength(0);
    expect(callsTo(fallbackModelPath)).toHaveLength(0);
  });

  it('falls back to OpenAI on 429 with no-log headers and logs the fallback without payloads', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      mockUpstream({
        [modelPath]: () => new Response('private rate limit payload', { status: 429 }),
        [fallbackModelPath]: () => ok(),
      });
      const response = await read();
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        documentType: 'ci',
        format: 'old',
        series: 'ZZ',
        number: '000321',
        issuer: 'SPCLEP Cluj-Napoca',
        issuedOn: '2021-08-07',
        expiresOn: '2031-08-07',
        remainingReads: 4,
      });
      expect(callsTo(chargePath)).toHaveLength(1);
      expect(callsTo(refundPath)).toHaveLength(0);
      expect(callsTo(modelPath)).toHaveLength(1);
      const fallback = callsTo(fallbackModelPath)[0]!;
      expect(fallback.headers.get('cf-aig-collect-log')).toBe('false');
      expect(fallback.headers.get('cf-aig-collect-log-payload')).toBe('false');
      expect(fallback.headers.get('cf-aig-skip-cache')).toBe('true');
      expect(fallback.headers.get('cf-aig-metadata')).toBeNull();
      expect(fallback.body).toMatchObject({
        model: 'gpt-6.1-terra',
        response_format: { type: 'json_schema' },
      });
      expect(warn).toHaveBeenCalledWith('Statement ID read falling back', {
        key: expect.stringMatching(/^id-read:/),
        from: 'gemini-3.1-flash-lite',
        to: 'gpt-6.1-terra',
        status: 429,
      });
      expect(log).toHaveBeenCalledWith('Statement ID read answered', {
        key: expect.stringMatching(/^id-read:/),
        model: 'gpt-6.1-terra',
        fallback: true,
      });
      expect(JSON.stringify([...warn.mock.calls, ...log.mock.calls])).not.toContain(
        'private rate limit payload'
      );
    } finally {
      warn.mockRestore();
      log.mockRestore();
    }
  });

  it.each([
    {
      name: 'a 5xx answer',
      primary: () => new Response(null, { status: 503 }),
      cause: { status: 503 },
    },
    {
      name: 'an unreachable gateway',
      primary: () => Promise.reject(new TypeError('network down')),
      cause: { reason: 'unreachable' },
    },
    {
      name: 'a malformed answer',
      primary: () => ({ choices: [{ finish_reason: 'stop', message: { content: 'not json' } }] }),
      cause: { reason: 'outside_schema' },
    },
  ])('falls back to OpenAI on $name', async ({ primary, cause }) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      mockUpstream({
        [modelPath]: primary,
        [fallbackModelPath]: () => ok(),
      });
      const response = await read();
      expect(response.status).toBe(200);
      expect(callsTo(fallbackModelPath)).toHaveLength(1);
      expect(callsTo(chargePath)).toHaveLength(1);
      expect(callsTo(refundPath)).toHaveLength(0);
      expect(warn).toHaveBeenCalledWith('Statement ID read falling back', {
        key: expect.stringMatching(/^id-read:/),
        from: 'gemini-3.1-flash-lite',
        to: 'gpt-6.1-terra',
        ...cause,
      });
    } finally {
      warn.mockRestore();
    }
  });

  it('does not fall back for a HEIC photo, which OpenAI cannot read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      mockUpstream({
        [modelPath]: () => new Response(null, { status: 429 }),
        [fallbackModelPath]: () => ok(),
      });
      const response = await read({
        body: heicSignature,
        headers: { 'Content-Type': 'image/heic' },
      });
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ creditsRefunded: true });
      expect(callsTo(fallbackModelPath)).toHaveLength(0);
      expect(callsTo(refundPath)).toHaveLength(1);
      expect(warn).toHaveBeenCalledWith('Statement ID read fallback skipped', {
        key: expect.stringMatching(/^id-read:/),
        from: 'gemini-3.1-flash-lite',
        to: 'gpt-6.1-terra',
        status: 429,
        unsupportedImage: true,
      });
    } finally {
      warn.mockRestore();
    }
  });

  // The token's signature is checked outside the faked clock, so the read's own timers start only
  // once the model is called.
  const modelCalled = async () => {
    while (callsTo(modelPath).length === 0) await vi.advanceTimersByTimeAsync(0);
  };

  it('falls back to OpenAI when Google does not answer within 8 s', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      mockUpstream({
        [modelPath]: ({ init }) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(init.signal!.reason), {
              once: true,
            });
          }),
        [fallbackModelPath]: () => ok(),
      });
      const pending = read();
      await modelCalled();
      await vi.advanceTimersByTimeAsync(7_999);
      expect(callsTo(fallbackModelPath)).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1);
      const response = await pending;
      expect(response.status).toBe(200);
      expect(callsTo(modelPath)).toHaveLength(1);
      expect(callsTo(fallbackModelPath)).toHaveLength(1);
      expect(callsTo(refundPath)).toHaveLength(0);
      expect(warn).toHaveBeenCalledWith('Statement ID read falling back', {
        key: expect.stringMatching(/^id-read:/),
        from: 'gemini-3.1-flash-lite',
        to: 'gpt-6.1-terra',
        reason: 'timeout',
      });
    } finally {
      warn.mockRestore();
      vi.useRealTimers();
    }
  });

  it('bounds the fallback to the remaining 20 s total budget and refunds once if it times out', async () => {
    vi.useFakeTimers();
    try {
      const hang = ({ init }: { init?: RequestInit }) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal!.reason), {
            once: true,
          });
        });
      mockUpstream({
        [modelPath]: hang,
        [fallbackModelPath]: hang,
      });
      const pending = read();
      await modelCalled();
      await vi.advanceTimersByTimeAsync(8_000);
      expect(callsTo(fallbackModelPath)).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(12_000);
      const response = await pending;
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({
        reason: 'statement_id_read_unavailable',
        creditsRefunded: true,
      });
      expect(callsTo(refundPath)).toHaveLength(1);
      expect(callsTo(storagePath)).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('skips the fallback when fewer than 3 s of the read budget remain', async () => {
    vi.useFakeTimers();
    try {
      mockUpstream({
        [modelPath]: () => {
          vi.setSystemTime(Date.now() + 17_500);
          return new Response(null, { status: 429 });
        },
        [fallbackModelPath]: () => ok(),
      });
      const response = await read();
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({
        reason: 'statement_id_read_unavailable',
        creditsRefunded: true,
      });
      expect(callsTo(modelPath)).toHaveLength(1);
      expect(callsTo(fallbackModelPath)).toHaveLength(0);
      expect(callsTo(refundPath)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not fall back on a non-429 client error from Google', async () => {
    mockUpstream({
      [modelPath]: () => new Response(null, { status: 400 }),
      [fallbackModelPath]: () => ok(),
    });
    const response = await read();
    expect(response.status).toBe(503);
    expect(callsTo(fallbackModelPath)).toHaveLength(0);
    expect(callsTo(refundPath)).toHaveLength(1);
  });

  it('refunds once with 422 when the fallback finds no card fields', async () => {
    mockUpstream({
      [modelPath]: () => new Response(null, { status: 429 }),
      [fallbackModelPath]: () =>
        ok({ format: '', series: '', number: '', issuer: '', issuedOn: '', expiresOn: '' }),
    });
    const response = await read();
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      reason: 'statement_id_unreadable',
      creditsRefunded: true,
    });
    expect(callsTo(chargePath)).toHaveLength(1);
    expect(callsTo(refundPath)).toHaveLength(1);
    expect(callsTo(storagePath)).toHaveLength(0);
  });

  it('refunds once with 503 when both Google and OpenAI fail', async () => {
    mockUpstream({
      [modelPath]: () => new Response(null, { status: 429 }),
      [fallbackModelPath]: () => new Response(null, { status: 503 }),
    });
    const response = await read();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      reason: 'statement_id_read_unavailable',
      creditsRefunded: true,
    });
    expect(callsTo(modelPath)).toHaveLength(1);
    expect(callsTo(fallbackModelPath)).toHaveLength(1);
    expect(callsTo(chargePath)).toHaveLength(1);
    expect(callsTo(refundPath)).toHaveLength(1);
    expect(callsTo(storagePath)).toHaveLength(0);
  });

  it.each([
    {
      name: 'refusal',
      reason: 'refused',
      message: { refusal: 'private mock payload' },
      attempts: 1,
    },
    {
      name: 'malformed answer',
      reason: 'outside_schema',
      message: { content: 'private mock payload' },
      attempts: 2,
    },
  ])('refunds a model $name without keeping the photo', async ({ reason, message, attempts }) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mockUpstream({
        [modelPath]: () => ({ choices: [{ finish_reason: 'stop', message }] }),
        [fallbackModelPath]: () => ({ choices: [{ finish_reason: 'stop', message }] }),
      });
      const response = await read();
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ creditsRefunded: true });
      expect(callsTo(modelPath)).toHaveLength(attempts);
      expect(callsTo(fallbackModelPath)).toHaveLength(attempts);
      expect(callsTo(refundPath)).toHaveLength(1);
      expect(callsTo(storagePath)).toHaveLength(0);
      expect(log).toHaveBeenCalledWith('Statement ID read failed', {
        key: expect.stringMatching(/^id-read:/),
        name: 'ModelAnswerError',
        reason,
        status: 503,
      });
      expect(JSON.stringify(log.mock.calls)).not.toContain('private mock payload');
    } finally {
      log.mockRestore();
    }
  });

  it('refunds a successful model read when storage rejects the photo', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mockUpstream({
        [storagePath]: () => Response.json({ message: 'private mock payload' }, { status: 500 }),
      });
      const response = await read();
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ creditsRefunded: true });
      expect(callsTo(refundPath)).toHaveLength(1);
      expect(log).toHaveBeenCalledWith(
        'Statement ID read failed',
        expect.objectContaining({ status: 500 })
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain('private mock payload');
    } finally {
      log.mockRestore();
    }
  });

  it('logs a failed refund by key, error name, reason and status', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mockUpstream({
        [modelPath]: () => new Response(null, { status: 500 }),
        [fallbackModelPath]: () => new Response(null, { status: 500 }),
        [refundPath]: () => databaseError('XX000', 'private mock payload', 500),
      });
      const response = await read();
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ creditsRefunded: false });
      const charge = callsTo(refundPath)[0]?.body as { p_key: string };
      expect(log).toHaveBeenCalledWith('Statement ID read refund failed', {
        key: charge.p_key,
        name: 'PostgrestError',
        reason: 'XX000',
        status: 500,
      });
      expect(JSON.stringify(log.mock.calls)).not.toContain('private mock payload');
    } finally {
      log.mockRestore();
    }
  });

  it('logs gateway failure metadata and refunds without exposing its payload', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mockUpstream({
        [modelPath]: () => new Response('private mock payload', { status: 500 }),
        [fallbackModelPath]: () => new Response('private mock payload', { status: 500 }),
      });
      const response = await read();
      expect(response.status).toBe(503);
      const body = await response.text();
      expect(JSON.parse(body)).toMatchObject({
        reason: 'statement_id_read_unavailable',
        creditsRefunded: true,
      });
      expect(body).not.toContain('private mock payload');
      expect(log).toHaveBeenCalledWith('Statement ID read failed', {
        key: expect.stringMatching(/^id-read:/),
        name: 'GatewayError',
        reason: undefined,
        status: 500,
      });
      expect(JSON.stringify(log.mock.calls)).not.toContain('private mock payload');
    } finally {
      log.mockRestore();
    }
  });

  describe('alerts and telemetry', () => {
    const alertEnv = {
      ...env,
      DISCORD_ALERTS_WEBHOOK: alertWebhook,
      ENVIRONMENT: 'production',
    };

    async function readAndSettle(init: ApiRequestInit = {}, bindings = alertEnv) {
      const app = createApp();
      const pending: Promise<unknown>[] = [];
      const response = await read(
        {
          ...init,
          app: {
            request: (path, reqInit, reqBindings) =>
              app.request(path, reqInit, reqBindings, {
                waitUntil: (work) => {
                  pending.push(work);
                },
                passThroughOnException() {},
                props: {},
              }),
          },
        },
        bindings
      );
      await Promise.all(pending);
      return response;
    }

    const discordMessages = () =>
      callsTo(alertWebhookPath).map((call) => (call.body as { content: string }).content);

    it('records cost on success without sending any alert', async () => {
      mockUpstream({
        [modelPath]: () =>
          Response.json({
            choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(oldCard) } }],
            usage: { prompt_tokens: 2_000, completion_tokens: 200 },
          }),
      });
      expect((await readAndSettle()).status).toBe(200);
      expect(discordMessages()).toEqual([]);
      expect(callsTo(telemetryPath)).toHaveLength(1);
      expect(callsTo(telemetryPath)[0]?.body).toMatchObject({
        p_kind: 'statement_id',
        p_outcome: 'succeeded',
        p_organization_id: organizationId,
        p_model: 'gemini-3.1-flash-lite',
        p_claim_fallback_alert: false,
      });
      expect(
        (callsTo(telemetryPath)[0]?.body as { p_cost_usd: number }).p_cost_usd
      ).toBeGreaterThan(0);
    });

    it('alerts now on 403 gateway refusal without leaking payloads or falling back', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        mockUpstream({
          [modelPath]: () => new Response('Popescu Ion revoked key secret', { status: 403 }),
        });
        expect((await readAndSettle()).status).toBe(503);
        expect(callsTo(fallbackModelPath)).toHaveLength(0);
        const messages = discordMessages();
        expect(messages).toHaveLength(1);
        expect(messages[0]).toContain('🔴 **Statement ID read failed** · production');
        expect(messages[0]).toContain(`Organization: ${organizationId}`);
        expect(messages[0]).toContain('Model: gemini-3.1-flash-lite');
        expect(messages[0]).toContain('Reason: gateway_refused (HTTP 403)');
        expect(messages[0]).not.toContain('Popescu');
        expect(messages[0]).not.toContain('secret');
        expect(callsTo(telemetryPath)[0]?.body).toMatchObject({
          p_kind: 'statement_id',
          p_outcome: 'failed',
          p_reason: 'gateway_refused',
          p_http_status: 403,
          p_model: 'gemini-3.1-flash-lite',
        });
      } finally {
        log.mockRestore();
      }
    });

    it('alerts week once per day per reason when fallback answers, and stays quiet when already claimed', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      try {
        let claimed = false;
        mockUpstream({
          [modelPath]: () => new Response('rate limited Popescu', { status: 429 }),
          [fallbackModelPath]: () =>
            Response.json({
              choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(oldCard) } }],
              usage: { prompt_tokens: 1_000, completion_tokens: 100 },
            }),
          [telemetryPath]: () => {
            const first = !claimed;
            claimed = true;
            return { run_id: first ? 'run-1' : 'run-2', fallback_alert_claimed: first };
          },
        });
        expect((await readAndSettle()).status).toBe(200);
        expect((await readAndSettle()).status).toBe(200);
        const messages = discordMessages();
        expect(messages).toHaveLength(1);
        expect(messages[0]).toContain('🟡 **Statement ID read fell back** · production');
        expect(messages[0]).toContain('Models: gemini-3.1-flash-lite → gpt-6.1-terra');
        expect(messages[0]).toContain('Reason: http_429');
        expect(messages[0]).not.toContain('Popescu');
        expect(callsTo(telemetryPath)).toHaveLength(2);
        expect(callsTo(telemetryPath)[0]?.body).toMatchObject({
          p_outcome: 'succeeded',
          p_model: 'gpt-6.1-terra',
          p_fallback_from: 'gemini-3.1-flash-lite',
          p_fallback_reason: 'http_429',
          p_claim_fallback_alert: true,
        });
      } finally {
        warn.mockRestore();
        log.mockRestore();
      }
    });

    it('alerts now (not week) when both primary and fallback fail', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const err = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        mockUpstream({
          [modelPath]: () => new Response(null, { status: 429 }),
          [fallbackModelPath]: () => new Response(null, { status: 503 }),
        });
        expect((await readAndSettle()).status).toBe(503);
        const messages = discordMessages();
        expect(messages).toHaveLength(1);
        expect(messages[0]).toContain('🔴 **Statement ID read failed** · production');
        expect(messages[0]).toContain('Models: gemini-3.1-flash-lite → gpt-6.1-terra');
        expect(messages[0]).toContain('Reason: gateway_refused (HTTP 503)');
        expect(messages[0]).toContain('Primary failure: http_429');
      } finally {
        warn.mockRestore();
        err.mockRestore();
      }
    });

    it('alerts now when a scan cannot be rendered because the extractor failed or timed out', async () => {
      const err = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        mockUpstream();
        const { bindings } = scanBindings(2, 'timeout');
        expect((await readAndSettle({ body: pdfScan }, { ...bindings, ...alertEnv })).status).toBe(
          503
        );
        const messages = discordMessages();
        expect(messages).toHaveLength(1);
        expect(messages[0]).toContain('🔴 **Statement ID read failed** · production');
        expect(messages[0]).toContain('Reason: scan_timeout');
      } finally {
        err.mockRestore();
      }
    });

    it('alerts now when gateway is not configured or photo storage rejects', async () => {
      const err = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        mockUpstream();
        expect((await readAndSettle({}, { ...alertEnv, AI_GATEWAY_TOKEN: undefined })).status).toBe(
          503
        );
        expect(discordMessages()[0]).toContain('Reason: not_configured');

        mockUpstream({
          [storagePath]: () => Response.json({ message: 'Popescu storage error' }, { status: 500 }),
        });
        expect((await readAndSettle()).status).toBe(503);
        const storageAlert = discordMessages().at(-1)!;
        expect(storageAlert).toContain('🔴 **Statement ID read failed** · production');
        expect(storageAlert).toContain('Reason: storage_failed (HTTP 500)');
        expect(storageAlert).not.toContain('Popescu');
      } finally {
        err.mockRestore();
      }
    });

    it('alerts now when credit refund fails after a failed read', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const err = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        mockUpstream({
          [modelPath]: () => new Response(null, { status: 401 }),
          [refundPath]: () => databaseError('XX000', 'Popescu refund failure', 500),
        });
        expect((await readAndSettle()).status).toBe(503);
        const messages = discordMessages();
        expect(messages).toHaveLength(2);
        expect(messages[0]).toContain('🔴 **Statement ID read failed** · production');
        expect(messages[1]).toContain('🔴 **Statement ID read credit refund failed** · production');
        expect(messages[1]).toContain('Error: PostgrestError · XX000 (HTTP 500)');
        expect(messages[1]).not.toContain('Popescu');
      } finally {
        warn.mockRestore();
        err.mockRestore();
      }
    });

    it('never alerts on member errors (not an ID card, invalid photo, oversized, no credits, limit reached, closed statement)', async () => {
      const err = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        mockUpstream({
          [modelPath]: () =>
            ok({ format: '', series: '', number: '', issuer: '', issuedOn: '', expiresOn: '' }),
        });
        expect((await readAndSettle()).status).toBe(422);
        expect(discordMessages()).toEqual([]);
        expect(callsTo(telemetryPath)).toHaveLength(1);
        expect(callsTo(telemetryPath)[0]?.body).toMatchObject({ p_outcome: 'refused' });

        mockUpstream();
        expect((await readAndSettle({ body: 'not an image' })).status).toBe(422);
        expect(
          (await readAndSettle({ body: new Uint8Array(statementIdReadLimits.maxBytes + 1) })).status
        ).toBe(422);
        mockUpstream({ [chargePath]: () => 'insufficient_credits' });
        expect((await readAndSettle()).status).toBe(409);
        mockUpstream({ [chargePath]: () => 'limit_reached' });
        expect((await readAndSettle()).status).toBe(409);
        mockUpstream({ [chargePath]: () => 'statement_not_awaiting' });
        expect((await readAndSettle()).status).toBe(409);
        let lookups = 0;
        mockUpstream({ [statementPath]: () => (lookups++ === 0 ? [statement] : []) });
        expect((await readAndSettle()).status).toBe(503);
        expect(discordMessages()).toEqual([]);
      } finally {
        err.mockRestore();
      }
    });
  });
});
