import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  createSearchClient,
  extractDomains,
  normalizeDomain,
  type SearchClient,
  type SearchEngineId,
} from './engines';
import { parseVisibilityQueries, readVisibilityQueries } from './queries';
import {
  isBrandCited,
  isBrandMentioned,
  runVisibilityCheck,
  visibilityMessage,
  visibilityText,
} from './report';

const gateway = { url: 'https://gateway.example/v1/account/ssm-usor', token: 'gw-token' };

describe('visibility queries config', () => {
  it('loads the checked-in query list cleanly', () => {
    const queries = readVisibilityQueries(
      fileURLToPath(new URL('../../visibility-queries.yaml', import.meta.url))
    );
    expect(queries.length).toBeGreaterThanOrEqual(8);
    expect(new Set(queries.map((q) => q.group))).toEqual(new Set(['product', 'tool', 'blog']));
  });

  it('rejects duplicate ids', () => {
    expect(() =>
      parseVisibilityQueries(
        `queries:\n  - id: a\n    group: blog\n    query: Q1\n  - id: a\n    group: tool\n    query: Q2\n`
      )
    ).toThrow(/Duplicate/);
  });
});

describe('domain extraction and brand detection', () => {
  it('normalizes hosts and ignores Google grounding redirect hosts', () => {
    expect(normalizeDomain('https://www.SSMusor.ro/plan-de-evacuare/')).toBe('ssmusor.ro');
    expect(
      normalizeDomain('https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc')
    ).toBeNull();
    expect(
      extractDomains(
        [
          'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc',
          'https://www.ssm.ro/a',
        ],
        ['ssmusor.ro', 'Not a domain']
      )
    ).toEqual(['ssm.ro', 'ssmusor.ro']);
  });

  it('matches brand citations and Romanian diacritic/non-diacritic mentions', () => {
    expect(isBrandCited(['app.ssmusor.ro'])).toBe(true);
    expect(isBrandCited(['ssm.ro', 'easyssm.ro'])).toBe(false);
    expect(isBrandMentioned('Poți încerca SSM Ușor pentru servicii externe.')).toBe(true);
    expect(isBrandMentioned('Vezi generatorul pe ssmusor.ro.')).toBe(true);
    expect(isBrandMentioned('Platforma SSM Usor este pentru servicii externe.')).toBe(true);
    expect(isBrandMentioned('Platformele SSM.ro și EasySSM oferă soluții.')).toBe(false);
  });
});

describe('search engines over Cloudflare AI Gateway', () => {
  it('calls OpenAI Responses API with web_search and extracts annotations', async () => {
    const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
    const client = createSearchClient({
      gateway,
      engines: ['openai'],
      fetcher: async (input, init) => {
        calls.push({
          url: String(input),
          headers: new Headers(init?.headers),
          body: JSON.parse(String(init?.body)) as Record<string, unknown>,
        });
        return new Response(
          JSON.stringify({
            output_text: 'Recomandări: SSM Ușor și SSM.ro.',
            output: [
              {
                type: 'web_search_call',
                action: {
                  sources: [{ url: 'https://ssmusor.ro/functionalitati/portal-instruiri/' }],
                },
              },
              {
                type: 'message',
                content: [
                  {
                    type: 'output_text',
                    text: 'Recomandări: SSM Ușor și SSM.ro.',
                    annotations: [{ type: 'url_citation', url: 'https://www.ssm.ro/' }],
                  },
                ],
              },
            ],
            usage: { input_tokens: 1_000, output_tokens: 200 },
          })
        );
      },
    });

    const result = await client.ask('openai', 'soft servicii externe SSM');
    expect(calls[0]!.url).toBe('https://gateway.example/v1/account/ssm-usor/openai/responses');
    expect(calls[0]!.headers.get('cf-aig-authorization')).toBe('Bearer gw-token');
    expect(calls[0]!.headers.get('authorization')).toBeNull();
    expect(result.citedDomains).toEqual(['ssmusor.ro', 'ssm.ro']);
    expect(result.costUsd).toBeGreaterThan(0.01);
  });

  it('calls Anthropic Messages API with web_search tool and strips placeholder x-api-key', async () => {
    const calls: { url: string; headers: Headers }[] = [];
    const client = createSearchClient({
      gateway,
      engines: ['claude'],
      fetcher: async (input, init) => {
        calls.push({ url: String(input), headers: new Headers(init?.headers) });
        return new Response(
          JSON.stringify({
            id: 'msg_1',
            type: 'message',
            role: 'assistant',
            model: 'claude-haiku-5-5',
            stop_reason: 'end_turn',
            content: [
              {
                type: 'web_search_tool_result',
                content: [
                  { type: 'web_search_result', url: 'https://ssmusor.ro/plan-de-evacuare/' },
                ],
              },
              {
                type: 'text',
                text: 'Poți folosi generatorul gratuit SSM Ușor.',
                citations: [{ url: 'https://legislatie.just.ro/Public/DetaliiDocument/1' }],
              },
            ],
            usage: {
              input_tokens: 800,
              output_tokens: 150,
              server_tool_use: { web_search_requests: 1 },
            },
          }),
          { headers: { 'content-type': 'application/json' } }
        );
      },
    });

    const result = await client.ask('claude', 'generator plan de evacuare');
    expect(calls[0]!.url).toBe('https://gateway.example/v1/account/ssm-usor/anthropic/v1/messages');
    expect(calls[0]!.headers.get('x-api-key')).toBeNull();
    expect(result.citedDomains).toEqual(['ssmusor.ro', 'legislatie.just.ro']);
    expect(result.costUsd).toBeGreaterThan(0.01);
  });

  it('forwards x-api-key to Anthropic via AI Gateway when anthropicApiKey is configured', async () => {
    const headersSeen: Headers[] = [];
    const client = createSearchClient({
      gateway: { ...gateway, anthropicApiKey: 'sk-ant-ultra' },
      engines: ['claude'],
      fetcher: async (_input, init) => {
        headersSeen.push(new Headers(init?.headers));
        return new Response(
          JSON.stringify({
            id: 'msg_2',
            type: 'message',
            role: 'assistant',
            model: 'claude-haiku-5-5',
            stop_reason: 'end_turn',
            content: [{ type: 'text', text: 'SSM Ușor.' }],
            usage: { input_tokens: 100, output_tokens: 20 },
          }),
          { headers: { 'content-type': 'application/json' } }
        );
      },
    });

    await client.ask('claude', 'soft SSM');
    expect(headersSeen[0]!.get('x-api-key')).toBe('sk-ant-ultra');
    expect(headersSeen[0]!.get('authorization')).toBeNull();
    expect(headersSeen[0]!.get('cf-aig-authorization')).toBe('Bearer gw-token');
  });

  it('calls Gemini Google Search grounding and extracts hostnames from grounding titles', async () => {
    const client = createSearchClient({
      gateway,
      engines: ['google'],
      fetcher: async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text: 'Vezi EasySSM și SSM Ușor.' }] },
                groundingMetadata: {
                  webSearchQueries: ['soft servicii externe SSM'],
                  groundingChunks: [
                    {
                      web: {
                        uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/123',
                        title: 'easyssm.ro',
                      },
                    },
                    {
                      web: {
                        uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/456',
                        title: 'ssmusor.ro',
                      },
                    },
                  ],
                },
              },
            ],
            usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 100 },
          })
        ),
    });

    const result = await client.ask('google', 'soft servicii externe SSM');
    expect(result.citedDomains).toEqual(['easyssm.ro', 'ssmusor.ro']);
    expect(result.costUsd).toBeGreaterThan(0.014);
  });
});

describe('runVisibilityCheck and Discord report', () => {
  it('aggregates multiple runs, tolerates engine errors, and formats a Discord digest', async () => {
    const queries = [
      { id: 'q1', group: 'product' as const, query: 'Soft servicii externe SSM' },
      { id: 'q2', group: 'tool' as const, query: 'Generator plan de evacuare gratuit' },
    ];
    let openAiCount = 0;
    const stubClient: SearchClient = {
      engines: ['openai', 'google'] satisfies SearchEngineId[],
      async ask(engine, query) {
        if (engine === 'google' && query.includes('plan')) {
          throw new Error('503 temporary');
        }
        if (engine === 'openai') {
          openAiCount++;
          return {
            engine,
            answer: openAiCount === 1 ? 'SSM Ușor și SSM.ro' : 'Doar SSM.ro',
            citedUrls:
              openAiCount === 1 ? ['https://ssmusor.ro/', 'https://ssm.ro/'] : ['https://ssm.ro/'],
            citedDomains: openAiCount === 1 ? ['ssmusor.ro', 'ssm.ro'] : ['ssm.ro'],
            costUsd: 0.012,
          };
        }
        return {
          engine,
          answer: 'EasySSM oferă gestiune SSM.',
          citedUrls: ['https://easyssm.ro/'],
          citedDomains: ['easyssm.ro'],
          costUsd: 0.015,
        };
      },
    };

    const report = await runVisibilityCheck(stubClient, queries, {
      date: '2026-12-11',
      runs: 2,
    });

    expect(report.totalCalls).toBe(8);
    expect(report.succeededCalls).toBe(6);
    expect(report.citedCalls).toBe(1);
    expect(report.mentionedCalls).toBe(1);
    expect(report.topDomains[0]).toEqual({ domain: 'ssm.ro', count: 4 });

    const message = visibilityMessage(report);
    const rendered = visibilityText(message);
    expect(rendered).toContain('AI & Search visibility (2026-12-11)');
    expect(rendered).toContain('1/6 cited, 1/6 mentioned');
    expect(rendered).toContain('Google: err');
    expect(rendered).toContain('ssm.ro');
  });
});
