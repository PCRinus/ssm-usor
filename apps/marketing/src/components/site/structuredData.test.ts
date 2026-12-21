import { describe, expect, it } from 'vitest';

import { evacuationFaq, evacuationPlanPath } from '../evacuation-plan/copy';
import { extinguisherFaq, extinguisherPage, extinguisherPath } from '../extinguishers/copy';
import { calculatorFaq, riskCalculatorPath } from '../risk-calculator/copy';
import { safetySignsFaq, safetySignsPath } from '../safety-signs/copy';
import { links, page } from './copy';
import { featurePages } from './features';
import { legalEntity } from './legal';
import {
  evacuationPlanStructuredData,
  featureStructuredData,
  freeCalculatorStructuredData,
  homeStructuredData,
  pricingCalculatorStructuredData,
  pricingStructuredData,
  riskCalculatorStructuredData,
  safetySignsStructuredData,
  websiteId,
} from './structuredData';

const site = new URL('https://ssmusor.ro');

function homeNode(type: string) {
  const graph = homeStructuredData(site)['@graph'];
  return graph.find((node) => node['@type'] === type) as Record<string, unknown>;
}

function breadcrumbSteps(webPage: Record<string, unknown>) {
  const breadcrumb = webPage.breadcrumb as {
    '@type': string;
    itemListElement: { position: number; name: string; item: string }[];
  };
  expect(breadcrumb['@type']).toBe('BreadcrumbList');
  return breadcrumb.itemListElement;
}

describe('home structured data', () => {
  it('links the organization to the profiles the footer shows', () => {
    const org = homeNode('Organization');
    expect(org.sameAs).toEqual(links.social.map((profile) => profile.href));
    expect(org.sameAs).toContain('https://www.linkedin.com/company/ssm-usor/');
  });

  it('names the VAT number and a support contact', () => {
    const org = homeNode('Organization');
    expect(org.vatID).toBe(legalEntity.cui);
    expect(org.contactPoint).toEqual({
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: links.email,
      availableLanguage: 'ro',
    });
  });

  it('gives the address only as far as the city', () => {
    expect(homeNode('Organization').address).toEqual({
      '@type': 'PostalAddress',
      addressLocality: legalEntity.city,
      addressCountry: 'RO',
    });
  });

  it('declares alternate site names for Google site name fallback', () => {
    const webSite = homeNode('WebSite');
    expect(webSite['@id']).toBe(websiteId(site));
    expect(webSite.name).toBe(page.siteName);
    expect(webSite.alternateName).toEqual(['SSM Usor', 'ssmusor.ro']);
  });
});

describe('pricing structured data', () => {
  it('links the pricing page to the website and emits breadcrumbs', () => {
    const graph = pricingStructuredData(site)['@graph'];
    expect(graph.map((node) => node['@type'])).toEqual([
      'WebPage',
      'SoftwareApplication',
      'FAQPage',
    ]);

    const webPage = graph[0] as Record<string, unknown>;
    expect(webPage.url).toBe('https://ssmusor.ro/preturi/');
    expect(webPage.isPartOf).toEqual({ '@id': websiteId(site) });
    expect(breadcrumbSteps(webPage)).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Acasă', item: 'https://ssmusor.ro/' },
      { '@type': 'ListItem', position: 2, name: 'Prețuri', item: 'https://ssmusor.ro/preturi/' },
    ]);
  });

  it('places the pricing calculator under pricing in the breadcrumbs', () => {
    const graph = pricingCalculatorStructuredData(site)['@graph'];
    expect(graph.map((node) => node['@type'])).toEqual(['WebPage', 'SoftwareApplication']);

    const webPage = graph[0] as Record<string, unknown>;
    expect(webPage.url).toBe('https://ssmusor.ro/preturi/calculator/');
    expect(webPage.isPartOf).toEqual({ '@id': websiteId(site) });
    expect(breadcrumbSteps(webPage)).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Acasă', item: 'https://ssmusor.ro/' },
      { '@type': 'ListItem', position: 2, name: 'Prețuri', item: 'https://ssmusor.ro/preturi/' },
      {
        '@type': 'ListItem',
        position: 3,
        name: 'Calculator de preț',
        item: 'https://ssmusor.ro/preturi/calculator/',
      },
    ]);
  });
});

describe('feature structured data', () => {
  it.each(featurePages)('emits WebPage, SoftwareApplication and FAQPage for $slug', (feature) => {
    const graph = featureStructuredData(site, feature)['@graph'];
    const types = graph.map((node) => node['@type']);
    expect(types).toEqual(['WebPage', 'SoftwareApplication', 'FAQPage']);
    const webPage = graph[0] as Record<string, unknown>;
    expect(webPage.url).toBe(`https://ssmusor.ro${feature.href}`);
    expect(webPage.isPartOf).toEqual({ '@id': websiteId(site) });
    expect(breadcrumbSteps(webPage)).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Acasă', item: 'https://ssmusor.ro/' },
      {
        '@type': 'ListItem',
        position: 2,
        name: feature.name,
        item: `https://ssmusor.ro${feature.href}`,
      },
    ]);
  });
});

describe('evacuation plan structured data', () => {
  it('emits WebPage, free WebApplication and FAQPage', () => {
    const graph = evacuationPlanStructuredData(site)['@graph'];
    expect(graph.map((node) => node['@type'])).toEqual(['WebPage', 'WebApplication', 'FAQPage']);

    const webPage = graph[0] as Record<string, unknown>;
    expect(webPage.url).toBe(`https://ssmusor.ro${evacuationPlanPath}`);
    expect(webPage.isPartOf).toEqual({ '@id': websiteId(site) });
    expect(breadcrumbSteps(webPage)).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Acasă', item: 'https://ssmusor.ro/' },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Plan de evacuare',
        item: `https://ssmusor.ro${evacuationPlanPath}`,
      },
    ]);

    const webApp = graph[1] as Record<string, unknown>;
    expect(webApp.url).toBe(links.evacuationPlanEditor);
    expect(webApp.isAccessibleForFree).toBe(true);
    expect(webApp.offers).toEqual({ '@type': 'Offer', price: 0, priceCurrency: 'EUR' });

    const faqNode = graph[2] as { mainEntity: unknown[] };
    expect(faqNode.mainEntity).toHaveLength(evacuationFaq.items.length);
  });
});

describe('safety signs structured data', () => {
  it('emits WebPage, free SoftwareApplication and FAQPage', () => {
    const graph = safetySignsStructuredData(site)['@graph'];
    expect(graph.map((node) => node['@type'])).toEqual([
      'WebPage',
      'SoftwareApplication',
      'FAQPage',
    ]);

    const webPage = graph[0] as Record<string, unknown>;
    expect(webPage.url).toBe(`https://ssmusor.ro${safetySignsPath}`);
    expect(webPage.isPartOf).toEqual({ '@id': websiteId(site) });
    expect(breadcrumbSteps(webPage)).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Acasă', item: 'https://ssmusor.ro/' },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Indicatoare de securitate',
        item: `https://ssmusor.ro${safetySignsPath}`,
      },
    ]);

    const app = graph[1] as Record<string, unknown>;
    expect(app.url).toBe(`https://ssmusor.ro${safetySignsPath}`);
    expect(app.isAccessibleForFree).toBe(true);
    expect(app.offers).toEqual({ '@type': 'Offer', price: 0, priceCurrency: 'EUR' });

    const faqNode = graph[2] as { mainEntity: unknown[] };
    expect(faqNode.mainEntity).toHaveLength(safetySignsFaq.items.length);
  });
});

describe('risk calculator structured data', () => {
  it('emits WebPage, free SoftwareApplication and FAQPage', () => {
    const graph = riskCalculatorStructuredData(site)['@graph'];
    expect(graph.map((node) => node['@type'])).toEqual([
      'WebPage',
      'SoftwareApplication',
      'FAQPage',
    ]);

    const webPage = graph[0] as Record<string, unknown>;
    expect(webPage.url).toBe(`https://ssmusor.ro${riskCalculatorPath}`);
    expect(webPage.isPartOf).toEqual({ '@id': websiteId(site) });
    expect(breadcrumbSteps(webPage)).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Acasă', item: 'https://ssmusor.ro/' },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Calculator nivel de risc global',
        item: `https://ssmusor.ro${riskCalculatorPath}`,
      },
    ]);

    const softwareApp = graph[1] as Record<string, unknown>;
    expect(softwareApp.url).toBe(`https://ssmusor.ro${riskCalculatorPath}`);
    expect(softwareApp.isAccessibleForFree).toBe(true);
    expect(softwareApp.offers).toEqual({ '@type': 'Offer', price: 0, priceCurrency: 'EUR' });

    const faqNode = graph[2] as { mainEntity: unknown[] };
    expect(faqNode.mainEntity).toHaveLength(calculatorFaq.items.length);
  });
});

describe('extinguisher calculator structured data', () => {
  it('links to the website and emits breadcrumbs', () => {
    const graph = freeCalculatorStructuredData(
      site,
      extinguisherPath,
      extinguisherPage,
      extinguisherFaq
    )['@graph'];
    const webPage = graph[0] as Record<string, unknown>;
    expect(webPage.isPartOf).toEqual({ '@id': websiteId(site) });
    expect(breadcrumbSteps(webPage)).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Acasă', item: 'https://ssmusor.ro/' },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Calculator stingătoare PSI',
        item: `https://ssmusor.ro${extinguisherPath}`,
      },
    ]);
  });
});
