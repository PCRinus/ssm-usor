import { zodResolver } from '@hookform/resolvers/zod';
import {
  printedDate,
  workAccidentConsequences,
  workAccidentIncapacityOutcomes,
} from '@ssm-usor/contracts';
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
import { toast } from '@ssm-usor/ui/lib/toast';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { replayMask } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { DatePicker } from '@/components/date-picker';
import { FormDialog } from '@/components/form-dialog';
import { Field, FieldMessage } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { isoToDate, todayIso } from '@/lib/dates';

import type { AccidentCase } from './steps/step-parts';
import { caseFormFailure, useCaseActions } from './use-case-actions';
import { type Victim, victimsWith } from './victim-input';
import { eventDay } from './work-accident-format';
import { consequenceLabels, incapacityOutcomeLabels } from './work-accident-labels';

const isDay = (value: string) => isoToDate(value) !== undefined;

const periodSchema = (min: string) =>
  z
    .object({
      startedOn: z
        .string()
        .refine(isDay, 'Alege prima zi.')
        .refine(
          (value) => value >= min,
          `Alege o zi din ${printedDate(min)} încoace, ziua evenimentului.`
        ),
      endedOn: z.string().refine((value) => value === '' || isDay(value), 'Alege ultima zi.'),
      outcome: z.union([z.enum(workAccidentIncapacityOutcomes), z.literal('')]),
    })
    .superRefine((period, ctx) => {
      if (period.endedOn && period.endedOn < period.startedOn) {
        ctx.addIssue({
          code: 'custom',
          path: ['endedOn'],
          message: 'Ultima zi nu poate fi înaintea primei zile.',
        });
      }
      if (period.endedOn && !period.outcome) {
        ctx.addIssue({ code: 'custom', path: ['outcome'], message: 'Alege cum s-a încheiat.' });
      }
      if (!period.endedOn && period.outcome) {
        ctx.addIssue({ code: 'custom', path: ['endedOn'], message: 'Alege ultima zi.' });
      }
    });

const victimFormSchema = (min: string) =>
  z
    .object({
      consequence: z.enum(workAccidentConsequences),
      registration: z.enum(['client', 'other_employer']),
      registeringEmployer: z.string().max(300, 'Angajatorul are cel mult 300 de caractere.'),
      periods: z.array(periodSchema(min)).max(100, 'Poți trece cel mult 100 de perioade.'),
    })
    .superRefine((values, ctx) => {
      if (values.registration === 'other_employer' && !values.registeringEmployer.trim()) {
        ctx.addIssue({
          code: 'custom',
          path: ['registeringEmployer'],
          message: 'Scrie angajatorul care înregistrează accidentul.',
        });
      }
    });

const periodRemoveLabel = (startedOn: string | undefined, index: number) =>
  startedOn && isDay(startedOn)
    ? `Scoate perioada care începe pe ${printedDate(startedOn)}`
    : `Scoate perioada ${index + 1}`;

type VictimFormValues = z.infer<ReturnType<typeof victimFormSchema>>;

export function VictimDialog({
  accident,
  victim,
  onClose,
}: {
  accident: AccidentCase;
  victim: Victim | null;
  onClose: () => void;
}) {
  return (
    <FormDialog open={victim !== null} onClose={onClose}>
      {victim && <VictimForm accident={accident} victim={victim} onClose={onClose} />}
    </FormDialog>
  );
}

function VictimForm({
  accident,
  victim,
  onClose,
}: {
  accident: AccidentCase;
  victim: Victim;
  onClose: () => void;
}) {
  const actions = useCaseActions(accident);
  const [expectedUpdatedAt] = useState(accident.updatedAt);
  const min = eventDay(accident);
  const form = useForm<VictimFormValues>({
    resolver: zodResolver(victimFormSchema(min)),
    defaultValues: {
      consequence: victim.consequence,
      registration: victim.registration.type,
      registeringEmployer:
        victim.registration.type === 'other_employer' ? victim.registration.employerName : '',
      periods: victim.incapacityPeriods.map((period) => ({
        startedOn: period.startedOn,
        endedOn: period.endedOn ?? '',
        outcome: period.outcome ?? '',
      })),
    },
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting: busy } = form.formState;
  useHoldOpen(busy);
  const periods = useFieldArray({ control: form.control, name: 'periods' });
  const registration = useWatch({ control: form.control, name: 'registration' });
  const periodValues = useWatch({ control: form.control, name: 'periods' });

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await actions.update({
        expectedUpdatedAt,
        victims: victimsWith(accident, victim.id, {
          consequence: values.consequence,
          registration:
            values.registration === 'client'
              ? { type: 'client' }
              : { type: 'other_employer', employerName: values.registeringEmployer.trim() },
          incapacityPeriods: values.periods.map((period) => ({
            startedOn: period.startedOn,
            endedOn: period.endedOn || null,
            outcome: period.outcome || null,
          })),
        }),
      });
      toast.success('Datele persoanei au fost salvate.');
      onClose();
    } catch (cause) {
      form.setError('root.server', {
        message: caseFormFailure(cause, 'Nu am putut salva datele persoanei. Încearcă din nou.'),
      });
    }
  });

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="work-accident-victim-dialog"
      className="sm:max-w-xl"
    >
      <form ref={formRef} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>Urmări și incapacitate</DialogTitle>
          <DialogDescription {...replayMask}>{victim.displayName}</DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5 sm:grid-cols-2">
          <Field id="victim-consequence" label="Urmări">
            <NativeSelect
              id="victim-consequence"
              data-testid="victim-consequence"
              disabled={busy}
              {...form.register('consequence')}
            >
              {workAccidentConsequences.map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {consequenceLabels[value]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field
            id="victim-registration"
            label="Înregistrează accidentul"
            help="accidente.cine-inregistreaza"
          >
            <NativeSelect
              id="victim-registration"
              data-testid="victim-registration"
              disabled={busy}
              {...form.register('registration')}
            >
              <NativeSelectOption value="client">Clientul</NativeSelectOption>
              <NativeSelectOption value="other_employer">Alt angajator</NativeSelectOption>
            </NativeSelect>
          </Field>
          {registration === 'other_employer' && (
            <Field
              id="victim-registering"
              label="Angajatorul care înregistrează"
              mark="required"
              error={errors.registeringEmployer}
              className="sm:col-span-2"
            >
              <Input
                id="victim-registering"
                data-testid="victim-registering"
                autoComplete="off"
                disabled={busy}
                aria-invalid={Boolean(errors.registeringEmployer)}
                aria-describedby={
                  errors.registeringEmployer ? 'victim-registering-error' : undefined
                }
                {...form.register('registeringEmployer')}
              />
            </Field>
          )}
          <fieldset className="grid gap-3 sm:col-span-2">
            <legend className="mb-2 text-sm font-medium">Perioade de incapacitate</legend>
            {periods.fields.map((period, index) => {
              const periodErrors = errors.periods?.[index];
              return (
                <div
                  key={period.id}
                  data-testid="victim-period"
                  className="grid gap-4 rounded-lg border p-3 sm:grid-cols-3"
                >
                  <Field
                    id={`victim-period-${index}-start`}
                    label="Prima zi"
                    error={periodErrors?.startedOn}
                  >
                    <Controller
                      control={form.control}
                      name={`periods.${index}.startedOn`}
                      render={({ field }) => (
                        <DatePicker
                          id={`victim-period-${index}-start`}
                          testId="victim-period-start"
                          value={field.value}
                          min={min}
                          max={todayIso()}
                          disabled={busy}
                          invalid={Boolean(periodErrors?.startedOn)}
                          describedBy={
                            periodErrors?.startedOn
                              ? `victim-period-${index}-start-error`
                              : undefined
                          }
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                        />
                      )}
                    />
                  </Field>
                  <Field
                    id={`victim-period-${index}-end`}
                    label="Ultima zi"
                    mark="optional"
                    error={periodErrors?.endedOn}
                  >
                    <Controller
                      control={form.control}
                      name={`periods.${index}.endedOn`}
                      render={({ field }) => (
                        <DatePicker
                          id={`victim-period-${index}-end`}
                          testId="victim-period-end"
                          value={field.value}
                          min={min}
                          disabled={busy}
                          invalid={Boolean(periodErrors?.endedOn)}
                          describedBy={
                            periodErrors?.endedOn ? `victim-period-${index}-end-error` : undefined
                          }
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                        />
                      )}
                    />
                  </Field>
                  <Field
                    id={`victim-period-${index}-outcome`}
                    label="Cum s-a încheiat"
                    mark="optional"
                    error={periodErrors?.outcome}
                  >
                    <NativeSelect
                      id={`victim-period-${index}-outcome`}
                      data-testid="victim-period-outcome"
                      disabled={busy}
                      aria-invalid={Boolean(periodErrors?.outcome)}
                      aria-describedby={
                        periodErrors?.outcome ? `victim-period-${index}-outcome-error` : undefined
                      }
                      {...form.register(`periods.${index}.outcome`)}
                    >
                      <NativeSelectOption value="">Încă durează</NativeSelectOption>
                      {workAccidentIncapacityOutcomes.map((value) => (
                        <NativeSelectOption key={value} value={value}>
                          {incapacityOutcomeLabels[value]}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </Field>
                  <div className="sm:col-span-3">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      data-testid="victim-period-remove"
                      aria-label={periodRemoveLabel(periodValues[index]?.startedOn, index)}
                      onClick={() => periods.remove(index)}
                    >
                      Scoate perioada
                    </Button>
                  </div>
                </div>
              );
            })}
            <FieldMessage id="victim-periods-error" error={errors.periods?.root} />
            <div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                data-testid="victim-period-add"
                disabled={busy}
                onClick={() => periods.append({ startedOn: '', endedOn: '', outcome: '' })}
              >
                <Plus aria-hidden="true" />
                Adaugă o perioadă
              </Button>
            </div>
          </fieldset>
        </DialogBody>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="victim-error" className="mt-4">
            {errors.root.server.message}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="victim-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
