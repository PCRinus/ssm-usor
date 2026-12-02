import { describe, expect, it } from 'vitest';

import { parseWriterOutput, WriterOutputError, writerText } from './writer-output';

describe('parseWriterOutput', () => {
  it('reads the title, the description, the lede and the body', () => {
    expect(
      parseWriterOutput(
        'TITLU: Un titlu\nDESCRIERE: O descriere.\nLEAD: Afli ce faci.\n\nPrimul paragraf.\n\n## Secțiune\n'
      )
    ).toEqual({
      title: 'Un titlu',
      description: 'O descriere.',
      lede: 'Afli ce faci.',
      body: 'Primul paragraf.\n\n## Secțiune',
    });
  });

  it('leaves a missing or empty lede empty, for the checks to report', () => {
    expect(parseWriterOutput('TITLU: T\nDESCRIERE: D\n\nB').lede).toBe('');
    expect(parseWriterOutput('TITLU: T\nDESCRIERE: D\nLEAD:\n\nB').lede).toBe('');
  });

  it('round-trips through writerText, a timeline included', () => {
    const draft = {
      title: 'T',
      description: 'D',
      lede: 'L',
      body: 'B\n\n```timeline\nsteps:\n  - label: "A: b"\n  - label: C\ncaption: x\n```\n\nE',
    };
    expect(parseWriterOutput(writerText(draft))).toEqual(draft);
  });

  it('takes an unclosed timeline, for the checks to report', () => {
    expect(
      parseWriterOutput('TITLU: T\nDESCRIERE: D\nLEAD: L\n\nB\n\n```timeline\nsteps:').body
    ).toContain('```timeline');
  });

  it.each([
    ['a missing title', 'DESCRIERE: D\n\nB'],
    ['a bold label', '**TITLU:** T\nDESCRIERE: D\n\nB'],
    ['a missing description', 'TITLU: T\n\nB'],
    ['no empty line', 'TITLU: T\nDESCRIERE: D\nB'],
    ['no body', 'TITLU: T\nDESCRIERE: D\n\n'],
    ['no empty line after the lede', 'TITLU: T\nDESCRIERE: D\nLEAD: L\nB'],
    ['a code fence', 'TITLU: T\nDESCRIERE: D\n\n```\nB\n```'],
    ['a yaml fence', 'TITLU: T\nDESCRIERE: D\nLEAD: L\n\n```yaml\nsteps: []\n```'],
  ])('refuses %s', (_, text) => {
    expect(() => parseWriterOutput(text)).toThrow(WriterOutputError);
  });
});
