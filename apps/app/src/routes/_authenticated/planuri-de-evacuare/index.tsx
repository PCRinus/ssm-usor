import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { filterSearchSchema, idFilterSearchSchema } from '@/components/list-filters/url';
import { listPageSearchSchema } from '@/components/list-filters/use-list-search';
import { EvacuationPlansPage } from '@/features/evacuation-plan/plans-page';

export const Route = createFileRoute('/_authenticated/planuri-de-evacuare/')({
  staticData: { title: 'Planuri de evacuare' },
  validateSearch: listPageSearchSchema(['updatedAt']).extend({
    client: idFilterSearchSchema(),
    workplace: idFilterSearchSchema(),
    format: filterSearchSchema(['A3', 'A4']),
    add: z.literal(true).optional().catch(undefined),
    draft: z.literal(true).optional().catch(undefined),
  }),
  component: EvacuationPlansPage,
});
