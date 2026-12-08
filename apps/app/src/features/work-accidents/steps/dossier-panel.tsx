import {
  type WorkAccidentDossierEvidenceSection,
  workAccidentDossierEvidenceSectionSchema,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Download, FilePlus2, FileStack, RefreshCw, Stamp } from 'lucide-react';
import { useState } from 'react';

import { replayMask } from '@/app/observability/replay-masking';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { LoadFailed } from '@/components/load-failed';

import {
  caseDocumentFailure,
  findCaseDocument,
  isStaleDossier,
  revisionsOf,
  revisionState,
  useCaseDocumentActions,
  useCaseDocuments,
} from '../case-documents';
import { currentEvidence } from '../evidence-files';
import { dossierSectionLabels } from '../work-accident-labels';
import type { AccidentCase } from './step-parts';

type Evidence = AccidentCase['files'][number];
type Failure = { text: string; stale: boolean };
type Action = 'generate' | 'issue' | 'download';

const evidenceSections = workAccidentDossierEvidenceSectionSchema.options;

// Must match the API's own default for a file without a section, or the select would show one
// section while the dossier files it under another.
const defaultSection = (file: Evidence): WorkAccidentDossierEvidenceSection =>
  file.dossierSection ?? (file.mimeType.startsWith('image/') ? 'd' : 'g');

export function DossierPanel({
  accident,
  readOnly,
}: {
  accident: AccidentCase;
  readOnly: boolean;
}) {
  const documents = useCaseDocuments(accident);
  const dossier = findCaseDocument(documents.data, 'accident_dossier');
  const { draft, issued } = revisionsOf(dossier);
  const latest = draft ?? issued;
  const missing = documents.data?.missingDossierItems ?? [];
  // A minor case's report goes in section b automatically, outside the c–r evidence picker.
  const files = currentEvidence(accident.files).filter(
    (file) => !(accident.route === 'minor' && file.purpose === 'minor_report')
  );
  const actions = useCaseDocumentActions(accident);
  const [chosen, setChosen] = useState<Record<string, WorkAccidentDossierEvidenceSection>>({});
  const [running, setRunning] = useState<Action | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [issuing, setIssuing] = useState(false);
  const sectionOf = (file: Evidence) => chosen[file.id] ?? defaultSection(file);

  const busy = running !== null;
  const draftSections = new Map(
    documents.data?.dossierIndex?.entries.map(({ id, section }) => [id, section])
  );
  const changedSections = files.some(
    (file) => sectionOf(file) !== (draftSections.get(file.id) ?? defaultSection(file))
  );

  async function attempt(kind: Action, action: () => Promise<unknown>, fallback: string) {
    setRunning(kind);
    setFailure(null);
    try {
      await action();
      return true;
    } catch (cause) {
      setFailure({ text: caseDocumentFailure(cause, fallback), stale: isStaleDossier(cause) });
      return false;
    } finally {
      setRunning(null);
    }
  }

  const generate = () =>
    attempt(
      'generate',
      async () => {
        const response = await actions.generate('accident_dossier', {
          dossierEvidence: files.map((file) => ({ fileId: file.id, section: sectionOf(file) })),
        });
        for (const warning of response.warnings ?? []) toast.warning(warning.message);
        setChosen({});
        toast.success('Dosarul a fost generat.');
      },
      'Nu am putut genera dosarul. Încearcă din nou.'
    );

  async function issue() {
    if (!dossier || !draft || changedSections || !documents.isSuccess) return;
    const issuedNow = await attempt(
      'issue',
      () => actions.issue(dossier, draft.id),
      'Nu am putut emite dosarul. Încearcă din nou.'
    );
    setIssuing(false);
    if (issuedNow) toast.success('Dosarul a fost emis.');
  }

  return (
    <div
      data-testid="work-accident-dossier"
      data-state={documents.isError ? 'error' : draft ? 'draft' : issued ? 'issued' : 'none'}
      className="grid gap-3"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <FileStack aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 font-medium">Dosarul cu paginile numerotate</span>
        {!documents.isError && (
          <span data-testid="work-accident-dossier-state" className="text-muted-foreground">
            {documents.isPending ? 'Se încarcă…' : revisionState(dossier)}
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
      {documents.isSuccess && missing.length > 0 && (
        <div data-testid="work-accident-dossier-missing" className="text-sm">
          <p className="text-muted-foreground">Lipsesc încă din dosar:</p>
          <ul className="mt-1 grid gap-0.5" {...replayMask}>
            {missing.map((item) => (
              <li key={item.id} data-testid="work-accident-dossier-missing-item">
                {item.title}
              </li>
            ))}
          </ul>
        </div>
      )}
      {documents.isSuccess && !readOnly && files.length > 0 && (
        <fieldset className="grid gap-2" data-testid="work-accident-dossier-sections">
          <legend className="mb-1 text-sm text-muted-foreground">
            Unde intră probele în dosar (art. 122)
          </legend>
          {files.map((file) => (
            <div
              key={file.id}
              className="grid gap-1 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] sm:items-center sm:gap-3"
            >
              <label
                htmlFor={`dossier-section-${file.id}`}
                className="min-w-0 wrap-anywhere"
                {...replayMask}
              >
                {file.fileName}
              </label>
              <NativeSelect
                id={`dossier-section-${file.id}`}
                data-testid="work-accident-dossier-section"
                value={sectionOf(file)}
                disabled={busy}
                onChange={(event) =>
                  setChosen((previous) => ({
                    ...previous,
                    [file.id]: event.target.value as WorkAccidentDossierEvidenceSection,
                  }))
                }
              >
                {evidenceSections.map((section) => (
                  <NativeSelectOption key={section} value={section}>
                    {dossierSectionLabels[section]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          ))}
        </fieldset>
      )}
      {documents.isSuccess && draft && changedSections && !readOnly && (
        <p className="text-sm text-warning-foreground">
          Ai schimbat secțiunile; regenerează dosarul.
        </p>
      )}
      {documents.isSuccess && (
        <div className="flex flex-wrap gap-2">
          {!readOnly && (
            <Button
              size="sm"
              variant="secondary"
              data-testid="work-accident-dossier-generate"
              className="max-sm:h-11 max-sm:w-full"
              disabled={busy}
              onClick={() => void generate()}
            >
              {draft ? <RefreshCw aria-hidden="true" /> : <FilePlus2 aria-hidden="true" />}
              {running === 'generate'
                ? 'Se generează…'
                : draft
                  ? 'Regenerează dosarul'
                  : 'Generează dosarul'}
            </Button>
          )}
          {draft && !readOnly && (
            <Button
              size="sm"
              variant="secondary"
              data-testid="work-accident-dossier-issue"
              className="max-sm:h-11 max-sm:w-full"
              disabled={busy || changedSections}
              onClick={() => setIssuing(true)}
            >
              <Stamp aria-hidden="true" />
              Emite dosarul
            </Button>
          )}
          {dossier && latest && (
            <Button
              size="sm"
              variant="secondary"
              data-testid="work-accident-dossier-download"
              className="max-sm:h-11 max-sm:w-full"
              disabled={busy}
              onClick={() =>
                void attempt(
                  'download',
                  () => actions.download(dossier, latest, 'pdf'),
                  'Nu am putut descărca dosarul. Verifică conexiunea și încearcă din nou.'
                )
              }
            >
              <Download aria-hidden="true" />
              {draft && issued ? 'Descarcă ciorna' : 'Descarcă dosarul'}
            </Button>
          )}
        </div>
      )}
      {documents.isSuccess && failure && (
        <Notice
          variant="destructive"
          data-testid="work-accident-dossier-error"
          action={
            failure.stale &&
            !readOnly && (
              <Button
                size="sm"
                variant="secondary"
                data-testid="work-accident-dossier-regenerate"
                className="max-sm:h-11"
                disabled={busy}
                onClick={() => void generate()}
              >
                <RefreshCw aria-hidden="true" />
                Regenerează dosarul
              </Button>
            )
          }
        >
          {failure.text}
        </Notice>
      )}
      <ConfirmDialog
        open={documents.isSuccess && issuing && !changedSections}
        busy={busy}
        testId="work-accident-dossier-issue"
        title="Emiți dosarul?"
        confirmLabel="Emite dosarul"
        pendingLabel="Se emite…"
        onConfirm={issue}
        onClose={() => setIssuing(false)}
      >
        Dosarul emis rămâne așa cum este, cu paginile și anexele numerotate. Dacă ITM-ul îl
        returnează, îl generezi din nou ca dosar nou, iar cel trimis rămâne păstrat.
      </ConfirmDialog>
    </div>
  );
}
