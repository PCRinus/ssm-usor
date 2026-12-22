import { Trans, useLingui } from '@lingui/react/macro';
import { decodeCnp } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import { LoaderCircle } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { FactRows } from '@/components/facts';
import { StepHeading } from '@/components/focus-page';
import { cardClass } from '@/components/page';
import { rowClass, RowContent, Rows, Section } from '@/components/rows';
import { useFormatConjunction, useFormatDate } from '@/lib/format';

import {
  cnpPattern,
  isDeclaration,
  type PortalStatement,
  type StatementStep,
  type StatementValues,
  stepsOf,
} from './statement-values';

export function StatementReadStep({
  statement,
  values,
  starting,
  startError,
  onSign,
  onChangeStep,
}: {
  statement: PortalStatement;
  values: StatementValues;
  starting: boolean;
  startError: ReactNode;
  onSign: () => void;
  onChangeStep: (step: StatementStep) => void;
}) {
  const { t } = useLingui();
  const [choosing, setChoosing] = useState(false);
  const facts = useFactsOf(statement, values);
  const stepTitles: Record<Exclude<StatementStep, 'read'>, string> = {
    data: t`Datele tale`,
    identity: t`Actul de identitate`,
    home: t`Părinții și domiciliul`,
    story: t`Ce s-a întâmplat`,
  };

  return (
    <>
      <StepHeading
        title={<Trans>Citește declarația</Trans>}
        description={
          isDeclaration(statement) ? (
            <Trans>Așa o primește angajatorul. După ce semnezi, nu o mai poți schimba.</Trans>
          ) : statement.form === 'minor' ? (
            <Trans>
              Așa o primește specialistul care a cerut-o. După ce semnezi, nu o mai poți schimba.
            </Trans>
          ) : (
            <Trans>
              Așa o primește comisia de cercetare. După ce semnezi, nu o mai poți schimba.
            </Trans>
          )
        }
      />
      <Section title={stepTitles.story}>
        <p
          data-testid="statement-read-text"
          className={cn(cardClass, 'p-4 leading-relaxed whitespace-pre-wrap wrap-anywhere')}
        >
          {values.statementText.trim()}
        </p>
      </Section>
      <Section title={stepTitles.data}>
        <FactRows testId="statement-read-facts" facts={facts} />
      </Section>
      {startError}
      <div className="grid gap-1.5">
        {!statement.signing.blocked && (
          <Button
            type="button"
            data-replay-copy
            data-testid="statement-sign"
            className="h-12 w-full text-base"
            disabled={starting}
            onClick={onSign}
          >
            {starting && <LoaderCircle aria-hidden="true" className="animate-spin" />}
            {starting
              ? t`Se trimite…`
              : statement.signing.channel === 'sms'
                ? t`Trimite codul prin SMS`
                : t`Trimite codul pe email`}
          </Button>
        )}
        <Button
          type="button"
          variant="link"
          data-replay-copy
          data-testid="statement-change"
          className="h-12 w-full text-base"
          aria-expanded={choosing}
          disabled={starting}
          onClick={() => setChoosing(!choosing)}
        >
          <Trans>Schimbă ceva</Trans>
        </Button>
        {choosing && !starting && (
          <Rows>
            {stepsOf(statement).map(
              (step, index) =>
                step !== 'read' && (
                  <li key={step} data-replay-copy>
                    <button
                      type="button"
                      // The list opens under the last button of the page, often out of sight.
                      autoFocus={index === 0}
                      data-testid={`statement-change-${step}`}
                      className={rowClass}
                      onClick={() => onChangeStep(step)}
                    >
                      <RowContent title={stepTitles[step]} />
                    </button>
                  </li>
                )
            )}
          </Rows>
        )}
      </div>
    </>
  );
}

// As the document takes it when the record has none: what the worker wrote, then the CNP's.
function birthDateOf(recordCnp: string | null, missing: StatementValues['missing']) {
  if (missing.birthDate) return missing.birthDate;
  const cnp = recordCnp ?? missing.cnp?.trim() ?? '';
  const decoded = cnpPattern.test(cnp) ? decodeCnp(cnp).birthDate : null;
  // A CNP is kept with only its length checked, and its month may not exist.
  return decoded && !Number.isNaN(Date.parse(decoded)) ? decoded : null;
}

function useFactsOf(
  statement: PortalStatement,
  values: StatementValues
): { label: string; value: ReactNode }[] {
  const { t } = useLingui();
  const formatDate = useFormatDate();
  const conjunction = useFormatConjunction();
  const { declarant } = statement;
  const { domicile, missing } = values;
  const birthDate = birthDateOf(declarant.cnp, missing);
  const none = t`nu e cazul`;
  const name = { label: t`Nume`, value: `${declarant.lastName} ${declarant.firstName}` };
  if (isDeclaration(statement)) {
    return [
      name,
      { label: t`Angajator`, value: declarant.employer },
      { label: t`Funcția`, value: declarant.jobTitle },
    ];
  }

  const father = values.parentOne.trim();
  const mother = values.parentTwo.trim();
  const series = values.idSeries.trim();
  const number = values.idNumber.trim();
  const part = (value: string, text: (value: string) => string) =>
    value.trim() === '' ? [] : [text(value.trim())];
  const street = [
    ...part(domicile.street, (value) => value),
    ...part(domicile.number, (value) => t`nr. ${value}`),
  ].join(' ');
  const address = [
    street,
    ...part(domicile.block, (value) => t`bl. ${value}`),
    ...part(domicile.entrance, (value) => t`sc. ${value}`),
    ...part(domicile.floor, (value) => t`et. ${value}`),
    ...part(domicile.apartment, (value) => t`ap. ${value}`),
    ...part(domicile.locality, (value) => value),
    ...part(domicile.sector, (value) => t`sector ${value}`),
    ...part(domicile.county, (value) => value),
  ]
    .filter(Boolean)
    .join(', ');
  const emptyParts = [
    { value: domicile.county, name: t`județ` },
    { value: domicile.locality, name: t`localitate` },
    { value: domicile.street, name: t`stradă` },
    { value: domicile.number, name: t`număr` },
    { value: domicile.block, name: t`bloc` },
    { value: domicile.entrance, name: t`scară` },
    { value: domicile.floor, name: t`etaj` },
    { value: domicile.apartment, name: t`ap.` },
  ]
    .filter(({ value }) => value.trim() === '')
    .map((empty) => empty.name)
    .join(', ');

  return [
    name,
    ...(declarant.cnp === null ? [{ label: t`CNP`, value: missing.cnp?.trim() || null }] : []),
    ...(declarant.birthDate === null
      ? [{ label: t`Data nașterii`, value: birthDate ? formatDate(birthDate) : null }]
      : []),
    ...(declarant.birthPlace === null
      ? [{ label: t`Localitatea nașterii`, value: missing.birthPlace?.trim() || none }]
      : []),
    { label: t`Județul nașterii`, value: values.birthCounty || none },
    ...(declarant.profession === null
      ? [{ label: t`Profesia`, value: missing.profession?.trim() || none }]
      : []),
    {
      label: t`Actul de identitate`,
      value:
        values.idType === 'ci'
          ? t`CI, seria ${series}, nr. ${number}`
          : values.idType === 'passport'
            ? t`Pașaport, nr. ${number}`
            : t`Permis de ședere, nr. ${number}`,
    },
    { label: t`Eliberat de`, value: values.idIssuer.trim() || none },
    { label: t`Eliberat la`, value: values.idIssuedOn ? formatDate(values.idIssuedOn) : none },
    ...(father && mother
      ? [{ label: t`Părinții`, value: conjunction([father, mother]) }]
      : father || mother
        ? [
            { label: t`Prenumele tatălui`, value: father || none },
            { label: t`Prenumele mamei`, value: mother || none },
          ]
        : [{ label: t`Părinții`, value: none }]),
    { label: t`Domiciliul`, value: address || none },
    ...(address && emptyParts
      ? [{ label: emptyParts[0]!.toLocaleUpperCase() + emptyParts.slice(1), value: none }]
      : []),
  ];
}
