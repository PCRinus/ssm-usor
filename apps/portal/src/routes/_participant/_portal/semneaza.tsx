import { createFileRoute } from '@tanstack/react-router';

import { SigningPage } from '@/features/signing/signing-page';

export const Route = createFileRoute('/_participant/_portal/semneaza')({
  validateSearch: (
    search: Record<string, unknown>
  ): { acord?: string; instruire?: string; test?: string; doar?: string } => ({
    // A value that names nothing still has to choose nothing, where no value at all chooses
    // everything.
    ...('acord' in search ? { acord: String(search.acord) } : {}),
    ...('instruire' in search ? { instruire: String(search.instruire) } : {}),
    ...('test' in search ? { test: String(search.test) } : {}),
    ...('doar' in search ? { doar: String(search.doar) } : {}),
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
        employerAgreements: doar === undefined ? undefined : doar === 'acte',
      }}
    />
  );
}
