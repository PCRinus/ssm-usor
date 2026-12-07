import { getRouteApi } from '@tanstack/react-router';

import { BackLink } from '@/components/back-link';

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
