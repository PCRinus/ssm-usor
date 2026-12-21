import { describe, expect, it } from 'vitest';

import { claudeCall } from './claude';

describe('claudeCall', () => {
  it('requests Sonnet directly from Anthropic using only the API key', async () => {
    const calls: { url: string; headers: Headers; body: unknown }[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      calls.push({
        url: String(input),
        headers: new Headers(init?.headers),
        body: JSON.parse(String(init?.body)),
      });
      return new Response(
        JSON.stringify({
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-sonnet-5-5',
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: '{"headline":"Test"}' }],
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
        { headers: { 'content-type': 'application/json' } }
      );
    };

    const call = claudeCall('sk-ant-test', fetcher);
    await expect(call({ system: 'S', user: 'U' })).resolves.toEqual({ headline: 'Test' });
    expect(calls[0]!.body).toMatchObject({
      model: 'claude-sonnet-5-5',
      output_config: { effort: 'high' },
    });
    expect(calls[0]!.url).toBe('https://api.anthropic.com/v1/messages');
    expect(calls[0]!.headers.get('authorization')).toBe('Bearer sk-ant-test');
    expect(calls[0]!.headers.get('cf-aig-authorization')).toBeNull();
  });
});
