import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { Agent } from 'undici';
import type { z } from 'zod';

export const factSheetModel = 'gpt-6.1-sol';
export const writerModel = 'gpt-6.1-sol';
export const reviewerModel = 'claude-sonnet-5-5';
// The news scan's classifier: Haiku answers through the structured path below, so its verdicts
// are decoded against the schema, at Luna's price.
export const newsModel = 'claude-haiku-5-5';
export const photoModel = 'claude-haiku-5-5';
export const illustratorModel = 'claude-sonnet-5-5';
export const styleModel = 'gpt-6.1-sol';

export type ModelId =
  | typeof factSheetModel
  | typeof writerModel
  | typeof reviewerModel
  | typeof newsModel
  | typeof styleModel;

const isClaude = (model: ModelId) => model.startsWith('claude-');

// USD per million tokens at list price.
export const modelRates: Record<ModelId, { input: number; output: number }> = {
  'gpt-6.1-sol': { input: 2, output: 10 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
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

export function gatewayModels(
  gateway: Gateway,
  { fetcher = patientFetch, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)) } = {}
): Models {
  const base = gateway.url.replace(/\/+$/, '');

  async function openai(request: TextRequest): Promise<TextAnswer> {
    for (let attempt = 0; ; attempt++) {
      const response = await fetcher(`${base}/openai/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-aig-authorization': `Bearer ${gateway.token}`,
          'cf-aig-metadata': metadata(request.step),
        },
        body: JSON.stringify({
          model: request.model,
          reasoning_effort: request.effort,
          max_completion_tokens: maxTokens,
          messages: [{ role: 'system', content: request.system }, ...request.messages],
        }),
        signal: AbortSignal.timeout(600_000),
      });
      if (!response.ok) {
        const text = (await response.text()).slice(0, 400);
        if ((response.status === 429 || response.status >= 500) && attempt < retries) {
          await sleep(2_000 * 2 ** attempt);
          continue;
        }
        throw new Error(`${request.step}: the gateway answered ${response.status}: ${text}`);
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
        throw new PaidAnswerError(
          `${request.step}: the model refused: ${choice.message.refusal}`,
          usage
        );
      }
      if (choice?.finish_reason !== 'stop') {
        throw new PaidAnswerError(
          `${request.step}: the answer stopped early (${choice?.finish_reason}).`,
          usage
        );
      }
      return { text: choice.message?.content ?? '', usage };
    }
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

  return {
    text: (request) => (isClaude(request.model) ? claude(request) : openai(request)),
    async structured<T>(request: StructuredRequest<T>): Promise<StructuredAnswer> {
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
    },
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
