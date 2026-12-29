import {
  exposureLevelLabels,
  exposureLevels,
  isNotApplicableAnswer,
  notApplicableAnswer,
  type RiskSheetQuestion,
  type SheetBiologicalAgent,
  type SheetChemicalAgent,
  type SheetDust,
  unclassifiedBiologicalGroupLabel,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Plus, X } from 'lucide-react';
import type { ReactNode } from 'react';

import { Field } from '@/components/form-field';
import { Segmented } from '@/components/segmented';

import { type DraftValue, fieldId } from './risk-sheet-form';
import { type QuestionControl, riskSheetQuestionInfo } from './risk-sheet-questions';

export function RiskSheetField({
  question,
  value,
  disabled,
  error,
  before,
  aside,
  onChange,
}: {
  question: RiskSheetQuestion;
  value: DraftValue | undefined;
  disabled: boolean;
  error?: string;
  before?: string | null;
  aside?: ReactNode;
  onChange: (value: DraftValue) => void;
}) {
  const info = riskSheetQuestionInfo[question];
  const id = fieldId(question);
  const describedBy = error ? `${id}-error` : before ? `${id}-hint` : undefined;
  return (
    <Field
      id={id}
      label={info.label}
      mark={question === 'remarks' ? 'optional' : undefined}
      help={info.help}
      hint={before && `înainte: ${before}`}
      error={error ? { type: 'validate', message: error } : undefined}
      className="col-span-full"
    >
      <Control
        id={id}
        question={question}
        control={info.control}
        label={info.label}
        value={value ?? null}
        disabled={disabled}
        invalid={Boolean(error)}
        describedBy={describedBy}
        onChange={onChange}
      />
      {aside}
    </Field>
  );
}

function Control({
  id,
  question,
  control,
  label,
  value,
  disabled,
  invalid,
  describedBy,
  onChange,
}: {
  id: string;
  question: RiskSheetQuestion;
  control: QuestionControl;
  label: string;
  value: DraftValue;
  disabled: boolean;
  invalid: boolean;
  describedBy?: string;
  onChange: (value: DraftValue) => void;
}) {
  const testId = `risk-sheet-${question}`;
  switch (control.kind) {
    case 'yesNo':
      return (
        <Segmented
          id={id}
          name={id}
          label={label}
          options={[
            { value: 'yes', label: 'Da' },
            { value: 'no', label: 'Nu' },
          ]}
          value={value === true ? 'yes' : value === false ? 'no' : null}
          disabled={disabled}
          invalid={invalid}
          describedBy={describedBy}
          testIdPrefix={testId}
          onPick={(picked) => onChange(picked === 'yes')}
        />
      );
    case 'choice':
      return control.options.some((option) => option.label.length > 24) ? (
        <ChoiceList
          id={id}
          label={label}
          options={control.options}
          value={value === null ? null : String(value)}
          disabled={disabled}
          describedBy={describedBy}
          testId={testId}
          onPick={(picked) => onChange(question === 'shifts' ? Number(picked) : picked)}
        />
      ) : (
        <Segmented
          id={id}
          name={id}
          label={label}
          options={control.options}
          value={value === null ? null : String(value)}
          disabled={disabled}
          invalid={invalid}
          describedBy={describedBy}
          phone={control.phone}
          testIdPrefix={testId}
          onPick={(picked) => onChange(question === 'shifts' ? Number(picked) : picked)}
        />
      );
    case 'multi':
      return (
        <MultiChoice
          id={id}
          control={control}
          value={Array.isArray(value) ? (value as string[]) : null}
          disabled={disabled}
          describedBy={describedBy}
          testId={testId}
          onChange={onChange}
        />
      );
    case 'number':
      return (
        <div className="flex items-center gap-2">
          <Input
            id={id}
            data-testid={testId}
            inputMode="decimal"
            autoComplete="off"
            className="w-28 tabular-nums"
            value={typeof value === 'string' ? value : value === null ? '' : String(value)}
            disabled={disabled}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            onChange={(event) => onChange(event.target.value)}
          />
          <span className="text-sm text-muted-foreground">{control.unit}</span>
        </div>
      );
    case 'text': {
      const text = typeof value === 'string' ? value : '';
      const input = control.long ? (
        <Textarea
          id={id}
          data-testid={testId}
          rows={3}
          maxLength={control.max}
          placeholder={control.placeholder}
          value={text}
          disabled={disabled}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Input
          id={id}
          data-testid={testId}
          autoComplete="off"
          maxLength={control.max}
          placeholder={control.placeholder}
          value={text}
          disabled={disabled}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        />
      );
      if (!control.notApplicable) return input;
      return (
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-[1_1_16rem]">{input}</div>
          {!isNotApplicableAnswer(text) && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-0.5"
              data-testid={`${testId}-not-applicable`}
              aria-label={`${label}: nu este cazul`}
              disabled={disabled}
              onClick={() => onChange(notApplicableAnswer)}
            >
              Nu este cazul
            </Button>
          )}
        </div>
      );
    }
    case 'agents':
      return (
        <AgentList
          id={id}
          agent={control.agent}
          value={Array.isArray(value) ? (value as AgentRow[]) : null}
          disabled={disabled}
          testId={testId}
          onChange={onChange}
        />
      );
  }
}

function ChoiceList({
  id,
  label,
  options,
  value,
  disabled,
  describedBy,
  testId,
  onPick,
}: {
  id: string;
  label: string;
  options: readonly { value: string; label: string }[];
  value: string | null;
  disabled: boolean;
  describedBy?: string;
  testId: string;
  onPick: (value: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} aria-describedby={describedBy} className="grid gap-2">
      {options.map((option, index) => (
        <label key={option.value} className="flex items-start gap-2 text-sm">
          <input
            type="radio"
            id={(value === null ? index === 0 : option.value === value) ? id : undefined}
            name={id}
            value={option.value}
            data-testid={`${testId}-${option.value}`}
            className="mt-0.5 size-4 accent-primary"
            checked={value === option.value}
            disabled={disabled}
            onChange={() => onPick(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}

function CheckRow({
  id,
  checked,
  disabled,
  testId,
  describedBy,
  onChange,
  children,
}: {
  id: string;
  checked: boolean;
  disabled: boolean;
  testId: string;
  describedBy?: string;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id={id}
        data-testid={testId}
        checked={checked}
        disabled={disabled}
        aria-describedby={describedBy}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <Label htmlFor={id} className="font-normal">
        {children}
      </Label>
    </div>
  );
}

function MultiChoice({
  id,
  control,
  value,
  disabled,
  describedBy,
  testId,
  onChange,
}: {
  id: string;
  control: Extract<QuestionControl, { kind: 'multi' }>;
  value: string[] | null;
  disabled: boolean;
  describedBy?: string;
  testId: string;
  onChange: (value: DraftValue) => void;
}) {
  const ticked = value ?? [];
  const order = control.options.map((option) => option.value);
  const toggle = (option: string, checked: boolean) => {
    const next = checked ? [...ticked, option] : ticked.filter((item) => item !== option);
    onChange(next.length === 0 ? null : (order.filter((item) => next.includes(item)) as never));
  };
  const box = (option: { value: string; label: string }, index: number) => (
    <CheckRow
      key={option.value}
      id={index === 0 ? id : `${id}-${option.value}`}
      checked={ticked.includes(option.value)}
      disabled={disabled}
      describedBy={index === 0 ? describedBy : undefined}
      testId={`${testId}-${option.value}`}
      onChange={(checked) => toggle(option.value, checked)}
    >
      {option.label}
    </CheckRow>
  );
  const labelOf = (option: string) => control.options.find((item) => item.value === option)!;
  return (
    <div className="grid gap-3">
      {control.groups ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {control.groups.map((group, groupIndex) => (
            <fieldset key={group.label} className="grid content-start gap-2">
              <legend className="mb-2 text-sm text-muted-foreground">{group.label}</legend>
              {group.values.map((option, index) =>
                box(labelOf(option), groupIndex === 0 && index === 0 ? 0 : 1 + groupIndex + index)
              )}
            </fieldset>
          ))}
        </div>
      ) : (
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">{control.options.map(box)}</div>
      )}
      {control.none && (
        <CheckRow
          id={`${id}-none`}
          checked={value !== null && value.length === 0}
          disabled={disabled}
          testId={`${testId}-none`}
          onChange={(checked) => onChange(checked ? ([] as never) : null)}
        >
          {control.none}
        </CheckRow>
      )}
    </div>
  );
}

type AgentRow = SheetChemicalAgent | SheetBiologicalAgent | SheetDust;

const newAgent = (agent: 'chemical' | 'biological' | 'dust'): AgentRow =>
  agent === 'chemical'
    ? {
        name: '',
        exposure: 'not_measured',
        veryDangerous: false,
        carcinogenic: false,
        absorbedThroughSkin: false,
      }
    : agent === 'dust'
      ? { name: '', exposure: 'not_measured' }
      : { name: '', group: null };

const agentNames = {
  chemical: 'Agentul chimic',
  biological: 'Agentul biologic',
  dust: 'Pulberea',
} as const;

const chemicalFlags = [
  ['veryDangerous', 'foarte periculos'],
  ['carcinogenic', 'cancerigen'],
  ['absorbedThroughSkin', 'se absoarbe prin piele'],
] as const;

function AgentList({
  id,
  agent,
  value,
  disabled,
  testId,
  onChange,
}: {
  id: string;
  agent: 'chemical' | 'biological' | 'dust';
  value: AgentRow[] | null;
  disabled: boolean;
  testId: string;
  onChange: (value: DraftValue) => void;
}) {
  const rows = value ?? [];
  const none = value !== null && value.length === 0;
  const update = (index: number, row: AgentRow) =>
    onChange(rows.map((item, at) => (at === index ? row : item)) as never);
  const singular = agentNames[agent];
  return (
    <div className="grid gap-3">
      {rows.map((row, index) => (
        <div
          key={index}
          data-testid={`${testId}-row`}
          className={cn('grid gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_14rem_auto]')}
        >
          <Input
            id={index === 0 ? id : undefined}
            aria-label={`${singular}, denumirea`}
            data-testid={`${testId}-name`}
            autoComplete="off"
            maxLength={200}
            value={row.name}
            disabled={disabled}
            onChange={(event) => update(index, { ...row, name: event.target.value })}
          />
          {'exposure' in row ? (
            <NativeSelect
              aria-label={`${singular}, expunerea`}
              data-testid={`${testId}-exposure`}
              value={row.exposure}
              disabled={disabled}
              onChange={(event) =>
                update(index, { ...row, exposure: event.target.value as typeof row.exposure })
              }
            >
              {exposureLevels.map((level) => (
                <NativeSelectOption key={level} value={level}>
                  {exposureLevelLabels[level]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          ) : (
            <NativeSelect
              aria-label={`${singular}, grupa`}
              data-testid={`${testId}-group`}
              value={row.group === null ? '' : String(row.group)}
              disabled={disabled}
              onChange={(event) =>
                update(index, {
                  ...row,
                  group: event.target.value === '' ? null : Number(event.target.value),
                })
              }
            >
              <NativeSelectOption value="">
                grupa {unclassifiedBiologicalGroupLabel}
              </NativeSelectOption>
              {[1, 2, 3, 4].map((group) => (
                <NativeSelectOption key={group} value={String(group)}>
                  grupa {group}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Scoate ${row.name || 'rândul'}`}
            disabled={disabled}
            onClick={() => {
              const next = rows.filter((_, at) => at !== index);
              onChange(next.length === 0 ? null : (next as never));
            }}
          >
            <X aria-hidden="true" />
          </Button>
          {'veryDangerous' in row && (
            <div className="flex flex-wrap gap-x-4 gap-y-2 sm:col-span-3">
              {chemicalFlags.map(([flag, flagLabel]) => (
                <CheckRow
                  key={flag}
                  id={`${id}-${index}-${flag}`}
                  checked={row[flag]}
                  disabled={disabled}
                  testId={`${testId}-${flag}`}
                  onChange={(checked) => update(index, { ...row, [flag]: checked })}
                >
                  {flagLabel}
                </CheckRow>
              ))}
            </div>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {!none && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid={`${testId}-add`}
            disabled={disabled}
            onClick={() => onChange([...rows, newAgent(agent)] as never)}
          >
            <Plus aria-hidden="true" />
            Adaugă
          </Button>
        )}
        {rows.length === 0 && (
          <CheckRow
            id={`${id}-none`}
            checked={none}
            disabled={disabled}
            testId={`${testId}-none`}
            onChange={(checked) => onChange(checked ? ([] as never) : null)}
          >
            nu este cazul
          </CheckRow>
        )}
      </div>
    </div>
  );
}
