import {
  breadcrumbList,
  countryRomania,
  founderPerson,
  organization,
  organizationId,
  siteLanguage,
  websiteId,
} from '../../components/site/structuredData';
import { actName, actUrl } from './acts';
import { blogCopy } from './copy';
import { isoDay } from './dates';
import { blogPath, cardPngPath, postPath, topicName, topicPath } from './routes';
import type { Topic } from './topics';

export type PostSource =
  | { act: string; portalId: number; articles: string[] }
  | { url: string; title: string; date?: Date };

export interface PostSummary {
  id: string;
  data: {
    title: string;
    description: string;
    topics: Topic[];
    published: Date;
    updated?: Date;
    sources?: PostSource[];
  };
}

const blogId = (site: URL) => `${new URL(blogPath, site).href}#blog`;

function latestModified(posts: PostSummary[]): string | undefined {
  let latest: string | undefined;
  for (const post of posts) {
    const day = isoDay(post.data.updated ?? post.data.published);
    if (!latest || day > latest) latest = day;
  }
  return latest;
}

function citation(source: PostSource) {
  if ('act' in source) {
    return {
      '@type': 'Legislation',
      name: `${actName(source.act)}, ${source.articles.join(', ')}`,
      url: actUrl(source.portalId),
      legislationJurisdiction: countryRomania,
    };
  }
  return {
    '@type': 'CreativeWork',
    name: source.title,
    url: source.url,
    ...(source.date && { datePublished: isoDay(source.date) }),
  };
}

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
  const dateModified = latestModified(posts);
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
        inLanguage: siteLanguage,
        ...(dateModified && { dateModified }),
        isPartOf: { '@id': websiteId(site) },
        publisher: { '@id': organizationId(site) },
        blogPost: posts.map((post) => postingSummary(site, post)),
      },
      breadcrumbList(site, [{ name: blogCopy.name, path: blogPath }]),
    ],
  };
}

export function topicStructuredData(site: URL, topic: Topic, posts: PostSummary[]) {
  const url = new URL(topicPath(topic), site).href;
  const dateModified = latestModified(posts);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(site),
      {
        '@type': 'CollectionPage',
        '@id': url,
        url,
        name: topicName(topic),
        inLanguage: siteLanguage,
        ...(dateModified && { dateModified }),
        isPartOf: { '@id': blogId(site) },
        hasPart: posts.map((post) => postingSummary(site, post)),
        breadcrumb: breadcrumbList(site, [
          { name: blogCopy.name, path: blogPath },
          { name: topicName(topic), path: topicPath(topic) },
        ]),
      },
    ],
  };
}

export function postStructuredData(site: URL, post: PostSummary) {
  const url = new URL(postPath(post.id), site).href;
  const citations = post.data.sources?.map(citation);
  const mainTopic = post.data.topics[0]!;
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
        inLanguage: siteLanguage,
        articleSection: post.data.topics.map(topicName),
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': url,
          url,
          reviewedBy: founderPerson(site),
        },
        author: { '@id': organizationId(site) },
        publisher: { '@id': organizationId(site) },
        isPartOf: { '@id': blogId(site) },
        ...(citations?.length && { citation: citations }),
      },
      breadcrumbList(site, [
        { name: blogCopy.name, path: blogPath },
        { name: topicName(mainTopic), path: topicPath(mainTopic) },
        { name: post.data.title, path: postPath(post.id) },
      ]),
    ],
  };
}
