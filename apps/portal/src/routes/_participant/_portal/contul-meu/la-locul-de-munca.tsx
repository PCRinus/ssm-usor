import { createFileRoute } from '@tanstack/react-router';

import { WorkDataPage } from '@/features/my-data/my-data-pages';

export const Route = createFileRoute('/_participant/_portal/contul-meu/la-locul-de-munca')({
  component: WorkDataPage,
});
