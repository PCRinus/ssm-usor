import { fiamCodeLists } from '@ssm-usor/contracts/fiam-codes';
import { Input } from '@ssm-usor/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Controller, type useForm } from 'react-hook-form';

import { DatePicker } from '@/components/date-picker';
import { Field } from '@/components/form-field';

type InvalidityValues = {
  invalidityGrade: string;
  invalidityDecisionNumber: string;
  invalidityDecisionDate: string;
};

export function InvalidityFields<Values extends InvalidityValues>({
  form,
  busy,
}: {
  form: ReturnType<typeof useForm<Values>>;
  busy: boolean;
}) {
  const typed = form as unknown as ReturnType<typeof useForm<InvalidityValues>>;
  const dateError = typed.formState.errors.invalidityDecisionDate;
  return (
    <>
      <Field id="fiam-invalidityGrade" label="Gradul de invaliditate">
        <NativeSelect
          id="fiam-invalidityGrade"
          data-testid="fiam-invalidityGrade"
          disabled={busy}
          {...typed.register('invalidityGrade')}
        >
          <NativeSelectOption value="">Alege</NativeSelectOption>
          {fiamCodeLists.invalidityGrade.map((option) => (
            <NativeSelectOption key={option.code} value={option.code}>
              {option.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Field id="fiam-invalidityDecisionNumber" label="Numărul deciziei de invaliditate">
        <Input
          id="fiam-invalidityDecisionNumber"
          data-testid="fiam-invalidityDecisionNumber"
          autoComplete="off"
          disabled={busy}
          {...typed.register('invalidityDecisionNumber')}
        />
      </Field>
      <Field
        id="fiam-invalidityDecisionDate"
        label="Data deciziei de invaliditate"
        error={dateError}
      >
        <Controller
          control={typed.control}
          name="invalidityDecisionDate"
          render={({ field }) => (
            <DatePicker
              id="fiam-invalidityDecisionDate"
              testId="fiam-invalidityDecisionDate"
              value={field.value}
              disabled={busy}
              invalid={Boolean(dateError)}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </Field>
    </>
  );
}
