import { describe, expect, it } from 'vitest';

import { blogRoutes, checkSlug } from './routes';

const post = (id: string, topic: 'ssm' | 'servicii-externe' = 'servicii-externe') => ({
  id,
  data: { topic },
});

describe('blog routes', () => {
  it('makes no page at all while there is no post', () => {
    expect(blogRoutes([])).toEqual([]);
  });

  it('makes the blog home, a page per topic in use and a page per post', () => {
    const paths = blogRoutes([post('abilitarea-serviciului-extern-ssm')]).map(
      (route) => route.params.path
    );
    expect(paths).toEqual([undefined, 'servicii-externe', 'abilitarea-serviciului-extern-ssm']);
  });

  it('keeps a post off a topic address and out of the feed name', () => {
    expect(() => checkSlug('ssm')).toThrow();
    expect(() => checkSlug('noutati')).toThrow();
    expect(() => checkSlug('rss')).toThrow();
  });

  it('takes only lowercase ASCII words joined by hyphens', () => {
    expect(() => checkSlug('abilitarea-serviciului-extern-ssm')).not.toThrow();
    expect(() => checkSlug('Abilitarea')).toThrow();
    expect(() => checkSlug('instruire-periodică')).toThrow();
    expect(() => checkSlug('doua--liniuțe')).toThrow();
  });
});
