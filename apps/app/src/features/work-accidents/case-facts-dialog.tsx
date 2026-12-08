import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { toast } from '@ssm-usor/ui/lib/toast';
import { useState } from 'react';
import { Controller, useForm, type UseFormReturn, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { getListWorkplacesQueryKey, useListWorkplaces } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { HelpLink } from '@/components/help-link';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { dateToIso } from '@/lib/dates';

import { EventDetailsFields, OtherPlaceFields } from './event-details-fields';
import {
  eventDetailsPayload,
  eventDetailsSchema,
  type EventDetailsValues,
  otherPlace,
  refineEventDetails,
  textOrNull,
} from './intake-schema';
import type { AccidentCase } from './steps/step-parts';
import { caseFormFailure, useCaseActions } from './use-case-actions';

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

const factsFormSchema = eventDetailsSchema
  .extend({
    sceneChanged: z.boolean(),
    minorStatementsTaken: z.boolean(),
    minorDossierRequested: z.boolean(),
    missingPersonCourtRuled: z.boolean(),
    hoursWorked: workTime(false),
    shiftsWorked: workTime(true),
    unitCaen: z.string().regex(/^(\d{4})?$/, 'Codul CAEN are 4 cifre.'),
    ownershipForm: z.string().max(150, 'Forma de proprietate are cel mult 150 de caractere.'),
  })
  .superRefine(refineEventDetails);

type FactsFormValues = z.infer<typeof factsFormSchema>;

const numberText = (value: number | null) =>
  value === null ? '' : String(value).replace('.', ',');
const numberOrNull = (value: string) => (value.trim() === '' ? null : decimal(value));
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
    missingPersonCourtRuled: accident.missingPersonCourtRuled,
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
  const kind = useWatch({ control: form.control, name: 'kind' });
  const current = accident.place.type === 'client_workplace' ? accident.place : null;
  const otherWorkplaces = (workplaces.data?.items ?? []).filter(
    ({ id }) => id !== current?.workplaceId
  );

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await actions.update({
        expectedUpdatedAt,
        ...eventDetailsPayload(values),
        sceneChanged: values.sceneChanged,
        hoursWorked: numberOrNull(values.hoursWorked),
        shiftsWorked: numberOrNull(values.shiftsWorked),
        unitCaen: textOrNull(values.unitCaen),
        ownershipForm: textOrNull(values.ownershipForm),
        missingPersonCourtRuled: values.kind === 'missing_person' && values.missingPersonCourtRuled,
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
          <EventDetailsFields
            form={form as unknown as UseFormReturn<EventDetailsValues>}
            idPrefix="facts"
            busy={busy}
            placePicker={
              <>
                <Field
                  id="facts-place"
                  label="Unde s-a întâmplat"
                  mark="required"
                  error={errors.place}
                >
                  <NativeSelect
                    id="facts-place"
                    data-testid="facts-place"
                    disabled={busy}
                    aria-invalid={Boolean(errors.place)}
                    aria-describedby={errors.place ? 'facts-place-error' : undefined}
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
                {kind === 'missing_person' && (
                  <div className="flex items-start gap-1 sm:col-span-2">
                    <FactsCheck
                      form={form}
                      name="missingPersonCourtRuled"
                      testId="facts-missing-person-ruling"
                      busy={busy}
                    >
                      Hotărârea judecătorească de declarare a decesului este definitivă
                    </FactsCheck>
                    <HelpLink
                      topic="accidente.persoana-disparuta"
                      label="Ajutor: Persoană dispărută"
                    />
                  </div>
                )}
                {place === otherPlace && (
                  <OtherPlaceFields
                    form={form as unknown as UseFormReturn<EventDetailsValues>}
                    idPrefix="facts"
                    busy={busy}
                    className="grid gap-5 sm:col-span-2 sm:grid-cols-2"
                  />
                )}
              </>
            }
          />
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
            <FactsCheck form={form} name="sceneChanged" testId="facts-scene-changed" busy={busy}>
              Locul evenimentului a fost modificat după eveniment
            </FactsCheck>
            {accident.suggestedRoute !== 'itm' && (
              <FactsCheck form={form} name="itmOverride" testId="facts-itm" busy={busy}>
                Cercetează ITM
              </FactsCheck>
            )}
            {accident.route === 'minor' && (
              <>
                <FactsCheck
                  form={form}
                  name="minorStatementsTaken"
                  testId="facts-minor-statements"
                  busy={busy}
                >
                  S-au luat declarațiile
                </FactsCheck>
                <FactsCheck
                  form={form}
                  name="minorDossierRequested"
                  testId="facts-minor-dossier"
                  busy={busy}
                >
                  ITM a cerut dosarul de cercetare
                </FactsCheck>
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
  | 'sceneChanged'
  | 'itmOverride'
  | 'minorStatementsTaken'
  | 'minorDossierRequested'
  | 'missingPersonCourtRuled';

function FactsCheck({
  form,
  name,
  testId,
  busy,
  children,
}: {
  form: UseFormReturn<FactsFormValues>;
  name: BooleanField;
  testId: string;
  busy: boolean;
  children: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <Controller
        control={form.control}
        name={name}
        render={({ field }) => (
          <Checkbox
            id={testId}
            data-testid={testId}
            checked={field.value}
            onCheckedChange={(checked) => field.onChange(checked === true)}
            disabled={busy}
          />
        )}
      />
      <Label htmlFor={testId} className="font-normal">
        {children}
      </Label>
    </div>
  );
}
