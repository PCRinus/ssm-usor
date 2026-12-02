import { describe, expect, it } from 'vitest';

import { parseWriterOutput, WriterOutputError, writerText } from './writer-output';

describe('parseWriterOutput', () => {
  it('reads the title, the description and the body', () => {
    expect(
      parseWriterOutput(
        'TITLU: Un titlu\nDESCRIERE: O descriere.\n\nPrimul paragraf.\n\n## Secțiune\n'
      )
    ).toEqual({
      title: 'Un titlu',
      description: 'O descriere.',
      body: 'Primul paragraf.\n\n## Secțiune',
    });
  });

  it('round-trips through writerText', () => {
    const draft = { title: 'T', description: 'D', body: 'B' };
    expect(parseWriterOutput(writerText(draft))).toEqual(draft);
  });

  it.each([
    ['a missing title', 'DESCRIERE: D\n\nB'],
    ['a bold label', '**TITLU:** T\nDESCRIERE: D\n\nB'],
    ['a missing description', 'TITLU: T\n\nB'],
    ['no empty line', 'TITLU: T\nDESCRIERE: D\nB'],
    ['no body', 'TITLU: T\nDESCRIERE: D\n\n'],
    ['a code fence', 'TITLU: T\nDESCRIERE: D\n\n```\nB\n```'],
  ])('refuses %s', (_, text) => {
    expect(() => parseWriterOutput(text)).toThrow(WriterOutputError);
  });
});
