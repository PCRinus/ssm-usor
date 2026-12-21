import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { Agent } from 'undici';
import { z } from 'zod';

export const factSheetModel = 'claude-sonnet-5-6';
// Unified Billing refuses Opus 5.6 (403, code 2049), so the writer and the illustrator need
// ANTHROPIC_API_KEY.
export const writerModel = 'claude-opus-5-6';
export const reviewerModel = 'gpt-6.2-sol';
// The news scan's classifier: Haiku answers through the structured path below, so its verdicts
// are decoded against the schema, at Luna's price.
export const newsModel = 'claude-haiku-5-5';
export const photoModel = 'claude-sonnet-5-6';
export const illustratorModel = 'claude-opus-5-6';
export const styleModel = 'gpt-6.2-sol';

export type ModelId =
  | typeof factSheetModel
  | typeof writerModel
  | typeof reviewerModel
  | typeof newsModel
  | typeof photoModel
  | typeof illustratorModel
  | typeof styleModel;

const isClaude = (model: ModelId) => model.startsWith('claude-');

// USD per million tokens at list price.
export const modelRates: Record<ModelId, { input: number; output: number }> = {
  'claude-opus-5-6': { input: 4, output: 20 },
  'claude-sonnet-5-6': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'gpt-6.2-sol': { input: 2, output: 10 },
};

export type Usage = { input: number; output: number };

export const costOf = (model: ModelId, usage: Usage) =>
  (usage.input * modelRates[model].input + usage.output * modelRates[model].output) / 1_000_000;

export type Gateway = { url: string; token: string; anthropicApiKey?: string };

export type Message = { role: 'user' | 'assistant'; content: string };

export type TextRequest = {
  model: ModelId;
  system: string;
  messages: Message[];
  effort: 'low' | 'medium' | 'high';
  step: string;
};

export type TextAnswer = { text: string; usage: Usage };

export type ImageInput = {
  label: string;
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp';
  data: string;
};

export type StructuredRequest<T> = {
  model: ModelId;
  system: string;
  user: string;
  // Sent as base64, each after its label, so the answer never depends on the gateway reaching
  // an image host.
  images?: ImageInput[];
  schema: z.ZodType<T>;
  effort: 'low' | 'medium' | 'high';
  step: string;
};

export type StructuredAnswer = { raw: string; usage: Usage };

// An answer that was paid for but cannot be used, so the caller can still count its cost.
export class PaidAnswerError extends Error {
  override name = 'PaidAnswerError';
  constructor(
    message: string,
    readonly usage: Usage
  ) {
    super(message);
  }
}

export interface Models {
  text(request: TextRequest): Promise<TextAnswer>;
  structured<T>(request: StructuredRequest<T>): Promise<StructuredAnswer>;
}

// Reasoning tokens count toward the cap; Haiku spent 12,700 on one draft in the voice test, and
// an answer cut off is paid for and lost.
const maxTokens = 48_000;
const retries = 3;

// Node's fetch gives up waiting for a response's headers after five minutes, and a long answer
// arrives in one piece only when the model has finished writing it.
const patient = new Agent({ headersTimeout: 660_000, bodyTimeout: 660_000 });
// Node's own fetch is undici 7.30.1, the version pinned here, so it accepts this dispatcher.
const patientFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, dispatcher: patient } as RequestInit);

const metadata = (step: string) => JSON.stringify({ purpose: 'blog', step });

const schemaName = (step: string) =>
  step
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'answer';

// OpenAI strict mode requires every object to list all properties in `required`, forbid extra
// properties, and omit the top-level `$schema` key; optional fields must use `.nullable()`.
export function strictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const tighten = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(tighten);
    if (node === null || typeof node !== 'object') return node;
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
      if (key === '$schema') continue;
      result[key] = tighten(value);
    }
    if (result.type === 'object' && result.properties) {
      result.required = Object.keys(result.properties as object);
      result.additionalProperties = false;
    }
    return result;
  };
  return tighten(z.toJSONSchema(schema)) as Record<string, unknown>;
}

export function gatewayModels(
  gateway: Gateway,
  { fetcher = patientFetch, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)) } = {}
): Models {
  const base = gateway.url.replace(/\/+$/, '');

  async function openaiChat(step: string, payload: Record<string, unknown>): Promise<TextAnswer> {
    for (let attempt = 0; ; attempt++) {
      const response = await fetcher(`${base}/openai/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-aig-authorization': `Bearer ${gateway.token}`,
          'cf-aig-metadata': metadata(step),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(600_000),
      });
      if (!response.ok) {
        const text = (await response.text()).slice(0, 400);
        if ((response.status === 429 || response.status >= 500) && attempt < retries) {
          await sleep(2_000 * 2 ** attempt);
          continue;
        }
        throw new Error(`${step}: the gateway answered ${response.status}: ${text}`);
      }
      const body = (await response.json()) as {
        choices?: { finish_reason?: string; message?: { content?: string; refusal?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const choice = body.choices?.[0];
      const usage = {
        input: body.usage?.prompt_tokens ?? 0,
        output: body.usage?.completion_tokens ?? 0,
      };
      if (choice?.message?.refusal) {
        throw new PaidAnswerError(`${step}: the model refused: ${choice.message.refusal}`, usage);
      }
      if (choice?.finish_reason !== 'stop') {
        throw new PaidAnswerError(
          `${step}: the answer stopped early (${choice?.finish_reason}).`,
          usage
        );
      }
      return { text: choice.message?.content ?? '', usage };
    }
  }

  function openai(request: TextRequest): Promise<TextAnswer> {
    return openaiChat(request.step, {
      model: request.model,
      reasoning_effort: request.effort,
      max_completion_tokens: maxTokens,
      messages: [{ role: 'system', content: request.system }, ...request.messages],
    });
  }

  async function openaiStructured<T>(request: StructuredRequest<T>): Promise<StructuredAnswer> {
    const userContent = request.images?.length
      ? [
          ...request.images.flatMap((image) => [
            { type: 'text' as const, text: image.label },
            {
              type: 'image_url' as const,
              image_url: { url: `data:${image.mediaType};base64,${image.data}` },
            },
          ]),
          { type: 'text' as const, text: request.user },
        ]
      : request.user;
    const { text, usage } = await openaiChat(request.step, {
      model: request.model,
      reasoning_effort: request.effort,
      max_completion_tokens: maxTokens,
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: userContent },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: schemaName(request.step),
          strict: true,
          schema: strictJsonSchema(request.schema),
        },
      },
    });
    if (!text.trim()) {
      throw new PaidAnswerError(`${request.step}: the answer holds no text.`, usage);
    }
    return { raw: text, usage };
  }

  const anthropicKey = gateway.anthropicApiKey?.trim();
  const anthropic = new Anthropic({
    baseURL: `${base}/anthropic`,
    apiKey: anthropicKey || 'unified-billing',
    defaultHeaders: {
      'cf-aig-authorization': `Bearer ${gateway.token}`,
      ...(anthropicKey ? { 'x-api-key': anthropicKey } : {}),
    },
    fetch: anthropicKey ? withoutBearerAuth(fetcher) : withoutProviderKey(fetcher),
    timeout: 600_000,
  });

  async function claude(request: TextRequest): Promise<TextAnswer> {
    const message = await anthropic.beta.messages.create(
      {
        model: request.model,
        max_tokens: maxTokens,
        output_config: { effort: request.effort },
        system: request.system,
        messages: request.messages,
      },
      { headers: { 'cf-aig-metadata': metadata(request.step) } }
    );
    const usage = { input: message.usage.input_tokens, output: message.usage.output_tokens };
    if (message.stop_reason !== 'end_turn') {
      throw new PaidAnswerError(
        `${request.step}: the answer stopped early (${message.stop_reason}).`,
        usage
      );
    }
    const text = message.content.flatMap((block) => (block.type === 'text' ? [block.text] : []));
    if (text.length === 0) {
      throw new PaidAnswerError(`${request.step}: the answer holds no text.`, usage);
    }
    return { text: text.join(''), usage };
  }

  async function claudeStructured<T>(request: StructuredRequest<T>): Promise<StructuredAnswer> {
    const message = await anthropic.beta.messages.create(
      {
        model: request.model,
        max_tokens: maxTokens,
        output_config: { effort: request.effort, format: betaZodOutputFormat(request.schema) },
        system: request.system,
        messages: [
          {
            role: 'user',
            content: request.images?.length
              ? [
                  ...request.images.flatMap((image) => [
                    { type: 'text' as const, text: image.label },
                    {
                      type: 'image' as const,
                      source: {
                        type: 'base64' as const,
                        media_type: image.mediaType,
                        data: image.data,
                      },
                    },
                  ]),
                  { type: 'text' as const, text: request.user },
                ]
              : request.user,
          },
        ],
      },
      { headers: { 'cf-aig-metadata': metadata(request.step) } }
    );
    const usage = { input: message.usage.input_tokens, output: message.usage.output_tokens };
    if (message.stop_reason !== 'end_turn') {
      throw new PaidAnswerError(
        `${request.step}: the answer stopped early (${message.stop_reason}).`,
        usage
      );
    }
    const text = message.content.find((block) => block.type === 'text');
    if (text?.type !== 'text') {
      throw new PaidAnswerError(`${request.step}: the answer holds no text.`, usage);
    }
    return { raw: text.text, usage };
  }

  return {
    text: (request) => (isClaude(request.model) ? claude(request) : openai(request)),
    structured: (request) =>
      isClaude(request.model) ? claudeStructured(request) : openaiStructured(request),
  };
}

// AI Gateway's /anthropic endpoint checks `x-api-key` for BYOK passthrough and ignores
// `Authorization: Bearer`, which @anthropic-ai/sdk v1.15+ sends by default.
export function withoutBearerAuth(inner: typeof fetch): typeof fetch {
  return (input, init) => {
    const headers = new Headers(init?.headers);
    headers.delete('authorization');
    return inner(input, { ...init, headers });
  };
}

// AI Gateway forwards any provider credential it finds on the request and only then falls back
// to Unified Billing, so the SDK's placeholder key must not reach it.
export function withoutProviderKey(inner: typeof fetch): typeof fetch {
  return (input, init) => {
    const headers = new Headers(init?.headers);
    headers.delete('x-api-key');
    headers.delete('authorization');
    return inner(input, { ...init, headers });
  };
}
