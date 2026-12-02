import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { BacklogEntry } from './backlog';
import { formatPost, postMarkdown } from './post';

const entry: BacklogEntry = {
  slug: 'raportul-semestrial-serviciu-extern-ssm',
  topic: 'servicii-externe',
  phrase: 'raport semestrial serviciu extern SSM',
  related: [],
  reader: 'r',
  outcome: 'o',
  outline: ['x'],
  sources: [
    { act: 'hg-1425-2006', portalId: 76337, articles: ['art. 34', 'art. 80¹'] },
    { act: 'lege-319-2006', portalId: 73772, articles: ['art. 40'] },
  ],
};

const draft = {
  title: 'Raportul semestrial: ce trimiți și „când”',
  description: 'Termenul, locul și amenda: ce n-ai voie să uiți.',
  body: 'Primul paragraf.\n\n## Când?\n\n- unu\n- doi',
};

const target = fileURLToPath(
  new URL('../../../apps/marketing/src/content/blog/x.md', import.meta.url)
);

describe('postMarkdown', () => {
  it('writes the contract front matter, then the body', async () => {
    const post = await formatPost(postMarkdown(entry, draft, '2026-12-02'), target);
    expect(post).toMatch(/^---\ntitle: /);
    expect(post).toContain('\ntopic: servicii-externe\n');
    expect(post).toContain('\npublished: 2026-12-02\n');
    expect(post).toContain('portalId: 73772');
    expect(post).toContain('---\n\nPrimul paragraf.\n\n## Când?\n\n- unu\n- doi\n');
  });

  it("is already in Prettier's layout", async () => {
    const post = await formatPost(postMarkdown(entry, draft, '2026-12-02'), target);
    expect(await formatPost(post, target)).toBe(post);
  });

  it('reads back as the same values', async () => {
    const { parse } = await import('yaml');
    const post = await formatPost(postMarkdown(entry, draft, '2026-12-02'), target);
    const front = parse(/^---\n([\s\S]*?)\n---/.exec(post)![1]!);
    expect(front).toEqual({
      title: draft.title,
      description: draft.description,
      topic: 'servicii-externe',
      published: '2026-12-02',
      sources: entry.sources,
    });
  });
});
