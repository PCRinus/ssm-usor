import { unfilledMark } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Download, FilePlus2, Stamp } from 'lucide-react';
import { useState } from 'react';

import {
  caseDocumentFailure,
  findCaseDocument,
  isUnfilled,
  revisionsOf,
  useCaseDocumentActions,
  useCaseDocuments,
} from './case-documents';
import type { AccidentCase, AccidentStep } from './steps/step-parts';

export function CoverLetter({
  accident,
  step,
  busy: saving,
  planned,
  onIssued,
}: {
  accident: AccidentCase;
  step: AccidentStep;
  busy: boolean;
  planned: { recipient: string; documentRevisionIds: string[]; evidenceFileIds: string[] };
  onIssued: (revisionId: string) => void;
}) {
  const documents = useCaseDocuments(accident);
  const letter = findCaseDocument(documents.data, 'accident_cover_letter');
  const { draft } = revisionsOf(letter);
  const actions = useCaseDocumentActions(accident);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unfilled, setUnfilled] = useState(false);
  const disabled = busy || saving;
  const letterIds = new Set(letter?.revisions.map(({ id }) => id));

  async function attempt(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      if (isUnfilled(cause)) setUnfilled(true);
      else setError(caseDocumentFailure(cause, fallback));
    } finally {
      setBusy(false);
    }
  }

  const generate = () =>
    attempt(async () => {
      setUnfilled(false);
      await actions.generate('accident_cover_letter', {
        sending: {
          type: 'planned',
          step: step.step,
          recipient: planned.recipient,
          ...(step.victimId ? { victimId: step.victimId } : {}),
          documentRevisionIds: planned.documentRevisionIds.filter((id) => !letterIds.has(id)),
          evidenceFileIds: planned.evidenceFileIds,
        },
      });
      toast.success('Scrisoarea de însoțire a fost generată.');
    }, 'Nu am putut genera scrisoarea de însoțire. Încearcă din nou.');

  const issue = (acceptUnfilled: boolean) =>
    attempt(async () => {
      if (!letter || !draft) return;
      const { document } = await actions.issue(letter, draft.id, acceptUnfilled);
      setUnfilled(false);
      const issued = revisionsOf(document).issued;
      if (issued) onIssued(issued.id);
      toast.success('Scrisoarea de însoțire a fost emisă și bifată la documente.');
    }, 'Nu am putut emite scrisoarea de însoțire. Încearcă din nou.');

  return (
    <div data-testid="sending-cover-letter" className="grid gap-2 text-sm sm:col-span-2">
      <p className="font-medium">Scrisoarea de însoțire</p>
      <p className="text-muted-foreground">
        {draft
          ? 'Ciorna e gata. Emite-o ca să o trimiți cu celelalte documente.'
          : 'Se completează cu documentele și probele bifate mai sus și jos.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          data-testid="sending-cover-letter-generate"
          className="max-sm:w-full"
          disabled={disabled}
          onClick={() => void generate()}
        >
          <FilePlus2 aria-hidden="true" />
          {draft ? 'Generează din nou' : 'Generează scrisoarea'}
        </Button>
        {letter && draft && (
          <>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="sending-cover-letter-download"
              className="max-sm:flex-1"
              disabled={disabled}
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
              className="max-sm:flex-1"
              disabled={disabled}
              onClick={() => void issue(false)}
            >
              <Stamp aria-hidden="true" />
              Emite scrisoarea
            </Button>
          </>
        )}
      </div>
      {unfilled && (
        <Notice
          variant="warning"
          data-testid="sending-cover-letter-unfilled"
          action={
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="sending-cover-letter-issue-anyway"
              disabled={disabled}
              onClick={() => void issue(true)}
            >
              Emite oricum
            </Button>
          }
        >
          Scrisoarea mai are locuri marcate „{unfilledMark}”, de completat de mână. Emite-o așa, sau
          descarc-o și completeaz-o întâi.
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
