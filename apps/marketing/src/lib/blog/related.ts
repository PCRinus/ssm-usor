import type { Topic } from './topics';

interface RelatablePost {
  id: string;
  data: { topic: Topic };
}

/** Expects the posts newest first, as getPosts returns them. */
export function relatedPosts<Post extends RelatablePost>(
  post: RelatablePost,
  posts: readonly Post[],
  count = 2
): Post[] {
  const others = posts.filter((other) => other.id !== post.id);
  return [
    ...others.filter((other) => other.data.topic === post.data.topic),
    ...others.filter((other) => other.data.topic !== post.data.topic),
  ].slice(0, count);
}
