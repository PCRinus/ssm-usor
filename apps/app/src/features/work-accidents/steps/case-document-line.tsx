import type { GenerateWorkAccidentDocumentRequest } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@ssm-usor/ui/components/dropdown-menu';
import { Notice } from '@ssm-usor/ui/components/notice';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  Download,
  FilePlus2,
  FileText,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  SquarePen,
  Stamp,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { apiErrorReason } from '@/api/http';
import { openedHere } from '@/app/opener';
import { HelpLink } from '@/components/help-link';
import { LoadFailed } from '@/components/load-failed';
import { DocumentConfirmDialog } from '@/features/documents/document-confirm-dialog';
import { formatRoDateOf } from '@/lib/dates';

import {
  type CaseRevision,
  findCaseDocument,
  type GeneratedType,
  revisionsOf,
  revisionState,
  useCaseDocumentRun,
  useCaseDocuments,
} from '../case-documents';
import type { AccidentCase } from './step-parts';

type Confirming = 'regenerate' | 'issue' | 'issueUnfilled' | null;

function supersededNote(revisions: CaseRevision[]) {
  if (revisions.length === 0) return null;
  const dates = revisions
    .map((revision) => formatRoDateOf(revision.issuedAt ?? revision.createdAt))
    .join(', ');
  return revisions.length === 1
    ? `Înlocuiește documentul emis pe ${dates}, care rămâne păstrat.`
    : `Înlocuiește documentele emise pe ${dates}, care rămân păstrate.`;
}

export function CaseDocumentLine({
  accident,
  typeKey,
  name,
  readOnly,
  victimId,
  request,
  unfilledNote,
  fillAction,
  children,
}: {
  accident: AccidentCase;
  typeKey: Exclude<GeneratedType, 'accident_cover_letter' | 'accident_dossier'>;
  name: string;
  readOnly: boolean;
  victimId?: string;
  request?: () => GenerateWorkAccidentDocumentRequest;
  unfilledNote?: string;
  fillAction?: ReactNode;
  children?: ReactNode;
}) {
  const documents = useCaseDocuments(accident);
  const document = findCaseDocument(documents.data, typeKey, victimId ?? null);
  const { draft, issued, superseded } = revisionsOf(document);
  const { actions, attempt, busy, error } = useCaseDocumentRun(accident);
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState<Confirming>(null);
  const openLink = document && {
    to: '/clienti/$clientId/accidente-de-munca/$caseId/documente/$documentId' as const,
    params: { clientId: accident.clientId, caseId: accident.id, documentId: document.id },
    state: openedHere,
  };

  const generate = () =>
    attempt(async () => {
      const response = await actions.generate(typeKey, {
        ...request?.(),
        ...(victimId ? { victimId } : {}),
      });
      for (const warning of response.warnings ?? []) toast.warning(warning.message);
      toast.success(`„${name}” a fost generat.`);
    }, `Nu am putut genera „${name}”. Încearcă din nou.`);

  async function issue(acceptUnfilled: boolean) {
    if (!document || !draft) return;
    const outcome = await attempt(
      () => actions.issue(document, draft.id, acceptUnfilled),
      `Nu am putut emite „${name}”. Încearcă din nou.`
    );
    setConfirming(outcome === 'unfilled' ? 'issueUnfilled' : null);
    if (outcome === 'done') toast.success(`„${name}” a fost emis.`);
  }

  async function editIssued() {
    if (!document || !issued || !openLink) return;
    const started = await attempt(async () => {
      try {
        await actions.startDraft(document, issued.id);
      } catch (cause) {
        if (apiErrorReason(cause) !== 'draft_exists') throw cause;
      }
    }, `Nu am putut porni o ciornă nouă pentru „${name}”. Încearcă din nou.`);
    if (started === 'done') await navigate(openLink);
  }

  const download = (revision: CaseRevision, format: 'docx' | 'pdf') =>
    void attempt(
      () => actions.download(document!, revision, format),
      `Nu am putut descărca „${name}”. Verifică conexiunea și încearcă din nou.`
    );

  const editable = !readOnly && document?.editable !== false;
  const note = supersededNote(superseded);
  const state = documents.isError
    ? 'error'
    : documents.isPending
      ? 'loading'
      : draft
        ? 'draft'
        : issued
          ? 'issued'
          : 'none';

  return (
    <div
      data-testid="work-accident-document"
      data-type={typeKey}
      data-victim={victimId}
      data-state={state}
      className="grid gap-2"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 font-medium">
          {name}
          {typeKey === 'work_accident_fiam' && draft && (
            <HelpLink
              topic="accidente.verificare-fiam"
              label="Ajutor: Verifică FIAM înainte de semnare"
              className="ml-1"
            />
          )}
        </span>
        {!documents.isError && (
          <span data-testid="work-accident-document-state" className="text-muted-foreground">
            {documents.isPending ? 'Se încarcă…' : revisionState(document)}
          </span>
        )}
      </div>
      {documents.isError && (
        <LoadFailed
          testId="work-accident-documents-load-error"
          size="sm"
          retryClassName="max-sm:h-11"
          error={documents.error}
          onRetry={() => void documents.refetch()}
        >
          Nu am putut încărca documentele.
        </LoadFailed>
      )}
      {!documents.isError && note && (
        <p
          data-testid="work-accident-document-superseded"
          className="text-sm text-muted-foreground"
        >
          {note}
        </p>
      )}
      {children}
      {(document || !readOnly) && documents.isSuccess && (
        <div className="flex flex-wrap gap-2">
          {fillAction}
          {!document && !readOnly && (
            <Button
              size="sm"
              variant="secondary"
              data-testid="work-accident-document-generate"
              className="max-sm:h-11 max-sm:w-full"
              disabled={busy}
              onClick={() => void generate()}
            >
              <FilePlus2 aria-hidden="true" />
              {busy ? 'Se generează…' : 'Generează'}
            </Button>
          )}
          {draft && !readOnly && (
            <Button
              size="sm"
              variant="secondary"
              data-testid="work-accident-document-issue"
              className="max-sm:h-11 max-sm:flex-1"
              disabled={busy}
              onClick={() => setConfirming('issue')}
            >
              <Stamp aria-hidden="true" />
              Emite
            </Button>
          )}
          {issued && !draft && (
            <Button
              size="sm"
              variant="secondary"
              data-testid="work-accident-document-download"
              className="max-sm:h-11 max-sm:flex-1"
              disabled={busy}
              onClick={() => download(issued, issued.hasPdf ? 'pdf' : 'docx')}
            >
              <Download aria-hidden="true" />
              Descarcă
            </Button>
          )}
          {openLink && (
            <Button size="sm" variant="secondary" className="max-sm:h-11 max-sm:flex-1" asChild>
              <Link {...openLink} data-testid="work-accident-document-open">
                <SquarePen aria-hidden="true" />
                {draft && editable ? 'Deschide în editor' : 'Deschide'}
              </Link>
            </Button>
          )}
          {document && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="max-sm:size-11"
                  data-testid="work-accident-document-menu"
                  aria-label={`Alte acțiuni pentru ${name}`}
                  disabled={busy}
                >
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {issued?.hasPdf && (
                  <DropdownMenuItem
                    data-testid="work-accident-document-download-pdf"
                    onSelect={() => download(issued, 'pdf')}
                  >
                    <Download aria-hidden="true" />
                    Descarcă PDF{draft && ' (emis)'}
                  </DropdownMenuItem>
                )}
                {(draft ?? issued) && (
                  <DropdownMenuItem
                    data-testid="work-accident-document-download-word"
                    onSelect={() => download((draft ?? issued)!, 'docx')}
                  >
                    <Download aria-hidden="true" />
                    Descarcă Word{draft && ' (ciornă)'}
                  </DropdownMenuItem>
                )}
                {!readOnly && (
                  <DropdownMenuItem
                    data-testid="work-accident-document-regenerate"
                    onSelect={() =>
                      draft?.editedAt ? setConfirming('regenerate') : void generate()
                    }
                  >
                    <RefreshCw aria-hidden="true" />
                    Generează din nou
                  </DropdownMenuItem>
                )}
                {editable && issued && !draft && (
                  <DropdownMenuItem
                    data-testid="work-accident-document-edit-issued"
                    onSelect={() => void editIssued()}
                  >
                    <Pencil aria-hidden="true" />
                    Modifică documentul emis
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}
      {error && (
        <Notice variant="destructive" data-testid="work-accident-document-error">
          {error}
        </Notice>
      )}
      {documents.isSuccess && confirming && (
        <DocumentConfirmDialog
          confirming={{
            action: confirming,
            document: { typeKey, title: name, editable, draft, issued },
          }}
          busy={busy}
          testId="work-accident-document"
          dataOf="dosarului"
          unfilledNote={unfilledNote}
          onConfirm={async () => {
            if (confirming === 'regenerate') {
              setConfirming(null);
              await generate();
            } else {
              await issue(confirming === 'issueUnfilled');
            }
          }}
          onClose={() => setConfirming(null)}
        />
      )}
    </div>
  );
}
