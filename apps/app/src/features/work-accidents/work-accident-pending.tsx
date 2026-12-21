import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { getRouteApi } from '@tanstack/react-router';

import { BackLink } from '@/components/back-link';
import { RecordHeaderPending } from '@/features/clients/record-header';

const clientRoute = getRouteApi('/_authenticated/clienti/$clientId');

export function WorkAccidentBack() {
  const { clientId } = clientRoute.useParams();
  return (
    <BackLink
      to="/clienti/$clientId/accidente-de-munca"
      params={{ clientId }}
      label="Înapoi la accidentele de muncă"
    />
  );
}

export function WorkAccidentPending() {
  return (
    <div className="grid gap-5" aria-busy="true">
      <RecordHeaderPending back={<WorkAccidentBack />} />
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}
