import { workAccidentKinds } from '@ssm-usor/contracts';
import { Input } from '@ssm-usor/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import type { ReactNode } from 'react';
import { Controller, type UseFormReturn } from 'react-hook-form';

import { replayMask } from '@/app/observability/replay-masking';
import { DatePicker } from '@/components/date-picker';
import { Field } from '@/components/form-field';
import { CountyCombobox } from '@/features/clients/county-combobox';
import { todayIso } from '@/lib/dates';

import type { EventDetailsValues } from './intake-schema';
import { kindLabels } from './work-accident-labels';

type EventForm = UseFormReturn<EventDetailsValues>;

const describedBy = (form: EventForm, name: keyof EventDetailsValues, id: string) =>
  form.formState.errors[name] ? `${id}-error` : undefined;

export function EventDetailsFields({
  form,
  idPrefix,
  busy,
  placePicker,
  kindClassName,
  children,
}: {
  form: EventForm;
  idPrefix: string;
  busy: boolean;
  placePicker: ReactNode;
  kindClassName?: string;
  children?: ReactNode;
}) {
  const { errors } = form.formState;
  const id = (name: string) => `${idPrefix}-${name}`;
  return (
    <>
      <Field id={id('date')} label="Data evenimentului" mark="required" error={errors.date}>
        <Controller
          control={form.control}
          name="date"
          render={({ field }) => (
            <DatePicker
              id={id('date')}
              testId={id('date')}
              value={field.value}
              max={todayIso()}
              disabled={busy}
              invalid={Boolean(errors.date)}
              describedBy={describedBy(form, 'date', id('date'))}
              onChange={field.onChange}
              onBlur={field.onBlur}
              required
            />
          )}
        />
      </Field>
      <Field id={id('time')} label="Ora" mark="required" error={errors.time}>
        <Input
          required
          id={id('time')}
          data-testid={id('time')}
          type="time"
          disabled={busy}
          aria-invalid={Boolean(errors.time)}
          aria-describedby={describedBy(form, 'time', id('time'))}
          {...form.register('time')}
        />
      </Field>
      <Field
        id={id('kind')}
        label="Felul evenimentului"
        mark="required"
        error={errors.kind}
        className={kindClassName}
      >
        <NativeSelect
          required
          id={id('kind')}
          data-testid={id('kind')}
          disabled={busy}
          aria-invalid={Boolean(errors.kind)}
          aria-describedby={describedBy(form, 'kind', id('kind'))}
          {...form.register('kind')}
        >
          {!form.formState.defaultValues?.kind && (
            <NativeSelectOption value="" disabled>
              Alege
            </NativeSelectOption>
          )}
          {workAccidentKinds.map((value) => (
            <NativeSelectOption key={value} value={value}>
              {kindLabels[value]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      {placePicker}
      <Field
        id={id('exact-place')}
        label="Locul exact"
        mark="optional"
        error={errors.exactPlace}
        className="sm:col-span-2"
      >
        <Textarea
          id={id('exact-place')}
          data-testid={id('exact-place')}
          rows={2}
          disabled={busy}
          {...form.register('exactPlace')}
        />
      </Field>
      {children}
      <Field
        id={id('description')}
        label="Ce s-a întâmplat"
        mark="required"
        error={errors.description}
        className="sm:col-span-2"
      >
        <Textarea
          required
          id={id('description')}
          data-testid={id('description')}
          rows={4}
          disabled={busy}
          aria-invalid={Boolean(errors.description)}
          aria-describedby={describedBy(form, 'description', id('description'))}
          {...replayMask}
          {...form.register('description')}
        />
      </Field>
    </>
  );
}

export function OtherPlaceFields({
  form,
  idPrefix,
  busy,
  className,
}: {
  form: EventForm;
  idPrefix: string;
  busy: boolean;
  className: string;
}) {
  const { errors } = form.formState;
  const id = (name: string) => `${idPrefix}-other-${name}`;
  return (
    <div className={className}>
      <Field id={id('address')} label="Adresa" mark="required" error={errors.otherAddress}>
        <Input
          required
          id={id('address')}
          data-testid={id('address')}
          autoComplete="off"
          disabled={busy}
          aria-invalid={Boolean(errors.otherAddress)}
          aria-describedby={describedBy(form, 'otherAddress', id('address'))}
          {...form.register('otherAddress')}
        />
      </Field>
      <Field
        id={id('company')}
        label="Firma care deține locul"
        mark="required"
        error={errors.otherCompany}
      >
        <Input
          required
          id={id('company')}
          data-testid={id('company')}
          autoComplete="off"
          disabled={busy}
          aria-invalid={Boolean(errors.otherCompany)}
          aria-describedby={describedBy(form, 'otherCompany', id('company'))}
          {...form.register('otherCompany')}
        />
      </Field>
      <Field id={id('county')} label="Județul" mark="optional">
        <Controller
          control={form.control}
          name="otherCounty"
          render={({ field }) => (
            <CountyCombobox
              id={id('county')}
              testId={id('county')}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              disabled={busy}
            />
          )}
        />
      </Field>
    </div>
  );
}
