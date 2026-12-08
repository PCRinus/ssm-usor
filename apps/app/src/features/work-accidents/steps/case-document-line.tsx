import { type GenerateWorkAccidentDocumentRequest, unfilledMark } from '@ssm-usor/contracts';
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
import { ConfirmDialog } from '@/components/confirm-dialog';
import { LoadFailed } from '@/components/load-failed';
import { formatRoDateOf } from '@/lib/dates';

import {
  caseDocumentFailure,
  type CaseRevision,
  findCaseDocument,
  type GeneratedType,
  isUnfilled,
  revisionsOf,
  revisionState,
  useCaseDocumentActions,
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
  request,
  children,
}: {
  accident: AccidentCase;
  typeKey: Exclude<GeneratedType, 'accident_cover_letter' | 'accident_dossier'>;
  name: string;
  readOnly: boolean;
  request?: () => GenerateWorkAccidentDocumentRequest;
  children?: ReactNode;
}) {
  const documents = useCaseDocuments(accident);
  const document = findCaseDocument(documents.data, typeKey);
  const { draft, issued, superseded } = revisionsOf(document);
  const actions = useCaseDocumentActions(accident);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const openLink = document && {
    to: '/clienti/$clientId/accidente-de-munca/$caseId/documente/$documentId' as const,
    params: { clientId: accident.clientId, caseId: accident.id, documentId: document.id },
    state: openedHere,
  };

  async function run(action: () => Promise<unknown>, failure: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (cause) {
      setError(caseDocumentFailure(cause, failure));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const generate = () =>
    run(async () => {
      const response = await actions.generate(typeKey, request?.() ?? {});
      for (const warning of response.warnings ?? []) toast.warning(warning.message);
      toast.success(`„${name}” a fost generat.`);
    }, `Nu am putut genera „${name}”. Încearcă din nou.`);

  async function issue(acceptUnfilled: boolean) {
    if (!document || !draft) return;
    setBusy(true);
    setError(null);
    try {
      await actions.issue(document, draft.id, acceptUnfilled);
      toast.success(`„${name}” a fost emis.`);
      setConfirming(null);
    } catch (cause) {
      if (isUnfilled(cause)) {
        setConfirming('issueUnfilled');
        return;
      }
      setConfirming(null);
      setError(caseDocumentFailure(cause, `Nu am putut emite „${name}”. Încearcă din nou.`));
    } finally {
      setBusy(false);
    }
  }

  async function editIssued() {
    if (!document || !issued || !openLink) return;
    const started = await run(async () => {
      try {
        await actions.startDraft(document, issued.id);
      } catch (cause) {
        if (apiErrorReason(cause) !== 'draft_exists') throw cause;
      }
    }, `Nu am putut porni o ciornă nouă pentru „${name}”. Încearcă din nou.`);
    if (started) await navigate(openLink);
  }

  const download = (revision: CaseRevision, format: 'docx' | 'pdf') =>
    void run(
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
      data-state={state}
      className="grid gap-2"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 font-medium">{name}</span>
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
      <ConfirmDialog
        open={documents.isSuccess && confirming !== null}
        busy={busy}
        testId="work-accident-document"
        title={
          confirming === 'regenerate'
            ? 'Generezi documentul din nou?'
            : confirming === 'issueUnfilled'
              ? 'Documentul mai are text de completat'
              : 'Emiți documentul?'
        }
        confirmLabel={
          confirming === 'regenerate'
            ? 'Generează din nou'
            : confirming === 'issueUnfilled'
              ? 'Emite oricum'
              : 'Emite'
        }
        pendingLabel={confirming === 'regenerate' ? 'Se generează…' : 'Se emite…'}
        onConfirm={async () => {
          if (confirming === 'regenerate') {
            setConfirming(null);
            await generate();
          } else {
            await issue(confirming === 'issueUnfilled');
          }
        }}
        onClose={() => setConfirming(null)}
      >
        <span className="font-medium text-foreground">{name}</span>
        {'. '}
        {confirming === 'regenerate'
          ? 'Ciorna a fost modificată de mână. Dacă o generezi din nou, se completează cu datele de acum ale dosarului, iar modificările tale se pierd.'
          : confirming === 'issueUnfilled'
            ? `În fișier scrie încă „${unfilledMark}”, acolo unde aplicația nu a avut ce completa. Poți completa de mână pe hârtie, sau deschide documentul și completează înainte. Dacă îl emiți așa, nu se mai modifică decât printr-o ciornă nouă.`
            : issued
              ? 'Ciorna o înlocuiește pe cea emisă acum, care rămâne păstrată. Un document emis nu se mai modifică; o corectură este o ciornă nouă. La emitere se face și PDF-ul, ceea ce poate dura câteva secunde.'
              : 'Un document emis nu se mai modifică; o corectură este o ciornă nouă. La emitere se face și PDF-ul, ceea ce poate dura câteva secunde.'}
      </ConfirmDialog>
    </div>
  );
}
