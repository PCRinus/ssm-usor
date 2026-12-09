import {
  addUsage,
  costOf,
  type ModelId,
  type ModelProvider,
  modelProviders,
  noUsage,
  type Usage,
} from './models';
import type { ChatMessage } from './prompts';
import type { AnswerFormat } from './wire';

export type ReasoningEffort = 'low' | 'medium' | 'high';

export interface GatewayOptions {
  // The gateway's base URL, up to the gateway's name: https://gateway.ai.cloudflare.com/v1/<account>/<gateway>.
  baseUrl: string;
  token: string;
  fetch?: typeof fetch;
  sleep?: (milliseconds: number) => Promise<void>;
  timeoutMilliseconds?: number;
}

export interface CompletionRequest<T> {
  model: ModelId;
  messages: ChatMessage[];
  answer: AnswerFormat<T>;
  // Left out, the model reasons as much as it does by default.
  reasoningEffort?: ReasoningEffort;
  // Reasoning tokens count toward it.
  maxCompletionTokens: number;
  signal?: AbortSignal;
  omitPayloadLogs?: boolean;
  // `part` names the library part a request reads for (ADR 034), as `instructions_ssm`;
  // `purpose` marks a test run's requests in the gateway's logs (docs/import-test-runs.md). A
  // reading outside an import has no `importId` and names what it reads and for which client
  // instead (ADR 030).
  metadata: {
    // Absent only for the legislation fix, which reads for no organization and names the legal
    // change instead.
    organizationId?: string;
    importId?: string;
    part?: string;
    purpose?: 'test-run';
    reading?: 'safety_sheet' | 'legislation_fix';
    clientId?: string;
    change?: string;
  };
}

export interface Completion<T> {
  value: T;
  usage: Usage;
  // In USD.
  cost: number;
  attempts: number;
}

// Both errors carry what the failed attempts used, which is billed all the same.
export class GatewayError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly usage: Usage,
    readonly cost: number
  ) {
    super(message);
    this.name = 'GatewayError';
  }
}

export class ModelAnswerError extends Error {
  constructor(
    message: string,
    readonly reason: 'refused' | 'incomplete' | 'outside_schema',
    readonly usage: Usage,
    readonly cost: number
  ) {
    super(message);
    this.name = 'ModelAnswerError';
  }
}

const transientRetries = 3;
const answerAttempts = 2;

const retryable = (status: number) => status === 429 || status >= 500;

function backoff(retry: number, retryAfter: string | null) {
  const seconds = Number(retryAfter);
  if (retryAfter !== null && Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds, 60) * 1000;
  }
  return 2000 * 2 ** retry;
}

interface ChatCompletion {
  choices?: {
    finish_reason?: string;
    message?: { content?: string | null; refusal?: string | null };
  }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
  };
}

function usageOf(body: ChatCompletion): Usage {
  const prompt = body.usage?.prompt_tokens ?? 0;
  const cached = body.usage?.prompt_tokens_details?.cached_tokens ?? 0;
  return {
    input: prompt - cached,
    cachedInput: cached,
    output: body.usage?.completion_tokens ?? 0,
  };
}

// Gemini goes through the gateway's unified endpoint named as Google AI Studio, the Gemini API
// whose paid terms the legal pages cite; the Workers AI catalog does not say which Google backend
// serves it (ADR 043).
const routes: Record<ModelProvider, { path: string; model: (id: ModelId) => string }> = {
  openai: { path: 'openai/chat/completions', model: (id) => id },
  google: { path: 'compat/chat/completions', model: (id) => `google-ai-studio/${id}` },
};

// Gemini wrapped the JSON it was asked for in a Markdown code fence when it was reached through
// the Workers AI catalog; one answer on the unified endpoint is too few to rule that out there.
const unfenced = (content: string) =>
  content
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');

// Romanian writes ș and ț with a comma below; models sometimes answer with the legacy cedilla
// forms, which look alike but miss searches and matches against what people type. The answer is
// walked after parsing, so a letter the model wrote as a JSON escape is caught too.
const cedillas = new Map([
  ['ş', 'ș'],
  ['Ş', 'Ș'],
  ['ţ', 'ț'],
  ['Ţ', 'Ț'],
]);

function commaBelow(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.normalize('NFC').replace(/[şŞţŢ]/g, (letter) => cedillas.get(letter) ?? letter);
  }
  if (Array.isArray(value)) return value.map(commaBelow);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, commaBelow(item)]));
  }
  return value;
}

const defaultSleep = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export function createModelClient(options: GatewayOptions) {
  const fetchImpl = options.fetch ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const baseUrl = options.baseUrl.replace(/\/+$/, '');

  async function post(
    url: string,
    body: unknown,
    request: CompletionRequest<unknown>,
    spent: { usage: Usage; cost: number }
  ) {
    for (let retry = 0; ; retry++) {
      let response: Response;
      try {
        request.signal?.throwIfAborted();
        const timeout = AbortSignal.timeout(options.timeoutMilliseconds ?? 600_000);
        response = await fetchImpl(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'cf-aig-authorization': `Bearer ${options.token}`,
            ...(request.omitPayloadLogs
              ? {
                  'cf-aig-collect-log': 'false',
                  'cf-aig-collect-log-payload': 'false',
                  'cf-aig-skip-cache': 'true',
                }
              : { 'cf-aig-metadata': JSON.stringify(request.metadata) }),
          },
          body: JSON.stringify(body),
          signal: request.signal ? AbortSignal.any([request.signal, timeout]) : timeout,
          // Workers reject `redirect: 'error'` before sending; a redirect then fails as a non-ok status.
          ...(request.omitPayloadLogs ? { redirect: 'manual' } : {}),
        });
      } catch (error) {
        const timedOut =
          error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
        // A request that ran out its whole timeout is not tried again: three more would outlast
        // the queue consumer's own limit.
        if (!timedOut && !request.omitPayloadLogs && retry < transientRetries) {
          await sleep(backoff(retry, null));
          continue;
        }
        const detail = request.omitPayloadLogs
          ? '.'
          : `: ${(error instanceof Error ? error.message : String(error)).slice(0, 300)}`;
        throw new GatewayError(
          timedOut
            ? 'The gateway did not answer in time.'
            : `The gateway could not be reached${detail}`,
          null,
          spent.usage,
          spent.cost
        );
      }
      if (response.ok) return (await response.json()) as ChatCompletion;
      const text = request.omitPayloadLogs ? '' : await response.text();
      if (retryable(response.status) && !request.omitPayloadLogs && retry < transientRetries) {
        await sleep(backoff(retry, response.headers.get('retry-after')));
        continue;
      }
      throw new GatewayError(
        `The gateway answered ${response.status}${request.omitPayloadLogs ? '.' : `: ${text.slice(0, 300)}`}`,
        response.status,
        spent.usage,
        spent.cost
      );
    }
  }

  return {
    async complete<T>(request: CompletionRequest<T>): Promise<Completion<T>> {
      const route = routes[modelProviders[request.model]];
      const url = `${baseUrl}/${route.path}`;
      const body = {
        model: route.model(request.model),
        messages: request.messages,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: request.answer.name,
            strict: true,
            schema: request.answer.jsonSchema,
          },
        },
        reasoning_effort: request.reasoningEffort,
        max_completion_tokens: request.maxCompletionTokens,
      };
      let usage = noUsage;
      // Each attempt is priced on its own: a price tier depends on one request's prompt size.
      let cost = 0;
      let problem = '';
      for (let attempt = 1; attempt <= answerAttempts; attempt++) {
        const completion = await post(url, body, request, { usage, cost });
        const attemptUsage = usageOf(completion);
        usage = addUsage(usage, attemptUsage);
        cost += costOf(request.model, attemptUsage);
        const choice = completion.choices?.[0];
        const fail = (reason: ModelAnswerError['reason'], message: string) =>
          new ModelAnswerError(message, reason, usage, cost);
        if (choice?.message?.refusal) {
          throw fail(
            'refused',
            request.omitPayloadLogs
              ? 'The model refused.'
              : `The model refused: ${choice.message.refusal}`
          );
        }
        if (choice?.finish_reason !== 'stop') {
          throw fail(
            'incomplete',
            request.omitPayloadLogs
              ? 'The answer stopped early.'
              : `The answer stopped early (${choice?.finish_reason ?? 'no choice'}).`
          );
        }
        try {
          const value = request.answer.parse(
            commaBelow(JSON.parse(unfenced(choice.message?.content ?? '')))
          );
          return { value, usage, cost, attempts: attempt };
        } catch (error) {
          problem = request.omitPayloadLogs
            ? ''
            : error instanceof Error
              ? error.message.slice(0, 500)
              : String(error);
        }
      }
      throw new ModelAnswerError(
        request.omitPayloadLogs
          ? 'The answer was outside the schema twice.'
          : `The answer was outside the schema twice: ${problem}`,
        'outside_schema',
        usage,
        cost
      );
    },
  };
}

export type ModelClient = ReturnType<typeof createModelClient>;
