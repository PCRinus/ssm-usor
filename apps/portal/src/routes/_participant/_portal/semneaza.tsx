import { createFileRoute } from '@tanstack/react-router';

import { SigningPage } from '@/features/signing/signing-page';

export const Route = createFileRoute('/_participant/_portal/semneaza')({
  validateSearch: (
    search: Record<string, unknown>
  ): { acord?: string; instruire?: string; test?: string; doar?: 'acte' } => ({
    // An id that is not one still has to choose nothing, where no id at all chooses everything.
    ...('acord' in search ? { acord: String(search.acord) } : {}),
    ...('instruire' in search ? { instruire: String(search.instruire) } : {}),
    ...('test' in search ? { test: String(search.test) } : {}),
    ...(search.doar === 'acte' ? { doar: 'acte' as const } : {}),
  }),
  staticData: { focusPage: true },
  component: SigningRoute,
});

function SigningRoute() {
  const { acord, instruire, test, doar } = Route.useSearch();
  return (
    <SigningPage
      only={{
        agreement: acord,
        record: instruire,
        testResult: test,
        employerAgreements: doar === 'acte',
      }}
    />
  );
}
