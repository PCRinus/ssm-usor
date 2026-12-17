import { createFileRoute, getRouteApi, Navigate } from '@tanstack/react-router';
import { z } from 'zod';

import { EmployeeUploadPage } from '@/features/imports/employees/employee-upload-page';

const clientRoute = getRouteApi('/_authenticated/clienti/$clientId');

export const Route = createFileRoute('/_authenticated/clienti/$clientId/angajati/import/nou')({
  staticData: { importUpload: true, title: 'Lucrători din fișe', fullPage: true },
  validateSearch: z.object({ found: z.literal(true).optional().catch(undefined) }),
  component: UploadSheets,
});

function UploadSheets() {
  const { client } = clientRoute.useLoaderData();
  const { found } = Route.useSearch();
  if (client.archivedAt !== null)
    return <Navigate to="/clienti/$clientId/angajati" params={{ clientId: client.id }} replace />;
  return <EmployeeUploadPage client={client} withFound={found === true} />;
}
