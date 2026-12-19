import { describe, expect, it } from 'vitest';

import { drawingReviewSchema } from './drawings';
import { costOf, gatewayModels, PaidAnswerError, strictJsonSchema } from './gateway';
import { reviewSchema } from './review';

const gateway = { url: 'https://gateway.example/v1/account/ssm-usor/', token: 'secret' };

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const completion = (content: string, finish = 'stop') => ({
  choices: [{ finish_reason: finish, message: { content } }],
  usage: { prompt_tokens: 3_348, completion_tokens: 3_766 },
});

const request = {
  model: 'gpt-6.2-sol' as const,
  system: 'S',
  messages: [{ role: 'user' as const, content: 'U' }],
  effort: 'high' as const,
  step: 'draft',
};

describe('costOf', () => {
  it('prices Sol and Opus at list rates', () => {
    expect(costOf('gpt-6.2-sol', { input: 3_348, output: 3_766 })).toBeCloseTo(0.044356, 6);
    expect(costOf('claude-opus-5-5', { input: 3_348, output: 3_766 })).toBeCloseTo(0.088712, 6);
  });
});

describe('gatewayModels().text', () => {
  it('asks the gateway with its own authorization and no provider key', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const models = gatewayModels(gateway, {
      fetcher: async (url, init) => {
        calls.push({ url: String(url), init: init! });
        return reply(200, completion('TITLU: x'));
      },
    });
    const answer = await models.text(request);
    expect(answer).toEqual({ text: 'TITLU: x', usage: { input: 3_348, output: 3_766 } });
    expect(calls[0]!.url).toBe(
      'https://gateway.example/v1/account/ssm-usor/openai/chat/completions'
    );
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers['cf-aig-authorization']).toBe('Bearer secret');
    expect(headers.authorization).toBeUndefined();
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body).toMatchObject({ model: 'gpt-6.2-sol', reasoning_effort: 'high' });
    expect(body.messages).toEqual([
      { role: 'system', content: 'S' },
      { role: 'user', content: 'U' },
    ]);
  });

  it('tries again after a 429 or a 5xx', async () => {
    const statuses = [429, 503, 200];
    const models = gatewayModels(gateway, {
      fetcher: async () => {
        const status = statuses.shift()!;
        return status === 200 ? reply(200, completion('ok')) : reply(status, {});
      },
      sleep: async () => {},
    });
    expect((await models.text(request)).text).toBe('ok');
  });

  it('stops at a 400', async () => {
    const models = gatewayModels(gateway, { fetcher: async () => reply(400, { error: 'bad' }) });
    await expect(models.text(request)).rejects.toThrow(/answered 400/);
  });

  it('refuses an answer cut off at the token limit', async () => {
    const models = gatewayModels(gateway, {
      fetcher: async () => reply(200, completion('half', 'length')),
    });
    const failure = models.text(request);
    await expect(failure).rejects.toThrow(/stopped early \(length\)/);
    await expect(failure).rejects.toBeInstanceOf(PaidAnswerError);
  });
});

describe('gatewayModels().text with a Claude model', () => {
  const message = (content: unknown[], stop = 'end_turn') => ({
    id: 'msg',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content,
    stop_reason: stop,
    usage: { input_tokens: 4_000, output_tokens: 3_000 },
  });

  it('asks Anthropic, not the OpenAI endpoint, and returns only the text blocks', async () => {
    const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
    const models = gatewayModels(gateway, {
      fetcher: async (url, init) => {
        calls.push({
          url: String(url),
          headers: new Headers(init?.headers),
          body: JSON.parse(String(init?.body)),
        });
        return reply(
          200,
          message([
            { type: 'thinking', thinking: '', signature: 's' },
            { type: 'text', text: 'TITLU: x' },
          ])
        );
      },
    });
    const answer = await models.text({ ...request, model: 'claude-sonnet-5-5', step: 'style' });
    expect(answer).toEqual({ text: 'TITLU: x', usage: { input: 4_000, output: 3_000 } });
    expect(calls[0]!.url).toBe('https://gateway.example/v1/account/ssm-usor/anthropic/v1/messages');
    expect(calls[0]!.headers.get('x-api-key')).toBeNull();
    expect(calls[0]!.body).toMatchObject({
      model: 'claude-sonnet-5-5',
      system: 'S',
      messages: [{ role: 'user', content: 'U' }],
      output_config: { effort: 'high' },
    });
  });

  it('forwards x-api-key through AI Gateway when anthropicApiKey is set', async () => {
    const calls: Headers[] = [];
    const models = gatewayModels(
      { ...gateway, anthropicApiKey: 'sk-ant-blog' },
      {
        fetcher: async (_url, init) => {
          calls.push(new Headers(init?.headers));
          return reply(200, message([{ type: 'text', text: 'TITLU: x' }]));
        },
      }
    );
    await models.text({ ...request, model: 'claude-sonnet-5-5', step: 'review' });
    expect(calls[0]!.get('x-api-key')).toBe('sk-ant-blog');
    expect(calls[0]!.get('authorization')).toBeNull();
    expect(calls[0]!.get('cf-aig-authorization')).toBe(`Bearer ${gateway.token}`);
  });

  it('refuses an answer cut off at the token limit, keeping its cost', async () => {
    const models = gatewayModels(gateway, {
      fetcher: async () => reply(200, message([{ type: 'text', text: 'half' }], 'max_tokens')),
    });
    await expect(
      models.text({ ...request, model: 'claude-sonnet-5-5', step: 'style' })
    ).rejects.toMatchObject({ name: 'PaidAnswerError', usage: { input: 4_000, output: 3_000 } });
  });
});

describe('gatewayModels().structured', () => {
  it('asks Anthropic through the gateway without the placeholder key', async () => {
    const { z } = await import('zod');
    const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
    const models = gatewayModels(gateway, {
      fetcher: async (url, init) => {
        calls.push({
          url: String(url),
          headers: new Headers(init?.headers),
          body: JSON.parse(String(init?.body)),
        });
        return reply(200, {
          id: 'msg',
          type: 'message',
          role: 'assistant',
          model: 'claude-sonnet-5-5',
          content: [{ type: 'text', text: '{"ok":true}' }],
          stop_reason: 'end_turn',
          usage: { input_tokens: 9_000, output_tokens: 2_000 },
        });
      },
    });
    const answer = await models.structured({
      model: 'claude-sonnet-5-5',
      system: 'S',
      user: 'U',
      schema: z.object({ ok: z.boolean() }),
      effort: 'high',
      step: 'review',
    });
    expect(answer).toEqual({ raw: '{"ok":true}', usage: { input: 9_000, output: 2_000 } });
    expect(calls[0]!.url).toBe('https://gateway.example/v1/account/ssm-usor/anthropic/v1/messages');
    expect(calls[0]!.headers.get('x-api-key')).toBeNull();
    expect(calls[0]!.headers.get('cf-aig-authorization')).toBe('Bearer secret');
    expect(calls[0]!.body).toMatchObject({
      model: 'claude-sonnet-5-5',
      output_config: { effort: 'high', format: { type: 'json_schema' } },
    });
  });

  it('sends images as base64 blocks, each after its label, before the question', async () => {
    const { z } = await import('zod');
    let sent: { messages: { content: unknown }[] } | undefined;
    const models = gatewayModels(gateway, {
      fetcher: async (_, init) => {
        sent = JSON.parse(String(init?.body));
        return reply(200, {
          id: 'msg',
          type: 'message',
          role: 'assistant',
          model: 'claude-haiku-5-5',
          content: [{ type: 'text', text: '{"choice":1}' }],
          stop_reason: 'end_turn',
          usage: { input_tokens: 1_200, output_tokens: 40 },
        });
      },
    });
    await models.structured({
      model: 'claude-haiku-5-5',
      system: 'S',
      user: 'Which one?',
      images: [{ label: 'Photo 1', mediaType: 'image/jpeg', data: 'AAAA' }],
      schema: z.object({ choice: z.number() }),
      effort: 'low',
      step: 'photo pick',
    });
    expect(sent!.messages[0]!.content).toEqual([
      { type: 'text', text: 'Photo 1' },
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } },
      { type: 'text', text: 'Which one?' },
    ]);
  });

  it('asks OpenAI with a strict json_schema and image_url blocks when given an OpenAI model', async () => {
    const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
    const models = gatewayModels(gateway, {
      fetcher: async (url, init) => {
        calls.push({
          url: String(url),
          headers: new Headers(init?.headers),
          body: JSON.parse(String(init?.body)),
        });
        return reply(200, completion('{"claims":[],"language":[]}'));
      },
    });
    const answer = await models.structured({
      model: 'gpt-6.2-sol',
      system: 'S',
      user: 'Check this drawing',
      images: [{ label: 'Drawing 1', mediaType: 'image/png', data: 'BBBB' }],
      schema: drawingReviewSchema,
      effort: 'high',
      step: 'drawing review',
    });
    expect(answer).toEqual({
      raw: '{"claims":[],"language":[]}',
      usage: { input: 3_348, output: 3_766 },
    });
    expect(calls[0]!.url).toBe(
      'https://gateway.example/v1/account/ssm-usor/openai/chat/completions'
    );
    expect(calls[0]!.headers.get('cf-aig-authorization')).toBe('Bearer secret');
    expect(calls[0]!.body).toMatchObject({
      model: 'gpt-6.2-sol',
      reasoning_effort: 'high',
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'drawing_review',
          strict: true,
        },
      },
    });
    expect((calls[0]!.body.messages as { content: unknown }[])[1]!.content).toEqual([
      { type: 'text', text: 'Drawing 1' },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,BBBB' } },
      { type: 'text', text: 'Check this drawing' },
    ]);
  });

  it('produces strict OpenAI schemas without $schema for review and drawing review', () => {
    for (const schema of [reviewSchema, drawingReviewSchema]) {
      const json = strictJsonSchema(schema) as {
        $schema?: unknown;
        additionalProperties?: unknown;
        required?: unknown;
        properties: {
          claims: { items: { additionalProperties?: unknown; required?: unknown } };
          language: { items: { additionalProperties?: unknown; required?: unknown } };
        };
      };
      expect(json.$schema).toBeUndefined();
      expect(json.additionalProperties).toBe(false);
      expect(json.required).toEqual(['claims', 'language']);
      expect(json.properties.claims.items.additionalProperties).toBe(false);
      expect(json.properties.claims.items.required).toEqual(
        expect.arrayContaining(['claim', 'verdict', 'article', 'quote', 'note'])
      );
      expect(json.properties.language.items.additionalProperties).toBe(false);
      expect(json.properties.language.items.required).toEqual(
        expect.arrayContaining(['text', 'problem', 'suggestion'])
      );
    }
  });

  it('raises PaidAnswerError with usage on OpenAI structured refusal, length stop, or empty text', async () => {
    const structuredReq = {
      model: 'gpt-6.2-sol' as const,
      system: 'S',
      user: 'U',
      schema: reviewSchema,
      effort: 'high' as const,
      step: 'review',
    };

    const refused = gatewayModels(gateway, {
      fetcher: async () =>
        reply(200, {
          choices: [{ finish_reason: 'stop', message: { refusal: 'no' } }],
          usage: { prompt_tokens: 1_000, completion_tokens: 50 },
        }),
    });
    await expect(refused.structured(structuredReq)).rejects.toMatchObject({
      name: 'PaidAnswerError',
      usage: { input: 1_000, output: 50 },
    });

    const truncated = gatewayModels(gateway, {
      fetcher: async () => reply(200, completion('{"claims":[', 'length')),
    });
    await expect(truncated.structured(structuredReq)).rejects.toMatchObject({
      name: 'PaidAnswerError',
      usage: { input: 3_348, output: 3_766 },
    });

    const empty = gatewayModels(gateway, {
      fetcher: async () => reply(200, completion('   ', 'stop')),
    });
    await expect(empty.structured(structuredReq)).rejects.toMatchObject({
      name: 'PaidAnswerError',
      usage: { input: 3_348, output: 3_766 },
    });
  });
});
