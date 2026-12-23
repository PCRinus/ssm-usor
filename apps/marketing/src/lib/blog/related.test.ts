import { describe, expect, it } from 'vitest';

import { relatedPosts } from './related';
import type { Topic } from './topics';

const post = (id: string, ...topics: Topic[]) => ({ id, data: { topics } });

describe('relatedPosts', () => {
  const posts = [
    post('noutate', 'noutati'),
    post('instruire', 'ssm'),
    post('raport', 'servicii-externe'),
    post('abilitare', 'servicii-externe'),
    post('contract', 'servicii-externe'),
  ];

  it('takes the newest posts of the same topic first', () => {
    expect(relatedPosts(posts[3]!, posts).map((p) => p.id)).toEqual(['raport', 'contract']);
  });

  it('counts a post that shares either topic', () => {
    const both = post('documente', 'ssm', 'su-psi');
    const others = [post('noutate', 'noutati'), post('psi', 'su-psi'), post('instruire', 'ssm')];
    expect(relatedPosts(both, others).map((p) => p.id)).toEqual(['psi', 'instruire']);
    expect(relatedPosts(others[1]!, [others[0]!, both]).map((p) => p.id)).toEqual([
      'documente',
      'noutate',
    ]);
  });

  it('fills up with the newest posts of other topics', () => {
    expect(relatedPosts(posts[1]!, posts).map((p) => p.id)).toEqual(['noutate', 'raport']);
  });

  it('never offers the post itself', () => {
    expect(relatedPosts(posts[0]!, posts.slice(0, 1))).toEqual([]);
  });
});
