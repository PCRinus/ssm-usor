import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import type { ComponentProps } from 'react';
import { Controller, type FieldError, type UseFormReturn, useFormState } from 'react-hook-form';

import { replayShow } from '@/app/observability/replay-masking';
import { describedBy } from '@/components/described-by';
import { Field } from '@/components/form-field';

import { AnafLookupButton } from './anaf-lookup-button';
import { CaenCombobox } from './caen-combobox';
import { clientErrorHelp, type ClientFormValues, type ClientStage } from './client-form-schema';
import { CompanyLookupStatus } from './company-lookup-status';
import { CountyCombobox } from './county-combobox';
import type { LookupState } from './use-company-lookup';

type ClientForm = UseFormReturn<ClientFormValues>;

function inputProps(
  name: keyof ClientFormValues,
  error: FieldError | undefined,
  busy: boolean,
  hint?: boolean
): Partial<ComponentProps<'input'>> {
  return {
    disabled: busy,
    'aria-invalid': Boolean(error),
    'aria-describedby': describedBy(name, error, hint),
  };
}

export function IdentificationFields({
  form,
  busy,
  lookup,
  onLookup,
  autoFocus = false,
}: {
  form: ClientForm;
  busy: boolean;
  lookup: LookupState;
  onLookup: () => void;
  autoFocus?: boolean;
}) {
  const { errors } = useFormState({ control: form.control });
  return (
    <>
      <Field
        id="cui"
        label="CUI"
        mark="required"
        hint="Cu sau fără prefixul RO, de exemplu RO1590082."
        error={errors.cui}
        errorHelp={clientErrorHelp(errors.cui)}
        className="sm:col-span-2"
      >
        <div className="flex flex-wrap gap-2">
          <Input
            id="cui"
            data-testid="client-cui"
            {...replayShow}
            className="h-11 max-w-xs"
            {...form.register('cui')}
            inputMode="numeric"
            autoComplete="off"
            autoFocus={autoFocus}
            required
            {...inputProps('cui', errors.cui, busy, true)}
          />
          <AnafLookupButton
            testId="client-lookup"
            loading={lookup.status === 'loading'}
            disabled={busy}
            onClick={onLookup}
          />
        </div>
      </Field>
      <CompanyLookupStatus
        lookup={lookup}
        testId="client-lookup-status"
        inactiveHelp="clienti.firma-inactiva"
      />
      <Field
        id="legalName"
        label="Denumire"
        mark="required"
        error={errors.legalName}
        className="sm:col-span-2"
      >
        <Input
          id="legalName"
          data-testid="client-legal-name"
          {...replayShow}
          className="h-11"
          {...form.register('legalName')}
          autoComplete="organization"
          required
          {...inputProps('legalName', errors.legalName, busy)}
        />
      </Field>
      <VatPayerField form={form} busy={busy} />
    </>
  );
}

export function VatPayerField({
  form,
  busy,
  id = 'vatPayer',
  testId = 'client-vat-payer',
}: {
  form: ClientForm;
  busy: boolean;
  id?: string;
  testId?: string;
}) {
  return (
    <div className="flex items-center gap-3 sm:col-span-2">
      <Controller
        control={form.control}
        name="vatPayer"
        render={({ field }) => (
          <Checkbox
            id={id}
            data-testid={testId}
            checked={field.value}
            disabled={busy}
            onCheckedChange={(checked) => field.onChange(checked === true)}
            onBlur={field.onBlur}
          />
        )}
      />
      <Label htmlFor={id}>Plătitor de TVA</Label>
    </div>
  );
}

type StageFieldProps = { form: ClientForm; busy: boolean; stage: ClientStage };

export function RegistrationFields({ form, busy, stage }: StageFieldProps) {
  const { errors } = useFormState({ control: form.control });
  return (
    <>
      <Field
        id="caenCode"
        label="Cod CAEN"
        subgrid="sm"
        mark={stage === 'lead' ? 'optional' : { for: 'examRequest' }}
        hint={
          stage === 'client'
            ? 'Fișa de solicitare se include automat la angajare și la schimbarea locului de muncă.'
            : undefined
        }
        error={errors.caenCode}
      >
        <Controller
          control={form.control}
          name="caenCode"
          render={({ field }) => (
            <CaenCombobox
              id="caenCode"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              disabled={busy}
              invalid={Boolean(errors.caenCode)}
              describedBy={describedBy('caenCode', errors.caenCode, stage === 'client')}
            />
          )}
        />
      </Field>
      <Field
        id="tradeRegisterNumber"
        label="Nr. Registrul Comerțului"
        subgrid="sm"
        mark={{ for: 'contract' }}
        hint="De exemplu J40/1234/2020."
        error={errors.tradeRegisterNumber}
      >
        <Input
          id="tradeRegisterNumber"
          data-testid="client-trade-register"
          {...replayShow}
          className="h-11"
          {...form.register('tradeRegisterNumber')}
          {...inputProps('tradeRegisterNumber', errors.tradeRegisterNumber, busy, true)}
        />
      </Field>
    </>
  );
}

export function RegisteredOfficeFields({ form, busy, stage }: StageFieldProps) {
  const { errors } = useFormState({ control: form.control });
  return (
    <>
      <p className="text-sm text-muted-foreground sm:col-span-2">
        {stage === 'lead'
          ? 'Adresa completă este necesară pentru contractul de prestări servicii.'
          : 'Adresa completă este necesară pentru contract și fișele pentru medicina muncii.'}
      </p>
      <Field id="countyCode" label="Județ" subgrid="sm" error={errors.countyCode}>
        <Controller
          control={form.control}
          name="countyCode"
          render={({ field }) => (
            <CountyCombobox
              id="countyCode"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              disabled={busy}
              invalid={Boolean(errors.countyCode)}
              describedBy={describedBy('countyCode', errors.countyCode)}
            />
          )}
        />
      </Field>
      <Field id="locality" label="Localitate" subgrid="sm" error={errors.locality}>
        <Input
          id="locality"
          data-testid="client-locality"
          {...replayShow}
          className="h-11"
          {...form.register('locality')}
          autoComplete="address-level2"
          {...inputProps('locality', errors.locality, busy)}
        />
      </Field>
      <Field
        id="addressLine"
        label="Adresă"
        subgrid="sm"
        error={errors.addressLine}
        className="sm:col-span-2"
      >
        <Input
          id="addressLine"
          data-testid="client-address"
          {...replayShow}
          className="h-11"
          {...form.register('addressLine')}
          autoComplete="street-address"
          {...inputProps('addressLine', errors.addressLine, busy)}
        />
      </Field>
    </>
  );
}

export function ContactFields({
  form,
  busy,
  stage,
  autoFocus = false,
}: StageFieldProps & { autoFocus?: boolean }) {
  const { errors } = useFormState({ control: form.control });
  return (
    <>
      <Field
        id="contactName"
        label="Nume"
        mark="optional"
        error={errors.contactName}
        className="sm:col-span-2"
      >
        <Input
          id="contactName"
          data-testid="client-contact-name"
          className="h-11"
          {...form.register('contactName')}
          autoComplete="off"
          autoFocus={autoFocus}
          {...inputProps('contactName', errors.contactName, busy)}
        />
      </Field>
      <Field
        id="contactEmail"
        label="Email"
        subgrid="sm"
        mark="optional"
        error={errors.contactEmail}
      >
        <Input
          id="contactEmail"
          type="email"
          data-testid="client-contact-email"
          className="h-11"
          {...form.register('contactEmail')}
          autoComplete="off"
          {...inputProps('contactEmail', errors.contactEmail, busy)}
        />
      </Field>
      <Field
        id="contactPhone"
        label="Telefon"
        subgrid="sm"
        mark={stage === 'lead' ? 'optional' : { for: 'medicalSheets' }}
        error={errors.contactPhone}
      >
        <Input
          id="contactPhone"
          type="tel"
          data-testid="client-contact-phone"
          className="h-11"
          {...form.register('contactPhone')}
          autoComplete="off"
          {...inputProps('contactPhone', errors.contactPhone, busy)}
        />
      </Field>
    </>
  );
}

export function RepresentativeDocumentsNote({ stage }: { stage: ClientStage }) {
  return (
    <p className="text-sm text-muted-foreground sm:col-span-2">
      {stage === 'lead'
        ? 'Numele și funcția sunt necesare pentru contractul de prestări servicii.'
        : 'Poți salva fără nume și funcție. Ai nevoie de ambele pentru contract, documentația SSM și SU, actul adițional privind semnarea electronică și fișa lucrătorului pentru medicina muncii.'}
    </p>
  );
}
