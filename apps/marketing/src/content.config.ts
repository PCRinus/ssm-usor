import { glob } from 'astro/loaders';
import { defineCollection } from 'astro:content';

import { postSchema } from './lib/blog/schema';

const blog = defineCollection({
  // The file name is the address, so it is checked as written instead of slugified.
  loader: glob({
    base: './src/content/blog',
    pattern: '*.md',
    generateId: ({ entry }) => entry.replace(/\.md$/, ''),
  }),
  schema: ({ image }) => postSchema(image()),
});

export const collections = { blog };
