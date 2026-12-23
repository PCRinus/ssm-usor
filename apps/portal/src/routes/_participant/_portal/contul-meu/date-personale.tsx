import { createFileRoute } from '@tanstack/react-router';

import { PersonalDataPage } from '@/features/my-data/my-data-pages';

export const Route = createFileRoute('/_participant/_portal/contul-meu/date-personale')({
  component: PersonalDataPage,
});
