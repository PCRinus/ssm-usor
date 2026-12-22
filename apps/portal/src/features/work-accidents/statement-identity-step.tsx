import { Trans, useLingui } from '@lingui/react/macro';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { IdCard } from 'lucide-react';
import { useId } from 'react';

import { StepHeading } from '@/components/focus-page';

import { ContinueButton, Field, type StatementStepProps, TextField } from './statement-fields';
import { StatementIdPhoto, type StatementIdReadFields } from './statement-id-photo';
import type { IdDocumentType } from './statement-values';

export function StatementIdentityStep({
  participantId,
  statement,
  values,
  change,
  problems,
  photoKept,
  beforeRead,
  onRead,
  onLimitReached,
  onContinue,
}: StatementStepProps & {
  participantId: string;
  photoKept: boolean;
  beforeRead: () => Promise<boolean>;
  onRead: (fields: StatementIdReadFields) => void;
  onLimitReached: () => void;
}) {
  const { t } = useLingui();
  const typeId = useId();
  const ci = values.idType === 'ci';
  const canRead = ci && statement.idReadsRemaining > 0;

  const fields = (
    <>
      <div className="flex gap-3">
        {ci && (
          <TextField
            label={t`Seria`}
            testId="statement-id-series"
            className="flex-1"
            inputClassName="uppercase"
            problem="idSeries"
            problems={problems}
            maxLength={20}
            aria-required
            value={values.idSeries}
            onValue={(series) => change({ idSeries: series.toUpperCase() })}
          />
        )}
        <TextField
          label={t`Numărul`}
          testId="statement-id-number"
          className="flex-1"
          inputClassName="tabular-nums"
          problem="idNumber"
          problems={problems}
          maxLength={30}
          aria-required
          value={values.idNumber}
          onValue={(idNumber) => change({ idNumber })}
        />
      </div>
      <TextField
        label={t`Eliberat de`}
        testId="statement-id-issuer"
        problem="idIssuer"
        problems={problems}
        maxLength={200}
        aria-required={ci}
        value={values.idIssuer}
        onValue={(idIssuer) => change({ idIssuer })}
      />
      <TextField
        label={t`Eliberat la`}
        testId="statement-id-issued-on"
        type="date"
        problem="idIssuedOn"
        problems={problems}
        aria-required={ci}
        value={values.idIssuedOn}
        onValue={(idIssuedOn) => change({ idIssuedOn })}
      />
      {!ci && <EmptyFieldsHint />}
    </>
  );

  return (
    <div className="grid gap-5" data-testid="statement-id-block">
      <StepHeading
        title={<Trans>Actul de identitate</Trans>}
        description={
          canRead ? (
            <Trans>Fotografiază actul și completăm noi câmpurile. Tu doar verifici.</Trans>
          ) : (
            <Trans>Completează datele de pe act.</Trans>
          )
        }
      />
      <Field id={typeId} label={t`Tipul actului`}>
        <NativeSelect
          id={typeId}
          data-testid="statement-id-type"
          className="h-12 px-3.5"
          value={values.idType}
          onChange={(event) => change({ idType: event.target.value as IdDocumentType })}
        >
          <NativeSelectOption value="ci">{t`Carte de identitate (buletin)`}</NativeSelectOption>
          <NativeSelectOption value="passport">{t`Pașaport`}</NativeSelectOption>
          <NativeSelectOption value="residence_permit">{t`Permis de ședere`}</NativeSelectOption>
        </NativeSelect>
      </Field>
      {ci ? (
        <StatementIdPhoto
          participantId={participantId}
          statementId={statement.id}
          remainingReads={statement.idReadsRemaining}
          beforeRead={beforeRead}
          onRead={onRead}
          onLimitReached={onLimitReached}
        >
          {fields}
        </StatementIdPhoto>
      ) : (
        fields
      )}
      {photoKept && (
        <p data-testid="statement-id-photo-kept" className="flex items-center gap-2 text-sm">
          <IdCard aria-hidden="true" className="size-5 shrink-0 text-primary" />
          <span data-replay-copy>
            <Trans>Poza actului e păstrată cu declarația.</Trans>
          </span>
        </p>
      )}
      <ContinueButton onClick={onContinue} />
    </div>
  );
}

export function EmptyFieldsHint() {
  return (
    <p data-replay-copy className="text-[0.9375rem] text-muted-foreground">
      <Trans>Lasă gol ce nu e cazul. La sfârșit vezi tot ce declari.</Trans>
    </p>
  );
}
