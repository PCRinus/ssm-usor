import { createFileRoute } from '@tanstack/react-router';

import { SigningPage } from '@/features/signing/signing-page';

export const Route = createFileRoute('/_participant/_portal/semneaza')({
  validateSearch: (
    search: Record<string, unknown>
  ): { acord?: string; instruire?: string; doar?: 'acte' } => ({
    ...(typeof search.acord === 'string' ? { acord: search.acord } : {}),
    ...(typeof search.instruire === 'string' ? { instruire: search.instruire } : {}),
    ...(search.doar === 'acte' ? { doar: 'acte' as const } : {}),
  }),
  component: SigningRoute,
});

function SigningRoute() {
  const { acord, instruire, doar } = Route.useSearch();
  return (
    <SigningPage agreementOnly={acord} recordOnly={instruire} agreementsOnly={doar === 'acte'} />
  );
}
