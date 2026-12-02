import { resolve } from 'node:path';

import { getCollection } from 'astro:content';

import { postDrawings } from './drawings';
import { checkSlug } from './routes';

async function loadPosts() {
  const posts = await getCollection('blog');
  for (const post of posts) {
    checkSlug(post.id);
    if (post.filePath) postDrawings(resolve(post.filePath), post.id, post.body ?? '');
  }
  return posts.sort(
    (a, b) =>
      b.data.published.getTime() - a.data.published.getTime() ||
      a.data.title.localeCompare(b.data.title, 'ro')
  );
}

export type Post = Awaited<ReturnType<typeof loadPosts>>[number];

// Every page asks, through the header and footer; one read also keeps Astro's empty-collection
// warning to a single line. The dev server rereads, so an edited post shows at once.
let posts: Promise<Post[]> | undefined;

export function getPosts(): Promise<Post[]> {
  if (import.meta.env.DEV) return loadPosts();
  posts ??= loadPosts();
  return posts;
}

export async function hasPosts(): Promise<boolean> {
  return (await getPosts()).length > 0;
}
