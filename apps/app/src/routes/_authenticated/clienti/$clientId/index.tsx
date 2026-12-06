import { createFileRoute } from '@tanstack/react-router';

import { ClientHome } from '@/features/clients/client-home';

export const Route = createFileRoute('/_authenticated/clienti/$clientId/')({
  component: ClientHome,
});
