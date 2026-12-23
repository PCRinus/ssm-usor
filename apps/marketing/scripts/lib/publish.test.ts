import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  announce,
  chooseBaseline,
  decide,
  type Deployment,
  describeDecision,
  fetchSitemapUrls,
  type FileChange,
  frontMatterTitle,
  indexNowBody,
  indexNowKey,
  liveMessage,
  marketingPatterns,
  parseNameStatus,
  parseSitemapXml,
  planPublish,
  planRelease,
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
  `---\ntitle: "${title}"\ndescription: "D"\ntopics: [ssm]\npublished: 2026-12-03\n---\n\n${body}\n`;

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
  it('includes direct marketing dependencies and shared deployment inputs', () => {
    expect(patterns).toEqual(
      expect.arrayContaining([
        'pnpm-lock.yaml',
        '.github/workflows/deploy-environment.yml',
        'packages/design-tokens/**',
        'packages/evacuation-plan/src/*.ts',
        'packages/contracts/src/risk-levels.ts',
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
    'packages/design-tokens/src/tokens.css',
    'packages/evacuation-plan/src/symbols.ts',
    'packages/contracts/src/risk-levels.ts',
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

describe('planRelease', () => {
  it('plans blog changes alongside other marketing page changes and marks siteChanged', () => {
    expect(
      planRelease({
        changes: [
          added(post('abilitarea')),
          modified('apps/marketing/src/components/site/Hero.astro'),
          modified('apps/marketing/src/assets/blog/posts/birou.jpg'),
          modified('pnpm-lock.yaml'),
          modified('apps/api/src/index.ts'),
        ],
        ahead: true,
      })
    ).toEqual({
      kind: 'deploy',
      blog: [added(post('abilitarea')), modified('apps/marketing/src/assets/blog/posts/birou.jpg')],
      siteChanged: true,
    });
  });

  it('plans non-blog marketing page changes for IndexNow without blog posts', () => {
    expect(
      planRelease({
        changes: [
          added('apps/marketing/src/pages/plan-de-evacuare/index.astro'),
          modified('apps/api/src/index.ts'),
        ],
        ahead: true,
      })
    ).toEqual({
      kind: 'deploy',
      blog: [],
      siteChanged: true,
    });
  });

  it('keeps siteChanged unset when only blog or shared workspace files changed', () => {
    expect(
      planRelease({
        changes: [
          added(post('abilitarea')),
          modified('pnpm-lock.yaml'),
          modified('.github/workflows/pull-request.yml'),
          modified('packages/ui/src/button.tsx'),
          modified('apps/api/src/index.ts'),
        ],
        ahead: true,
      })
    ).toEqual({
      kind: 'deploy',
      blog: [added(post('abilitarea'))],
    });
  });

  it('does nothing when only non-marketing or shared workspace files changed', () => {
    expect(
      planRelease({
        changes: [
          modified('pnpm-lock.yaml'),
          modified('.github/workflows/pull-request.yml'),
          modified('apps/api/src/index.ts'),
          modified('README.md'),
        ],
        ahead: true,
      })
    ).toEqual({ kind: 'nothing', reason: 'No marketing page differs from what production runs.' });
  });

  it('does nothing when the released commit is not ahead of what production runs', () => {
    expect(
      planRelease({
        changes: [added(post('abilitarea'))],
        ahead: false,
      })
    ).toEqual({ kind: 'nothing', reason: 'The commit is not ahead of what production runs.' });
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
    expect(frontMatterTitle('---\ntopics: [ssm]\n---\n')).toBeNull();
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

  it('describes release decisions distinctly from blog-only deploys', () => {
    const deployed = decide(
      planRelease({ changes: [added(post('abilitarea'))], ahead: true }),
      newSha,
      blogPublish,
      source(files)
    );
    expect(describeDecision(deployed, { release: '2026.12.09' })).toContain(
      `Release 2026.12.09 deployed commit ${newSha.slice(0, 7)} to production.`
    );
    const nothing = decide(
      planRelease({ changes: [modified('apps/api/src/index.ts')], ahead: true }),
      newSha,
      blogPublish,
      source(files)
    );
    expect(describeDecision(nothing, { release: '2026.12.09' })).toContain(
      'Nothing to announce. No marketing page differs from what production runs.'
    );
  });

  it('merges live sitemap URLs with removed posts when non-blog pages changed', () => {
    const decision = decide(
      planRelease({
        changes: [
          added('apps/marketing/src/pages/plan-de-evacuare/index.astro'),
          deleted(post('vechi')),
        ],
        ahead: true,
      }),
      newSha,
      release,
      source(files, { [post('vechi')]: postText('Vechi') }),
      ['https://ssmusor.ro/', 'https://ssmusor.ro/plan-de-evacuare/', 'https://ssmusor.ro/blog/']
    );
    expect(decision).toMatchObject({
      kind: 'deploy',
      urls: [
        'https://ssmusor.ro/',
        'https://ssmusor.ro/plan-de-evacuare/',
        'https://ssmusor.ro/blog/',
        'https://ssmusor.ro/blog/vechi/',
      ],
    });
  });
});

describe('announce', () => {
  const files = {
    [post('abilitarea')]: postText('Abilitarea'),
    [post('instruirea')]: postText('Instruirea'),
  };

  const deployDecision = decide(
    planRelease({
      changes: [added(post('abilitarea')), modified(post('instruirea'))],
      ahead: true,
    }),
    newSha,
    release,
    source(files)
  );

  it('sends post addresses to IndexNow and posts the live notice to Discord', async () => {
    const sentUrls: string[][] = [];
    const sentMessages: string[] = [];
    const logs: string[] = [];

    await announce(deployDecision, {
      indexNow: async (urls) => {
        sentUrls.push(urls);
        return `IndexNow received ${urls.length} addresses (200).`;
      },
      webhook: {
        enabled: true,
        send: async (message) => {
          sentMessages.push(message.content ?? '');
          return true;
        },
      },
      log: (line) => logs.push(line),
    });

    expect(sentUrls).toEqual([
      [
        'https://ssmusor.ro/blog/abilitarea/',
        'https://ssmusor.ro/blog/instruirea/',
        'https://ssmusor.ro/blog/',
      ],
    ]);
    expect(sentMessages).toEqual([
      [
        '📰 **2 blog posts live** · production',
        '- [Abilitarea](https://ssmusor.ro/blog/abilitarea/)',
        '- [Instruirea](https://ssmusor.ro/blog/instruirea/) (updated)',
      ].join('\n'),
    ]);
    expect(logs).toEqual(['IndexNow received 3 addresses (200).']);
  });

  it('warns and still posts to Discord when IndexNow fails', async () => {
    const sentMessages: string[] = [];
    const logs: string[] = [];

    await expect(
      announce(deployDecision, {
        indexNow: async () => {
          throw new Error('IndexNow answered 503.');
        },
        webhook: {
          enabled: true,
          send: async (message) => {
            sentMessages.push(message.content ?? '');
            return true;
          },
        },
        log: (line) => logs.push(line),
      })
    ).resolves.toBeUndefined();

    expect(sentMessages).toHaveLength(1);
    expect(logs).toEqual([
      '::warning::The addresses were not sent to IndexNow: IndexNow answered 503.',
    ]);
  });

  it('warns and resolves when Discord fails', async () => {
    const logs: string[] = [];

    await expect(
      announce(deployDecision, {
        indexNow: async () => 'IndexNow received 3 addresses (202).',
        webhook: {
          enabled: true,
          send: async () => false,
        },
        log: (line) => logs.push(line),
      })
    ).resolves.toBeUndefined();

    expect(logs).toEqual([
      'IndexNow received 3 addresses (202).',
      '::warning::The blog notice was not posted to Discord; see the log above.',
    ]);
  });

  it('logs instead of posting when no Discord webhook is configured', async () => {
    const logs: string[] = [];

    await announce(deployDecision, {
      indexNow: async () => 'IndexNow received 3 addresses (200).',
      webhook: {
        enabled: false,
        send: async () => {
          throw new Error('should not send');
        },
      },
      log: (line) => logs.push(line),
    });

    expect(logs[0]).toBe('IndexNow received 3 addresses (200).');
    expect(logs[1]).toBe('DISCORD_BLOG_WEBHOOK is not set, so nothing is posted to Discord:');
    expect(logs[2]).toContain('2 blog posts live');
  });

  it('sends sitemap URLs to IndexNow without posting to Discord for non-blog marketing releases', async () => {
    const siteOnly = decide(
      planRelease({
        changes: [added('apps/marketing/src/pages/plan-de-evacuare/index.astro')],
        ahead: true,
      }),
      newSha,
      release,
      source(files),
      ['https://ssmusor.ro/', 'https://ssmusor.ro/plan-de-evacuare/']
    );
    const sentUrls: string[][] = [];
    let discordCalled = false;

    await announce(siteOnly, {
      indexNow: async (urls) => {
        sentUrls.push(urls);
        return `IndexNow received ${urls.length} addresses (200).`;
      },
      webhook: {
        enabled: true,
        send: async () => {
          discordCalled = true;
          return true;
        },
      },
      log: () => {},
    });

    expect(sentUrls).toEqual([['https://ssmusor.ro/', 'https://ssmusor.ro/plan-de-evacuare/']]);
    expect(discordCalled).toBe(false);
  });

  it('sends nothing for a release with no marketing changes', async () => {
    const nothing = decide(
      planRelease({ changes: [modified('apps/api/src/index.ts')], ahead: true }),
      newSha,
      release,
      source(files)
    );
    let indexNowCalled = false;
    let discordCalled = false;

    await announce(nothing, {
      indexNow: async () => {
        indexNowCalled = true;
        return '';
      },
      webhook: {
        enabled: true,
        send: async () => {
          discordCalled = true;
          return true;
        },
      },
      log: () => {},
    });

    expect(indexNowCalled).toBe(false);
    expect(discordCalled).toBe(false);
  });

  it('sends removed post URLs to IndexNow without posting a live notice to Discord', async () => {
    const removed = decide(
      planRelease({ changes: [deleted(post('vechi'))], ahead: true }),
      newSha,
      release,
      source(files, { [post('vechi')]: postText('Vechi') })
    );
    const sentUrls: string[][] = [];
    let discordCalled = false;

    await announce(removed, {
      indexNow: async (urls) => {
        sentUrls.push(urls);
        return 'IndexNow received 2 addresses (200).';
      },
      webhook: {
        enabled: true,
        send: async () => {
          discordCalled = true;
          return true;
        },
      },
      log: () => {},
    });

    expect(sentUrls).toEqual([['https://ssmusor.ro/blog/vechi/', 'https://ssmusor.ro/blog/']]);
    expect(discordCalled).toBe(false);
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

  it('parses sitemap index and child urlsets while ignoring foreign origins', async () => {
    const indexXml = `<?xml version="1.0" encoding="UTF-8"?><sitemapindex><sitemap><loc>https://ssmusor.ro/sitemap-0.xml</loc></sitemap><sitemap><loc>https://other.example/sitemap-0.xml</loc></sitemap></sitemapindex>`;
    const childXml = `<?xml version="1.0" encoding="UTF-8"?><urlset><url><loc>https://ssmusor.ro/</loc></url><url><loc>https://ssmusor.ro/plan-de-evacuare/</loc></url><url><loc>https://other.example/spam/</loc></url></urlset>`;

    expect(parseSitemapXml(indexXml)).toEqual({
      sitemaps: ['https://ssmusor.ro/sitemap-0.xml', 'https://other.example/sitemap-0.xml'],
      urls: [],
    });

    const fetched: string[] = [];
    const urls = await fetchSitemapUrls('https://ssmusor.ro', async (url) => {
      fetched.push(url);
      if (url === 'https://ssmusor.ro/sitemap-index.xml') return new Response(indexXml);
      if (url === 'https://ssmusor.ro/sitemap-0.xml') return new Response(childXml);
      return new Response(null, { status: 404 });
    });

    expect(fetched).toEqual([
      'https://ssmusor.ro/sitemap-index.xml',
      'https://ssmusor.ro/sitemap-0.xml',
    ]);
    expect(urls).toEqual(['https://ssmusor.ro/', 'https://ssmusor.ro/plan-de-evacuare/']);
  });
});
