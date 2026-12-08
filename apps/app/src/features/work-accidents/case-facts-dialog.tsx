import { zodResolver } from '@hookform/resolvers/zod';
import { type CountyCode, workAccidentKinds } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Input } from '@ssm-usor/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { toast } from '@ssm-usor/ui/lib/toast';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { getListWorkplacesQueryKey, useListWorkplaces } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { useHoldOpen } from '@/components/close-guard';
import { DatePicker } from '@/components/date-picker';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { CountyCombobox } from '@/features/clients/county-combobox';
import { dateToIso, isoToDate, todayIso } from '@/lib/dates';

import { occurredAt, otherPlace } from './intake-schema';
import type { AccidentCase } from './steps/step-parts';
import { caseFormFailure, useCaseActions } from './use-case-actions';
import { kindLabels } from './work-accident-labels';

const required = (message: string) => z.string().trim().min(1, message);
const decimal = (value: string) => Number(value.trim().replace(',', '.'));
const workTime = (whole: boolean) =>
  z.string().refine(
    (value) => {
      if (value.trim() === '') return true;
      const number = decimal(value);
      return number >= 0 && number <= 24 && (!whole || Number.isInteger(number));
    },
    whole ? 'Scrie un număr întreg între 0 și 24.' : 'Scrie un număr între 0 și 24.'
  );

const factsFormSchema = z
  .object({
    kind: z.enum(workAccidentKinds),
    date: z.string().refine((value) => isoToDate(value) !== undefined, 'Alege data evenimentului.'),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Scrie ora, de exemplu 10:40.'),
    place: required('Alege unde s-a întâmplat.'),
    otherAddress: z.string().max(500),
    otherCompany: z.string().max(300),
    otherCounty: z.string(),
    exactPlace: z.string().max(500),
    description: required('Scrie pe scurt ce s-a întâmplat.').max(10000),
    itmOverride: z.boolean(),
    sceneChanged: z.boolean(),
    minorStatementsTaken: z.boolean(),
    minorDossierRequested: z.boolean(),
    hoursWorked: workTime(false),
    shiftsWorked: workTime(true),
    unitCaen: z.string().regex(/^(\d{4})?$/, 'Codul CAEN are 4 cifre.'),
    ownershipForm: z.string().max(150),
  })
  .superRefine((values, ctx) => {
    if (values.place === otherPlace) {
      if (!values.otherAddress.trim()) {
        ctx.addIssue({ code: 'custom', path: ['otherAddress'], message: 'Scrie adresa locului.' });
      }
      if (!values.otherCompany.trim()) {
        ctx.addIssue({
          code: 'custom',
          path: ['otherCompany'],
          message: 'Scrie firma care deține locul.',
        });
      }
    }
    const moment = occurredAt(values);
    if (moment && Date.parse(moment) > Date.now()) {
      ctx.addIssue({
        code: 'custom',
        path: ['time'],
        message: 'Momentul evenimentului nu poate fi în viitor.',
      });
    }
  });

type FactsFormValues = z.infer<typeof factsFormSchema>;

const numberText = (value: number | null) =>
  value === null ? '' : String(value).replace('.', ',');
const numberOrNull = (value: string) => (value.trim() === '' ? null : decimal(value));
const textOrNull = (value: string) => value.trim() || null;
const twoDigits = (value: number) => String(value).padStart(2, '0');

function toFormValues(accident: AccidentCase): FactsFormValues {
  const moment = new Date(accident.occurredAt);
  const place = accident.place;
  return {
    kind: accident.kind,
    date: dateToIso(moment),
    time: `${twoDigits(moment.getHours())}:${twoDigits(moment.getMinutes())}`,
    place: place.type === 'client_workplace' ? place.workplaceId : otherPlace,
    otherAddress: place.type === 'other' ? place.address : '',
    otherCompany: place.type === 'other' ? place.companyName : '',
    otherCounty: place.type === 'other' ? (place.countyCode ?? '') : '',
    exactPlace: accident.exactPlace ?? '',
    description: accident.description,
    itmOverride: accident.routeOverride === 'itm',
    sceneChanged: accident.sceneChanged,
    minorStatementsTaken: accident.minorStatementsTaken,
    minorDossierRequested: accident.minorDossierRequested,
    hoursWorked: numberText(accident.hoursWorked),
    shiftsWorked: numberText(accident.shiftsWorked),
    unitCaen: accident.unitCaen ?? '',
    ownershipForm: accident.ownershipForm ?? '',
  };
}

export function CaseFactsDialog({
  accident,
  open,
  onClose,
}: {
  accident: AccidentCase;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose}>
      {open && <CaseFactsForm accident={accident} onClose={onClose} />}
    </FormDialog>
  );
}

function CaseFactsForm({ accident, onClose }: { accident: AccidentCase; onClose: () => void }) {
  const { request, key } = useApi();
  const actions = useCaseActions(accident);
  const [expectedUpdatedAt] = useState(accident.updatedAt);
  const workplaces = useListWorkplaces(accident.clientId, {
    request,
    query: { queryKey: key(getListWorkplacesQueryKey(accident.clientId)) },
  });
  const form = useForm<FactsFormValues>({
    resolver: zodResolver(factsFormSchema),
    defaultValues: toFormValues(accident),
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting: busy } = form.formState;
  useHoldOpen(busy);
  const place = useWatch({ control: form.control, name: 'place' });
  const current = accident.place.type === 'client_workplace' ? accident.place : null;
  const otherWorkplaces = (workplaces.data?.items ?? []).filter(
    ({ id }) => id !== current?.workplaceId
  );

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await actions.update({
        expectedUpdatedAt,
        kind: values.kind,
        occurredAt: occurredAt(values)!,
        place:
          values.place === otherPlace
            ? {
                type: 'other',
                companyName: values.otherCompany.trim(),
                address: values.otherAddress.trim(),
                countyCode: (values.otherCounty || null) as CountyCode | null,
              }
            : { type: 'client_workplace', workplaceId: values.place },
        exactPlace: textOrNull(values.exactPlace),
        description: values.description.trim(),
        routeOverride: values.itmOverride ? 'itm' : null,
        sceneChanged: values.sceneChanged,
        hoursWorked: numberOrNull(values.hoursWorked),
        shiftsWorked: numberOrNull(values.shiftsWorked),
        unitCaen: textOrNull(values.unitCaen),
        ownershipForm: textOrNull(values.ownershipForm),
        ...(accident.route === 'minor' && {
          minorStatementsTaken: values.minorStatementsTaken,
          minorDossierRequested: values.minorDossierRequested,
        }),
      });
      toast.success('Datele evenimentului au fost salvate.');
      onClose();
    } catch (cause) {
      form.setError('root.server', {
        message: caseFormFailure(cause, 'Nu am putut salva datele. Încearcă din nou.'),
      });
    }
  });

  const describe = (name: keyof FactsFormValues, id: string) =>
    errors[name] ? `${id}-error` : undefined;

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="work-accident-facts-dialog"
      className="sm:max-w-2xl"
    >
      <form ref={formRef} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>Ce s-a întâmplat</DialogTitle>
          <DialogDescription>Datele intră în actele dosarului.</DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5 sm:grid-cols-2">
          <Field id="facts-date" label="Data evenimentului" mark="required" error={errors.date}>
            <Controller
              control={form.control}
              name="date"
              render={({ field }) => (
                <DatePicker
                  id="facts-date"
                  testId="facts-date"
                  value={field.value}
                  max={todayIso()}
                  disabled={busy}
                  invalid={Boolean(errors.date)}
                  describedBy={describe('date', 'facts-date')}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  required
                />
              )}
            />
          </Field>
          <Field id="facts-time" label="Ora" mark="required" error={errors.time}>
            <Input
              id="facts-time"
              data-testid="facts-time"
              type="time"
              disabled={busy}
              aria-invalid={Boolean(errors.time)}
              aria-describedby={describe('time', 'facts-time')}
              {...form.register('time')}
            />
          </Field>
          <Field id="facts-kind" label="Felul evenimentului" mark="required">
            <NativeSelect
              id="facts-kind"
              data-testid="facts-kind"
              disabled={busy}
              {...form.register('kind')}
            >
              {workAccidentKinds.map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {kindLabels[value]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field id="facts-place" label="Unde s-a întâmplat" mark="required" error={errors.place}>
            <NativeSelect
              id="facts-place"
              data-testid="facts-place"
              disabled={busy}
              aria-invalid={Boolean(errors.place)}
              aria-describedby={describe('place', 'facts-place')}
              {...form.register('place')}
            >
              {current && (
                <NativeSelectOption value={current.workplaceId}>
                  {current.archived ? `${current.name} (arhivat)` : current.name}
                </NativeSelectOption>
              )}
              {otherWorkplaces.map((workplace) => (
                <NativeSelectOption key={workplace.id} value={workplace.id}>
                  {workplace.name}
                </NativeSelectOption>
              ))}
              <NativeSelectOption value={otherPlace}>Alt loc</NativeSelectOption>
            </NativeSelect>
          </Field>
          {place === otherPlace && (
            <>
              <Field
                id="facts-other-address"
                label="Adresa"
                mark="required"
                error={errors.otherAddress}
              >
                <Input
                  id="facts-other-address"
                  data-testid="facts-other-address"
                  autoComplete="off"
                  disabled={busy}
                  aria-invalid={Boolean(errors.otherAddress)}
                  aria-describedby={describe('otherAddress', 'facts-other-address')}
                  {...form.register('otherAddress')}
                />
              </Field>
              <Field
                id="facts-other-company"
                label="Firma care deține locul"
                mark="required"
                error={errors.otherCompany}
              >
                <Input
                  id="facts-other-company"
                  data-testid="facts-other-company"
                  autoComplete="off"
                  disabled={busy}
                  aria-invalid={Boolean(errors.otherCompany)}
                  aria-describedby={describe('otherCompany', 'facts-other-company')}
                  {...form.register('otherCompany')}
                />
              </Field>
              <Field id="facts-other-county" label="Județul" mark="optional">
                <Controller
                  control={form.control}
                  name="otherCounty"
                  render={({ field }) => (
                    <CountyCombobox
                      id="facts-other-county"
                      testId="facts-other-county"
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      disabled={busy}
                    />
                  )}
                />
              </Field>
            </>
          )}
          <Field
            id="facts-exact-place"
            label="Locul exact"
            mark="optional"
            className="sm:col-span-2"
          >
            <Input
              id="facts-exact-place"
              data-testid="facts-exact-place"
              autoComplete="off"
              disabled={busy}
              {...form.register('exactPlace')}
            />
          </Field>
          <Field
            id="facts-description"
            label="Ce s-a întâmplat"
            mark="required"
            error={errors.description}
            className="sm:col-span-2"
          >
            <Textarea
              id="facts-description"
              data-testid="facts-description"
              rows={5}
              disabled={busy}
              aria-invalid={Boolean(errors.description)}
              aria-describedby={describe('description', 'facts-description')}
              {...form.register('description')}
            />
          </Field>
          <Field
            id="facts-hours"
            label="Ore lucrate în ziua respectivă"
            mark="optional"
            error={errors.hoursWorked}
          >
            <Input
              id="facts-hours"
              data-testid="facts-hours"
              inputMode="decimal"
              disabled={busy}
              aria-invalid={Boolean(errors.hoursWorked)}
              aria-describedby={describe('hoursWorked', 'facts-hours')}
              {...form.register('hoursWorked')}
            />
          </Field>
          <Field
            id="facts-shifts"
            label="Schimburi lucrate"
            mark="optional"
            error={errors.shiftsWorked}
          >
            <Input
              id="facts-shifts"
              data-testid="facts-shifts"
              inputMode="numeric"
              disabled={busy}
              aria-invalid={Boolean(errors.shiftsWorked)}
              aria-describedby={describe('shiftsWorked', 'facts-shifts')}
              {...form.register('shiftsWorked')}
            />
          </Field>
          <Field id="facts-caen" label="CAEN-ul unității" mark="optional" error={errors.unitCaen}>
            <Input
              id="facts-caen"
              data-testid="facts-caen"
              inputMode="numeric"
              maxLength={4}
              disabled={busy}
              aria-invalid={Boolean(errors.unitCaen)}
              aria-describedby={describe('unitCaen', 'facts-caen')}
              {...form.register('unitCaen')}
            />
          </Field>
          <Field id="facts-ownership" label="Forma de proprietate" mark="optional">
            <Input
              id="facts-ownership"
              data-testid="facts-ownership"
              autoComplete="off"
              disabled={busy}
              {...form.register('ownershipForm')}
            />
          </Field>
          <div className="grid gap-3 sm:col-span-2">
            <Check form={form} name="sceneChanged" testId="facts-scene-changed" disabled={busy}>
              Locul evenimentului a fost modificat după eveniment
            </Check>
            {accident.suggestedRoute !== 'itm' && (
              <Check form={form} name="itmOverride" testId="facts-itm" disabled={busy}>
                Cercetează ITM
              </Check>
            )}
            {accident.route === 'minor' && (
              <>
                <Check
                  form={form}
                  name="minorStatementsTaken"
                  testId="facts-minor-statements"
                  disabled={busy}
                >
                  S-au luat declarațiile
                </Check>
                <Check
                  form={form}
                  name="minorDossierRequested"
                  testId="facts-minor-dossier"
                  disabled={busy}
                >
                  ITM a cerut dosarul de cercetare
                </Check>
              </>
            )}
          </div>
        </DialogBody>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="work-accident-facts-error" className="mt-4">
            {errors.root.server.message}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="work-accident-facts-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

type BooleanField =
  'sceneChanged' | 'itmOverride' | 'minorStatementsTaken' | 'minorDossierRequested';

function Check({
  form,
  name,
  testId,
  disabled,
  children,
}: {
  form: ReturnType<typeof useForm<FactsFormValues>>;
  name: BooleanField;
  testId: string;
  disabled: boolean;
  children: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm">
      <input
        type="checkbox"
        data-testid={testId}
        disabled={disabled}
        className="mt-0.5 size-4 shrink-0 accent-primary"
        {...form.register(name)}
      />
      {children}
    </label>
  );
}
