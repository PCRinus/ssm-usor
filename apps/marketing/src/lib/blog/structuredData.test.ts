import { describe, expect, it } from 'vitest';

import { homeStructuredData, websiteId } from '../../components/site/structuredData';
import { blogStructuredData, postStructuredData } from './structuredData';

const site = new URL('https://ssmusor.ro');
const post = {
  id: 'abilitarea-serviciului-extern-ssm',
  data: {
    title: 'Abilitarea serviciului extern SSM',
    description: 'Ce cere legea.',
    topic: 'servicii-externe' as const,
    published: new Date('2026-12-03T00:00:00Z'),
    updated: new Date('2027-01-15T00:00:00Z'),
  },
};

function node(type: string) {
  return postStructuredData(site, post)['@graph'].find((item) => item['@type'] === type) as Record<
    string,
    unknown
  >;
}

describe('blog structured data', () => {
  it('links the blog to the website and emits breadcrumbs', () => {
    const graph = blogStructuredData(site, [post])['@graph'];
    const blog = graph.find((item) => item['@type'] === 'Blog') as Record<string, unknown>;
    expect(blog.isPartOf).toEqual({ '@id': websiteId(site) });

    const breadcrumb = graph.find((item) => item['@type'] === 'BreadcrumbList') as {
      itemListElement: { name: string; item: string }[];
    };
    expect(breadcrumb.itemListElement.map((step) => step.item)).toEqual([
      'https://ssmusor.ro/',
      'https://ssmusor.ro/blog/',
    ]);
  });
});

describe('post structured data', () => {
  it('credits the organization the home page describes, never a person', () => {
    const home = homeStructuredData(site)['@graph'].find(
      (item) => item['@type'] === 'Organization'
    ) as { '@id': string };
    expect(node('BlogPosting').author).toEqual({ '@id': home['@id'] });
    expect(node('BlogPosting').publisher).toEqual({ '@id': home['@id'] });
    expect(node('Organization')['@id']).toBe(home['@id']);
  });

  it('gives the true dates, the language and the social preview', () => {
    expect(node('BlogPosting')).toMatchObject({
      datePublished: '2026-12-03',
      dateModified: '2027-01-15',
      inLanguage: 'ro-RO',
      image: { url: 'https://ssmusor.ro/blog/abilitarea-serviciului-extern-ssm/og.png' },
      mainEntityOfPage: { '@id': 'https://ssmusor.ro/blog/abilitarea-serviciului-extern-ssm/' },
    });
  });

  it('places the post under its topic in the breadcrumbs', () => {
    const items = (node('BreadcrumbList').itemListElement as { name: string; item: string }[]).map(
      (step) => step.item
    );
    expect(items).toEqual([
      'https://ssmusor.ro/',
      'https://ssmusor.ro/blog/',
      'https://ssmusor.ro/blog/servicii-externe/',
      'https://ssmusor.ro/blog/abilitarea-serviciului-extern-ssm/',
    ]);
  });
});
