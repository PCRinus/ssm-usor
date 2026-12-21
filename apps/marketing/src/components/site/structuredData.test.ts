import { describe, expect, it } from 'vitest';

import pageDates from '../../lib/pageDates.json' with { type: 'json' };
import { evacuationFaq, evacuationPlanPath } from '../evacuation-plan/copy';
import { extinguisherFaq, extinguisherPage, extinguisherPath } from '../extinguishers/copy';
import { calculatorFaq, calculatorHero, riskCalculatorPath } from '../risk-calculator/copy';
import { safetySignsFaq, safetySignsHero, safetySignsPath } from '../safety-signs/copy';
import { founder, links, page } from './copy';
import { featureMenuItems, featurePages } from './features';
import { legalEntity, legalUpdated } from './legal';
import {
  evacuationPlanStructuredData,
  featureStructuredData,
  founderPerson,
  freeCalculatorStructuredData,
  homeStructuredData,
  legalStructuredData,
  organizationId,
  pricingCalculatorStructuredData,
  pricingStructuredData,
  riskCalculatorStructuredData,
  safetySignsStructuredData,
  siteLanguage,
  websiteId,
} from './structuredData';

const site = new URL('https://ssmusor.ro');
const dates = pageDates as Record<string, { updated: string }>;

function graphNode(graph: Record<string, unknown>[], type: string) {
  const found = graph.find((node) => node['@type'] === type);
  expect(found, `missing ${type} node`).toBeDefined();
  return found!;
}

function homeNode(type: string) {
  return graphNode(homeStructuredData(site)['@graph'] as Record<string, unknown>[], type);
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

  it('names the VAT number, registry identifier, founder, logo object, and support contact', () => {
    const org = homeNode('Organization');
    expect(org.vatID).toBe(legalEntity.cui);
    expect(org.description).toBe(page.description);
    expect(org.identifier).toEqual({
      '@type': 'PropertyValue',
      propertyID: 'Registrul Comerțului',
      value: legalEntity.registry,
    });
    expect(org.logo).toEqual({
      '@type': 'ImageObject',
      '@id': 'https://ssmusor.ro/#logo',
      url: 'https://ssmusor.ro/brand/logo.png',
      contentUrl: 'https://ssmusor.ro/brand/logo.png',
      width: 2172,
      height: 724,
    });
    expect(org.areaServed).toEqual({ '@type': 'Country', name: 'Romania' });
    expect(org.knowsLanguage).toBe(siteLanguage);
    expect(org.founder).toEqual(founderPerson(site));
    expect(org.founder).toMatchObject({
      '@type': 'Person',
      name: founder.name,
      jobTitle: founder.role,
      url: founder.linkedin,
      sameAs: [founder.linkedin],
    });
    expect(org.contactPoint).toEqual({
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: links.email,
      availableLanguage: siteLanguage,
    });
  });

  it('gives the address only as far as the city', () => {
    expect(homeNode('Organization').address).toEqual({
      '@type': 'PostalAddress',
      addressLocality: legalEntity.city,
      addressCountry: 'RO',
    });
  });

  it('declares alternate site names, WebPage dateModified, and SoftwareApplication screenshot/features', () => {
    const webSite = homeNode('WebSite');
    expect(webSite['@id']).toBe(websiteId(site));
    expect(webSite.name).toBe(page.siteName);
    expect(webSite.alternateName).toEqual(['SSM Usor', 'ssmusor.ro']);
    expect(webSite.inLanguage).toBe(siteLanguage);

    const webPage = homeNode('WebPage');
    expect(webPage.url).toBe('https://ssmusor.ro/');
    expect(webPage.inLanguage).toBe(siteLanguage);
    expect(webPage.dateModified).toBe(dates['/'].updated);
    expect(webPage.isPartOf).toEqual({ '@id': websiteId(site) });

    const app = homeNode('SoftwareApplication');
    expect(app.inLanguage).toBe(siteLanguage);
    expect(app.screenshot).toEqual({
      '@type': 'ImageObject',
      url: 'https://ssmusor.ro/brand/og.png',
      width: 1200,
      height: 630,
    });
    expect(app.featureList).toEqual(featureMenuItems.map((item) => item.title));
  });
});

describe('pricing structured data', () => {
  it('includes Organization, links the pricing page to the website, and emits dateModified and breadcrumbs', () => {
    const graph = pricingStructuredData(site)['@graph'] as Record<string, unknown>[];
    expect(graph.map((node) => node['@type'])).toEqual([
      'Organization',
      'WebPage',
      'SoftwareApplication',
      'FAQPage',
    ]);
    expect(graphNode(graph, 'Organization')['@id']).toBe(organizationId(site));

    const webPage = graphNode(graph, 'WebPage');
    expect(webPage.url).toBe('https://ssmusor.ro/preturi/');
    expect(webPage.inLanguage).toBe(siteLanguage);
    expect(webPage.dateModified).toBe(dates['/preturi/'].updated);
    expect(webPage.isPartOf).toEqual({ '@id': websiteId(site) });
    expect(breadcrumbSteps(webPage)).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Acasă', item: 'https://ssmusor.ro/' },
      { '@type': 'ListItem', position: 2, name: 'Prețuri', item: 'https://ssmusor.ro/preturi/' },
    ]);
  });

  it('places the pricing calculator under pricing in the breadcrumbs', () => {
    const graph = pricingCalculatorStructuredData(site)['@graph'] as Record<string, unknown>[];
    expect(graph.map((node) => node['@type'])).toEqual([
      'Organization',
      'WebPage',
      'SoftwareApplication',
    ]);

    const webPage = graphNode(graph, 'WebPage');
    expect(webPage.url).toBe('https://ssmusor.ro/preturi/calculator/');
    expect(webPage.inLanguage).toBe(siteLanguage);
    expect(webPage.dateModified).toBe(dates['/preturi/calculator/'].updated);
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
  it.each(featurePages)(
    'emits Organization, WebPage, SoftwareApplication and FAQPage for $slug',
    (feature) => {
      const graph = featureStructuredData(site, feature)['@graph'] as Record<string, unknown>[];
      expect(graph.map((node) => node['@type'])).toEqual([
        'Organization',
        'WebPage',
        'SoftwareApplication',
        'FAQPage',
      ]);
      const webPage = graphNode(graph, 'WebPage');
      expect(webPage.url).toBe(`https://ssmusor.ro${feature.href}`);
      expect(webPage.inLanguage).toBe(siteLanguage);
      expect(webPage.dateModified).toBe(dates[feature.href].updated);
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
    }
  );
});

describe('evacuation plan structured data', () => {
  it('emits Organization, WebPage, free WebApplication and FAQPage', () => {
    const graph = evacuationPlanStructuredData(site)['@graph'] as Record<string, unknown>[];
    expect(graph.map((node) => node['@type'])).toEqual([
      'Organization',
      'WebPage',
      'WebApplication',
      'FAQPage',
    ]);

    const webPage = graphNode(graph, 'WebPage');
    expect(webPage.url).toBe(`https://ssmusor.ro${evacuationPlanPath}`);
    expect(webPage.inLanguage).toBe(siteLanguage);
    expect(webPage.dateModified).toBe(dates[evacuationPlanPath].updated);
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

    const webApp = graphNode(graph, 'WebApplication');
    expect(webApp.url).toBe(links.evacuationPlanEditor);
    expect(webApp.inLanguage).toBe(siteLanguage);
    expect(webApp.isAccessibleForFree).toBe(true);
    expect(webApp.featureList).toHaveLength(3);
    expect(webApp.offers).toEqual({ '@type': 'Offer', price: 0, priceCurrency: 'EUR' });

    const faqNode = graphNode(graph, 'FAQPage') as { mainEntity: unknown[] };
    expect(faqNode.mainEntity).toHaveLength(evacuationFaq.items.length);
  });
});

describe('safety signs structured data', () => {
  it('emits Organization, WebPage, free SoftwareApplication and FAQPage', () => {
    const graph = safetySignsStructuredData(site)['@graph'] as Record<string, unknown>[];
    expect(graph.map((node) => node['@type'])).toEqual([
      'Organization',
      'WebPage',
      'SoftwareApplication',
      'FAQPage',
    ]);

    const webPage = graphNode(graph, 'WebPage');
    expect(webPage.url).toBe(`https://ssmusor.ro${safetySignsPath}`);
    expect(webPage.inLanguage).toBe(siteLanguage);
    expect(webPage.dateModified).toBe(dates[safetySignsPath].updated);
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

    const app = graphNode(graph, 'SoftwareApplication');
    expect(app.url).toBe(`https://ssmusor.ro${safetySignsPath}`);
    expect(app.inLanguage).toBe(siteLanguage);
    expect(app.isAccessibleForFree).toBe(true);
    expect(app.featureList).toEqual(safetySignsHero.facts);
    expect(app.offers).toEqual({ '@type': 'Offer', price: 0, priceCurrency: 'EUR' });

    const faqNode = graphNode(graph, 'FAQPage') as { mainEntity: unknown[] };
    expect(faqNode.mainEntity).toHaveLength(safetySignsFaq.items.length);
  });
});

describe('risk calculator structured data', () => {
  it('emits Organization, WebPage, free SoftwareApplication and FAQPage', () => {
    const graph = riskCalculatorStructuredData(site)['@graph'] as Record<string, unknown>[];
    expect(graph.map((node) => node['@type'])).toEqual([
      'Organization',
      'WebPage',
      'SoftwareApplication',
      'FAQPage',
    ]);

    const webPage = graphNode(graph, 'WebPage');
    expect(webPage.url).toBe(`https://ssmusor.ro${riskCalculatorPath}`);
    expect(webPage.inLanguage).toBe(siteLanguage);
    expect(webPage.dateModified).toBe(dates[riskCalculatorPath].updated);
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

    const softwareApp = graphNode(graph, 'SoftwareApplication');
    expect(softwareApp.url).toBe(`https://ssmusor.ro${riskCalculatorPath}`);
    expect(softwareApp.inLanguage).toBe(siteLanguage);
    expect(softwareApp.browserRequirements).toBe('Requires JavaScript');
    expect(softwareApp.isAccessibleForFree).toBe(true);
    expect(softwareApp.featureList).toEqual(calculatorHero.facts);
    expect(softwareApp.offers).toEqual({ '@type': 'Offer', price: 0, priceCurrency: 'EUR' });

    const faqNode = graphNode(graph, 'FAQPage') as { mainEntity: unknown[] };
    expect(faqNode.mainEntity).toHaveLength(calculatorFaq.items.length);
  });
});

describe('extinguisher calculator structured data', () => {
  it('links to the website and emits Organization, dateModified, features, and breadcrumbs', () => {
    const graph = freeCalculatorStructuredData(
      site,
      extinguisherPath,
      extinguisherPage,
      extinguisherFaq
    )['@graph'] as Record<string, unknown>[];
    expect(graph.map((node) => node['@type'])).toEqual([
      'Organization',
      'WebPage',
      'SoftwareApplication',
      'FAQPage',
    ]);

    const webPage = graphNode(graph, 'WebPage');
    expect(webPage.isPartOf).toEqual({ '@id': websiteId(site) });
    expect(webPage.dateModified).toBe(dates[extinguisherPath].updated);
    expect(breadcrumbSteps(webPage)).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Acasă', item: 'https://ssmusor.ro/' },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Calculator stingătoare PSI',
        item: `https://ssmusor.ro${extinguisherPath}`,
      },
    ]);

    const app = graphNode(graph, 'SoftwareApplication');
    expect(app.browserRequirements).toBe('Requires JavaScript');
    expect(app.featureList).toEqual(extinguisherPage.features);
  });
});

describe('legal structured data', () => {
  it('emits Organization and WebPage with dateModified and breadcrumbs', () => {
    const graph = legalStructuredData(site, {
      path: '/termeni/',
      title: 'Termeni și condiții',
      description: 'Condițiile de utilizare.',
      updated: legalUpdated['/termeni/'],
    })['@graph'] as Record<string, unknown>[];
    expect(graph.map((node) => node['@type'])).toEqual(['Organization', 'WebPage']);

    const webPage = graphNode(graph, 'WebPage');
    expect(webPage.url).toBe('https://ssmusor.ro/termeni/');
    expect(webPage.name).toBe('Termeni și condiții — SSM Ușor');
    expect(webPage.inLanguage).toBe(siteLanguage);
    expect(webPage.dateModified).toBe(legalUpdated['/termeni/']);
    expect(webPage.isPartOf).toEqual({ '@id': websiteId(site) });
    expect(breadcrumbSteps(webPage)).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Acasă', item: 'https://ssmusor.ro/' },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Termeni și condiții',
        item: 'https://ssmusor.ro/termeni/',
      },
    ]);
  });
});
