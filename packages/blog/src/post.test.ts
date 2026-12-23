import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { BacklogEntry } from './backlog';
import {
  formatPost,
  isIsoDate,
  postMarkdown,
  readFrontMatter,
  withImage,
  withLede,
  withPublished,
} from './post';

const entry: BacklogEntry = {
  slug: 'raportul-semestrial-serviciu-extern-ssm',
  topics: ['servicii-externe', 'ssm'],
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
  lede: 'Afli ce trimiți la inspectorat, până când și ce riști: „la timp” contează.',
  body: 'Primul paragraf.\n\n## Când?\n\n- unu\n- doi',
};

const image = {
  src: '../../assets/blog/posts/raportul-semestrial-serviciu-extern-ssm.jpg',
  alt: 'Un dosar cu acte pe un birou.',
  credit: 'Hans',
  sourceUrl: 'https://pixabay.com/photos/office-documents-1867751/',
};

const target = fileURLToPath(
  new URL('../../../apps/marketing/src/content/blog/x.md', import.meta.url)
);

describe('postMarkdown', () => {
  it('writes the contract front matter, then the body', async () => {
    const post = await formatPost(postMarkdown(entry, draft, '2026-12-02'), target);
    expect(post).toMatch(/^---\ntitle: /);
    expect(post).toContain('\ntopics:\n  - servicii-externe\n  - ssm\n');
    expect(post).toContain('\npublished: 2026-12-02\n');
    expect(post).toContain('portalId: 73772');
    expect(post).toContain('---\n\nPrimul paragraf.\n\n## Când?\n\n- unu\n- doi\n');
  });

  it("is already in Prettier's layout, with an image", async () => {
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
      topics: ['servicii-externe', 'ssm'],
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
    'topics: [servicii-externe]',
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
      /\nimage:\n {2}src: \.\.\/\.\.\/assets\/blog\/posts\/raportul-semestrial-serviciu-extern-ssm\.jpg\n/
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

describe('withLede', () => {
  const post = [
    '---',
    "title: 'Titlu: cu două puncte'",
    "lede: 'Afli — repede — tot.'",
    'topics: [servicii-externe]',
    'published: 2026-10-07 # backdated',
    'sources:',
    '  - act: hg-1425-2006',
    "    articles: ['art. 28–45']",
    '---',
    '',
    'Corpul.',
    '',
  ].join('\n');

  it('replaces only the lede, leaving every other byte of the front matter', () => {
    const updated = withLede(post, 'Afli ce faci și ce n-ai voie să uiți: „la timp”.');
    expect(updated).toBe(
      post.replace(
        "lede: 'Afli — repede — tot.'",
        "lede: 'Afli ce faci și ce n-ai voie să uiți: „la timp”.'"
      )
    );
    expect(readFrontMatter(updated).lede).toBe('Afli ce faci și ce n-ai voie să uiți: „la timp”.');
  });

  it('quotes a lede with an apostrophe so that it reads back the same', () => {
    expect(readFrontMatter(withLede(post, "Afli ce-i cere ITM-ul 'la zi'.")).lede).toBe(
      "Afli ce-i cere ITM-ul 'la zi'."
    );
  });

  it.each([
    ['folded', 'lede: >-\n  Afli ce trimiți\n  și când.\n', 'published: 2026-10-01'],
    ['literal', 'lede: |\n  Afli ce trimiți.\n', 'description: D'],
    ['double-quoted', 'lede: "Afli ce trimiți." # scurt\n', 'published: 2026-10-01'],
    ['plain over two lines', 'lede: Afli ce\n  trimiți.\n', 'description: D'],
  ])('replaces a %s lede and leaves the next key on its own line', (_, lede, next) => {
    const block = `---\ntitle: T\n${lede}${next}\ntopics: [ssm]\n---\n\nCorpul.\n`;
    const updated = withLede(block, 'Nou');
    expect(updated).toBe(
      block.replace(lede, lede.startsWith('lede: "') ? "lede: 'Nou' # scurt\n" : "lede: 'Nou'\n")
    );
    expect(readFrontMatter(updated)).toMatchObject({ title: 'T', lede: 'Nou', topics: ['ssm'] });
  });

  it('gives the post back as it was when the lede is the same', () => {
    expect(withLede(post, 'Afli — repede — tot.')).toBe(post);
  });

  it('adds a lede to a post written before ledes', () => {
    const updated = withLede(post.replace("lede: 'Afli — repede — tot.'\n", ''), 'Afli tot.');
    expect(readFrontMatter(updated)).toMatchObject({
      lede: 'Afli tot.',
      topics: ['servicii-externe'],
    });
  });
});

describe('withPublished', () => {
  const post = [
    '---',
    "title: 'Titlu: cu două puncte'",
    'description: D',
    "lede: 'Lede-ul articolului.'",
    'topics: [ssm]',
    'published: 2026-12-02 # draft date',
    'sources:',
    '  - act: oug-99-2000',
    '    portalId: 23101',
    "    articles: ['art. 1–11']",
    '---',
    '',
    'Corpul articolului.',
    '',
  ].join('\n');

  it('replaces only published, preserving every other byte of the front matter and body', async () => {
    const updated = withPublished(post, '2026-12-09');
    expect(updated).toBe(post.replace('published: 2026-12-02', 'published: 2026-12-09'));
    expect(readFrontMatter(updated).published).toBe('2026-12-09');
    const cleanPost = post.replace(' # draft date', '');
    const formatted = await formatPost(cleanPost, target);
    const bumped = withPublished(formatted, '2026-12-09');
    expect(await formatPost(bumped, target)).toBe(bumped);
  });

  it('rewrites a quoted published date to an unquoted scalar', () => {
    const quoted = post.replace('published: 2026-12-02', "published: '2026-12-02'");
    expect(withPublished(quoted, '2026-12-09')).toBe(
      post.replace('published: 2026-12-02', 'published: 2026-12-09')
    );
  });

  it('returns the post unchanged when published already matches', () => {
    expect(withPublished(post, '2026-12-02')).toBe(post);
  });

  it('adds published when missing and rejects invalid dates', () => {
    const without = post.replace('published: 2026-12-02 # draft date\n', '');
    expect(readFrontMatter(withPublished(without, '2026-12-09')).published).toBe('2026-12-09');
    expect(isIsoDate('2026-12-09')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(() => withPublished(post, '2026-02-30')).toThrow(/not an ISO date/);
  });
});
