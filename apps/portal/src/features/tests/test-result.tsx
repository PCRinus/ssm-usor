import { Trans, useLingui } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Link } from '@tanstack/react-router';
import { FileText, LoaderCircle, PenLine } from 'lucide-react';
import type { ReactNode } from 'react';

import type { TestAttemptOutcome } from '@/api/generated/api';
import { DocumentRow } from '@/components/document-opening';
import { StepHeading, SuccessBadge } from '@/components/focus-page';
import { Rows, Section } from '@/components/rows';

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

function Score({ outcome }: { outcome: TestAttemptOutcome }) {
  return (
    <span data-testid="test-score">
      <Trans>
        {outcome.score} din {outcome.total} răspunsuri corecte.
      </Trans>
    </span>
  );
}

export function PassedResult({
  participantId,
  outcome,
  result,
  refreshing,
}: {
  participantId: string;
  outcome: TestAttemptOutcome;
  /** Missing until the results, asked for again after the pass, come back with it. */
  result: TestResult | undefined;
  refreshing: boolean;
}) {
  const loading = !result && refreshing;
  // The pass draws the sheet up; one it could not is drawn when it is opened from Documente.
  const available = result?.sheet.available === true;
  // A worker who went back to signing by hand gets no request for the sheet.
  const toSign = available && result.sheet.signed.trainee === 'pending';
  return (
    <ResultFrame passed>
      <SuccessBadge />
      <StepHeading
        replayCopy={false}
        title={<Trans>Ai promovat testul</Trans>}
        description={
          <>
            <Score outcome={outcome} />{' '}
            {loading ? null : toSign ? (
              <Trans>Mai e un pas: semnezi fișa de test.</Trans>
            ) : available ? (
              <Trans>Fișa de test o semnezi pe hârtie.</Trans>
            ) : (
              <Trans>Fișa de test nu e gata încă. O găsești la Documente.</Trans>
            )}
          </>
        }
      />
      {available && <TestSheetRow participantId={participantId} result={result} />}
      <div className="grid gap-1.5">
        {loading ? (
          <Button disabled className="h-12 text-base" data-testid="test-result-loading">
            <LoaderCircle aria-hidden="true" className="animate-spin" />
            <Trans>Se pregătește fișa…</Trans>
          </Button>
        ) : (
          <Button asChild className="h-12 text-base">
            {toSign ? (
              <Link
                to="/semneaza"
                search={{ test: result.id }}
                replace
                data-testid="test-result-sign"
              >
                <PenLine aria-hidden="true" className="size-4.5" />
                <Trans>Semnează fișa de test</Trans>
              </Link>
            ) : available ? (
              <Link to="/" data-testid="test-result-home">
                <Trans>Înapoi la Acasă</Trans>
              </Link>
            ) : (
              <Link to="/documente" data-testid="test-result-documents">
                <Trans>Mergi la Documente</Trans>
              </Link>
            )}
          </Button>
        )}
        {(toSign || !available) && (
          <Button asChild variant="link" className="h-12 text-base">
            <Link to="/" data-testid="test-result-later">
              <Trans>Mai târziu</Trans>
            </Link>
          </Button>
        )}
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
            <Trans>Întrebările și răspunsurile sunt amestecate din nou la fiecare încercare.</Trans>
          </>
        }
      />
      {outcome.mistakes.length > 0 && (
        <Section title={t`Unde ai greșit`} replayCopy={false}>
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
        </Section>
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
