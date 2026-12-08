import { useMemo } from 'react';

import { getGetWorkAccidentQueryKey, useGetWorkAccident } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { BackLink } from '@/components/back-link';
import { DocumentEditorView } from '@/features/documents/document-editor-page';
import type { ClientDocument } from '@/features/documents/document-labels';

import {
  caseEditorFiles,
  refreshCaseDocuments,
  revisionsOf,
  useCaseDocuments,
} from './case-documents';

const closedCase = {
  label: 'Dosar încheiat',
  title: 'Dosarul accidentului este încheiat: documentul poate fi doar citit.',
};

export function CaseDocumentEditorPage({
  clientId,
  caseId,
  documentId,
  clientArchived,
}: {
  clientId: string;
  caseId: string;
  documentId: string;
  clientArchived: boolean;
}) {
  const { request, queryClient, key } = useApi();
  const ids = useMemo(() => ({ clientId, id: caseId }), [clientId, caseId]);
  const accident = useGetWorkAccident(clientId, caseId, {
    request,
    query: { queryKey: key(getGetWorkAccidentQueryKey(clientId, caseId)) },
  });
  const documents = useCaseDocuments(ids);
  const found = documents.data?.documents.find(({ id }) => id === documentId);
  const document: ClientDocument | undefined = found && {
    id: found.id,
    clientId,
    typeKey: found.typeKey,
    title: found.title,
    decisionNumber: null,
    period: null,
    editable: true,
    ...revisionsOf(found),
  };
  const closed = accident.data !== undefined && accident.data.case.ending !== 'none';
  return (
    <DocumentEditorView
      readOnly={clientArchived || closed || found?.editable === false}
      readOnlyReason={closed && !clientArchived ? closedCase : undefined}
      source={{
        document,
        isPending: documents.isPending,
        isError: documents.isError,
        isSuccess: documents.isSuccess,
        refetch: () => void documents.refetch(),
        invalidate: () => refreshCaseDocuments(queryClient, ids).then(() => undefined),
        files: caseEditorFiles(request, ids, documentId),
        back: (
          <BackLink
            to="/clienti/$clientId/accidente-de-munca/$caseId"
            params={{ clientId, caseId }}
            data-testid="editor-back"
            label="Înapoi la dosarul accidentului"
          />
        ),
      }}
    />
  );
}
