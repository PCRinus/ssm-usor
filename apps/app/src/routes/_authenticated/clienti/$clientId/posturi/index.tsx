import { createFileRoute, getRouteApi } from '@tanstack/react-router';

import { useAuth } from '@/features/auth/auth-context';
import { jobPositionListSearch } from '@/features/job-positions/job-position-list';
import { JobPositionsCard } from '@/features/job-positions/job-positions-card';
import { focusSearch, jobPositionsFocus } from '@/features/missing-data/focus';
import { ClientRiskEvaluationsCard } from '@/features/risk-evaluations/client-risk-evaluations-card';
import { RiskZonesCard } from '@/features/risk-zones/risk-zones-card';

export const Route = createFileRoute('/_authenticated/clienti/$clientId/posturi/')({
  staticData: { widePage: true },
  validateSearch: focusSearch(jobPositionsFocus).extend(jobPositionListSearch),
  component: JobPositionsPage,
});

const clientRoute = getRouteApi('/_authenticated/clienti/$clientId');

function JobPositionsPage() {
  const { client } = clientRoute.useLoaderData();
  const { session } = useAuth();
  const { focus } = Route.useSearch();
  // The shell renders this only for a signed-in user.
  if (!session) return null;

  return (
    <div data-testid="job-positions-page" className="grid gap-4">
      <JobPositionsCard clientId={client.id} readOnly={client.archivedAt !== null} focus={focus} />
      <ClientRiskEvaluationsCard clientId={client.id} readOnly={client.archivedAt !== null} />
      <RiskZonesCard
        clientId={client.id}
        clientName={client.legalName}
        readOnly={client.archivedAt !== null}
      />
    </div>
  );
}
