import { describe, expect, it } from 'vitest';

import { relatedPosts } from './related';
import { type Topic, topicSlugs } from './topics';

const post = (id: string, ...topics: Topic[]) => ({ id, data: { topics } });
type Post = ReturnType<typeof post>;

const ids = (posts: Post[]) => posts.map((p) => p.id);

const unlinked = (posts: Post[]) => {
  const linked = new Set(posts.flatMap((p) => ids(relatedPosts(p, posts))));
  return ids(posts).filter((id) => !linked.has(id));
};

describe('relatedPosts', () => {
  const posts = [
    post('noutate', 'noutati'),
    post('instruire', 'ssm'),
    post('raport', 'servicii-externe'),
    post('abilitare', 'servicii-externe'),
    post('contract', 'servicii-externe'),
    post('dosar', 'servicii-externe'),
  ];

  it('takes the posts of the same topic that follow, wrapping round', () => {
    expect(ids(relatedPosts(posts[2]!, posts))).toEqual(['abilitare', 'contract', 'dosar']);
    expect(ids(relatedPosts(posts[4]!, posts))).toEqual(['dosar', 'raport', 'abilitare']);
  });

  it('leads with the next post of each topic', () => {
    const both = post('documente', 'ssm', 'su-psi');
    const others = [
      both,
      post('instruire', 'ssm'),
      post('fisa', 'ssm'),
      post('evaluare', 'ssm'),
      post('psi', 'su-psi'),
    ];
    expect(ids(relatedPosts(both, others))).toEqual(['instruire', 'psi', 'fisa']);
  });

  it('fills up with the posts of other topics that follow', () => {
    expect(ids(relatedPosts(posts[1]!, posts))).toEqual(['raport', 'abilitare', 'contract']);
    expect(ids(relatedPosts(posts[0]!, posts))).toEqual(['instruire', 'raport', 'abilitare']);
  });

  it('takes a post alone in its topic from the post before it', () => {
    expect(ids(relatedPosts(posts[5]!, posts))).toEqual(['raport', 'noutate', 'abilitare']);
  });

  it('never offers the post itself, or one post twice', () => {
    expect(relatedPosts(posts[0]!, posts.slice(0, 1))).toEqual([]);
    expect(ids(relatedPosts(posts[0]!, posts.slice(0, 2)))).toEqual(['instruire']);
  });

  it('takes a post that is not in the list', () => {
    expect(ids(relatedPosts(post('nou', 'ssm'), posts, 2))).toEqual(['instruire', 'noutate']);
  });

  const collection: Topic[][] = [
    ...Array<Topic[]>(4).fill(['ssm']),
    ...Array<Topic[]>(3).fill(['servicii-externe']),
    ...Array<Topic[]>(2).fill(['su-psi']),
    ['ssm', 'su-psi'],
  ];

  it.each<[string, Topic[]]>([
    ['alone in its topic', ['noutati']],
    ['in two topics', ['noutati', 'servicii-externe']],
  ])('links to all of 11 posts, wherever the news post is, %s', (_, topics) => {
    for (let at = 0; at <= collection.length; at += 1) {
      const list = collection.toSpliced(at, 0, topics).map((t, i) => post(`p${i}`, ...t));
      expect(unlinked(list)).toEqual([]);
    }
  });

  it('links to every post of any collection', () => {
    let seed = 1;
    const random = (below: number) => (seed = (seed * 48_271) % 2_147_483_647) % below;
    for (let run = 0; run < 2_000; run += 1) {
      const list = Array.from({ length: 2 + random(20) }, (_, i) => {
        const first = topicSlugs[random(topicSlugs.length)]!;
        const second = topicSlugs[random(topicSlugs.length)]!;
        return post(`p${i}`, ...new Set(random(4) === 0 ? [first, second] : [first]));
      });
      expect(unlinked(list)).toEqual([]);
    }
  });
});
