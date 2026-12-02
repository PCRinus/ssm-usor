import { describe, expect, it } from 'vitest';

import type { Models, StructuredRequest } from '../gateway';
import { classificationUser, classifyItems, readVerdicts } from './classify';
import type { NewsItem } from './items';

const news = (index: number, overrides: Partial<NewsItem> = {}): NewsItem => ({
  source: 'google-news',
  from: 'Agerpres',
  title: `Știrea ${index}`,
  url: `https://news.google.com/rss/articles/${index}`,
  date: '2026-12-01',
  ...overrides,
});

const draftAct: NewsItem = {
  source: 'mmuncii',
  title: 'Ordin privind modificarea normelor',
  url: 'https://mmuncii.gov.ro/ordin/',
  date: '2026-11-27',
  official: 'https://mmuncii.gov.ro/ordin/',
  documents: ['https://mmuncii.gov.ro/wp-content/uploads/ordin.pdf'],
};

const answer = (items: object[]) => JSON.stringify({ items });

describe('readVerdicts', () => {
  it('matches each verdict to its item by id, whatever the order', () => {
    const results = readVerdicts(
      [news(1), news(2)],
      answer([
        { id: '2', relevant: false, reason: 'Știre generală de HR.', officialDocument: null },
        { id: '1', relevant: true, reason: 'O campanie ITM.', officialDocument: null },
      ])
    );
    expect(results.map((each) => 'verdict' in each && each.verdict.relevant)).toEqual([
      true,
      false,
    ]);
  });

  it('accepts only a document the model was given, and falls back to the official page', () => {
    const [given, invented, none] = readVerdicts(
      [draftAct, { ...draftAct, url: 'b', official: 'b' }, news(3)],
      answer([
        {
          id: '1',
          relevant: true,
          reason: 'r',
          officialDocument: 'https://mmuncii.gov.ro/wp-content/uploads/ordin.pdf',
        },
        { id: '2', relevant: true, reason: 'r', officialDocument: 'https://invented.ro/x.pdf' },
        { id: '3', relevant: true, reason: 'r', officialDocument: 'https://invented.ro/y.pdf' },
      ])
    );
    expect(given).toMatchObject({
      verdict: { officialDocument: 'https://mmuncii.gov.ro/wp-content/uploads/ordin.pdf' },
    });
    expect(invented).toMatchObject({ verdict: { officialDocument: 'b' } });
    expect(none).toMatchObject({ verdict: { officialDocument: null } });
  });

  it('leaves an item the model skipped unclassified', () => {
    const results = readVerdicts(
      [news(1), news(2)],
      answer([{ id: '1', relevant: true, reason: 'r', officialDocument: null }])
    );
    expect(results[1]).toEqual({ item: news(2), unclassified: 'the model left it out' });
  });

  it('refuses an answer that repeats an id or breaks the schema', () => {
    const repeated = answer([
      { id: '1', relevant: true, reason: 'r', officialDocument: null },
      { id: '1', relevant: false, reason: 'r', officialDocument: null },
    ]);
    expect(() => readVerdicts([news(1)], repeated)).toThrow(/repeats item 1/);
    expect(() => readVerdicts([news(1)], answer([{ id: '1', relevant: 'yes' }]))).toThrow();
    expect(() => readVerdicts([news(1)], 'not json')).toThrow();
  });
});

describe('classificationUser', () => {
  it('gives the model the source, date, title, excerpt and the links it may name', () => {
    const user = classificationUser([draftAct, news(2, { excerpt: 'x'.repeat(500) })]);
    const items = JSON.parse(user.replace(/^<items>\n|\n<\/items>$/g, '')) as {
      id: string;
      source: string;
      links: string[];
      excerpt?: string;
    }[];
    expect(items[0]).toMatchObject({
      id: '1',
      source: 'Ministerul Muncii (transparență decizională)',
      links: [
        'https://mmuncii.gov.ro/ordin/',
        'https://mmuncii.gov.ro/wp-content/uploads/ordin.pdf',
      ],
    });
    expect(items[1]).toMatchObject({ id: '2', source: 'Google News: Agerpres', links: [] });
    expect(items[1]!.excerpt).toHaveLength(400);
  });
});

function fakeModels(reply: (request: StructuredRequest<unknown>) => string): {
  models: Models;
  requests: StructuredRequest<unknown>[];
} {
  const requests: StructuredRequest<unknown>[] = [];
  return {
    requests,
    models: {
      text: () => Promise.reject(new Error('not used')),
      structured: async (request) => {
        requests.push(request as StructuredRequest<unknown>);
        return {
          raw: reply(request as StructuredRequest<unknown>),
          usage: { input: 1_000, output: 200 },
        };
      },
    },
  };
}

const allRelevant = (request: StructuredRequest<unknown>) => {
  const count = (request.user.match(/"id":/g) ?? []).length;
  return answer(
    Array.from({ length: count }, (_, index) => ({
      id: String(index + 1),
      relevant: true,
      reason: 'r',
      officialDocument: null,
    }))
  );
};

describe('classifyItems', () => {
  it('asks Haiku in batches and prices each call', async () => {
    const { models, requests } = fakeModels(allRelevant);
    const items = Array.from({ length: 30 }, (_, index) => news(index));
    const { results, steps } = await classifyItems({ models, system: 'S', items });
    expect(requests.map((request) => request.model)).toEqual([
      'claude-haiku-5-5',
      'claude-haiku-5-5',
    ]);
    expect(requests[0]!.effort).toBe('low');
    expect(results).toHaveLength(30);
    expect(steps.map((step) => step.cost)).toEqual([0.0002, 0.0002]);
  });

  it("shows the monitor's changes without asking the model", async () => {
    const { models, requests } = fakeModels(allRelevant);
    const change: NewsItem = {
      ...draftAct,
      source: 'monitor',
      official: 'https://legislatie.just.ro/x',
    };
    const { results } = await classifyItems({ models, system: 'S', items: [change] });
    expect(requests).toHaveLength(0);
    expect(results[0]).toMatchObject({
      verdict: { relevant: true, officialDocument: 'https://legislatie.just.ro/x' },
    });
  });

  it('keeps a failed batch as unclassified and goes on with the next', async () => {
    let call = 0;
    const { models } = fakeModels((request) => {
      call++;
      if (call === 1) throw new Error('the gateway answered 500');
      return allRelevant(request);
    });
    const items = Array.from({ length: 26 }, (_, index) => news(index));
    const { results, steps } = await classifyItems({ models, system: 'S', items });
    expect(results.filter((each) => 'unclassified' in each)).toHaveLength(25);
    expect(results[25]).toMatchObject({ verdict: { relevant: true } });
    expect(steps).toHaveLength(1);
  });

  it('marks the items over the cap unclassified, in their original order', async () => {
    const { models } = fakeModels(allRelevant);
    const items = [news(1), news(2), news(3)];
    const { results } = await classifyItems({ models, system: 'S', items, cap: 2 });
    expect(results.map((each) => each.item.title)).toEqual(['Știrea 1', 'Știrea 2', 'Știrea 3']);
    expect(results[2]).toEqual({ item: news(3), unclassified: 'over the cap of 2 items a run' });
  });
});
