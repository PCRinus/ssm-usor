import { createFileRoute, getRouteApi, Navigate } from '@tanstack/react-router';

import { ImportUploadPage } from '@/features/imports/import-upload-page';

const clientRoute = getRouteApi('/_authenticated/clienti/$clientId');

export const Route = createFileRoute('/_authenticated/clienti/$clientId/import')({
  staticData: { importUpload: true, title: 'Importă documentația', fullPage: true },
  component: UploadDocuments,
});

function UploadDocuments() {
  const { client } = clientRoute.useLoaderData();
  if (client.archivedAt !== null)
    return <Navigate to="/clienti/$clientId" params={{ clientId: client.id }} replace />;
  return <ImportUploadPage client={client} />;
}
