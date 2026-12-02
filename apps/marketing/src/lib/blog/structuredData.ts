import { organization, organizationId } from '../../components/site/structuredData';
import { blogCopy } from './copy';
import { isoDay } from './dates';
import { blogPath, cardPngPath, postPath, topicName, topicPath } from './routes';
import type { Topic } from './topics';

export interface PostSummary {
  id: string;
  data: { title: string; description: string; topic: Topic; published: Date; updated?: Date };
}

const language = 'ro-RO';

function crumbs(site: URL, trail: { name: string; path: string }[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [{ name: blogCopy.home, path: '/' }, ...trail].map((step, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: step.name,
      item: new URL(step.path, site).href,
    })),
  };
}

const blogId = (site: URL) => `${new URL(blogPath, site).href}#blog`;

function postingSummary(site: URL, post: PostSummary) {
  const url = new URL(postPath(post.id), site).href;
  return {
    '@type': 'BlogPosting',
    '@id': `${url}#article`,
    url,
    headline: post.data.title,
    datePublished: isoDay(post.data.published),
    dateModified: isoDay(post.data.updated ?? post.data.published),
  };
}

export function blogStructuredData(site: URL, posts: PostSummary[]) {
  const url = new URL(blogPath, site).href;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(site),
      {
        '@type': 'Blog',
        '@id': blogId(site),
        url,
        name: blogCopy.name,
        description: blogCopy.description,
        inLanguage: language,
        publisher: { '@id': organizationId(site) },
        blogPost: posts.map((post) => postingSummary(site, post)),
      },
    ],
  };
}

export function topicStructuredData(site: URL, topic: Topic, posts: PostSummary[]) {
  const url = new URL(topicPath(topic), site).href;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(site),
      {
        '@type': 'CollectionPage',
        '@id': url,
        url,
        name: topicName(topic),
        inLanguage: language,
        isPartOf: { '@id': blogId(site) },
        hasPart: posts.map((post) => postingSummary(site, post)),
        breadcrumb: crumbs(site, [
          { name: blogCopy.name, path: blogPath },
          { name: topicName(topic), path: topicPath(topic) },
        ]),
      },
    ],
  };
}

export function postStructuredData(site: URL, post: PostSummary) {
  const url = new URL(postPath(post.id), site).href;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(site),
      {
        ...postingSummary(site, post),
        description: post.data.description,
        image: {
          '@type': 'ImageObject',
          url: new URL(cardPngPath(post.id), site).href,
          width: 1200,
          height: 630,
        },
        inLanguage: language,
        articleSection: topicName(post.data.topic),
        mainEntityOfPage: { '@type': 'WebPage', '@id': url },
        author: { '@id': organizationId(site) },
        publisher: { '@id': organizationId(site) },
        isPartOf: { '@id': blogId(site) },
      },
      crumbs(site, [
        { name: blogCopy.name, path: blogPath },
        { name: topicName(post.data.topic), path: topicPath(post.data.topic) },
        { name: post.data.title, path: postPath(post.id) },
      ]),
    ],
  };
}
