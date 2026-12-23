import { type Topic, topics, topicSlugs } from './topics';

export const blogPath = '/blog/';
export const feedPath = '/blog/rss.xml';

export const topicPath = (topic: Topic) => `/blog/${topic}/`;
export const postPath = (slug: string) => `/blog/${slug}/`;
export const cardPngPath = (slug: string) => `/blog/${slug}/og.png`;

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const reserved = new Set<string>([...topicSlugs, 'rss']);

/** Posts and topics share `/blog/<x>/`, so a slug may not take a topic's address. */
export function checkSlug(slug: string): void {
  if (!slugPattern.test(slug)) {
    throw new Error(
      `Blog post "${slug}": the file name must be lowercase ASCII words joined by hyphens.`
    );
  }
  if (reserved.has(slug)) {
    throw new Error(`Blog post "${slug}": the name is taken by a topic or the feed.`);
  }
}

interface RoutablePost {
  id: string;
  data: { topics: Topic[] };
}

export type BlogRoute<Post> =
  | { params: { path: undefined }; props: { kind: 'home' } }
  | { params: { path: Topic }; props: { kind: 'topic'; topic: Topic } }
  | { params: { path: string }; props: { kind: 'post'; post: Post } };

// Until the first post exists the blog has no page at all, rather than an empty one.
export function blogRoutes<Post extends RoutablePost>(posts: Post[]): BlogRoute<Post>[] {
  if (posts.length === 0) return [];
  for (const post of posts) checkSlug(post.id);

  const used = topicSlugs.filter((topic) => posts.some((post) => post.data.topics.includes(topic)));
  return [
    { params: { path: undefined }, props: { kind: 'home' } },
    ...used.map((topic) => ({ params: { path: topic }, props: { kind: 'topic' as const, topic } })),
    ...posts.map((post) => ({ params: { path: post.id }, props: { kind: 'post' as const, post } })),
  ];
}

export function topicName(topic: Topic): string {
  return topics[topic].name;
}

export const topicNames = (list: Topic[]) => list.map(topicName).join(' și ');
