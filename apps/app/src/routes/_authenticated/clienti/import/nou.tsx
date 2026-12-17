import { createFileRoute } from '@tanstack/react-router';

import { ImportUploadPage } from '@/features/imports/import-upload-page';

export const Route = createFileRoute('/_authenticated/clienti/import/nou')({
  staticData: { importUpload: true, title: 'Client nou din documente' },
  component: () => <ImportUploadPage />,
});
