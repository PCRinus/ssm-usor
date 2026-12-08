import { createFileRoute } from '@tanstack/react-router';

import { WorkAccidentPage } from '@/features/work-accidents/work-accident-page';

export const Route = createFileRoute(
  '/_authenticated/clienti/$clientId/accidente-de-munca/$caseId/'
)({ component: WorkAccidentPage });
