import { z } from 'astro/zod';
import { describe, expect, it } from 'vitest';

import { postSchema } from './schema';

const schema = postSchema(z.string());

const valid = {
  title: 'Abilitarea serviciului extern SSM: condiții, dosar și termene',
  description: 'Ce condiții îndeplinești, ce pui în dosar și ce termene urmărești.',
  lede: 'Ce condiții îndeplinești, ce pui în dosar și ce ai de făcut ca să-ți păstrezi certificatul.',
  topics: ['servicii-externe'],
  published: new Date('2026-12-03T00:00:00Z'),
  sources: [{ act: 'hg-1425-2006', portalId: 76337, articles: ['art. 34'] }],
};

const fails = (data: unknown) => expect(schema.safeParse(data).success).toBe(false);

describe('blog post front matter', () => {
  it('accepts the contract example', () => {
    const post = schema.parse({
      ...valid,
      updated: '2026-12-04',
      sources: [
        ...valid.sources,
        { url: 'https://www.inspectiamuncii.ro/anunt', title: 'Anunț', date: '2026-11-17' },
      ],
      image: {
        src: '../../assets/blog/posts/birou.jpg',
        alt: 'Un birou',
        credit: 'Ana Pop',
        sourceUrl: 'https://unsplash.com/photos/x',
      },
    });
    expect(post.updated?.toISOString()).toBe('2026-12-04T00:00:00.000Z');
  });

  it('holds the title to 65 characters and the description to 155', () => {
    expect(schema.safeParse({ ...valid, title: 'ă'.repeat(65) }).success).toBe(true);
    fails({ ...valid, title: 'ă'.repeat(66) });
    expect(schema.safeParse({ ...valid, description: 'ș'.repeat(155) }).success).toBe(true);
    fails({ ...valid, description: 'ș'.repeat(156) });
  });

  it('needs a lede of at most 160 characters', () => {
    expect(schema.safeParse({ ...valid, lede: 'ț'.repeat(160) }).success).toBe(true);
    fails({ ...valid, lede: 'ț'.repeat(161) });
    fails({ ...valid, lede: '   ' });
    fails({ ...valid, lede: undefined });
  });

  it('knows only the four topics', () => {
    fails({ ...valid, topics: ['psi'] });
  });

  it('takes one or two different topics', () => {
    expect(schema.safeParse({ ...valid, topics: ['ssm', 'su-psi'] }).success).toBe(true);
    fails({ ...valid, topics: [] });
    fails({ ...valid, topics: ['ssm', 'ssm'] });
    fails({ ...valid, topics: ['ssm', 'su-psi', 'noutati'] });
  });

  it('refuses an update dated before publication', () => {
    fails({ ...valid, updated: '2026-12-02' });
    expect(schema.safeParse({ ...valid, updated: '2026-12-03' }).success).toBe(true);
  });

  it('needs at least one source, each either an act or a document', () => {
    fails({ ...valid, sources: [] });
    fails({ ...valid, sources: [{ act: 'hg-1425-2006', portalId: 76337, articles: [] }] });
    fails({ ...valid, sources: [{ act: 'ordin-1-2020', portalId: 1, articles: ['art. 1'] }] });
    fails({ ...valid, sources: [{ url: 'https://a.ro', title: 'A', act: 'hg-1425-2006' }] });
    fails({ ...valid, sources: [{ url: 'ftp://a.ro', title: 'A' }] });
  });

  it('refuses an unknown field, so a misspelt one is caught', () => {
    fails({ ...valid, update: '2026-12-04' });
  });

  it('credits every photo', () => {
    fails({ ...valid, image: { src: './a.jpg', alt: 'A', sourceUrl: 'https://unsplash.com/x' } });
  });

  it('refuses a date that is not a calendar day', () => {
    fails({ ...valid, published: '3 decembrie 2026' });
  });
});
