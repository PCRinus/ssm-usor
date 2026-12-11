import { describe, expect, it, vi } from 'vitest';

import { claudeCall, withoutProviderKey } from './claude';

describe('withoutProviderKey', () => {
  it('drops both SDK auth headers and keeps the gateway token', async () => {
    const inner = vi.fn().mockResolvedValue(new Response('{}'));

    await withoutProviderKey(inner as unknown as typeof fetch)('https://gateway.example/v1', {
      method: 'POST',
      headers: {
        'x-api-key': 'unified-billing',
        authorization: 'Bearer unified-billing',
        'cf-aig-authorization': 'Bearer token',
      },
    });

    const headers = inner.mock.calls[0]![1].headers as Headers;
    expect(headers.get('x-api-key')).toBeNull();
    expect(headers.get('authorization')).toBeNull();
    expect(headers.get('cf-aig-authorization')).toBe('Bearer token');
  });
});

describe('claudeCall', () => {
  it('forwards x-api-key through AI Gateway when anthropicApiKey is set', async () => {
    const calls: { url: string; headers: Headers }[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), headers: new Headers(init?.headers) });
      return new Response(
        JSON.stringify({
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-haiku-5-5',
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: '{"headline":"Test"}' }],
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
        { headers: { 'content-type': 'application/json' } }
      );
    };

    const call = claudeCall(
      { url: 'https://gateway.example/v1/acc/gw', token: 'gw-tok', anthropicApiKey: 'sk-ant-test' },
      fetcher
    );
    await expect(call({ system: 'S', user: 'U' })).resolves.toEqual({ headline: 'Test' });
    expect(calls[0]!.url).toBe('https://gateway.example/v1/acc/gw/anthropic/v1/messages');
    expect(calls[0]!.headers.get('x-api-key')).toBe('sk-ant-test');
    expect(calls[0]!.headers.get('authorization')).toBeNull();
    expect(calls[0]!.headers.get('cf-aig-authorization')).toBe('Bearer gw-tok');
  });
});
