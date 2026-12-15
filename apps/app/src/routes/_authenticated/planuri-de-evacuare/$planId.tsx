import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { ClientPlanPage } from '@/features/evacuation-plan/client-plan-page';

export const Route = createFileRoute('/_authenticated/planuri-de-evacuare/$planId')({
  staticData: { title: 'Plan de evacuare', editorPage: 'fullscreen' },
  params: { parse: ({ planId }) => ({ planId: z.uuid().parse(planId) }) },
  component: Plan,
});
function Plan() {
  const { planId } = Route.useParams();
  return <ClientPlanPage key={planId} planId={planId} />;
}
