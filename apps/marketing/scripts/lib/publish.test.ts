import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  chooseBaseline,
  decide,
  type Deployment,
  type FileChange,
  frontMatterTitle,
  indexNowBody,
  indexNowKey,
  liveMessage,
  marketingPatterns,
  parseNameStatus,
  planPublish,
  type PostSource,
  submitIndexNow,
  waitMessage,
} from './publish';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const patterns = marketingPatterns(read('../../../../.github/filters.yml'));

const added = (path: string): FileChange => ({ status: 'added', path });
const modified = (path: string): FileChange => ({ status: 'modified', path });
const deleted = (path: string): FileChange => ({ status: 'deleted', path });

const post = (slug: string) => `apps/marketing/src/content/blog/${slug}.md`;

function plan(changes: FileChange[], options: Partial<Parameters<typeof planPublish>[0]> = {}) {
  return planPublish({
    changes,
    fresh: null,
    patterns,
    ahead: true,
    releaseRunning: false,
    ...options,
  });
}

const release: Deployment = {
  kind: 'release',
  sha: 'a'.repeat(40),
  at: '2026-12-01T10:00:00Z',
  label: 'release 2026.12.01',
};

const blogPublish: Deployment = {
  kind: 'blog',
  sha: 'b'.repeat(40),
  at: '2026-12-02T10:00:00Z',
  label: 'blog publish bbbbbbb',
};

const newSha = 'c'.repeat(40);

const postText = (title: string, body = 'Text.') =>
  `---\ntitle: "${title}"\ndescription: "D"\ntopic: ssm\npublished: 2026-12-03\n---\n\n${body}\n`;

function source(
  files: Record<string, string>,
  baselineFiles: Record<string, string> = {}
): PostSource {
  return {
    read(path, at) {
      const text = (at === 'new' ? files : baselineFiles)[path];
      if (text === undefined) throw new Error(`No ${path} at ${at}`);
      return text;
    },
    posts: () => Object.keys(files).filter((path) => path.endsWith('.md')),
  };
}

describe('the marketing filter', () => {
  it('reads the shared and ui parts through their anchors', () => {
    expect(patterns).toEqual(
      expect.arrayContaining([
        'pnpm-lock.yaml',
        '.github/workflows/**',
        'packages/ui/**',
        'packages/design-tokens/**',
        'apps/marketing/**',
      ])
    );
  });

  it('refuses a file without a marketing filter', () => {
    expect(() => marketingPatterns('api:\n  - apps/api/**\n')).toThrow(/no marketing filter/);
  });
});

describe('planPublish', () => {
  it('deploys when only posts changed', () => {
    expect(plan([added(post('abilitarea')), modified(post('instruirea'))])).toEqual({
      kind: 'deploy',
      blog: [added(post('abilitarea')), modified(post('instruirea'))],
    });
  });

  it('deploys a post beside changes outside the marketing site', () => {
    expect(
      plan([added(post('abilitarea')), modified('apps/api/src/index.ts'), modified('README.md')])
    ).toMatchObject({ kind: 'deploy' });
  });

  it('deploys a changed photo alone', () => {
    expect(plan([modified('apps/marketing/src/assets/blog/posts/birou.jpg')])).toMatchObject({
      kind: 'deploy',
    });
  });

  it('makes a post wait beside a change to a marketing component', () => {
    expect(
      plan([added(post('abilitarea')), modified('apps/marketing/src/components/site/Hero.astro')])
    ).toEqual({
      kind: 'wait',
      reason: 'other-changes',
      blog: [added(post('abilitarea'))],
      fresh: [added(post('abilitarea'))],
      others: ['apps/marketing/src/components/site/Hero.astro'],
    });
  });

  it.each([
    'packages/ui/src/button.tsx',
    'packages/design-tokens/src/tokens.css',
    'pnpm-lock.yaml',
    '.github/workflows/deploy-environment.yml',
  ])('makes a post wait beside a change to %s, a shared part of the filter', (path) => {
    expect(plan([added(post('abilitarea')), modified(path)])).toMatchObject({
      kind: 'wait',
      reason: 'other-changes',
      others: [path],
    });
  });

  it('counts a file moved out of the blog as a change outside it', () => {
    expect(
      plan([
        deleted('apps/marketing/src/assets/blog/posts/birou.jpg'),
        added('apps/marketing/src/assets/birou.jpg'),
      ])
    ).toMatchObject({ kind: 'wait', others: ['apps/marketing/src/assets/birou.jpg'] });
  });

  it('does nothing without a post', () => {
    expect(
      plan([modified('apps/marketing/src/pages/index.astro'), modified('apps/api/src/index.ts')])
    ).toMatchObject({ kind: 'nothing' });
    expect(plan([])).toMatchObject({ kind: 'nothing' });
  });

  it('does nothing for a commit that is not ahead of production', () => {
    expect(plan([added(post('abilitarea'))], { ahead: false })).toMatchObject({
      kind: 'nothing',
    });
  });

  it('makes a post wait while a release is running', () => {
    expect(plan([added(post('abilitarea'))], { releaseRunning: true })).toMatchObject({
      kind: 'wait',
      reason: 'release-running',
      others: [],
    });
  });

  it('announces a waiting post only for the run that brought it', () => {
    const changes = [
      added(post('abilitarea')),
      added(post('instruirea')),
      modified('apps/marketing/src/pages/index.astro'),
    ];
    expect(plan(changes, { fresh: [added(post('instruirea'))] })).toMatchObject({
      kind: 'wait',
      fresh: [added(post('instruirea'))],
    });
    expect(plan(changes, { fresh: [modified('apps/api/src/index.ts')] })).toMatchObject({
      kind: 'wait',
      fresh: [],
    });
  });
});

describe('chooseBaseline', () => {
  it('takes a blog publish that deployed after the release', () => {
    expect(chooseBaseline(release, blogPublish)).toBe(blogPublish);
  });

  it('takes the release when it deployed after the blog publish', () => {
    const later = { ...release, at: '2026-12-03T10:00:00Z' };
    expect(chooseBaseline(later, blogPublish)).toBe(later);
  });

  it('takes a rollback to an older tag over an earlier publish of a newer commit', () => {
    const rollback = { ...release, sha: '0'.repeat(40), at: '2026-12-02T12:00:00Z' };
    expect(chooseBaseline(rollback, blogPublish)).toBe(rollback);
  });

  it('takes whichever exists', () => {
    expect(chooseBaseline(release, null)).toBe(release);
    expect(chooseBaseline(null, blogPublish)).toBe(blogPublish);
    expect(chooseBaseline(null, null)).toBeNull();
  });
});

describe('parseNameStatus', () => {
  it('reads git diff -z output', () => {
    expect(
      parseNameStatus(
        `A\0${post('a')}\0M\0apps/marketing/src/pages/index.astro\0D\0${post('b')}\0T\0x\0`
      )
    ).toEqual([
      added(post('a')),
      modified('apps/marketing/src/pages/index.astro'),
      deleted(post('b')),
      modified('x'),
    ]);
  });

  it('refuses a rename it was not asked for', () => {
    expect(() => parseNameStatus('R100\0a\0b\0')).toThrow(/Unexpected/);
  });
});

describe('frontMatterTitle', () => {
  it('reads the title', () => {
    expect(frontMatterTitle(postText('Abilitarea serviciului extern SSM: condiții'))).toBe(
      'Abilitarea serviciului extern SSM: condiții'
    );
  });

  it('answers null without front matter or title', () => {
    expect(frontMatterTitle('# Titlu')).toBeNull();
    expect(frontMatterTitle('---\ntopic: ssm\n---\n')).toBeNull();
  });
});

describe('decide', () => {
  const files = {
    [post('abilitarea')]: postText('Abilitarea'),
    [post('instruirea')]: postText('Instruirea', '![Birou](../../assets/blog/posts/birou.jpg)'),
    [post('raportul')]: postText('Raportul'),
  };

  it('lists new, updated and removed posts and their addresses', () => {
    const decision = decide(
      {
        kind: 'deploy',
        blog: [
          added(post('abilitarea')),
          modified('apps/marketing/src/assets/blog/posts/birou.jpg'),
          deleted(post('vechi')),
        ],
      },
      newSha,
      release,
      source(files, { [post('vechi')]: postText('Vechi') })
    );
    expect(decision).toEqual({
      kind: 'deploy',
      sha: newSha,
      baseline: release,
      posts: [
        {
          slug: 'abilitarea',
          title: 'Abilitarea',
          url: 'https://ssmusor.ro/blog/abilitarea/',
          change: 'added',
        },
        {
          slug: 'instruirea',
          title: 'Instruirea',
          url: 'https://ssmusor.ro/blog/instruirea/',
          change: 'updated',
        },
        { slug: 'vechi', title: 'Vechi', url: 'https://ssmusor.ro/blog/vechi/', change: 'removed' },
      ],
      urls: [
        'https://ssmusor.ro/blog/abilitarea/',
        'https://ssmusor.ro/blog/instruirea/',
        'https://ssmusor.ro/blog/vechi/',
        'https://ssmusor.ro/blog/',
      ],
    });
    if (decision.kind !== 'deploy') throw new Error('Expected a deployment');
    expect(liveMessage(decision)?.content).toBe(
      [
        '📰 **2 blog posts live** · production',
        '- [Abilitarea](https://ssmusor.ro/blog/abilitarea/)',
        '- [Instruirea](https://ssmusor.ro/blog/instruirea/) (updated)',
      ].join('\n')
    );
  });

  it('sends nothing for a photo no post shows', () => {
    const decision = decide(
      { kind: 'deploy', blog: [added('apps/marketing/src/assets/blog/posts/unused.jpg')] },
      newSha,
      release,
      source(files)
    );
    expect(decision).toMatchObject({ posts: [], urls: [] });
    if (decision.kind !== 'deploy') throw new Error('Expected a deployment');
    expect(liveMessage(decision)).toBeNull();
  });

  it('counts a redrawn phone version as a change to the post that shows the drawing', () => {
    const decision = decide(
      {
        kind: 'deploy',
        blog: [modified('apps/marketing/src/assets/blog/posts/raportul-1-narrow.svg')],
      },
      newSha,
      release,
      source({
        ...files,
        [post('raportul')]: postText(
          'Raportul',
          '![Axa](../../assets/blog/posts/raportul-1.svg "Termenele")'
        ),
      })
    );
    expect(decision).toMatchObject({
      posts: [{ slug: 'raportul', change: 'updated' }],
    });
  });

  it('says why a post waits, once', () => {
    const decision = decide(
      {
        kind: 'wait',
        reason: 'other-changes',
        blog: [added(post('abilitarea')), added(post('raportul'))],
        fresh: [added(post('raportul'))],
        others: ['apps/marketing/src/components/site/Hero.astro'],
      },
      newSha,
      blogPublish,
      source(files)
    );
    if (decision.kind !== 'wait') throw new Error('Expected a wait');
    expect(decision.posts.map((each) => each.slug)).toEqual(['abilitarea', 'raportul']);
    expect(waitMessage(decision)?.content).toBe(
      [
        '🟡 **Blog post waits** · production',
        '- [Raportul](https://ssmusor.ro/blog/raportul/)',
        "The marketing site has other changes since production's blog publish bbbbbbb, so the post goes live with the next release:",
        '```\napps/marketing/src/components/site/Hero.astro\n```',
      ].join('\n')
    );
    expect(waitMessage({ ...decision, announce: [] })).toBeNull();
  });
});

describe('IndexNow', () => {
  it('serves its key from the marketing site', () => {
    expect(read(`../../public/${indexNowKey}.txt`)).toBe(indexNowKey);
  });

  it('names the host and where the key is', () => {
    expect(indexNowBody(['https://ssmusor.ro/blog/'])).toEqual({
      host: 'ssmusor.ro',
      key: indexNowKey,
      keyLocation: `https://ssmusor.ro/${indexNowKey}.txt`,
      urlList: ['https://ssmusor.ro/blog/'],
    });
  });

  it('accepts 200 and 202 and refuses the rest', async () => {
    const answer = (status: number) => async () => new Response(null, { status });
    await expect(submitIndexNow(['https://ssmusor.ro/blog/'], answer(202))).resolves.toMatch(
      /received 1/
    );
    await expect(submitIndexNow(['https://ssmusor.ro/blog/'], answer(403))).rejects.toThrow(/403/);
  });
});
