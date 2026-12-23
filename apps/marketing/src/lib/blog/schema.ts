import { z } from 'astro/zod';

import { actIdPattern } from './acts';
import { topicSlugs } from './topics';

export const limits = { title: 65, description: 155, lede: 160 } as const;

// YAML reads an unquoted 2026-12-03 as a Date at UTC midnight; a quoted one arrives as a string.
const isoDate = z.union([
  z.date(),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .transform((value) => new Date(`${value}T00:00:00Z`)),
]);

// The first one is the main topic: the breadcrumb and the drawing in place of a photo use it. With
// more than two, every topic's page would list nearly every post.
const postTopics = z
  .array(z.enum(topicSlugs))
  .min(1)
  .max(2)
  .refine((list) => new Set(list).size === list.length, { message: 'a topic is listed twice' });

const actSource = z.strictObject({
  act: z.string().regex(actIdPattern),
  portalId: z.number().int().positive(),
  articles: z.array(z.string().trim().min(1)).min(1),
});

const urlSource = z.strictObject({
  url: z.url({ protocol: /^https?$/ }),
  title: z.string().trim().min(1),
  date: isoDate.optional(),
});

export function postSchema<Image extends z.ZodType>(image: Image) {
  return z
    .strictObject({
      title: z.string().trim().min(1).max(limits.title),
      description: z.string().trim().min(1).max(limits.description),
      lede: z.string().trim().min(1).max(limits.lede),
      topics: postTopics,
      published: isoDate,
      updated: isoDate.optional(),
      sources: z.array(z.union([actSource, urlSource])).min(1),
      image: z
        .strictObject({
          src: image,
          alt: z.string().trim().min(1),
          credit: z.string().trim().min(1),
          sourceUrl: z.url({ protocol: /^https$/ }),
        })
        .optional(),
    })
    .refine((post) => !post.updated || post.updated >= post.published, {
      path: ['updated'],
      message: 'updated must not be earlier than published',
    });
}
