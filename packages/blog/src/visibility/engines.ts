import Anthropic from '@anthropic-ai/sdk';
import { Agent } from 'undici';

import { type Gateway, withoutBearerAuth, withoutProviderKey } from '../gateway';

export type SearchEngineId = 'openai' | 'claude' | 'google' | 'perplexity';

export const defaultEngines: SearchEngineId[] = ['openai', 'claude', 'google'];

export const engineLabels: Record<SearchEngineId, string> = {
  openai: 'ChatGPT (OpenAI)',
  claude: 'Claude',
  google: 'Google (Gemini)',
  perplexity: 'Perplexity',
};

export interface SearchObservation {
  engine: SearchEngineId;
  answer: string;
  citedUrls: string[];
  citedDomains: string[];
  costUsd: number;
}

export interface SearchClient {
  engines: SearchEngineId[];
  ask(engine: SearchEngineId, query: string): Promise<SearchObservation>;
}

const openAiModel = 'gpt-6-luna';
const claudeModel = 'claude-haiku-5-5';
const geminiModel = 'gemini-3.1-flash-lite';
const perplexityModel = 'sonar';

const rates = {
  openai: { inputPerMillion: 0.1, outputPerMillion: 0.5, perSearch: 0.01 },
  claude: { inputPerMillion: 0.1, outputPerMillion: 0.5, perSearch: 0.01 },
  google: { inputPerMillion: 0.25, outputPerMillion: 1.5, perSearch: 0.014 },
  perplexity: { inputPerMillion: 1, outputPerMillion: 1, perRequest: 0.005 },
} as const;

const retries = 2;
const patient = new Agent({ headersTimeout: 180_000, bodyTimeout: 180_000 });
const patientFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, dispatcher: patient } as RequestInit);

const systemPrompt =
  'Răspunde concis în limba română folosind căutarea web. Menționează sursele sau platformele relevante.';

const metadata = (engine: SearchEngineId) => JSON.stringify({ purpose: 'visibility', engine });

const redirectHosts = new Set(['vertexaisearch.cloud.google.com']);

export function normalizeDomain(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  try {
    const host = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`).hostname;
    const bare = host.replace(/^www\./, '');
    if (!bare.includes('.') || redirectHosts.has(bare)) return null;
    return bare;
  } catch {
    return null;
  }
}

export function extractDomains(urls: string[], fallbackTitles: string[] = []): string[] {
  const domains = new Set<string>();
  for (const url of urls) {
    const domain = normalizeDomain(url);
    if (domain) domains.add(domain);
  }
  for (const title of fallbackTitles) {
    const domain = normalizeDomain(title);
    if (domain) domains.add(domain);
  }
  return [...domains];
}

async function fetchWithRetry(
  fetcher: typeof fetch,
  sleep: (ms: number) => Promise<void>,
  url: string,
  init: RequestInit,
  label: string
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(120_000) });
    if (response.ok) return response;
    const text = (await response.text()).slice(0, 300);
    if ((response.status === 429 || response.status >= 500) && attempt < retries) {
      await sleep(2_000 * 2 ** attempt);
      continue;
    }
    throw new Error(`${label} answered ${response.status}: ${text}`);
  }
}

export interface SearchClientOptions {
  gateway: Gateway;
  perplexityApiKey?: string;
  engines?: SearchEngineId[];
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

interface OpenAiResponsesBody {
  output_text?: string;
  output?: {
    type?: string;
    action?: { sources?: { url?: string }[] };
    content?: {
      type?: string;
      text?: string;
      annotations?: { type?: string; url?: string }[];
    }[];
  }[];
  usage?: { input_tokens?: number; output_tokens?: number };
}

interface GeminiGenerateBody {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    groundingMetadata?: {
      webSearchQueries?: string[];
      groundingChunks?: { web?: { uri?: string; title?: string } }[];
    };
  }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

interface PerplexityBody {
  choices?: { message?: { content?: string } }[];
  citations?: string[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export function createSearchClient({
  gateway,
  perplexityApiKey,
  engines,
  fetcher = patientFetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: SearchClientOptions): SearchClient {
  const base = gateway.url.replace(/\/+$/, '');
  const activeEngines = engines ?? [
    ...defaultEngines,
    ...(perplexityApiKey ? (['perplexity'] as const) : []),
  ];

  const anthropicKey = gateway.anthropicApiKey?.trim();
  const anthropic = new Anthropic({
    baseURL: `${base}/anthropic`,
    apiKey: anthropicKey || 'unified-billing',
    defaultHeaders: {
      'cf-aig-authorization': `Bearer ${gateway.token}`,
      ...(anthropicKey ? { 'x-api-key': anthropicKey } : {}),
    },
    fetch: anthropicKey ? withoutBearerAuth(fetcher) : withoutProviderKey(fetcher),
    timeout: 120_000,
  });

  async function askOpenAi(query: string): Promise<SearchObservation> {
    const response = await fetchWithRetry(
      fetcher,
      sleep,
      `${base}/openai/responses`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-aig-authorization': `Bearer ${gateway.token}`,
          'cf-aig-metadata': metadata('openai'),
        },
        body: JSON.stringify({
          model: openAiModel,
          instructions: systemPrompt,
          tools: [{ type: 'web_search', user_location: { type: 'approximate', country: 'RO' } }],
          input: query,
        }),
      },
      'openai/responses'
    );
    const body = (await response.json()) as OpenAiResponsesBody;
    const output = body.output ?? [];
    const texts: string[] = [];
    const urls = new Set<string>();
    let searchCalls = 0;

    for (const item of output) {
      if (item.type === 'web_search_call') {
        searchCalls++;
        for (const source of item.action?.sources ?? []) {
          if (source.url) urls.add(source.url);
        }
      }
      for (const part of item.content ?? []) {
        if (part.text) texts.push(part.text);
        for (const annotation of part.annotations ?? []) {
          if (annotation.url) urls.add(annotation.url);
        }
      }
    }

    const answer = body.output_text || texts.join('\n');
    const citedUrls = [...urls];
    const inputTokens = body.usage?.input_tokens ?? 0;
    const outputTokens = body.usage?.output_tokens ?? 0;
    const costUsd =
      (inputTokens * rates.openai.inputPerMillion + outputTokens * rates.openai.outputPerMillion) /
        1_000_000 +
      searchCalls * rates.openai.perSearch;

    return {
      engine: 'openai',
      answer,
      citedUrls,
      citedDomains: extractDomains(citedUrls),
      costUsd,
    };
  }

  async function askClaude(query: string): Promise<SearchObservation> {
    const message = await anthropic.messages.create(
      {
        model: claudeModel,
        max_tokens: 1_500,
        system: systemPrompt,
        tools: [
          {
            // Anthropic's web_search_20250305 rejects country code `RO` with HTTP 400; the
            // Romanian query and system prompt already localize results.
            type: 'web_search_20250305',
            name: 'web_search',
            max_uses: 2,
          },
        ],
        messages: [{ role: 'user', content: query }],
      },
      { headers: { 'cf-aig-metadata': metadata('claude') } }
    );

    const texts: string[] = [];
    const urls = new Set<string>();

    for (const block of message.content as unknown as Record<string, unknown>[]) {
      if (block.type === 'text' && typeof block.text === 'string') {
        texts.push(block.text);
        const citations = Array.isArray(block.citations) ? block.citations : [];
        for (const citation of citations) {
          const url = (citation as { url?: unknown } | null)?.url;
          if (typeof url === 'string' && url) urls.add(url);
        }
      } else if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
        for (const result of block.content) {
          const url = (result as { url?: unknown } | null)?.url;
          if (typeof url === 'string' && url) urls.add(url);
        }
      }
    }

    const serverUsage = (
      message.usage as unknown as { server_tool_use?: { web_search_requests?: number } }
    ).server_tool_use;
    const searchCalls = serverUsage?.web_search_requests ?? 0;
    const citedUrls = [...urls];
    const costUsd =
      (message.usage.input_tokens * rates.claude.inputPerMillion +
        message.usage.output_tokens * rates.claude.outputPerMillion) /
        1_000_000 +
      searchCalls * rates.claude.perSearch;

    return {
      engine: 'claude',
      answer: texts.join('\n'),
      citedUrls,
      citedDomains: extractDomains(citedUrls),
      costUsd,
    };
  }

  async function askGoogle(query: string): Promise<SearchObservation> {
    const response = await fetchWithRetry(
      fetcher,
      sleep,
      `${base}/google-ai-studio/v1beta/models/${geminiModel}:generateContent`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-aig-authorization': `Bearer ${gateway.token}`,
          'cf-aig-metadata': metadata('google'),
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: query }] }],
          tools: [{ google_search: {} }],
        }),
      },
      'google-ai-studio/generateContent'
    );
    const body = (await response.json()) as GeminiGenerateBody;
    const candidate = body.candidates?.[0];
    const answer = (candidate?.content?.parts ?? [])
      .map((part) => part.text ?? '')
      .join('')
      .trim();
    const chunks = candidate?.groundingMetadata?.groundingChunks ?? [];
    const urls: string[] = [];
    const titles: string[] = [];
    for (const chunk of chunks) {
      if (chunk.web?.uri) urls.push(chunk.web.uri);
      // Gemini grounding often wraps target links behind a vertexaisearch redirect and puts the
      // actual site hostname in `web.title`.
      if (chunk.web?.title) titles.push(chunk.web.title);
    }

    const searchQueries = candidate?.groundingMetadata?.webSearchQueries?.length ?? 0;
    const inputTokens = body.usageMetadata?.promptTokenCount ?? 0;
    const outputTokens = body.usageMetadata?.candidatesTokenCount ?? 0;
    const costUsd =
      (inputTokens * rates.google.inputPerMillion + outputTokens * rates.google.outputPerMillion) /
        1_000_000 +
      searchQueries * rates.google.perSearch;

    return {
      engine: 'google',
      answer,
      citedUrls: [...new Set(urls)],
      citedDomains: extractDomains(urls, titles),
      costUsd,
    };
  }

  async function askPerplexity(query: string): Promise<SearchObservation> {
    if (!perplexityApiKey) throw new Error('PERPLEXITY_API_KEY is not set.');
    const response = await fetchWithRetry(
      fetcher,
      sleep,
      'https://api.perplexity.ai/chat/completions',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${perplexityApiKey}`,
        },
        body: JSON.stringify({
          model: perplexityModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: query },
          ],
          web_search_options: { user_location: { country: 'RO' } },
        }),
      },
      'perplexity/chat/completions'
    );
    const body = (await response.json()) as PerplexityBody;
    const answer = body.choices?.[0]?.message?.content ?? '';
    const citedUrls = [...new Set(body.citations ?? [])];
    const inputTokens = body.usage?.prompt_tokens ?? 0;
    const outputTokens = body.usage?.completion_tokens ?? 0;
    const costUsd =
      (inputTokens * rates.perplexity.inputPerMillion +
        outputTokens * rates.perplexity.outputPerMillion) /
        1_000_000 +
      rates.perplexity.perRequest;

    return {
      engine: 'perplexity',
      answer,
      citedUrls,
      citedDomains: extractDomains(citedUrls),
      costUsd,
    };
  }

  return {
    engines: activeEngines,
    ask(engine, query) {
      if (engine === 'openai') return askOpenAi(query);
      if (engine === 'claude') return askClaude(query);
      if (engine === 'google') return askGoogle(query);
      return askPerplexity(query);
    },
  };
}
