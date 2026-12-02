import { describe, expect, it } from 'vitest';

import { timelinePlugin } from './timelinePlugin';

const fileURL = new URL('file:///site/src/content/blog/abilitarea.md');

function run(node: { lang?: string; value: string }) {
  const replaced: unknown[] = [];
  timelinePlugin({ fileURL }).code(node, {
    replaceNode: (_, replacement) => replaced.push(replacement),
  });
  return replaced;
}

describe('timelinePlugin', () => {
  it('draws a timeline block as HTML', () => {
    const [replacement] = run({
      lang: 'timeline',
      value: 'steps:\n  - label: Angajarea\n  - label: Prima instruire\ncaption: Ordinea.\n',
    });
    expect(replacement).toMatchObject({
      type: 'html',
      value: expect.stringContaining('class="tl"'),
    });
  });

  it('leaves other code blocks alone', () => {
    expect(run({ lang: 'yaml', value: 'a: 1' })).toEqual([]);
  });

  it('stops the build on a block that does not match the format, naming the post', () => {
    expect(() => run({ lang: 'timeline', value: 'steps: []\ncaption: X\n' })).toThrow(
      /Blog post "abilitarea": a timeline does not match its format/
    );
  });
});
