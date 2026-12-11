import { describe, expect, it } from 'vitest';

import { evacuationFaq, evacuationPlanPath } from '../evacuation-plan/copy';
import { calculatorFaq, riskCalculatorPath } from '../risk-calculator/copy';
import { safetySignsFaq, safetySignsPath } from '../safety-signs/copy';
import { links } from './copy';
import { featurePages } from './features';
import { legalEntity } from './legal';
import {
  evacuationPlanStructuredData,
  featureStructuredData,
  homeStructuredData,
  riskCalculatorStructuredData,
  safetySignsStructuredData,
} from './structuredData';

function organization() {
  const graph = homeStructuredData(new URL('https://ssmusor.ro'))['@graph'];
  return graph.find((node) => node['@type'] === 'Organization') as Record<string, unknown>;
}

describe('home structured data', () => {
  it('links the organization to the profiles the footer shows', () => {
    expect(organization().sameAs).toEqual(links.social.map((profile) => profile.href));
    expect(organization().sameAs).toContain('https://www.linkedin.com/company/ssm-u%C8%99or/');
  });

  it('names the VAT number and a support contact', () => {
    expect(organization().vatID).toBe(legalEntity.cui);
    expect(organization().contactPoint).toEqual({
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: links.email,
      availableLanguage: 'ro',
    });
  });

  it('gives the address only as far as the city', () => {
    expect(organization().address).toEqual({
      '@type': 'PostalAddress',
      addressLocality: legalEntity.city,
      addressCountry: 'RO',
    });
  });
});

describe('feature structured data', () => {
  it.each(featurePages)('emits WebPage, SoftwareApplication and FAQPage for $slug', (feature) => {
    const graph = featureStructuredData(new URL('https://ssmusor.ro'), feature)['@graph'];
    const types = graph.map((node) => node['@type']);
    expect(types).toEqual(['WebPage', 'SoftwareApplication', 'FAQPage']);
    const webPage = graph[0] as Record<string, unknown>;
    expect(webPage.url).toBe(`https://ssmusor.ro${feature.href}`);
  });
});

describe('evacuation plan structured data', () => {
  it('emits WebPage, free WebApplication and FAQPage', () => {
    const graph = evacuationPlanStructuredData(new URL('https://ssmusor.ro'))['@graph'];
    expect(graph.map((node) => node['@type'])).toEqual(['WebPage', 'WebApplication', 'FAQPage']);

    const webPage = graph[0] as Record<string, unknown>;
    expect(webPage.url).toBe(`https://ssmusor.ro${evacuationPlanPath}`);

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
    const graph = safetySignsStructuredData(new URL('https://ssmusor.ro'))['@graph'];
    expect(graph.map((node) => node['@type'])).toEqual([
      'WebPage',
      'SoftwareApplication',
      'FAQPage',
    ]);

    const webPage = graph[0] as Record<string, unknown>;
    expect(webPage.url).toBe(`https://ssmusor.ro${safetySignsPath}`);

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
    const graph = riskCalculatorStructuredData(new URL('https://ssmusor.ro'))['@graph'];
    expect(graph.map((node) => node['@type'])).toEqual([
      'WebPage',
      'SoftwareApplication',
      'FAQPage',
    ]);

    const webPage = graph[0] as Record<string, unknown>;
    expect(webPage.url).toBe(`https://ssmusor.ro${riskCalculatorPath}`);

    const softwareApp = graph[1] as Record<string, unknown>;
    expect(softwareApp.url).toBe(`https://ssmusor.ro${riskCalculatorPath}`);
    expect(softwareApp.isAccessibleForFree).toBe(true);
    expect(softwareApp.offers).toEqual({ '@type': 'Offer', price: 0, priceCurrency: 'EUR' });

    const faqNode = graph[2] as { mainEntity: unknown[] };
    expect(faqNode.mainEntity).toHaveLength(calculatorFaq.items.length);
  });
});
