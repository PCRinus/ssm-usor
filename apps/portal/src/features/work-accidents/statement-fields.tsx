import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { romanianCounties } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { cn } from '@ssm-usor/ui/lib/utils';
import { type ComponentProps, type ReactNode, useId } from 'react';

import type { PortalStatement, StatementProblem, StatementValues } from './statement-values';
import type { SaveState, StatementChange } from './use-statement-draft';

export type StatementStepProps = {
  statement: PortalStatement;
  values: StatementValues;
  change: StatementChange;
  problems: StatementProblem[];
  onContinue: () => void;
};

const problemMessages: Partial<Record<StatementProblem, MessageDescriptor>> = {
  text: msg`Scrie ce s-a întâmplat.`,
  idSeries: msg`Scrie seria cărții de identitate.`,
  idNumber: msg`Scrie numărul actului de identitate.`,
  cnp: msg`CNP-ul are 13 cifre.`,
  confirm: msg`Confirmă că datele tale sunt corecte sau spune ce nu e corect.`,
};
const requiredMessage = msg`Completează această rubrică.`;

export function ProblemText({
  problem,
  problems,
  id,
}: {
  problem: StatementProblem;
  problems: StatementProblem[];
  id?: string;
}) {
  const { i18n } = useLingui();
  if (!problems.includes(problem)) return null;
  return (
    <p id={id} data-replay-copy role="alert" className="text-sm text-destructive">
      {i18n._(problemMessages[problem] ?? requiredMessage)}
    </p>
  );
}

export function Field({
  id,
  label,
  className,
  children,
}: {
  id: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('grid min-w-0 content-start gap-1.5', className)}>
      <Label data-replay-copy htmlFor={id} className="text-[0.9375rem]">
        {label}
      </Label>
      {children}
    </div>
  );
}

export function TextField({
  label,
  testId,
  problem,
  problems = [],
  className,
  inputClassName,
  onValue,
  ...input
}: {
  label: string;
  testId: string;
  problem?: StatementProblem;
  problems?: StatementProblem[];
  className?: string;
  inputClassName?: string;
  value: string;
  onValue: (value: string) => void;
} & Pick<ComponentProps<'input'>, 'type' | 'inputMode' | 'maxLength' | 'aria-required'>) {
  const id = useId();
  const invalid = problem !== undefined && problems.includes(problem);
  return (
    <Field id={id} label={label} className={className}>
      <Input
        {...input}
        id={id}
        data-testid={testId}
        className={cn('h-12 px-3.5', inputClassName)}
        autoComplete="off"
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-problem` : undefined}
        onChange={(event) => onValue(event.target.value)}
      />
      {problem && <ProblemText id={`${id}-problem`} problem={problem} problems={problems} />}
    </Field>
  );
}

export function CountyField({
  label,
  testId,
  value,
  className,
  onValue,
}: {
  label: string;
  testId: string;
  value: string;
  className?: string;
  onValue: (county: string) => void;
}) {
  const { t } = useLingui();
  const id = useId();
  const listed = value === '' || romanianCounties.some((county) => county.name === value);
  return (
    <Field id={id} label={label} className={className}>
      <NativeSelect
        id={id}
        data-testid={testId}
        className="h-12 px-3.5"
        value={value}
        onChange={(event) => onValue(event.target.value)}
      >
        <NativeSelectOption value="">{t`Alege județul`}</NativeSelectOption>
        {!listed && <NativeSelectOption value={value}>{value}</NativeSelectOption>}
        {romanianCounties.map((county) => (
          <NativeSelectOption key={county.code} value={county.name}>
            {county.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );
}

export function ContinueButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <Button
      type="button"
      data-replay-copy
      data-testid="statement-continue"
      className="h-12 w-full text-base"
      onClick={onClick}
    >
      {children ?? <Trans>Continuă</Trans>}
    </Button>
  );
}

export function SaveStatus({ state }: { state: SaveState }) {
  if (state === 'idle') return null;
  return (
    <p
      role="status"
      data-replay-copy
      data-testid="statement-save-status"
      data-state={state}
      className={cn('text-sm', state === 'failed' ? 'text-destructive' : 'text-muted-foreground')}
    >
      {state === 'saving' ? (
        <Trans>Se salvează…</Trans>
      ) : state === 'saved' ? (
        <Trans>Salvat. Poți reveni oricând să continui.</Trans>
      ) : (
        <Trans>
          Nu am putut salva. Verifică conexiunea la internet; încercăm din nou când continui.
        </Trans>
      )}
    </p>
  );
}
