import { radarSignalKinds } from '@ssm-usor/contracts';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { z } from 'zod';

import { filterSearchSchema, listQuerySearchSchema } from '@/components/list-filters/url';
import { radarAllowed, recordRadarVisitOnLeave } from '@/features/radar/radar-access';
import { radarDistanceOptions } from '@/features/radar/radar-distance';
import { RadarPage } from '@/features/radar/radar-page';

const searchSchema = z.object({
  page: z.number().int().min(1).optional().catch(undefined),
  q: listQuerySearchSchema,
  tab: z.literal('ignorate').optional().catch(undefined),
  kinds: filterSearchSchema(radarSignalKinds),
  km: filterSearchSchema(radarDistanceOptions),
});

export const Route = createFileRoute('/_authenticated/radar')({
  staticData: { title: 'Radar' },
  validateSearch: searchSchema,
  beforeLoad: async ({ context }) => {
    if (!(await radarAllowed(context))) throw notFound();
  },
  onLeave: ({ context }) => recordRadarVisitOnLeave(context),
  component: RadarPage,
});
