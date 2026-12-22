import { createFileRoute } from '@tanstack/react-router';

import { CommuteDataPage } from '@/features/my-data/my-data-pages';

export const Route = createFileRoute('/_participant/_portal/contul-meu/traseul-de-deplasare')({
  component: CommuteDataPage,
});
