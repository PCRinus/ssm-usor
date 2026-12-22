import { Trans, useLingui } from '@lingui/react/macro';

import { StepHeading } from '@/components/focus-page';

import {
  ContinueButton,
  CountyField,
  type StatementStepProps,
  TextField,
} from './statement-fields';
import { EmptyFieldsHint } from './statement-identity-step';
import type { DomicilePart } from './statement-values';

const bucharest = 'București';

export function StatementHomeStep({ statement, values, change, onContinue }: StatementStepProps) {
  const { t } = useLingui();
  const { domicile } = values;
  const home = (part: DomicilePart, label: string, className?: string) => (
    <TextField
      label={label}
      testId={`statement-domicile-${part}`}
      className={className}
      maxLength={part === 'street' || part === 'locality' ? 200 : part === 'sector' ? 10 : 20}
      value={domicile[part]}
      onValue={(value) => change({ domicile: { ...domicile, [part]: value } })}
    />
  );

  return (
    <>
      <StepHeading title={<Trans>Părinții și domiciliul</Trans>} />
      <div className="flex items-end gap-3">
        <TextField
          label={t`Prenumele tatălui`}
          testId="statement-parent-one"
          className="flex-1"
          maxLength={100}
          value={values.parentOne}
          onValue={(parentOne) => change({ parentOne })}
        />
        <TextField
          label={t`Prenumele mamei`}
          testId="statement-parent-two"
          className="flex-1"
          maxLength={100}
          value={values.parentTwo}
          onValue={(parentTwo) => change({ parentTwo })}
        />
      </div>
      {statement.declarant.birthPlace === null && (
        <TextField
          label={t`Localitatea nașterii`}
          testId="statement-missing-birthPlace"
          maxLength={200}
          value={values.missing.birthPlace ?? ''}
          onValue={(birthPlace) => change({ missing: { birthPlace } })}
        />
      )}
      <CountyField
        label={t`Județul nașterii`}
        testId="statement-birth-county"
        value={values.birthCounty}
        onValue={(birthCounty) => change({ birthCounty })}
      />
      <div
        role="group"
        aria-label={t`Domiciliul`}
        className="grid gap-5"
        data-testid="statement-domicile"
      >
        <div className="flex gap-3">
          <CountyField
            label={t`Județul`}
            testId="statement-domicile-county"
            className="flex-1"
            value={domicile.county}
            onValue={(county) => change({ domicile: { ...domicile, county } })}
          />
          {home('locality', t`Localitatea`, 'flex-1')}
        </div>
        <div className="flex gap-3">
          {home('street', t`Strada`, 'flex-1')}
          {home('number', t`Numărul`, 'w-22.5')}
        </div>
        {(domicile.county === bucharest || domicile.sector !== '') && home('sector', t`Sectorul`)}
        <div className="grid grid-cols-4 gap-3">
          {home('block', t`Bloc`)}
          {home('entrance', t`Scară`)}
          {home('floor', t`Etaj`)}
          {home('apartment', t`Ap.`)}
        </div>
      </div>
      <EmptyFieldsHint />
      <ContinueButton onClick={onContinue} />
    </>
  );
}
