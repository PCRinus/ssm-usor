import { createFileRoute } from '@tanstack/react-router';

import { PublicEvacuationPlanPage } from '@/features/evacuation-plan/public-evacuation-plan-page';

export const Route = createFileRoute('/plan-de-evacuare')({
  staticData: { title: 'Generator plan de evacuare' },
  component: PublicEvacuationPlanPage,
});
