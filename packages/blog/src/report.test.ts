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
  draft: { title: 'Raportul semestrial', description: 'Termenul și amenda.', body: 'Un text.' },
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
