import { describe, expect, it } from 'vitest';

import {
  modelProviders,
  modelRates,
  statementIdReadFallbackModel,
  statementIdReadModel,
} from './models';
import { statementIdFields, statementIdReadRequest } from './statement-id-read';

describe('statementIdReadRequest', () => {
  const signal = new AbortController().signal;
  const images = ['data:image/jpeg;base64,AAAA'];

  it('defaults to the primary model and accepts the OpenAI fallback model', () => {
    const primary = statementIdReadRequest(images, signal);
    const fallback = statementIdReadRequest(images, signal, statementIdReadFallbackModel);

    expect(primary.model).toBe(statementIdReadModel);
    expect(fallback.model).toBe(statementIdReadFallbackModel);
    expect(modelProviders[statementIdReadFallbackModel]).toBe('openai');
    expect(modelRates[statementIdReadFallbackModel]).toBeTypeOf('function');
    expect(fallback.omitPayloadLogs).toBe(true);
    expect(fallback.metadata).toEqual({});
    expect(fallback.messages).toEqual(primary.messages);
    expect(fallback.answer).toBe(primary.answer);
  });

  it('produces an OpenAI strict-mode compatible JSON schema', () => {
    const { answer } = statementIdReadRequest(images, signal, statementIdReadFallbackModel);
    const schema = answer.jsonSchema as {
      type: string;
      additionalProperties: boolean;
      required: string[];
      properties: Record<string, { type: string; enum?: string[] }>;
    };

    expect(schema).not.toHaveProperty('$schema');
    expect(schema.type).toBe('object');
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required.slice().sort()).toEqual([
      'expiresOn',
      'format',
      'issuedOn',
      'issuer',
      'number',
      'series',
    ]);
    expect(schema.properties.format).toEqual({ type: 'string', enum: ['old', 'electronic', ''] });
    for (const key of ['series', 'number', 'issuer', 'issuedOn', 'expiresOn']) {
      expect(schema.properties[key]).toEqual({ type: 'string' });
    }
  });

  it('restores empty wire strings to null and extracts valid card fields', () => {
    const { answer } = statementIdReadRequest(images, signal, statementIdReadFallbackModel);
    const parsed = answer.parse({
      format: 'electronic',
      series: '',
      number: 'RO 0000123',
      issuer: '',
      issuedOn: '',
      expiresOn: '2036-10-05',
    });

    expect(statementIdFields(parsed)).toEqual({
      documentType: 'ci',
      format: 'electronic',
      series: null,
      number: 'RO0000123',
      issuer: null,
      issuedOn: null,
      expiresOn: '2036-10-05',
    });
  });
});
