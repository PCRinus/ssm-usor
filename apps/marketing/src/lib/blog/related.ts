import type { Topic } from './topics';

interface RelatablePost {
  id: string;
  data: { topics: Topic[] };
}

const sharesTopic = (a: RelatablePost, b: RelatablePost) =>
  a.data.topics.some((topic) => b.data.topics.includes(topic));

/** Expects the posts newest first, as getPosts returns them. */
export function relatedPosts<Post extends RelatablePost>(
  post: RelatablePost,
  posts: readonly Post[],
  count = 3
): Post[] {
  const index = posts.findIndex((other) => other.id === post.id);
  // Counted from the post's own place and wrapping round: the newest few would be the same for
  // every post, and the older ones would get no link at all.
  const following = [...posts.slice(index + 1), ...posts.slice(0, Math.max(index, 0))];
  const next = following[0];
  const nextSharesNothing =
    next && !posts.some((other) => other.id !== next.id && sharesTopic(other, next));

  const picks = [
    ...post.data.topics.map((topic) =>
      following.find((other) => other.data.topics.includes(topic))
    ),
    // No topic leads to a post alone in its own, so the one before it does.
    nextSharesNothing ? next : undefined,
    ...following.filter((other) => sharesTopic(post, other)),
    ...following,
  ];
  return [...new Set(picks.filter((pick) => pick !== undefined))].slice(0, count);
}
