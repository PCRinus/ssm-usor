import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';

import { type DraftCall, draftModel, draftSchema } from './draft.js';

export function claudeCall(apiKey: string, fetcher: typeof fetch = fetch): DraftCall {
  const client = new Anthropic({
    baseURL: 'https://api.anthropic.com',
    apiKey,
    fetch: fetcher,
    timeout: 120_000,
  });
  return async ({ system, user }) => {
    const message = await client.beta.messages.create({
      model: draftModel,
      max_tokens: 16_000,
      output_config: { effort: 'high', format: betaZodOutputFormat(draftSchema) },
      system,
      messages: [{ role: 'user', content: user }],
    });
    if (message.stop_reason === 'refusal') {
      throw new Error(`the model declined (${message.stop_details?.category ?? 'no category'})`);
    }
    if (message.stop_reason !== 'end_turn') {
      throw new Error(`the answer stopped early (${message.stop_reason})`);
    }
    const text = message.content.find((block) => block.type === 'text');
    if (text === undefined) throw new Error('the answer holds no text');
    return JSON.parse(text.text) as unknown;
  };
}
