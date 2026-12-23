import { Trans, useLingui } from '@lingui/react/macro';
import { maxWorkAccidentStatementText } from '@ssm-usor/contracts';
import { Textarea } from '@ssm-usor/ui/components/textarea';

import { StepHeading } from '@/components/focus-page';

import { ContinueButton, ProblemText, type StatementStepProps } from './statement-fields';
import { isDeclaration } from './statement-values';

export function StatementStoryStep({
  statement,
  values,
  change,
  problems,
  onContinue,
}: StatementStepProps) {
  const { t } = useLingui();
  const invalid = problems.includes('text');
  return (
    <>
      <StepHeading
        title={<Trans>Ce s-a întâmplat?</Trans>}
        description={
          isDeclaration(statement) ? (
            <Trans>
              Scrie cu cuvintele tale când și unde te-ai accidentat, ce făceai și cum s-a întâmplat.
            </Trans>
          ) : (
            <Trans>
              Scrie cu cuvintele tale ce ai văzut sau ce ai făcut: unde erai, ce s-a întâmplat și în
              ce ordine.
            </Trans>
          )
        }
      />
      <div className="grid gap-1.5">
        <Textarea
          data-testid="statement-text"
          aria-label={t`Ce s-a întâmplat`}
          className="min-h-72 p-3.5 text-base/relaxed md:text-base/relaxed"
          maxLength={maxWorkAccidentStatementText}
          value={values.statementText}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? 'statement-text-problem' : undefined}
          onChange={(event) => change({ statementText: event.target.value })}
        />
        <ProblemText id="statement-text-problem" problem="text" problems={problems} />
      </div>
      <ContinueButton onClick={onContinue}>
        <Trans>Citește declarația întreagă</Trans>
      </ContinueButton>
    </>
  );
}
