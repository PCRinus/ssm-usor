import { createFileRoute } from '@tanstack/react-router';

import { AnalyticsAboutPage } from '@/features/account/analytics-about-page';

export const Route = createFileRoute('/_participant/_portal/contul-meu/ce-vedem')({
  component: AnalyticsAboutPage,
});
