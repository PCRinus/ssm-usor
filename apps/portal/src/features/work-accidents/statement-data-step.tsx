import { Trans, useLingui } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';
import { CircleCheck } from 'lucide-react';
import { useState } from 'react';

import { FactRows } from '@/components/facts';
import { StepHeading } from '@/components/focus-page';
import { romanianDayOf, useFormatDate, useFormatList } from '@/lib/format';

import { StatementCorrectionDialog } from './statement-correction-dialog';
import { ProblemText, type StatementStepProps, TextField } from './statement-fields';
import { eventTimeOf, isDeclaration, type PortalStatement } from './statement-values';

const withStop = (text: string) => (text.endsWith('.') ? text : `${text}.`);

export function StatementDataStep({
  participantId,
  organizationName,
  statement,
  values,
  change,
  problems,
  onConfirm,
  onContinue,
  onReported,
}: StatementStepProps & {
  participantId: string;
  organizationName: string;
  onConfirm: () => void;
  onReported: (statement: PortalStatement) => void;
}) {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();
  const formatList = useFormatList();
  const [correcting, setCorrecting] = useState(false);
  const { declarant, event } = statement;
  const day = formatDate(romanianDayOf(event.occurredAt));
  const time = eventTimeOf(event.occurredAt, i18n.locale);
  const involved = formatList(event.involved);
  const asked = (field: 'cnp' | 'birthDate' | 'profession') =>
    !isDeclaration(statement) && declarant[field] === null;

  return (
    <>
      <StepHeading
        replayCopy={false}
        title={<Trans>Sunt corecte datele tale?</Trans>}
        description={
          <span data-testid="statement-event">
            {withStop(
              event.place
                ? t`Evenimentul din ${day}, ora ${time}, ${event.place}`
                : t`Evenimentul din ${day}, ora ${time}`
            )}
            {event.involved.length > 0 && ' '}
            {event.involved.length === 1 && withStop(t`Implicat: ${involved}`)}
            {event.involved.length > 1 && withStop(t`Implicați: ${involved}`)}
          </span>
        }
      />
      <FactRows
        testId="statement-declarant"
        facts={[
          { label: t`Nume`, value: `${declarant.lastName} ${declarant.firstName}` },
          ...(declarant.cnp === null
            ? []
            : [
                {
                  label: t`CNP`,
                  value: <span className="tabular-nums">{declarant.cnp}</span>,
                },
              ]),
          ...(declarant.birthDate === null
            ? declarant.birthPlace === null
              ? []
              : [{ label: t`Localitatea nașterii`, value: declarant.birthPlace }]
            : [
                {
                  label: t`Data nașterii`,
                  value: [formatDate(declarant.birthDate), declarant.birthPlace]
                    .filter(Boolean)
                    .join(', '),
                },
              ]),
          ...(declarant.profession === null
            ? []
            : [{ label: t`Profesia`, value: declarant.profession }]),
          { label: t`Funcția`, value: declarant.jobTitle },
          { label: t`Angajator`, value: declarant.employer },
          ...(declarant.employedSince === null
            ? []
            : [{ label: t`Angajat din`, value: formatDate(declarant.employedSince) }]),
          ...(declarant.workplace === null
            ? []
            : [{ label: t`Locul de muncă`, value: declarant.workplace }]),
        ]}
      />
      {(asked('cnp') || asked('birthDate') || asked('profession')) && (
        <div className="grid gap-4" data-testid="statement-missing-fields">
          <p data-replay-copy>
            <Trans>Angajatorul nu are aceste date. Completează-le; rămân doar pe declarație.</Trans>
          </p>
          {asked('cnp') && (
            <TextField
              label={t`CNP`}
              testId="statement-missing-cnp"
              problem="cnp"
              problems={problems}
              inputMode="numeric"
              maxLength={13}
              value={values.missing.cnp ?? ''}
              onValue={(cnp) => change({ missing: { cnp } })}
            />
          )}
          {asked('birthDate') && (
            <TextField
              label={t`Data nașterii`}
              testId="statement-missing-birthDate"
              type="date"
              value={values.missing.birthDate ?? ''}
              onValue={(birthDate) => change({ missing: { birthDate } })}
            />
          )}
          {asked('profession') && (
            <TextField
              label={t`Profesia`}
              testId="statement-missing-profession"
              maxLength={200}
              value={values.missing.profession ?? ''}
              onValue={(profession) => change({ missing: { profession } })}
            />
          )}
        </div>
      )}
      {statement.correctionReportedAt && (
        <p data-testid="statement-correction-reported" className="flex items-start gap-2">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          <span data-replay-copy>
            <Trans>Am anunțat specialistul. Când corectează datele, le vezi aici.</Trans>
          </span>
        </p>
      )}
      <ProblemText problem="confirm" problems={problems} />
      <div className="grid gap-1.5">
        <Button
          type="button"
          data-replay-copy
          data-testid="statement-confirm"
          className="h-12 w-full text-base"
          onClick={onConfirm}
        >
          <Trans>Da, sunt corecte</Trans>
        </Button>
        {statement.correctionReportedAt && (
          <Button
            type="button"
            variant="secondary"
            data-replay-copy
            data-testid="statement-continue"
            className="mt-1.5 h-12 w-full border border-input text-base"
            onClick={onContinue}
          >
            <Trans>Scrie declarația până atunci</Trans>
          </Button>
        )}
        <Button
          type="button"
          variant="link"
          data-replay-copy
          data-testid="statement-correction"
          className="h-12 w-full text-base"
          onClick={() => setCorrecting(true)}
        >
          <Trans>Ceva nu e corect</Trans>
        </Button>
      </div>
      <StatementCorrectionDialog
        participantId={participantId}
        statementId={statement.id}
        organizationName={organizationName}
        open={correcting}
        onOpenChange={setCorrecting}
        onReported={onReported}
      />
    </>
  );
}
