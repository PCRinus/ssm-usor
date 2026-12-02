import { describe, expect, it } from 'vitest';

import { type ChainResult, discordMessage, isFlagged, pullRequestBody } from './report';

const result: ChainResult = {
  entry: {
    slug: 'raportul-semestrial-serviciu-extern-ssm',
    topic: 'servicii-externe',
    phrase: 'raport semestrial serviciu extern SSM',
    related: [],
    reader: 'r',
    outcome: 'o',
    outline: ['x'],
    sources: [{ act: 'hg-1425-2006', portalId: 76337, articles: ['art. 34'] }],
  },
  readOn: '2026-12-02',
  lawSeconds: 8.2,
  readings: [
    {
      act: 'hg-1425-2006',
      title: 'HOTĂRÂRE nr. 1425 din 11 octombrie 2006',
      portalId: 76337,
      url: 'https://legislatie.just.ro/Public/DetaliiDocument/76337',
      consolidatedOn: '2022-03-07',
      passages: [
        {
          act: 'hg-1425-2006',
          reference: 'art. 34',
          label: '34',
          kind: 'article',
          where: null,
          text: '',
        },
      ],
    },
  ],
  draft: {
    title: 'Raportul semestrial',
    description: 'Termenul și amenda.',
    lede: 'Afli ce trimiți și când.',
    body: 'Un text.',
  },
  corrections: [{ kind: 'quotes', count: 2 }],
  findings: [],
  review: {
    claims: [
      {
        claim: 'Raportul | se trimite în 15 zile',
        verdict: 'supported',
        article: 'art. 34 alin. (2)',
        quote: 'q',
        note: '',
      },
      {
        claim: 'Cei mai mulți uită',
        verdict: 'unsupported',
        article: '',
        quote: '',
        note: 'Not in the law.',
      },
    ],
    language: [],
  },
  revised: true,
  steps: [
    {
      step: 'draft',
      model: 'gpt-6.1-sol',
      usage: { input: 3_000, output: 4_000 },
      cost: 0.046,
      seconds: 80.4,
    },
    {
      step: 'review',
      model: 'claude-sonnet-5-5',
      usage: { input: 9_000, output: 5_000 },
      cost: 0.068,
      seconds: 60,
    },
  ],
};

describe('pullRequestBody', () => {
  const body = pullRequestBody(result);

  it('puts what is still flagged at the top', () => {
    expect(body.indexOf('## Still flagged')).toBeLessThan(body.indexOf('## Search preview'));
    expect(body).toContain('- **unsupported**: „Cei mai mulți uită”. Not in the law.');
  });

  it('lists every claim with its verdict and article, escaping table pipes', () => {
    expect(body).toContain(
      '| 1 | Raportul \\| se trimite în 15 zile | supported | art. 34 alin. (2) |'
    );
    expect(body).toContain('| 2 | Cei mai mulți uită | unsupported | – |');
  });

  it('shows the search preview, the sources and the total cost', () => {
    expect(body).toContain('**Raportul semestrial** (19/65)');
    expect(body).toContain('ssmusor.ro/blog/raportul-semestrial-serviciu-extern-ssm/');
    expect(body).toContain(
      '- [H.G. nr. 1425/2006](https://legislatie.just.ro/Public/DetaliiDocument/76337), consolidated form of 2022-03-07: art. 34'
    );
    expect(body).toContain('| **Total** | | | | | **$0.1140** |');
  });

  it('carries no update block for members', () => {
    expect(body).not.toMatch(/^## Actualizări/m);
  });
});

describe('pullRequestBody with the style pass', () => {
  const styled: ChainResult = {
    ...result,
    steps: [
      ...result.steps,
      {
        step: 'style',
        model: 'claude-sonnet-5-5',
        usage: { input: 4_000, output: 3_000 },
        cost: 0.038,
        seconds: 30,
      },
    ],
    style: [
      { step: 'style', reasons: [] },
      { step: 'revision style', reasons: ['the numbers differ (lost: 15; added: 14)'] },
    ],
  };
  const body = pullRequestBody(styled);

  it('counts its call in the cost', () => {
    expect(body).toContain('| style | claude-sonnet-5-5 | 4000 | 3000 | 30 | $0.0380 |');
  });

  it('lists an undone pass under the mechanical checks, and only that one', () => {
    const checks = body.slice(body.indexOf('## Mechanical checks'), body.indexOf('## Sources'));
    expect(checks).toContain(
      '- The revision style pass was undone and the text before it kept: the numbers differ (lost: 15; added: 14).'
    );
    expect(checks).not.toContain('The style pass');
  });
});

describe('pullRequestBody with a photo', () => {
  const withPhoto: ChainResult = {
    ...result,
    steps: [
      ...result.steps,
      {
        step: 'photo pick',
        model: 'claude-haiku-5-5',
        usage: { input: 9_000, output: 100 },
        cost: 0.001,
        seconds: 4,
      },
    ],
    photo: {
      source: 'Pixabay',
      id: '1867751',
      pageUrl: 'https://pixabay.com/photos/office-documents-1867751/',
      author: 'Hans',
      alt: 'Un dosar cu acte pe un birou.',
      preview:
        'https://raw.githubusercontent.com/PCRinus/ssm-usor/blog/x/apps/marketing/src/assets/blog/posts/x.jpg',
      swapCommand:
        'pnpm --filter @ssm-usor/blog photo apps/marketing/src/content/blog/x.md --pick pixabay:<id>',
      runnersUp: [
        { id: '2', pageUrl: 'https://pixabay.com/photos/two-2/' },
        { id: '3', pageUrl: 'https://pixabay.com/photos/three-3/' },
      ],
    },
  };
  const body = pullRequestBody(withPhoto);

  it('shows the committed photo, its credit and the runners-up with the swap command', () => {
    expect(body).toContain(
      '![Un dosar cu acte pe un birou.](https://raw.githubusercontent.com/PCRinus/ssm-usor/blog/x/apps/marketing/src/assets/blog/posts/x.jpg)'
    );
    expect(body).toContain(
      '[Pixabay 1867751](https://pixabay.com/photos/office-documents-1867751/), „Foto: Hans, Pixabay”.'
    );
    expect(body).toContain(
      'Runners-up: [2](https://pixabay.com/photos/two-2/), [3](https://pixabay.com/photos/three-3/).'
    );
    expect(body).toContain('--pick pixabay:<id>');
    expect(body).not.toContain('Fără fotografie');
  });

  it('says why a photo comes from the fallback source', () => {
    const fromUnsplash = pullRequestBody({
      ...withPhoto,
      photo: {
        ...withPhoto.photo!,
        source: 'Unsplash',
        id: 'aB3xY',
        pageUrl: 'https://unsplash.com/photos/aB3xY?utm_source=ssm_usor&utm_medium=referral',
        fallback: 'no Pixabay candidate shows the subject (All show food.)',
      } as ChainResult['photo'],
    });
    expect(fromUnsplash).toContain(
      'Unsplash was searched because no Pixabay candidate shows the subject (All show food.).'
    );
    expect(body).not.toContain('was searched because');
  });

  it("counts the photo's calls in the cost", () => {
    expect(body).toContain('| photo pick | claude-haiku-5-5 | 9000 | 100 | 4 | $0.0010 |');
    expect(body).toContain('| **Total** | | | | | **$0.1150** |');
  });

  it('says at the top when the post has no photo', () => {
    const none = pullRequestBody({ ...result, photo: { missing: 'PIXABAY_API_KEY is not set.' } });
    expect(none).toContain('**Fără fotografie:** PIXABAY_API_KEY is not set.');
    expect(none.indexOf('Fără fotografie')).toBeLessThan(none.indexOf('## Still flagged'));
    expect(none).not.toContain('## Photo');
  });

  it('shows the lede in the search preview', () => {
    expect(body).toContain('Lede: Afli ce trimiți și când. (24/160)');
  });
});

describe('isFlagged', () => {
  it('is flagged while a claim is not supported', () => {
    expect(isFlagged(result)).toBe(true);
    expect(
      isFlagged({ ...result, review: { claims: [result.review.claims[0]!], language: [] } })
    ).toBe(false);
  });

  it('is flagged when a mechanical check fails', () => {
    expect(
      isFlagged({
        ...result,
        review: { claims: [], language: [] },
        findings: [{ kind: 'word_count', words: 800 }],
      })
    ).toBe(true);
  });
});

describe('discordMessage', () => {
  it('links the pull request and gives the verdict', () => {
    const message = discordMessage(result, 'https://github.com/x/pull/1', true);
    expect(message.embeds[0]!.url).toBe('https://github.com/x/pull/1');
    expect(message.embeds[0]!.description).toContain('1 of 2 claims flagged');
  });
});
