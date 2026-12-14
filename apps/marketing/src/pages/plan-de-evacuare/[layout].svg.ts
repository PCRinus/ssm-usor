import { buildPosterPages, renderPosterPageToSvgString } from '@ssm-usor/evacuation-plan/poster';
import { createStarterPlan } from '@ssm-usor/evacuation-plan/templates';
import type { APIRoute } from 'astro';

import { type PosterLayoutId, posterLayouts } from '../../components/evacuation-plan/copy';

const layouts = {
  ro_frame: 'romanian_3col',
  iso_23601: 'iso_23601',
  sketch_only: 'pvc_insert',
} as const satisfies Record<PosterLayoutId, ReturnType<typeof createStarterPlan>['meta']['layout']>;

export function getStaticPaths() {
  return posterLayouts.items.map(({ id }) => ({
    params: { layout: id },
    props: { layout: layouts[id] },
  }));
}

export const GET: APIRoute = ({ props }) => {
  const plan = createStarterPlan('birou_parter');
  plan.meta.layout = props.layout;
  const [page] = buildPosterPages(plan, {
    maxPostingPoints: 1,
    colophonText: 'Realizat cu ssmusor.ro',
  });
  return new Response(renderPosterPageToSvgString(page!), {
    headers: { 'Content-Type': 'image/svg+xml' },
  });
};
