import { createFileRoute } from '@tanstack/react-router';

import { WorkAccidentsPage } from '@/features/work-accidents/work-accidents-page';

export const Route = createFileRoute('/_authenticated/clienti/$clientId/accidente-de-munca/')({
  staticData: { tabBlock: true },
  component: WorkAccidentsPage,
});
