import rss from '@astrojs/rss';
import type { APIRoute, GetStaticPaths } from 'astro';

import { blogCopy } from '../../lib/blog/copy';
import { getPosts } from '../../lib/blog/posts';
import { blogPath, postPath, topicName } from '../../lib/blog/routes';

export const getStaticPaths = (async () =>
  (await getPosts()).length ? [{ params: { feed: 'rss' } }] : []) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ site, url }) =>
  rss({
    title: blogCopy.feedTitle,
    description: blogCopy.description,
    site: new URL(blogPath, site ?? url),
    customData: '<language>ro-ro</language>',
    items: (await getPosts()).map((post) => ({
      title: post.data.title,
      description: post.data.description,
      link: postPath(post.id),
      pubDate: post.data.published,
      categories: post.data.topics.map(topicName),
    })),
  });
