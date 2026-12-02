import { fileURLToPath } from 'node:url';

import { glob } from 'astro/loaders';
import { defineCollection } from 'astro:content';

import { withDrawings } from './lib/blog/drawings';
import { postSchema } from './lib/blog/schema';

// The file name is the address, so it is checked as written instead of slugified.
const posts = glob({
  base: './src/content/blog',
  pattern: '*.md',
  generateId: ({ entry }) => entry.replace(/\.md$/, ''),
});

const blog = defineCollection({
  loader: {
    ...posts,
    load: (context) => {
      const directory = fileURLToPath(new URL('src/content/blog/', context.config.root));
      return posts.load({
        ...context,
        generateDigest: (data) =>
          context.generateDigest(typeof data === 'string' ? withDrawings(directory, data) : data),
      });
    },
  },
  schema: ({ image }) => postSchema(image()),
});

export const collections = { blog };
