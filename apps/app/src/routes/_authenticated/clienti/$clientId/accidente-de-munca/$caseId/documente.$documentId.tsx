import { createFileRoute, getRouteApi } from '@tanstack/react-router';
import { z } from 'zod';

import { useAuth } from '@/features/auth/auth-context';
import { CaseDocumentEditorPage } from '@/features/work-accidents/case-document-editor';

export const Route = createFileRoute(
  '/_authenticated/clienti/$clientId/accidente-de-munca/$caseId/documente/$documentId'
)({
  params: { parse: (params) => ({ documentId: z.uuid().parse(params.documentId) }) },
  staticData: { title: 'Document', editorPage: true },
  component: CaseDocumentRoute,
});

const clientRoute = getRouteApi('/_authenticated/clienti/$clientId');

function CaseDocumentRoute() {
  const { client } = clientRoute.useLoaderData();
  const { caseId, documentId } = Route.useParams();
  const { session } = useAuth();
  // The shell renders this only for a signed-in user.
  if (!session) return null;
  return (
    <CaseDocumentEditorPage
      clientId={client.id}
      caseId={caseId}
      documentId={documentId}
      clientArchived={client.archivedAt !== null}
    />
  );
}
