import { evacuationFaq, evacuationPlanPage, evacuationPlanPath } from '../evacuation-plan/copy';
import { calculatorFaq, riskCalculatorPage, riskCalculatorPath } from '../risk-calculator/copy';
import { safetySignsFaq, safetySignsPage, safetySignsPath } from '../safety-signs/copy';
import { type Faq, faq, freeTools, links, page } from './copy';
import type { FeaturePageData } from './features';
import { legalEntity } from './legal';
import {
  calculator,
  monthlyAt,
  paidYearly,
  pricingLinks,
  pricingPage,
  steppedPlans,
} from './pricing';

function offers(site: URL) {
  const url = new URL(pricingLinks.page, site).href;
  const price = (value: number, duration: string, workers: number) => ({
    '@type': 'UnitPriceSpecification',
    price: value,
    priceCurrency: 'EUR',
    billingDuration: duration,
    valueAddedTaxIncluded: false,
    eligibleQuantity: { '@type': 'QuantitativeValue', maxValue: workers, unitText: 'lucrători' },
  });
  return steppedPlans.map((plan) => ({
    '@type': 'Offer',
    name: plan.name,
    description: plan.who,
    url,
    price: plan.firstPrice,
    priceCurrency: 'EUR',
    priceSpecification: plan.steps.flatMap((step) => [
      price(monthlyAt(plan, step), 'P1M', step),
      price(paidYearly(monthlyAt(plan, step)), 'P1Y', step),
    ]),
  }));
}

function software(site: URL) {
  const home = new URL('/', site).href;
  return {
    '@type': 'SoftwareApplication',
    '@id': `${home}#software`,
    name: page.siteName,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    inLanguage: 'ro',
    url: home,
    description: page.description,
    publisher: { '@id': organizationId(site) },
    offers: offers(site),
  };
}

function faqPage(id: string, url: string, items: Faq[]) {
  return {
    '@type': 'FAQPage',
    '@id': id,
    url,
    inLanguage: 'ro',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  };
}

function toolName(path: string, fallback: string): string {
  if (freeTools.flagship.href === path) return freeTools.flagship.title;
  return freeTools.companions.find((item) => item.href === path)?.title ?? fallback;
}

export function organizationId(site: URL): string {
  return `${new URL('/', site).href}#organization`;
}

export function websiteId(site: URL): string {
  return `${new URL('/', site).href}#website`;
}

export function breadcrumbList(site: URL, trail: { name: string; path: string }[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [{ name: 'Acasă', path: '/' }, ...trail].map((step, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: step.name,
      item: new URL(step.path, site).href,
    })),
  };
}

export function organization(site: URL) {
  const home = new URL('/', site).href;
  return {
    '@type': 'Organization',
    '@id': organizationId(site),
    name: page.siteName,
    legalName: legalEntity.name,
    url: home,
    logo: new URL('/brand/logo.png', site).href,
    email: links.email,
    vatID: legalEntity.cui,
    ...(legalEntity.city && {
      address: {
        '@type': 'PostalAddress',
        addressLocality: legalEntity.city,
        addressCountry: 'RO',
      },
    }),
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: links.email,
      availableLanguage: 'ro',
    },
    sameAs: links.social.map((profile) => profile.href),
  };
}

export function homeStructuredData(site: URL) {
  const home = new URL('/', site).href;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(site),
      {
        '@type': 'WebSite',
        '@id': websiteId(site),
        name: page.siteName,
        alternateName: page.alternateNames,
        url: home,
        inLanguage: 'ro',
        publisher: { '@id': organizationId(site) },
      },
      software(site),
      faqPage(`${home}#intrebari`, home, faq.items),
    ],
  };
}

export function pricingStructuredData(site: URL) {
  const url = new URL(pricingLinks.page, site).href;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: pricingPage.title,
        description: pricingPage.description,
        inLanguage: 'ro',
        isPartOf: { '@id': websiteId(site) },
        about: { '@id': `${new URL('/', site).href}#software` },
        breadcrumb: breadcrumbList(site, [{ name: pricingPage.eyebrow, path: pricingLinks.page }]),
      },
      software(site),
      faqPage(`${url}#intrebari`, url, pricingPage.faq),
    ],
  };
}

export function pricingCalculatorStructuredData(site: URL) {
  const url = new URL(pricingLinks.calculator, site).href;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: calculator.title,
        description: calculator.description,
        inLanguage: 'ro',
        isPartOf: { '@id': websiteId(site) },
        about: { '@id': `${new URL('/', site).href}#software` },
        breadcrumb: breadcrumbList(site, [
          { name: pricingPage.eyebrow, path: pricingLinks.page },
          { name: 'Calculator de preț', path: pricingLinks.calculator },
        ]),
      },
      software(site),
    ],
  };
}

export function featureStructuredData(site: URL, feature: FeaturePageData) {
  const url = new URL(feature.href, site).href;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: feature.seoTitle,
        description: feature.seoDescription,
        inLanguage: 'ro',
        isPartOf: { '@id': websiteId(site) },
        about: { '@id': `${new URL('/', site).href}#software` },
        breadcrumb: breadcrumbList(site, [{ name: feature.name, path: feature.href }]),
      },
      software(site),
      faqPage(`${url}#intrebari`, url, feature.faq),
    ],
  };
}

export function evacuationPlanStructuredData(site: URL) {
  const url = new URL(evacuationPlanPath, site).href;
  const appId = `${url}#app`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: evacuationPlanPage.seoTitle,
        description: evacuationPlanPage.seoDescription,
        inLanguage: 'ro',
        isPartOf: { '@id': websiteId(site) },
        about: { '@id': appId },
        breadcrumb: breadcrumbList(site, [
          { name: freeTools.flagship.title, path: evacuationPlanPath },
        ]),
      },
      {
        '@type': 'WebApplication',
        '@id': appId,
        name: evacuationPlanPage.appName,
        url: links.evacuationPlanEditor,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Web',
        browserRequirements: 'Requires JavaScript',
        inLanguage: 'ro',
        isAccessibleForFree: true,
        description: evacuationPlanPage.seoDescription,
        publisher: { '@id': organizationId(site) },
        offers: {
          '@type': 'Offer',
          price: 0,
          priceCurrency: 'EUR',
        },
      },
      faqPage(`${url}#intrebari`, url, evacuationFaq.items),
    ],
  };
}

export function safetySignsStructuredData(site: URL) {
  const url = new URL(safetySignsPath, site).href;
  const appId = `${url}#software`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: safetySignsPage.seoTitle,
        description: safetySignsPage.seoDescription,
        inLanguage: 'ro',
        isPartOf: { '@id': websiteId(site) },
        about: { '@id': appId },
        breadcrumb: breadcrumbList(site, [
          { name: toolName(safetySignsPath, safetySignsPage.appName), path: safetySignsPath },
        ]),
      },
      {
        '@type': 'SoftwareApplication',
        '@id': appId,
        name: safetySignsPage.appName,
        url,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Web',
        browserRequirements: 'Requires JavaScript',
        inLanguage: 'ro',
        isAccessibleForFree: true,
        description: safetySignsPage.seoDescription,
        publisher: { '@id': organizationId(site) },
        offers: {
          '@type': 'Offer',
          price: 0,
          priceCurrency: 'EUR',
        },
      },
      faqPage(`${url}#intrebari`, url, safetySignsFaq.items),
    ],
  };
}

export function riskCalculatorStructuredData(site: URL) {
  return freeCalculatorStructuredData(
    site,
    riskCalculatorPath,
    riskCalculatorPage,
    calculatorFaq.items
  );
}

export function freeCalculatorStructuredData(
  site: URL,
  path: string,
  tool: Pick<typeof riskCalculatorPage, 'seoTitle' | 'seoDescription' | 'appName'>,
  items: Faq[]
) {
  const url = new URL(path, site).href;
  const appId = `${url}#app`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: tool.seoTitle,
        description: tool.seoDescription,
        inLanguage: 'ro',
        isPartOf: { '@id': websiteId(site) },
        about: { '@id': appId },
        breadcrumb: breadcrumbList(site, [{ name: toolName(path, tool.appName), path }]),
      },
      {
        '@type': 'SoftwareApplication',
        '@id': appId,
        name: tool.appName,
        url,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        inLanguage: 'ro',
        isAccessibleForFree: true,
        description: tool.seoDescription,
        publisher: { '@id': organizationId(site) },
        offers: {
          '@type': 'Offer',
          price: 0,
          priceCurrency: 'EUR',
        },
      },
      faqPage(`${url}#intrebari`, url, items),
    ],
  };
}

// Inside a script element "</script>" or "<!--" in the copy would end or corrupt the block.
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
