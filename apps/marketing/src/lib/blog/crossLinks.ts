import { evacuationPlanPath } from '../../components/evacuation-plan/copy';
import { extinguisherPath } from '../../components/extinguishers/copy';
import { riskCalculatorPath } from '../../components/risk-calculator/copy';
import { safetySignsPath } from '../../components/safety-signs/copy';
import { freeTools } from '../../components/site/copy';
import { type FeatureMenuItem, featureMenuItems } from '../../components/site/features';

export type LinkedPage =
  | typeof evacuationPlanPath
  | typeof extinguisherPath
  | typeof riskCalculatorPath
  | typeof safetySignsPath
  | FeatureMenuItem['href'];

/** A slug may name a post of the backlog that is not published yet. */
export const postsByPage: Record<LinkedPage, string[]> = {
  [riskCalculatorPath]: [
    'planul-de-prevenire-si-protectie',
    'evaluarea-riscurilor-ssm',
    'documente-ssm-psi-2027',
  ],
  [evacuationPlanPath]: [
    'documente-psi-obligatorii',
    'instruirea-salariatilor-situatii-de-urgenta',
    'documente-ssm-psi-2027',
  ],
  [extinguisherPath]: ['documente-psi-obligatorii', 'documente-ssm-psi-2027'],
  [safetySignsPath]: ['documente-psi-obligatorii', 'planul-de-prevenire-si-protectie'],
  '/functionalitati/raport-semestrial-itm/': [
    'raportul-semestrial-serviciu-extern-ssm',
    'abilitarea-serviciului-extern-ssm',
  ],
  '/functionalitati/accidente-de-munca/': [
    'declararea-accidentului-de-munca',
    'comitetul-de-securitate-si-sanatate-in-munca',
  ],
  '/functionalitati/documente-ssm-su/': [
    'documente-psi-obligatorii',
    'documente-ssm-psi-2027',
    'planul-de-prevenire-si-protectie',
  ],
  '/functionalitati/evaluare-riscuri/': [
    'planul-de-prevenire-si-protectie',
    'evaluarea-riscurilor-ssm',
  ],
  '/functionalitati/portal-instruiri/': [
    'instruirea-periodica-ssm',
    'instruirea-salariatilor-situatii-de-urgenta',
  ],
  '/functionalitati/legislatie/': ['spv-inspectia-muncii', 'temperaturi-extreme-la-locul-de-munca'],
  '/functionalitati/import-ai/': [
    'documente-ssm-psi-2027',
    'lucrator-desemnat-serviciu-intern-sau-extern-ssm',
  ],
  '/functionalitati/radar/': [
    'abilitarea-serviciului-extern-ssm',
    'lucrator-desemnat-serviciu-intern-sau-extern-ssm',
  ],
};

export function postsForPage<Post extends { id: string }>(
  page: LinkedPage,
  posts: readonly Post[]
): Post[] {
  return postsByPage[page].flatMap((slug) => posts.find((post) => post.id === slug) ?? []);
}

export function pagesForPost(slug: string) {
  const onSubject = ({ href }: { href: string }) =>
    postsByPage[href as LinkedPage]?.includes(slug) ?? false;
  return {
    tools: [freeTools.flagship, ...freeTools.companions].filter(onSubject),
    features: featureMenuItems.filter(onSubject),
  };
}
