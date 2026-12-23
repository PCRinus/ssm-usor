import { describe, expect, it } from 'vitest';

import {
  type ChainResult,
  discordMessage,
  emptyBacklogMessage,
  isFlagged,
  notifyEmptyBacklog,
  pullRequestBody,
  verdictLine,
} from './report';

const result: ChainResult = {
  entry: {
    slug: 'raportul-semestrial-serviciu-extern-ssm',
    topics: ['servicii-externe'],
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
      model: 'claude-opus-5-6',
      usage: { input: 3_000, output: 4_000 },
      cost: 0.092,
      seconds: 80.4,
    },
    {
      step: 'review',
      model: 'gpt-6.2-sol',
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
      "gpt-6.2-sol checked every claim against the law's text as read on 2026-12-02:"
    );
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
    expect(body).toContain('| **Total** | | | | | **$0.1600** |');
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
        model: 'claude-sonnet-5-6',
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
    expect(body).toContain('| style | claude-sonnet-5-6 | 4000 | 3000 | 30 | $0.0380 |');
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
        model: 'claude-sonnet-5-6',
        usage: { input: 9_000, output: 100 },
        cost: 0.019,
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
    expect(body).toContain('| photo pick | claude-sonnet-5-6 | 9000 | 100 | 4 | $0.0190 |');
    expect(body).toContain('| **Total** | | | | | **$0.1790** |');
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

describe('dated verdict', () => {
  const withDated: ChainResult = {
    ...result,
    revised: false,
    review: {
      claims: [
        {
          claim: 'Angajatorul asigură apă',
          verdict: 'supported',
          article: 'art. 4',
          quote: 'q',
          note: '',
        },
        {
          claim: 'Angajatorul asigură dușuri',
          verdict: 'supported',
          article: 'art. 4',
          quote: 'q',
          note: '',
        },
        {
          claim: 'Se aplică prevederile Legii nr. 90/1996',
          verdict: 'dated',
          article: 'art. 9',
          quote: 'Legea protecției muncii nr. 90/1996',
          note: 'Check whether Legea nr. 90/1996 has been replaced.',
        },
      ],
      language: [],
    },
  };

  it('does not flag the draft and summarizes supported and dated counts', () => {
    expect(isFlagged(withDated)).toBe(false);
    expect(verdictLine(withDated)).toBe('2 supported, 1 dated; mechanical checks passed');
  });

  it('renders dated claims in the review table with notes below, without Still flagged', () => {
    const body = pullRequestBody(withDated);
    expect(body).not.toContain('## Still flagged');
    expect(body).toContain('2 supported, 1 dated; mechanical checks passed.');
    expect(body).toContain('| 3 | Se aplică prevederile Legii nr. 90/1996 | dated | art. 9 |');
    expect(body).toContain(
      'Dated references to check:\n\n- (art. 9) „Se aplică prevederile Legii nr. 90/1996”: Check whether Legea nr. 90/1996 has been replaced.'
    );
  });

  it('includes the dated count in the Discord summary and alongside flagged claims', () => {
    const message = discordMessage(withDated, 'https://github.com/x/pull/2', false);
    expect(message.embeds[0]!.color).toBe(0x16a34a);
    expect(message.embeds[0]!.description).toContain('2 supported, 1 dated');

    const both: ChainResult = {
      ...withDated,
      review: {
        claims: [
          ...withDated.review.claims,
          { claim: 'Inventat', verdict: 'unsupported', article: '', quote: '', note: 'Missing.' },
        ],
        language: [],
      },
    };
    expect(isFlagged(both)).toBe(true);
    expect(verdictLine(both)).toBe('1 of 4 claims flagged, 1 dated; mechanical checks passed');
  });

  it('lists dated claims from kept drawings with their drawing number under Dated references to check', () => {
    const withDrawingDated: ChainResult = {
      ...result,
      revised: false,
      review: { claims: [result.review.claims[0]!], language: [] },
      drawings: {
        reason: 'Timeline helps.',
        kept: [
          {
            n: 1,
            alt: 'Axă',
            caption: 'Pașii (art. 34).',
            after: 'Un text.',
            look: 'unchanged',
            claims: 2,
            dated: [
              {
                claim: 'Legea nr. 90/1996',
                article: 'art. 9',
                note: 'Check whether Legea nr. 90/1996 has been replaced.',
              },
            ],
            language: [],
            previews: null,
          },
        ],
        dropped: [],
      },
    };
    const body = pullRequestBody(withDrawingDated);
    expect(body).toContain('The reviewer found 1 of its 2 claim(s) supported and 1 dated.');
    expect(body).toContain(
      'Dated references to check:\n\n- Drawing 1 (art. 9): „Legea nr. 90/1996”: Check whether Legea nr. 90/1996 has been replaced.'
    );

    const combined = pullRequestBody({ ...withDrawingDated, review: withDated.review });
    expect(combined).toContain(
      [
        'Dated references to check:',
        '',
        '- (art. 9) „Se aplică prevederile Legii nr. 90/1996”: Check whether Legea nr. 90/1996 has been replaced.',
        '- Drawing 1 (art. 9): „Legea nr. 90/1996”: Check whether Legea nr. 90/1996 has been replaced.',
      ].join('\n')
    );
  });
});

describe('empty backlog Discord notice', () => {
  it('posts to Discord on a real run when the webhook is set', async () => {
    const requests: { url: string; body: unknown }[] = [];
    const logs: string[] = [];
    const sent = await notifyEmptyBacklog({
      openPr: true,
      webhook: 'https://discord.test/hook',
      log: (line) => logs.push(line),
      fetcher: async (url, init) => {
        requests.push({ url: String(url), body: JSON.parse(String(init!.body)) });
        return new Response(null, { status: 204 });
      },
    });
    expect(sent).toBe(true);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.url).toBe('https://discord.test/hook');
    expect(requests[0]!.body).toMatchObject({
      embeds: [
        expect.objectContaining({
          title: emptyBacklogMessage().embeds[0]!.title,
          description: expect.stringContaining('packages/blog/backlog.yaml'),
        }),
      ],
    });
  });

  it('skips Discord on dry-run and no-pr runs, and when no webhook is set', async () => {
    let called = 0;
    const fetcher: typeof fetch = async () => {
      called++;
      return new Response(null, { status: 204 });
    };
    const logs: string[] = [];
    expect(
      await notifyEmptyBacklog({
        openPr: false,
        dryRun: true,
        webhook: 'https://discord.test/hook',
        log: (line) => logs.push(line),
        fetcher,
      })
    ).toBe(false);
    expect(logs.join('\n')).toContain('--- Discord');
    expect(
      await notifyEmptyBacklog({
        openPr: false,
        webhook: 'https://discord.test/hook',
        log: () => {},
        fetcher,
      })
    ).toBe(false);
    expect(
      await notifyEmptyBacklog({ openPr: true, webhook: undefined, log: () => {}, fetcher })
    ).toBe(false);
    expect(called).toBe(0);
  });

  it('still succeeds without throwing if Discord returns an error', async () => {
    const sent = await notifyEmptyBacklog({
      openPr: true,
      webhook: 'https://discord.test/hook',
      log: () => {},
      fetcher: async () => new Response('down', { status: 500 }),
    });
    expect(sent).toBe(false);
  });
});
