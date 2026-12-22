import { Trans, useLingui } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Link } from '@tanstack/react-router';
import { FileText, LoaderCircle, PenLine } from 'lucide-react';
import type { ReactNode } from 'react';

import type { TestAttemptOutcome } from '@/api/generated/api';
import { DocumentRow } from '@/components/document-opening';
import { StepHeading, SuccessBadge } from '@/components/focus-page';
import { Rows } from '@/components/rows';

import { type TestResult, useTestSheetOpening } from './use-test-sheet-opening';

function ResultFrame({ passed, children }: { passed: boolean; children: ReactNode }) {
  return (
    <div
      className="ph-no-capture grid gap-5"
      data-no-replay
      data-testid="test-result"
      data-passed={passed}
    >
      {children}
    </div>
  );
}

function Score({ outcome: { score: correct, total } }: { outcome: TestAttemptOutcome }) {
  return (
    <span data-testid="test-score">
      <Trans>
        {correct} din {total} răspunsuri corecte.
      </Trans>
    </span>
  );
}

export function PassedResult({
  participantId,
  outcome,
  result,
}: {
  participantId: string;
  outcome: TestAttemptOutcome;
  /** Missing until the results, asked for again after the pass, come back with it. */
  result: TestResult | undefined;
}) {
  const { t } = useLingui();
  // The pass draws the sheet up; one it could not is drawn when it is opened from Documente.
  const sheetMissing = result?.sheet.available === false;
  return (
    <ResultFrame passed>
      <SuccessBadge />
      <StepHeading
        replayCopy={false}
        title={<Trans>Ai promovat testul</Trans>}
        description={
          <>
            <Score outcome={outcome} />{' '}
            {sheetMissing ? (
              <Trans>Fișa de test nu e gata încă. O găsești la Documente.</Trans>
            ) : (
              <Trans>Mai e un pas: semnezi fișa de test.</Trans>
            )}
          </>
        }
      />
      {result?.sheet.available && <TestSheetRow participantId={participantId} result={result} />}
      <div className="grid gap-1.5">
        <Button asChild className="h-12 text-base">
          {sheetMissing ? (
            <Link to="/documente" data-testid="test-result-documents">
              <Trans>Mergi la Documente</Trans>
            </Link>
          ) : (
            <Link to="/semneaza" replace data-testid="test-result-sign">
              <PenLine aria-hidden="true" className="size-4.5" />
              {t`Semnează fișa de test`}
            </Link>
          )}
        </Button>
        <Button asChild variant="link" className="h-12 text-base">
          <Link to="/" data-testid="test-result-later">
            <Trans>Mai târziu</Trans>
          </Link>
        </Button>
      </div>
    </ResultFrame>
  );
}

function TestSheetRow({ participantId, result }: { participantId: string; result: TestResult }) {
  const { t } = useLingui();
  const opening = useTestSheetOpening(participantId, result);
  return (
    <Rows>
      <DocumentRow
        opening={opening}
        icon={FileText}
        title={t`Fișa de test`}
        description={t`Întrebările și răspunsurile tale`}
        testId="test-result-sheet"
      />
    </Rows>
  );
}

export function FailedResult({
  outcome,
  retaking,
  retakeFailure,
  onRetake,
  onStudy,
}: {
  outcome: TestAttemptOutcome;
  retaking: boolean;
  retakeFailure: string | null;
  onRetake: () => void;
  onStudy: () => void;
}) {
  const { t } = useLingui();
  return (
    <ResultFrame passed={false}>
      <StepHeading
        replayCopy={false}
        title={<Trans>Nu ai promovat de data aceasta</Trans>}
        description={
          <>
            <Score outcome={outcome} />{' '}
            <Trans>Întrebările și ordinea răspunsurilor se schimbă la fiecare încercare.</Trans>
          </>
        }
      />
      {outcome.mistakes.length > 0 && (
        <section aria-labelledby="test-mistakes-title" className="grid gap-2.5">
          <h2 id="test-mistakes-title" className="text-lg font-semibold">
            <Trans>Unde ai greșit</Trans>
          </h2>
          <Rows>
            {outcome.mistakes.map((mistake) => {
              const number = mistake.index + 1;
              return (
                <li
                  key={mistake.index}
                  data-testid="test-mistake"
                  className="grid gap-1 px-4 py-3.5 wrap-anywhere"
                >
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {t`Întrebarea ${number}`}
                  </p>
                  <p className="leading-snug font-medium">{mistake.text}</p>
                  {mistake.explanation && (
                    <p data-testid="test-mistake-explanation" className="text-[0.9375rem]">
                      {mistake.explanation}
                    </p>
                  )}
                </li>
              );
            })}
          </Rows>
        </section>
      )}
      {retakeFailure && (
        <Notice variant="destructive" data-testid="test-start-error">
          {retakeFailure}
        </Notice>
      )}
      <div className="grid gap-1.5">
        <Button
          data-testid="test-retake"
          className="h-12 text-base"
          disabled={retaking}
          onClick={onRetake}
        >
          {retaking && <LoaderCircle aria-hidden="true" className="animate-spin" />}
          <Trans>Reia testul</Trans>
        </Button>
        <Button
          variant="link"
          data-testid="test-study"
          className="h-12 text-base"
          onClick={onStudy}
        >
          <Trans>Recitește ce trebuie să știi</Trans>
        </Button>
      </div>
    </ResultFrame>
  );
}
