import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { BacklogEntry } from './backlog';
import { formatPost, postMarkdown, readFrontMatter, withImage } from './post';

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

const timeline = [
  '```timeline',
  'steps:',
  '  - label: "Trimiți raportul"',
  '  - label: Verificarea',
  'caption: Raportul (art. 34).',
  '```',
].join('\n');

const draft = {
  title: 'Raportul semestrial: ce trimiți și „când”',
  description: 'Termenul, locul și amenda: ce n-ai voie să uiți.',
  lede: 'Afli ce trimiți la inspectorat, până când și ce riști: „la timp” contează.',
  body: `Primul paragraf.\n\n## Când?\n\n- unu\n- doi\n\n${timeline}\n\nUltimul.`,
};

const image = {
  src: './images/raportul-semestrial-serviciu-extern-ssm.jpg',
  alt: 'Un dosar cu acte pe un birou.',
  credit: 'Pexels',
  sourceUrl: 'https://pixabay.com/photos/office-documents-1867751/',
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
    expect(post).toContain(`\n${timeline}\n`);
  });

  it("is already in Prettier's layout, with an image and a timeline", async () => {
    const post = await formatPost(postMarkdown(entry, draft, '2026-12-02', image), target);
    expect(await formatPost(post, target)).toBe(post);
  });

  it('reads back as the same values', async () => {
    const { parse } = await import('yaml');
    const post = await formatPost(postMarkdown(entry, draft, '2026-12-02'), target);
    const front = parse(/^---\n([\s\S]*?)\n---/.exec(post)![1]!);
    expect(front).toEqual({
      title: draft.title,
      description: draft.description,
      lede: draft.lede,
      topic: 'servicii-externe',
      published: '2026-12-02',
      sources: entry.sources,
    });
  });

  it('writes the image after the sources', async () => {
    const post = await formatPost(postMarkdown(entry, draft, '2026-12-02', image), target);
    expect(readFrontMatter(post).image).toEqual(image);
  });
});

describe('withImage', () => {
  const handWritten = [
    '---',
    'title: Raportul semestrial',
    '# kept as written',
    'description: D',
    'topic: servicii-externe',
    'published: 2026-12-02',
    'updated: 2026-12-05',
    'sources:',
    '  - act: hg-1425-2006',
    '    portalId: 76337',
    "    articles: ['art. 34']",
    '---',
    '',
    'Corpul.',
    '',
  ].join('\n');

  it('adds the image and keeps the rest of the front matter and the body as written', async () => {
    const post = await formatPost(withImage(handWritten, image), target);
    expect(post).toContain('# kept as written\n');
    expect(post).toContain('\npublished: 2026-12-02\nupdated: 2026-12-05\n');
    expect(post).toMatch(
      /\nimage:\n {2}src: \.\/images\/raportul-semestrial-serviciu-extern-ssm\.jpg\n/
    );
    expect(post.endsWith('---\n\nCorpul.\n')).toBe(true);
    expect(readFrontMatter(post).image).toEqual(image);
  });

  it('replaces an image already there', () => {
    const once = withImage(handWritten, image);
    const twice = withImage(once, { ...image, alt: 'Alt nou.' });
    expect(readFrontMatter(twice).image).toEqual({ ...image, alt: 'Alt nou.' });
    expect(twice.match(/^image:/gm)).toHaveLength(1);
  });
});
