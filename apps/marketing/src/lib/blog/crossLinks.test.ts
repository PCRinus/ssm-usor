import { existsSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { freeTools } from '../../components/site/copy';
import { featureMenuItems } from '../../components/site/features';
import { pagesForPost, postsByPage, postsForPage } from './crossLinks';

const backlogOnly = new Set(['declararea-accidentului-de-munca', 'evaluarea-riscurilor-ssm']);

const published = (slug: string) =>
  existsSync(new URL(`../../content/blog/${slug}.md`, import.meta.url));

describe('crossLinks', () => {
  it('maps every free tool and feature page', () => {
    const pages = [freeTools.flagship, ...freeTools.companions, ...featureMenuItems];
    expect(Object.keys(postsByPage).sort()).toEqual(pages.map((page) => page.href).sort());
  });

  it('names only published posts and the ones known to be waiting', () => {
    const unknown = Object.values(postsByPage)
      .flat()
      .filter((slug) => !published(slug) && !backlogOnly.has(slug));
    expect(unknown).toEqual([]);
  });

  it('leaves out a post that is not published, keeping the mapped order', () => {
    const posts = [{ id: 'documente-ssm-psi-2027' }, { id: 'planul-de-prevenire-si-protectie' }];
    expect(postsForPage('/calculator-risc-incdpm/', posts)).toEqual([posts[1], posts[0]]);
    expect(postsForPage('/functionalitati/legislatie/', posts)).toEqual([]);
  });

  it('gives a post the tools and features on its subject', () => {
    const { tools, features } = pagesForPost('planul-de-prevenire-si-protectie');
    expect(tools.map((tool) => tool.href)).toEqual([
      '/calculator-risc-incdpm/',
      '/indicatoare-de-securitate/',
    ]);
    expect(features.map((feature) => feature.slug)).toEqual([
      'documente-ssm-su',
      'evaluare-riscuri',
    ]);
    expect(pagesForPost('un-articol-fara-legaturi')).toEqual({ tools: [], features: [] });
  });
});
