import { describe, expect, it } from 'vitest';

import { founderPerson, homeStructuredData, websiteId } from '../../components/site/structuredData';
import { blogStructuredData, postStructuredData, topicStructuredData } from './structuredData';

const site = new URL('https://ssmusor.ro');
const post = {
  id: 'abilitarea-serviciului-extern-ssm',
  data: {
    title: 'Abilitarea serviciului extern SSM',
    description: 'Ce cere legea.',
    topics: ['servicii-externe' as const, 'ssm' as const],
    published: new Date('2026-12-03T00:00:00Z'),
    updated: new Date('2027-01-15T00:00:00Z'),
    sources: [
      { act: 'hg-1425-2006', portalId: 76359, articles: ['art. 35', 'art. 36'] },
      {
        url: 'https://www.inspectiamuncii.ro/',
        title: 'Inspecția Muncii',
        date: new Date('2026-11-01T00:00:00Z'),
      },
    ],
  },
};

function node(type: string) {
  return postStructuredData(site, post)['@graph'].find((item) => item['@type'] === type) as Record<
    string,
    unknown
  >;
}

describe('blog structured data', () => {
  it('links the blog to the website and emits dateModified and breadcrumbs', () => {
    const graph = blogStructuredData(site, [post])['@graph'];
    const blog = graph.find((item) => item['@type'] === 'Blog') as Record<string, unknown>;
    expect(blog.isPartOf).toEqual({ '@id': websiteId(site) });
    expect(blog.dateModified).toBe('2027-01-15');

    const breadcrumb = graph.find((item) => item['@type'] === 'BreadcrumbList') as {
      itemListElement: { name: string; item: string }[];
    };
    expect(breadcrumb.itemListElement.map((step) => step.item)).toEqual([
      'https://ssmusor.ro/',
      'https://ssmusor.ro/blog/',
    ]);
  });

  it('emits dateModified on topic collection pages', () => {
    const graph = topicStructuredData(site, 'servicii-externe', [post])['@graph'];
    const collection = graph.find((item) => item['@type'] === 'CollectionPage') as Record<
      string,
      unknown
    >;
    expect(collection.dateModified).toBe('2027-01-15');
  });
});

describe('post structured data', () => {
  it('credits the organization the home page describes as author and the founder as WebPage reviewer', () => {
    const home = homeStructuredData(site)['@graph'].find(
      (item) => item['@type'] === 'Organization'
    ) as { '@id': string };
    expect(node('BlogPosting').author).toEqual({ '@id': home['@id'] });
    expect(node('BlogPosting').reviewedBy).toBeUndefined();
    expect(node('BlogPosting').publisher).toEqual({ '@id': home['@id'] });
    expect(node('Organization')['@id']).toBe(home['@id']);
  });

  it('gives the true dates, the language, citations, reviewer on mainEntityOfPage, and the social preview', () => {
    expect(node('BlogPosting')).toMatchObject({
      datePublished: '2026-12-03',
      dateModified: '2027-01-15',
      inLanguage: 'ro-RO',
      articleSection: ['Servicii externe', 'SSM'],
      image: { url: 'https://ssmusor.ro/blog/abilitarea-serviciului-extern-ssm/og.png' },
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': 'https://ssmusor.ro/blog/abilitarea-serviciului-extern-ssm/',
        url: 'https://ssmusor.ro/blog/abilitarea-serviciului-extern-ssm/',
        reviewedBy: founderPerson(site),
      },
      citation: [
        {
          '@type': 'Legislation',
          name: 'H.G. nr. 1425/2006, art. 35, art. 36',
          url: 'https://legislatie.just.ro/Public/DetaliiDocument/76359',
          legislationJurisdiction: { '@type': 'Country', name: 'Romania' },
        },
        {
          '@type': 'CreativeWork',
          name: 'Inspecția Muncii',
          url: 'https://www.inspectiamuncii.ro/',
          datePublished: '2026-11-01',
        },
      ],
    });
  });

  it('places the post under its main topic in the breadcrumbs', () => {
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
