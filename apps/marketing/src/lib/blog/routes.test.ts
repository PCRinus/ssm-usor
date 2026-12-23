import { describe, expect, it } from 'vitest';

import { blogRoutes, checkSlug } from './routes';
import type { Topic } from './topics';

const post = (id: string, ...topics: Topic[]) => ({
  id,
  data: { topics },
});

describe('blog routes', () => {
  it('makes no page at all while there is no post', () => {
    expect(blogRoutes([])).toEqual([]);
  });

  it('makes the blog home, a page per topic in use and a page per post', () => {
    const paths = blogRoutes([post('abilitarea-serviciului-extern-ssm', 'servicii-externe')]).map(
      (route) => route.params.path
    );
    expect(paths).toEqual([undefined, 'servicii-externe', 'abilitarea-serviciului-extern-ssm']);
  });

  it('makes the page of a second topic too', () => {
    const paths = blogRoutes([post('documente', 'ssm', 'su-psi')]).map(
      (route) => route.params.path
    );
    expect(paths).toEqual([undefined, 'ssm', 'su-psi', 'documente']);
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
