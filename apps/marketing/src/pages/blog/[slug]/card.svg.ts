import type { APIRoute, GetStaticPaths } from 'astro';

import { cardSvg } from '../../../lib/blog/card';
import { getPosts, type Post } from '../../../lib/blog/posts';

export const getStaticPaths = (async () =>
  (await getPosts()).map((post) => ({
    params: { slug: post.id },
    props: { post },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute<{ post: Post }> = async ({ props }) =>
  new Response(await cardSvg(props.post.data), {
    headers: { 'content-type': 'image/svg+xml' },
  });
