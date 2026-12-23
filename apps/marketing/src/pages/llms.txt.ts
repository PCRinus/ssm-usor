import type { APIRoute } from 'astro';

import { evacuationPlanPage, evacuationPlanPath } from '../components/evacuation-plan/copy';
import { extinguisherPage, extinguisherPath } from '../components/extinguishers/copy';
import { riskCalculatorPage, riskCalculatorPath } from '../components/risk-calculator/copy';
import { safetySignsPage, safetySignsPath } from '../components/safety-signs/copy';
import { faq, footer, hero, links, nav, navHref, page, steps } from '../components/site/copy';
import { featurePages } from '../components/site/features';
import {
  aiCredits,
  calculator,
  count,
  enterprise,
  eur,
  monthlyAt,
  paidYearly,
  perMonth,
  pricingLinks,
  pricingPage,
  smsCodes,
  steppedPlans,
  welcomeCredits,
} from '../components/site/pricing';
import { blogCopy } from '../lib/blog/copy';
import { getPosts, type Post } from '../lib/blog/posts';
import { blogPath, postPath, topicNames } from '../lib/blog/routes';

function llmsTxt(site: URL, posts: Post[]): string {
  const url = (path: string) => new URL(path, site).href;

  const stepLines = steps.items.map((step, index) => `${index + 1}. ${step.title} ${step.text}`);
  const featureLines = featurePages.map(
    (feature) => `- [${feature.name}](${url(feature.href)}): ${feature.seoDescription}`
  );
  const pageLinks = [
    `- [${page.siteName}](${url('/')}): ${hero.title}`,
    ...featureLines,
    ...nav.map((item) => `- [${item.label}](${url(navHref(item.href))})`),
    `- [${calculator.heading}](${url(pricingLinks.calculator)})`,
    `- [${evacuationPlanPage.llmsLabel}](${url(evacuationPlanPath)}): ${evacuationPlanPage.seoDescription}`,
    `- [${riskCalculatorPage.llmsLabel}](${url(riskCalculatorPath)}): ${riskCalculatorPage.seoDescription}`,
    `- [${safetySignsPage.llmsLabel}](${url(safetySignsPath)}): ${safetySignsPage.seoDescription}`,
    `- [${extinguisherPage.appName}](${url(extinguisherPath)}): ${extinguisherPage.seoDescription}`,
    ...(posts.length ? [`- [${blogCopy.name}](${url(blogPath)})`] : []),
    ...footer.legal.map((item) => `- [${item.label}](${url(item.href)})`),
  ];
  const planBlock = (heading: string, lines: { text: string }[]) =>
    [heading, ...lines.map((line) => `  - ${line.text}`)].join('\n');
  const stepLine = (plan: (typeof steppedPlans)[number], step: number) => {
    const monthly = monthlyAt(plan, step);
    return {
      text: `Până la ${count(step, 'lucrători')}: ${eur(monthly)} + TVA pe lună, sau ${eur(perMonth(monthly, 'annual'))} pe lună plătit anual (${eur(paidYearly(monthly))} + TVA pe an); ${count(smsCodes(step), 'coduri SMS')} și ${count(aiCredits(step), 'credite AI')} pe lună, ${count(welcomeCredits(step), 'credite AI')} de bun venit.`,
    };
  };
  const plans = [
    ...steppedPlans.map((plan) =>
      planBlock(`- ${plan.name}: ${plan.who}`, [
        ...plan.steps.map((step) => stepLine(plan, step)),
        ...plan.lines,
      ])
    ),
    planBlock(
      `- ${enterprise.name}: ${calculator.enterpriseAsk.toLowerCase()}. ${enterprise.who}`,
      enterprise.lines
    ),
  ];
  const blog = posts.length
    ? [
        `## ${blogCopy.name}\n\n${blogCopy.description}\n\n${posts
          .map(
            (post) =>
              `- [${post.data.title}](${url(postPath(post.id))}) (${topicNames(post.data.topics)}): ${post.data.description}`
          )
          .join('\n')}`,
      ]
    : [];
  const questions = faq.items.map((item) => `### ${item.q}\n\n${item.a}`);
  const pricingQuestions = pricingPage.faq.map((item) => `### ${item.q}\n\n${item.a}`);

  return (
    [
      `# ${page.siteName}`,
      `> ${page.description}`,
      hero.lede,
      `${steps.title}\n\n${stepLines.join('\n')}`,
      `## Prețuri\n\n${pricingPage.intro} ${pricingPage.footnote}\n\n${plans.join('\n')}\n\n${pricingQuestions.join('\n\n')}`,
      `Contact: ${links.email}`,
      `## Pagini\n\n${pageLinks.join('\n')}`,
      ...blog,
      `## ${faq.title}\n\n${questions.join('\n\n')}`,
    ].join('\n\n') + '\n'
  );
}

export const GET: APIRoute = async ({ site, url }) =>
  new Response(llmsTxt(site ?? url, await getPosts()), {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
