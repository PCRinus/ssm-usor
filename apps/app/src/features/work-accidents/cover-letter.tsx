import { unfilledMark, type WorkAccidentCoverLetterSending } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Download, FilePlus2, Stamp } from 'lucide-react';
import { useState } from 'react';

import {
  type CaseDocument,
  caseDocumentFailure,
  isUnfilled,
  revisionsOf,
  useCaseDocumentActions,
} from './case-documents';
import type { AccidentCase } from './steps/step-parts';

type PlannedSending = Extract<WorkAccidentCoverLetterSending, { type: 'planned' }>;

export function CoverLetter({
  accident,
  letter,
  planned,
  currentDraft,
  stale,
  busy,
  onBusyChange,
  onGenerated,
  onIssued,
}: {
  accident: AccidentCase;
  letter: CaseDocument | undefined;
  planned: PlannedSending;
  currentDraft: boolean;
  stale: boolean;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onGenerated: (revisionId: string, version: string) => void;
  onIssued: (revisionId: string) => void;
}) {
  const { draft } = revisionsOf(letter);
  const actions = useCaseDocumentActions(accident);
  const [error, setError] = useState<string | null>(null);
  const [unfilled, setUnfilled] = useState(false);

  async function attempt(action: () => Promise<void>, fallback: string) {
    onBusyChange(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      if (isUnfilled(cause)) setUnfilled(true);
      else setError(caseDocumentFailure(cause, fallback));
    } finally {
      onBusyChange(false);
    }
  }

  const generate = () =>
    attempt(async () => {
      setUnfilled(false);
      const { document } = await actions.generate('accident_cover_letter', { sending: planned });
      const generated = revisionsOf(document).draft;
      if (generated && document.coverLetterDraftVersion) {
        onGenerated(generated.id, document.coverLetterDraftVersion);
      }
      toast.success('Scrisoarea de însoțire a fost generată.');
    }, 'Nu am putut genera scrisoarea de însoțire. Încearcă din nou.');

  const issue = (acceptUnfilled: boolean) =>
    attempt(async () => {
      if (!letter?.coverLetterDraftVersion || !draft || !currentDraft) return;
      const { document } = await actions.issue(
        letter,
        draft.id,
        acceptUnfilled,
        letter.coverLetterDraftVersion
      );
      setUnfilled(false);
      const issued = revisionsOf(document).issued;
      if (issued) onIssued(issued.id);
      toast.success('Scrisoarea de însoțire a fost emisă și bifată la documente.');
    }, 'Nu am putut emite scrisoarea de însoțire. Încearcă din nou.');

  return (
    <div data-testid="sending-cover-letter" className="grid gap-2 text-sm sm:col-span-2">
      <p className="font-medium">Scrisoarea de însoțire</p>
      <p className="text-muted-foreground">
        {stale
          ? 'Bifele s-au schimbat; generează scrisoarea din nou.'
          : currentDraft
            ? 'Ciorna e gata. Emite-o ca să o trimiți cu celelalte documente.'
            : 'Se completează cu documentele și probele bifate mai sus și jos.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          data-testid="sending-cover-letter-generate"
          className="max-sm:h-11 max-sm:w-full"
          disabled={busy || planned.recipient.length === 0 || planned.recipient.length > 300}
          onClick={() => void generate()}
        >
          <FilePlus2 aria-hidden="true" />
          {draft || stale ? 'Generează din nou' : 'Generează scrisoarea'}
        </Button>
        {letter && draft && currentDraft && (
          <>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="sending-cover-letter-download"
              className="max-sm:h-11 max-sm:flex-1"
              disabled={busy}
              onClick={() =>
                void attempt(
                  () => actions.download(letter, draft, 'docx'),
                  'Nu am putut descărca scrisoarea. Verifică conexiunea și încearcă din nou.'
                )
              }
            >
              <Download aria-hidden="true" />
              Descarcă Word
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="sending-cover-letter-issue"
              className="max-sm:h-11 max-sm:flex-1"
              disabled={busy}
              onClick={() => void issue(false)}
            >
              <Stamp aria-hidden="true" />
              Emite scrisoarea
            </Button>
          </>
        )}
      </div>
      {unfilled && currentDraft && (
        <Notice
          variant="warning"
          data-testid="sending-cover-letter-unfilled"
          action={
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="sending-cover-letter-issue-anyway"
              className="max-sm:h-11"
              disabled={busy}
              onClick={() => void issue(true)}
            >
              Emite oricum
            </Button>
          }
        >
          Scrisoarea mai are locuri marcate „{unfilledMark}”. După emitere, o poți tipări și
          completa de mână.
        </Notice>
      )}
      {error && (
        <Notice variant="destructive" data-testid="sending-cover-letter-error">
          {error}
        </Notice>
      )}
    </div>
  );
}
