import {
  type GenerateWorkAccidentDocumentRequest,
  type WorkAccidentCase,
  type WorkAccidentDocumentTypeKey,
  workAccidentErrorReasons,
} from '@ssm-usor/contracts';
import { saveFile } from '@ssm-usor/ui/lib/save-file';
import type { QueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import {
  downloadWorkAccidentDocument,
  generateWorkAccidentDocument,
  getListWorkAccidentDocumentsQueryKey,
  issueWorkAccidentDocument,
  printWorkAccidentDocument,
  saveWorkAccidentDocumentWord,
  startWorkAccidentDocumentDraft,
  useListWorkAccidentDocuments,
  type WorkAccidentCaseDocumentsResponse,
} from '@/api/generated/api';
import { apiErrorReason, type ApiRequestOptions } from '@/api/http';
import { useApi } from '@/api/use-api';
import type { EditorFiles } from '@/features/documents/document-editor-page';
import { formatRoDateOf } from '@/lib/dates';

import { caseFailure } from './use-case-actions';
import { refreshWorkAccidents } from './work-accident-queries';

export type CaseDocument = WorkAccidentCaseDocumentsResponse['documents'][number];
export type CaseRevision = CaseDocument['revisions'][number];
export type GeneratedType = Exclude<
  WorkAccidentDocumentTypeKey,
  'accident_statement' | 'accident_statement_copy'
>;
type CaseIds = Pick<WorkAccidentCase, 'clientId' | 'id'>;

export function revisionsOf(document: CaseDocument | undefined) {
  const revisions = document?.revisions ?? [];
  return {
    draft: revisions.find(({ status }) => status === 'draft') ?? null,
    issued: revisions.find(({ status }) => status === 'issued') ?? null,
    superseded: revisions
      .filter(({ status }) => status === 'superseded')
      .sort((a, b) => b.revision - a.revision),
  };
}

export function revisionState(document: CaseDocument | undefined) {
  const { draft, issued } = revisionsOf(document);
  const issuedText = issued && `Emis pe ${formatRoDateOf(issued.issuedAt ?? issued.createdAt)}`;
  if (issued && draft) return `${issuedText} · ciornă nouă`;
  if (issued) return issuedText;
  if (draft) return 'Ciornă';
  return 'Negenerat';
}

export function useCaseDocuments({ clientId, id: caseId }: CaseIds) {
  const { request, ready, key } = useApi();
  return useListWorkAccidentDocuments(clientId, caseId, {
    request,
    query: {
      queryKey: key(getListWorkAccidentDocumentsQueryKey(clientId, caseId)),
      enabled: ready,
    },
  });
}

export function findCaseDocument(
  documents: WorkAccidentCaseDocumentsResponse | undefined,
  typeKey: WorkAccidentDocumentTypeKey,
  victimId: string | null = null
) {
  return documents?.documents.find(
    (document) => document.typeKey === typeKey && document.victimId === victimId
  );
}

export const refreshCaseDocuments = (queryClient: QueryClient, { clientId, id }: CaseIds) =>
  refreshWorkAccidents(queryClient, clientId, id);

export const dossierFailures: Record<string, string> = {
  dossier_stale:
    'Piesele dosarului s-au schimbat de când a fost generat. Generează dosarul din nou, apoi emite-l.',
  dossier_too_large:
    'Dosarul are voie la cel mult 100 de piese, 180 de pagini și 8 MB. Redu numărul sau mărimea probelor care nu au fost încă trimise. Dacă tot nu încape, cere ajutor.',
  dossier_commission_too_large:
    'Numele membrilor comisiei nu încap în subsolul paginilor, unde semnează. Verifică lista comisiei.',
  dossier_invalid_pdf: 'Un PDF din probe nu poate fi citit. Încarcă o copie nouă a lui.',
  dossier_invalid_image: 'O imagine din probe nu poate fi citită. Încarcă o copie nouă a ei.',
  dossier_unsupported_evidence:
    'O probă nu este PDF, imagine sau document Word, așa că nu poate intra în dosar. Încarcă o copie PDF a ei.',
  dossier_statement_incomplete:
    'O declarație pusă la dosar nu are originalul sau copia tehnoredactată.',
  dossier_index_unstable: 'Opisul nu a putut fi așezat în pagină. Încearcă din nou.',
  dossier_empty:
    'Dosarul nu are încă nicio piesă. Emite documentele sau încarcă probele, apoi generează-l.',
  [workAccidentErrorReasons.revisionUnavailable]:
    'Unul dintre documentele alese nu mai este disponibil.',
  pdf_unavailable:
    'Serviciul care face PDF-ul nu răspunde acum. Încearcă din nou peste câteva momente.',
  template_missing: 'Șablonul documentului nu este disponibil acum. Încearcă din nou mai târziu.',
};

export function caseDocumentFailure(cause: unknown, fallback: string) {
  const reason = apiErrorReason(cause);
  return (reason && dossierFailures[reason]) || caseFailure(cause, fallback);
}

export const isStaleDossier = (cause: unknown) => apiErrorReason(cause) === 'dossier_stale';
const isUnfilled = (cause: unknown) => apiErrorReason(cause) === 'unfilled_text';

export function caseEditorFiles(
  request: ApiRequestOptions,
  { clientId, id: caseId }: CaseIds,
  documentId: string
): EditorFiles {
  return {
    link: (revisionId, format) =>
      downloadWorkAccidentDocument(clientId, caseId, documentId, revisionId, { format }, request),
    print: (revisionId, docx) =>
      printWorkAccidentDocument(clientId, caseId, documentId, revisionId, docx, request),
    save: (revisionId, docx) =>
      saveWorkAccidentDocumentWord(clientId, caseId, documentId, revisionId, docx, request),
    startDraft: (revisionId) =>
      startWorkAccidentDocumentDraft(clientId, caseId, documentId, revisionId, request),
  };
}

export function useCaseDocumentActions(accident: CaseIds) {
  const { request, queryClient } = useApi();
  const { clientId, id: caseId } = accident;

  async function after<T>(action: () => Promise<T>) {
    try {
      return await action();
    } finally {
      await refreshCaseDocuments(queryClient, accident);
    }
  }

  return {
    generate: (typeKey: GeneratedType, body: GenerateWorkAccidentDocumentRequest = {}) =>
      after(() => generateWorkAccidentDocument(clientId, caseId, typeKey, body, request)),
    issue: (
      document: CaseDocument,
      revisionId: string,
      acceptUnfilled = false,
      coverLetterDraftVersion?: string
    ) =>
      after(() =>
        issueWorkAccidentDocument(
          clientId,
          caseId,
          document.id,
          revisionId,
          { acceptUnfilled, coverLetterDraftVersion },
          request
        )
      ),
    startDraft: (document: CaseDocument, revisionId: string) =>
      after(() =>
        startWorkAccidentDocumentDraft(clientId, caseId, document.id, revisionId, request)
      ),
    download: async (document: CaseDocument, revision: CaseRevision, format: 'docx' | 'pdf') => {
      const link = await downloadWorkAccidentDocument(
        clientId,
        caseId,
        document.id,
        revision.id,
        { format },
        request
      );
      const response = await fetch(link.url);
      if (!response.ok) throw new Error(`Download failed (${response.status}).`);
      saveFile(await response.blob(), link.fileName);
    },
  };
}

export function useCaseDocumentRun(accident: CaseIds, onBusyChange?: (busy: boolean) => void) {
  const actions = useCaseDocumentActions(accident);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unfilled, setUnfilled] = useState(false);

  async function attempt(action: () => Promise<unknown>, failure: string) {
    setBusy(true);
    onBusyChange?.(true);
    setError(null);
    try {
      await action();
      return 'done';
    } catch (cause) {
      if (isUnfilled(cause)) {
        setUnfilled(true);
        return 'unfilled';
      }
      setError(caseDocumentFailure(cause, failure));
      return 'failed';
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return { actions, attempt, busy, error, unfilled, clearUnfilled: () => setUnfilled(false) };
}
