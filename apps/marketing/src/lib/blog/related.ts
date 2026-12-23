import type { Topic } from './topics';

interface RelatablePost {
  id: string;
  data: { topics: Topic[] };
}

/** Expects the posts newest first, as getPosts returns them. */
export function relatedPosts<Post extends RelatablePost>(
  post: RelatablePost,
  posts: readonly Post[],
  count = 2
): Post[] {
  const others = posts.filter((other) => other.id !== post.id);
  const sharesTopic = (other: Post) =>
    other.data.topics.some((topic) => post.data.topics.includes(topic));
  return [...others.filter(sharesTopic), ...others.filter((other) => !sharesTopic(other))].slice(
    0,
    count
  );
}
