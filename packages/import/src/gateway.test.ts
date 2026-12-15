import { describe, expect, it } from 'vitest';

import { createModelClient, GatewayError, ModelAnswerError } from './gateway';
import { costOf, locatingModel, readingModel, sortingModel } from './models';
import { sortingMessages } from './prompts';
import { sortingAnswer } from './sorting';
import { provider } from './test/fixtures';

const answer = {
  files: [
    {
      passageId: 'P1',
      clientBlocks: [],
      kind: 'decision',
      companyName: 'BRUTĂRIA FICTIVĂ S.R.L.',
      companyCui: '12345674',
      carriesClientData: true,
      purposes: [],
    },
  ],
};

function completion(content: unknown, usage = { prompt: 1200, cached: 200, completion: 300 }) {
  return Response.json({
    id: 'chatcmpl-recorded',
    object: 'chat.completion',
    model: sortingModel,
    choices: [
      {
        index: 0,
        finish_reason: 'stop',
        message: {
          role: 'assistant',
          content: typeof content === 'string' ? content : JSON.stringify(content),
          refusal: null,
        },
      },
    ],
    usage: {
      prompt_tokens: usage.prompt,
      completion_tokens: usage.completion,
      total_tokens: usage.prompt + usage.completion,
      prompt_tokens_details: { cached_tokens: usage.cached },
      completion_tokens_details: { reasoning_tokens: 100 },
    },
  });
}

function fakeGateway(...responses: (() => Response)[]) {
  const requests: { url: string; init: RequestInit }[] = [];
  const delays: number[] = [];
  const client = createModelClient({
    baseUrl: 'https://gateway.example/v1/account/import/',
    token: 'gateway-token',
    fetch: async (input, init) => {
      requests.push({ url: String(input), init: init! });
      const next = responses.shift();
      if (!next) throw new Error('No recorded answer left.');
      return next();
    },
    sleep: async (milliseconds) => {
      delays.push(milliseconds);
    },
  });
  return { client, requests, delays };
}

const request = {
  model: sortingModel,
  messages: sortingMessages({
    provider,
    files: [{ passageId: 'P1', path: 'Decizia 1.docx', text: 'DECIZIA' }],
  }),
  answer: sortingAnswer,
  reasoningEffort: 'low',
  maxCompletionTokens: 16_000,
  metadata: { organizationId: 'org-1', importId: 'import-1' },
} as const;

describe('createModelClient', () => {
  it('posts a strict structured request with the gateway token and metadata', async () => {
    const { client, requests } = fakeGateway(() => completion(answer));

    const result = await client.complete({ ...request, maxCompletionTokens: 4000 });

    expect(requests).toHaveLength(1);
    const [{ url, init }] = requests as [(typeof requests)[number]];
    expect(url).toBe('https://gateway.example/v1/account/import/openai/chat/completions');
    const headers = new Headers(init.headers);
    expect(headers.get('cf-aig-authorization')).toBe('Bearer gateway-token');
    expect(JSON.parse(headers.get('cf-aig-metadata')!)).toEqual({
      organizationId: 'org-1',
      importId: 'import-1',
    });
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({
      model: 'gpt-6-luna',
      reasoning_effort: 'low',
      max_completion_tokens: 4000,
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'import_sorting', strict: true, schema: sortingAnswer.jsonSchema },
      },
    });
    expect(body.messages).toEqual(request.messages);

    expect(result.value.files[0]).toMatchObject({ kind: 'decision', companyCui: '12345674' });
    expect(result.usage).toEqual({ input: 1000, cachedInput: 200, output: 300 });
    expect(result.cost).toBeCloseTo((1000 * 0.1 + 200 * 0.01 + 300 * 0.5) / 1e6, 12);
    expect(result.attempts).toBe(1);
  });

  it('writes ș and ț with a comma below when the model answers with cedillas', async () => {
    const { client } = fakeGateway(() =>
      completion({
        files: [{ ...answer.files[0], companyName: 'ŞANTIER ŢĂRMURI Timişoara Câmpiţa S.R.L.' }],
      })
    );

    const result = await client.complete(request);

    expect(result.value.files[0]?.companyName).toBe('ȘANTIER ȚĂRMURI Timișoara Câmpița S.R.L.');
  });

  it('also writes ș and ț with a comma below when the cedillas come escaped or decomposed', async () => {
    const decomposed = 'Timis\u0327oara';
    const escaped = JSON.stringify({
      files: [{ ...answer.files[0], companyName: `${decomposed} ARAD-PIAŢA` }],
    }).replace('Ţ', '\\u0162');
    const { client } = fakeGateway(() => completion(escaped));

    const result = await client.complete(request);

    expect(result.value.files[0]?.companyName).toBe('Timișoara ARAD-PIAȚA');
  });

  it('posts a Gemini request to the unified endpoint as Google AI Studio, without a reasoning effort', async () => {
    const { client, requests } = fakeGateway(() =>
      Response.json({
        id: 'recorded',
        object: 'chat.completion',
        model: 'gemini-3.1-flash-lite',
        choices: [
          {
            index: 0,
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content: `\`\`\`json\n${JSON.stringify(answer)}\n\`\`\``,
              extra_content: { google: { thought_signature: 'c2lnbmF0dXJl' } },
            },
          },
        ],
        usage: { prompt_tokens: 2400, completion_tokens: 900, total_tokens: 3300 },
      })
    );
    const result = await client.complete({
      model: locatingModel,
      messages: request.messages,
      answer: request.answer,
      maxCompletionTokens: request.maxCompletionTokens,
      metadata: request.metadata,
    });

    const [{ url, init }] = requests as [(typeof requests)[number]];
    expect(url).toBe('https://gateway.example/v1/account/import/compat/chat/completions');
    expect(new Headers(init.headers).get('cf-aig-authorization')).toBe('Bearer gateway-token');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({
      model: 'google-ai-studio/gemini-3.1-flash-lite',
      max_completion_tokens: 16_000,
      response_format: { type: 'json_schema', json_schema: { name: 'import_sorting' } },
    });
    expect(body).not.toHaveProperty('reasoning_effort');

    expect(result.value.files[0]).toMatchObject({ kind: 'decision' });
    expect(result.usage).toEqual({ input: 2400, cachedInput: 0, output: 900 });
    expect(result.cost).toBeCloseTo((2400 * 0.25 + 900 * 1.5) / 1e6, 12);
  });

  it('retries a Gemini request the gateway could not serve, on the same route', async () => {
    const { client, requests } = fakeGateway(
      () => new Response('unavailable', { status: 503 }),
      () => completion(answer)
    );

    await expect(client.complete({ ...request, model: locatingModel })).resolves.toMatchObject({
      attempts: 1,
    });
    expect(requests.map((each) => each.url)).toEqual([
      'https://gateway.example/v1/account/import/compat/chat/completions',
      'https://gateway.example/v1/account/import/compat/chat/completions',
    ]);
  });

  it('retries 429 and 5xx with backoff, then answers', async () => {
    const { client, delays } = fakeGateway(
      () => new Response('rate limited', { status: 429, headers: { 'retry-after': '7' } }),
      () => new Response('bad gateway', { status: 502 }),
      () => completion(answer)
    );

    const result = await client.complete(request);

    expect(delays).toEqual([7000, 4000]);
    expect(result.attempts).toBe(1);
  });

  it('gives up after three retries with a named error', async () => {
    const unavailable = () => new Response('unavailable', { status: 503 });
    const { client, requests } = fakeGateway(unavailable, unavailable, unavailable, unavailable);

    const failure = client.complete(request);

    await expect(failure).rejects.toThrow(GatewayError);
    await expect(failure).rejects.toMatchObject({ status: 503 });
    expect(requests).toHaveLength(4);
  });

  it('retries a dropped connection, then fails with a named error', async () => {
    const dropped = () => {
      throw new TypeError('Network connection lost.');
    };
    const { client, requests, delays } = fakeGateway(dropped, () => completion(answer));

    await expect(client.complete(request)).resolves.toMatchObject({ attempts: 1 });
    expect(delays).toEqual([2000]);
    expect(requests).toHaveLength(2);

    const failing = fakeGateway(dropped, dropped, dropped, dropped);
    await expect(failing.client.complete(request)).rejects.toMatchObject({
      name: 'GatewayError',
      status: null,
    });
    expect(failing.requests).toHaveLength(4);
  });

  it('does not retry a request that timed out', async () => {
    const timedOut = () => {
      throw new DOMException('The operation timed out.', 'TimeoutError');
    };
    const { client, requests } = fakeGateway(timedOut);

    await expect(client.complete(request)).rejects.toMatchObject({
      name: 'GatewayError',
      status: null,
      message: 'The gateway did not answer in time.',
    });
    expect(requests).toHaveLength(1);
  });

  it('does not retry a client error', async () => {
    const { client, requests } = fakeGateway(() => new Response('bad request', { status: 400 }));

    await expect(client.complete(request)).rejects.toMatchObject({
      name: 'GatewayError',
      status: 400,
    });
    expect(requests).toHaveLength(1);
  });

  it('asks once more for an answer outside the schema and counts both', async () => {
    const outside = { files: [{ ...answer.files[0], kind: 'invoice' }] };
    const { client } = fakeGateway(
      () => completion(outside),
      () => completion(answer)
    );

    const result = await client.complete(request);

    expect(result.attempts).toBe(2);
    expect(result.usage).toEqual({ input: 2000, cachedInput: 400, output: 600 });
  });

  it('prices each attempt at its own prompt’s tier', async () => {
    const outside = { files: [{ ...answer.files[0], kind: 'invoice' }] };
    const large = { prompt: 150_000, cached: 0, completion: 1000 };
    const { client } = fakeGateway(
      () => completion(outside, large),
      () => completion(answer, large)
    );

    const result = await client.complete(request);

    expect(result.usage.input).toBe(300_000);
    expect(result.cost).toBeCloseTo((2 * (150_000 * 0.1 + 1000 * 0.5)) / 1e6, 12);
  });

  it('fails with a named error after a second answer outside the schema', async () => {
    const { client } = fakeGateway(
      () => completion('{"files": ['),
      () => completion({ files: 'none' })
    );

    const failure = client.complete(request);

    await expect(failure).rejects.toThrow(ModelAnswerError);
    await expect(failure).rejects.toMatchObject({
      reason: 'outside_schema',
      usage: { input: 2000, cachedInput: 400, output: 600 },
    });
  });

  it('fails on a refusal and on an answer that stopped early', async () => {
    const refused = Response.json({
      choices: [{ finish_reason: 'stop', message: { content: null, refusal: 'I cannot help.' } }],
      usage: { prompt_tokens: 10, completion_tokens: 2 },
    });
    const cut = Response.json({
      choices: [{ finish_reason: 'length', message: { content: '{"files": [' } }],
      usage: { prompt_tokens: 10, completion_tokens: 2 },
    });

    await expect(fakeGateway(() => refused).client.complete(request)).rejects.toMatchObject({
      name: 'ModelAnswerError',
      reason: 'refused',
    });
    await expect(fakeGateway(() => cut).client.complete(request)).rejects.toMatchObject({
      name: 'ModelAnswerError',
      reason: 'incomplete',
    });
  });
});

describe('a request that keeps no logs', () => {
  const unlogged = { ...request, omitPayloadLogs: true } as const;

  it('turns the gateway logs and cache off and sends no metadata', async () => {
    const { client, requests } = fakeGateway(() => completion(answer));
    await client.complete(unlogged);
    const headers = new Headers(requests[0]!.init.headers);
    expect(headers.get('cf-aig-collect-log')).toBe('false');
    expect(headers.get('cf-aig-collect-log-payload')).toBe('false');
    expect(headers.get('cf-aig-skip-cache')).toBe('true');
    expect(headers.get('cf-aig-metadata')).toBeNull();
  });

  it('does not follow a redirect, which would send the payload elsewhere', async () => {
    const { client, requests } = fakeGateway(
      () => new Response(null, { status: 307, headers: { location: 'https://elsewhere.test/' } })
    );
    const error = await client.complete(unlogged).catch((cause: unknown) => cause);
    expect(requests[0]!.init.redirect).toBe('manual');
    expect(error).toMatchObject({ name: 'GatewayError', status: 307 });
    expect(requests).toHaveLength(1);
  });

  it('only retries malformed answers and keeps both requests free of payload logging', async () => {
    const failed = fakeGateway(() => new Response('private mock payload', { status: 503 }));
    const error = await failed.client.complete(unlogged).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(GatewayError);
    expect((error as Error).message).not.toContain('private mock payload');
    expect(failed.requests).toHaveLength(1);
    expect(failed.delays).toEqual([]);

    const refused = fakeGateway(() =>
      Response.json({
        choices: [
          { finish_reason: 'stop', message: { content: null, refusal: 'private refusal' } },
        ],
      })
    );
    const refusal = await refused.client.complete(unlogged).catch((cause: unknown) => cause);
    expect(refusal).toBeInstanceOf(ModelAnswerError);
    expect((refusal as Error).message).not.toContain('private refusal');
    expect(refused.requests).toHaveLength(1);

    const outside = fakeGateway(
      () => completion({ files: 'private value' }),
      () => completion({ files: 'private value' })
    );
    const invalid = await outside.client.complete(unlogged).catch((cause: unknown) => cause);
    expect((invalid as Error).message).not.toContain('private value');
    expect(outside.requests).toHaveLength(2);
    for (const { init } of outside.requests) {
      const headers = new Headers(init.headers);
      expect(headers.get('cf-aig-collect-log')).toBe('false');
      expect(headers.get('cf-aig-collect-log-payload')).toBe('false');
    }
  });
});

describe('costOf', () => {
  it('prices a prompt up to 272,000 tokens at the standard rates', () => {
    expect(
      costOf(readingModel, { input: 200_000, cachedInput: 72_000, output: 1_000_000 })
    ).toBeCloseTo(0.2 * 1 + 0.072 * 0.05 + 5, 12);
    expect(
      costOf(sortingModel, { input: 200_000, cachedInput: 72_000, output: 1_000_000 })
    ).toBeCloseTo(0.2 * 0.1 + 0.072 * 0.01 + 0.5, 12);
  });

  it('prices the whole request higher once its prompt passes 272,000 tokens', () => {
    expect(
      costOf(readingModel, { input: 200_000, cachedInput: 72_001, output: 1_000_000 })
    ).toBeCloseTo(0.2 * 2 + 0.072001 * 0.1 + 7.5, 12);
    expect(costOf(sortingModel, { input: 300_000, cachedInput: 0, output: 1_000_000 })).toBeCloseTo(
      0.3 * 0.2 + 0.75,
      12
    );
  });
});
