import { discordLimits, discordPayloads } from '@ssm-usor/discord';
import { describe, expect, it } from 'vitest';

import type { Classified } from './classify';
import { type Digest, digestMessage, digestText } from './digest';
import type { NewsItem } from './items';

const item = (index: number, overrides: Partial<NewsItem> = {}): NewsItem => ({
  source: 'mmuncii',
  title: `Proiect de ordin ${index}`,
  url: `https://mmuncii.gov.ro/proiect-${index}/`,
  date: '2026-11-27',
  official: `https://mmuncii.gov.ro/proiect-${index}/`,
  ...overrides,
});

const relevant = (each: NewsItem, document: string | null = null): Classified => ({
  item: each,
  verdict: {
    relevant: true,
    reason: 'Schimbă registrul de instruire SSM.',
    officialDocument: document,
  },
});

const digest = (results: Classified[]): Digest => ({
  today: '2026-12-02',
  reports: [
    {
      source: 'monitor',
      status: 'skipped',
      read: 0,
      inWindow: 0,
      note: 'SUPABASE_URL and SUPABASE_SECRET_KEY are not set',
    },
    { source: 'mmuncii', status: 'ok', read: 5, inWindow: 2 },
    {
      source: 'chamber',
      status: 'failed',
      read: 0,
      inWindow: 0,
      note: 'www.cdep.ro answered 503.',
    },
    { source: 'itm', status: 'ok', read: 417, inWindow: 9, note: '1 of 29 sites failed: Cluj' },
  ],
  results,
  steps: [
    {
      step: 'classify 1',
      model: 'claude-haiku-5-5',
      usage: { input: 9_000, output: 2_000 },
      cost: 0.0019,
      seconds: 4,
    },
    {
      step: 'classify 2',
      model: 'claude-haiku-5-5',
      usage: { input: 3_000, output: 700 },
      cost: 0.00065,
      seconds: 2,
    },
  ],
});

describe('digestMessage', () => {
  it('opens with the window, the count, every source and the cost', () => {
    const message = digestMessage(
      digest([
        relevant(item(1)),
        { item: item(2), verdict: { relevant: false, reason: 'HR', officialDocument: null } },
      ])
    );
    expect(message.content).toBe(
      [
        '**Blog news, 2026-11-25 to 2026-12-02**: 1 of 2 items matter to an external service. Pick the ones worth a post and add them to the backlog.',
        '',
        '- Monitorul legislativ: skipped, SUPABASE_URL and SUPABASE_SECRET_KEY are not set',
        '- Ministerul Muncii (transparență decizională): 5 read, 2 in the window',
        '- **Camera Deputaților: failed**, www.cdep.ro answered 503.',
        '- ITM: 417 read, 9 in the window (1 of 29 sites failed: Cluj)',
        '',
        'Cost $0.0026 (claude-haiku-5-5, 2 calls).',
      ].join('\n')
    );
  });

  it('gives each relevant item its link, date, source, reason and official document', () => {
    const message = digestMessage(
      digest([
        relevant(
          item(1, { source: 'itm', from: 'ITM Iași' }),
          'https://mmuncii.gov.ro/wp-content/uploads/ordin.pdf'
        ),
        relevant(item(2)),
      ])
    );
    expect(message.embeds?.[0]).toEqual({
      title: 'Proiect de ordin 1',
      url: 'https://mmuncii.gov.ro/proiect-1/',
      description: [
        '2026-11-27 · ITM, ITM Iași',
        'Schimbă registrul de instruire SSM.',
        'Document oficial: <https://mmuncii.gov.ro/wp-content/uploads/ordin.pdf>',
      ].join('\n'),
      color: 0x16a34a,
    });
    expect(message.embeds?.[1]?.description).not.toContain('Document oficial');
  });

  it('lists the unclassified items last, so none is lost', () => {
    const message = digestMessage(
      digest([{ item: item(1), unclassified: 'the gateway answered 500' }, relevant(item(2))])
    );
    expect(message.content).toContain('1 item(s) could not be classified and are listed last.');
    expect(message.embeds?.map((each) => each.title)).toEqual([
      'Proiect de ordin 2',
      'Proiect de ordin 1',
    ]);
    expect(message.embeds?.[1]?.description).toContain('Not classified: the gateway answered 500');
  });

  it('still says so when nothing matters', () => {
    const message = digestMessage(digest([]));
    expect(message.content).toMatch(/0 of 0 items matter/);
    expect(message.embeds).toEqual([]);
    expect(discordPayloads(message)).toHaveLength(1);
  });
});

describe('splitting the digest', () => {
  it('spreads a long week over several messages, each item exactly once', () => {
    const results = Array.from({ length: 34 }, (_, index) =>
      relevant(item(index, { title: `Proiect de ordin ${index} ${'privind normele '.repeat(14)}` }))
    );
    const payloads = discordPayloads(digestMessage(digest(results)));
    expect(payloads.length).toBeGreaterThan(3);
    for (const payload of payloads) {
      expect(payload.embeds?.length ?? 0).toBeLessThanOrEqual(discordLimits.embeds);
    }
    const titles = payloads.flatMap((payload) => payload.embeds ?? []).map((each) => each.title);
    expect(titles).toEqual(results.map((each) => each.item.title));
  });

  it('prints every message for a dry run', () => {
    const text = digestText(
      digestMessage(digest(Array.from({ length: 12 }, (_, i) => relevant(item(i)))))
    );
    expect(text).toContain('--- Discord message 1 of 2');
    expect(text).toContain('--- Discord message 2 of 2');
    expect(text).toContain('## Proiect de ordin 11\nhttps://mmuncii.gov.ro/proiect-11/');
  });
});
