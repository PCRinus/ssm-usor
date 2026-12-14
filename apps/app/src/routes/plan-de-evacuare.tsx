import { createFileRoute } from '@tanstack/react-router';

import { useAuth } from '@/features/auth/auth-context';
import { PublicEvacuationPlanPage } from '@/features/evacuation-plan/public-evacuation-plan-page';

export const Route = createFileRoute('/plan-de-evacuare')({
  staticData: { title: 'Generator plan de evacuare' },
  component: PublicEditor,
});

function PublicEditor() {
  const { session } = useAuth();
  return <PublicEvacuationPlanPage signedIn={!!session} />;
}
