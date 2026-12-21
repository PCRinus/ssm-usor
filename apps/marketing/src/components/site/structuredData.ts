import pageDates from '../../lib/pageDates.json' with { type: 'json' };
import { evacuationFaq, evacuationPlanPage, evacuationPlanPath } from '../evacuation-plan/copy';
import {
  calculatorFaq,
  calculatorHero,
  riskCalculatorPage,
  riskCalculatorPath,
} from '../risk-calculator/copy';
import {
  safetySignsFaq,
  safetySignsHero,
  safetySignsPage,
  safetySignsPath,
} from '../safety-signs/copy';
import { type Faq, faq, founder, freeTools, links, page } from './copy';
import { featureMenuItems, type FeaturePageData } from './features';
import { legalEntity } from './legal';
import {
  calculator,
  monthlyAt,
  paidYearly,
  pricingLinks,
  pricingPage,
  steppedPlans,
} from './pricing';

export const siteLanguage = 'ro-RO';

const logoImage = { path: '/brand/logo.png', width: 2172, height: 724 } as const;
const ogScreenshot = { path: '/brand/og.png', width: 1200, height: 630 } as const;
const romania = { '@type': 'Country', name: 'Romania' } as const;

const evacuationFeatureList = [
  'Cadru românesc (OMAI 163/2007) și SR ISO 23601',
  'Export PDF A3 și A4, română sau bilingv',
  'Verificări automate înainte de tipărire',
];

function pageModified(path: string): string | undefined {
  return (pageDates as Record<string, { updated: string }>)[path]?.updated;
}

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
    inLanguage: siteLanguage,
    url: home,
    description: page.description,
    screenshot: {
      '@type': 'ImageObject',
      url: new URL(ogScreenshot.path, site).href,
      width: ogScreenshot.width,
      height: ogScreenshot.height,
    },
    featureList: featureMenuItems.map((item) => item.title),
    publisher: { '@id': organizationId(site) },
    offers: offers(site),
  };
}

function faqPage(id: string, url: string, items: Faq[]) {
  return {
    '@type': 'FAQPage',
    '@id': id,
    url,
    inLanguage: siteLanguage,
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

export function founderPerson(site: URL) {
  return {
    '@type': 'Person',
    '@id': `${new URL('/', site).href}#founder`,
    name: founder.name,
    jobTitle: founder.role,
    url: founder.linkedin,
    sameAs: [founder.linkedin],
  };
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
  const logoUrl = new URL(logoImage.path, site).href;
  return {
    '@type': 'Organization',
    '@id': organizationId(site),
    name: page.siteName,
    legalName: legalEntity.name,
    description: page.description,
    url: home,
    logo: {
      '@type': 'ImageObject',
      '@id': `${home}#logo`,
      url: logoUrl,
      contentUrl: logoUrl,
      width: logoImage.width,
      height: logoImage.height,
    },
    email: links.email,
    vatID: legalEntity.cui,
    ...(legalEntity.registry && {
      identifier: {
        '@type': 'PropertyValue',
        propertyID: 'Registrul Comerțului',
        value: legalEntity.registry,
      },
    }),
    areaServed: romania,
    knowsLanguage: siteLanguage,
    founder: founderPerson(site),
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
      availableLanguage: siteLanguage,
    },
    sameAs: links.social.map((profile) => profile.href),
  };
}

export function homeStructuredData(site: URL) {
  const home = new URL('/', site).href;
  const dateModified = pageModified('/');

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
        inLanguage: siteLanguage,
        publisher: { '@id': organizationId(site) },
      },
      {
        '@type': 'WebPage',
        '@id': home,
        url: home,
        name: page.title,
        description: page.description,
        inLanguage: siteLanguage,
        ...(dateModified && { dateModified }),
        isPartOf: { '@id': websiteId(site) },
        about: { '@id': `${home}#software` },
      },
      software(site),
      faqPage(`${home}#intrebari`, home, faq.items),
    ],
  };
}

export function pricingStructuredData(site: URL) {
  const url = new URL(pricingLinks.page, site).href;
  const dateModified = pageModified(pricingLinks.page);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(site),
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: pricingPage.title,
        description: pricingPage.description,
        inLanguage: siteLanguage,
        ...(dateModified && { dateModified }),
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
  const dateModified = pageModified(pricingLinks.calculator);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(site),
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: calculator.title,
        description: calculator.description,
        inLanguage: siteLanguage,
        ...(dateModified && { dateModified }),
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
  const dateModified = pageModified(feature.href);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(site),
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: feature.seoTitle,
        description: feature.seoDescription,
        inLanguage: siteLanguage,
        ...(dateModified && { dateModified }),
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
  const dateModified = pageModified(evacuationPlanPath);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(site),
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: evacuationPlanPage.seoTitle,
        description: evacuationPlanPage.seoDescription,
        inLanguage: siteLanguage,
        ...(dateModified && { dateModified }),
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
        inLanguage: siteLanguage,
        isAccessibleForFree: true,
        description: evacuationPlanPage.seoDescription,
        featureList: evacuationFeatureList,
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
  const dateModified = pageModified(safetySignsPath);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(site),
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: safetySignsPage.seoTitle,
        description: safetySignsPage.seoDescription,
        inLanguage: siteLanguage,
        ...(dateModified && { dateModified }),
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
        inLanguage: siteLanguage,
        isAccessibleForFree: true,
        description: safetySignsPage.seoDescription,
        featureList: safetySignsHero.facts,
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
    { ...riskCalculatorPage, features: calculatorHero.facts },
    calculatorFaq.items
  );
}

export function freeCalculatorStructuredData(
  site: URL,
  path: string,
  tool: Pick<typeof riskCalculatorPage, 'seoTitle' | 'seoDescription' | 'appName'> & {
    features?: string[];
  },
  items: Faq[]
) {
  const url = new URL(path, site).href;
  const appId = `${url}#app`;
  const dateModified = pageModified(path);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(site),
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: tool.seoTitle,
        description: tool.seoDescription,
        inLanguage: siteLanguage,
        ...(dateModified && { dateModified }),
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
        browserRequirements: 'Requires JavaScript',
        inLanguage: siteLanguage,
        isAccessibleForFree: true,
        description: tool.seoDescription,
        ...(tool.features?.length && { featureList: tool.features }),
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

export function legalStructuredData(
  site: URL,
  doc: { path: string; title: string; description: string; updated: string }
) {
  const url = new URL(doc.path, site).href;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(site),
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: `${doc.title} — ${page.siteName}`,
        description: doc.description,
        inLanguage: siteLanguage,
        dateModified: doc.updated,
        isPartOf: { '@id': websiteId(site) },
        breadcrumb: breadcrumbList(site, [{ name: doc.title, path: doc.path }]),
      },
    ],
  };
}

// Inside a script element "</script>" or "<!--" in the copy would end or corrupt the block.
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
