import { zodResolver } from '@hookform/resolvers/zod';
import { countOf, maritalStatuses, type WorkerFacts } from '@ssm-usor/contracts';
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
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import {
  getGetEmployeeQueryKey,
  getListEmployeesQueryKey,
  updateWorkerFacts,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { replayMask } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { DatePicker } from '@/components/date-picker';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { SummaryList, SummaryNote, SummaryRow } from '@/features/clients/details/summary-list';
import { isOptionalIsoDate, todayIso } from '@/lib/dates';

import type { AccidentCase } from './steps/step-parts';
import { caseFormFailure, useCaseActions } from './use-case-actions';
import { type Victim, victimsWith } from './victim-input';
import { maritalStatusLabels } from './work-accident-labels';
import {
  effectiveFacts,
  factKeys,
  factLabels,
  factText,
  missingCount,
  victimsWithFacts,
} from './worker-facts-model';

export function WorkerFactsBlock({
  accident,
  readOnly,
}: {
  accident: AccidentCase;
  readOnly: boolean;
}) {
  const [editing, setEditing] = useState<Victim | null>(null);
  const victims = victimsWithFacts(accident);
  if (victims.length === 0) return null;
  return (
    <div className="grid gap-4" data-testid="work-accident-worker-facts">
      {victims.map((victim) => {
        const facts = effectiveFacts(victim);
        const missing = missingCount(facts);
        const overridden = Object.keys(victim.workerFactsOverride).length > 0;
        return (
          <section
            key={victim.id}
            aria-label={`Datele pentru ${victim.displayName}`}
            data-testid="work-accident-victim-facts"
            className="grid gap-2 rounded-lg border p-3 sm:p-4"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <p className="min-w-0 flex-1 text-sm">
                <span className="font-medium" {...replayMask}>
                  {victim.displayName}
                </span>
                {missing > 0 ? (
                  <span className="ml-2 text-warning-foreground" data-testid="worker-facts-missing">
                    {countOf(missing, 'dată lipsă', 'date lipsă')}
                  </span>
                ) : (
                  <span className="ml-2 text-success-foreground">Complete</span>
                )}
              </p>
              {!readOnly && (
                <Button
                  size="sm"
                  variant="secondary"
                  data-testid="worker-facts-edit"
                  className="max-sm:w-full"
                  onClick={() => setEditing(victim)}
                >
                  <Pencil aria-hidden="true" />
                  {missing > 0 ? 'Completează' : 'Modifică'}
                </Button>
              )}
            </div>
            <SummaryList {...replayMask}>
              {factKeys.map((fact) => (
                <SummaryRow key={fact} label={factLabels[fact]} testId={`worker-fact-${fact}`}>
                  {factText(facts, fact)}
                </SummaryRow>
              ))}
            </SummaryList>
            {overridden && victim.person.type === 'employee' && (
              <SummaryNote>Unele date sunt schimbate doar în acest dosar.</SummaryNote>
            )}
          </section>
        );
      })}
      <FormDialog open={editing !== null} onClose={() => setEditing(null)}>
        {editing && (
          <WorkerFactsForm accident={accident} victim={editing} onClose={() => setEditing(null)} />
        )}
      </FormDialog>
    </div>
  );
}

const count = z
  .string()
  .trim()
  .refine((value) => value === '' || /^\d{1,4}$/.test(value), 'Scrie un număr.');

const factsFormSchema = z
  .object({
    corCode: z
      .string()
      .trim()
      .refine((value) => value === '' || /^\d{6}$/.test(value), 'Codul COR are 6 cifre.'),
    citizenship: z.string().trim().max(100, 'Cetățenia are cel mult 100 de caractere.'),
    firstEmploymentOn: z.string().refine(isOptionalIsoDate, 'Alege o dată.'),
    occupationStartedOn: z.string().refine(isOptionalIsoDate, 'Alege o dată.'),
    maritalStatus: z.union([z.enum(maritalStatuses), z.literal('')]),
    childrenInCare: count,
    minorChildrenInCare: count,
    otherDependants: count,
  })
  .superRefine((values, ctx) => {
    if (
      values.childrenInCare !== '' &&
      values.minorChildrenInCare !== '' &&
      Number(values.minorChildrenInCare) > Number(values.childrenInCare)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['minorChildrenInCare'],
        message: 'Nu pot fi mai mulți decât copiii în întreținere.',
      });
    }
  });

type FactsFormValues = z.infer<typeof factsFormSchema>;

const toForm = (facts: WorkerFacts): FactsFormValues => ({
  corCode: facts.corCode ?? '',
  citizenship: facts.citizenship ?? '',
  firstEmploymentOn: facts.firstEmploymentOn ?? '',
  occupationStartedOn: facts.occupationStartedOn ?? '',
  maritalStatus: facts.maritalStatus ?? '',
  childrenInCare: facts.childrenInCare?.toString() ?? '',
  minorChildrenInCare: facts.minorChildrenInCare?.toString() ?? '',
  otherDependants: facts.otherDependants?.toString() ?? '',
});

const number = (value: string) => (value === '' ? null : Number(value));

const toFacts = (values: FactsFormValues): WorkerFacts => ({
  corCode: values.corCode || null,
  citizenship: values.citizenship || null,
  firstEmploymentOn: values.firstEmploymentOn || null,
  occupationStartedOn: values.occupationStartedOn || null,
  maritalStatus: values.maritalStatus || null,
  childrenInCare: number(values.childrenInCare),
  minorChildrenInCare: number(values.minorChildrenInCare),
  otherDependants: number(values.otherDependants),
});

function WorkerFactsForm({
  accident,
  victim,
  onClose,
}: {
  accident: AccidentCase;
  victim: Victim;
  onClose: () => void;
}) {
  const { request, queryClient } = useApi();
  const actions = useCaseActions(accident);
  const employeeId = victim.person.type === 'employee' ? victim.person.employeeId : null;
  const [expectedUpdatedAt] = useState(accident.updatedAt);
  const form = useForm<FactsFormValues>({
    resolver: zodResolver(factsFormSchema),
    defaultValues: toForm(effectiveFacts(victim)),
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting: busy } = form.formState;
  useHoldOpen(busy);
  const [target, setTarget] = useState<'worker' | 'case'>(employeeId ? 'worker' : 'case');

  const onSubmit = form.handleSubmit(async (values) => {
    const facts = toFacts(values);
    try {
      if (employeeId && target === 'worker') {
        const changed = factKeys.filter((fact) => facts[fact] !== victim.workerFacts[fact]);
        if (changed.length > 0) {
          await updateWorkerFacts(
            accident.clientId,
            employeeId,
            Object.fromEntries(changed.map((fact) => [fact, facts[fact]])),
            request
          );
          await Promise.all([
            queryClient.invalidateQueries({
              queryKey: getGetEmployeeQueryKey(accident.clientId, employeeId),
            }),
            queryClient.invalidateQueries({
              queryKey: getListEmployeesQueryKey(accident.clientId),
            }),
          ]);
        }
        if (Object.keys(victim.workerFactsOverride).length > 0) {
          await actions.update({
            expectedUpdatedAt,
            victims: victimsWith(accident, victim.id, { workerFactsOverride: {} }),
          });
        } else {
          await actions.refresh();
        }
        toast.success('Datele au fost salvate la lucrător.');
      } else {
        const override = employeeId
          ? Object.fromEntries(
              factKeys
                .filter((fact) => facts[fact] !== victim.workerFacts[fact])
                .map((fact) => [fact, facts[fact]])
            )
          : facts;
        await actions.update({
          expectedUpdatedAt,
          victims: victimsWith(accident, victim.id, { workerFactsOverride: override }),
        });
        toast.success('Datele au fost salvate în dosar.');
      }
      onClose();
    } catch (cause) {
      form.setError('root.server', {
        message: caseFormFailure(cause, 'Nu am putut salva datele. Încearcă din nou.'),
      });
    }
  });

  const dateField = (name: 'firstEmploymentOn' | 'occupationStartedOn') => (
    <Field id={`facts-${name}`} label={factLabels[name]} error={errors[name]}>
      <Controller
        control={form.control}
        name={name}
        render={({ field }) => (
          <DatePicker
            id={`facts-${name}`}
            testId={`facts-${name}`}
            value={field.value}
            max={todayIso()}
            disabled={busy}
            invalid={Boolean(errors[name])}
            describedBy={errors[name] ? `facts-${name}-error` : undefined}
            onChange={field.onChange}
            onBlur={field.onBlur}
            personal
          />
        )}
      />
    </Field>
  );
  const textField = (
    name: 'corCode' | 'citizenship' | 'childrenInCare' | 'minorChildrenInCare' | 'otherDependants',
    numeric = false
  ) => (
    <Field id={`facts-${name}`} label={factLabels[name]} error={errors[name]}>
      <Input
        id={`facts-${name}`}
        data-testid={`facts-${name}`}
        autoComplete="off"
        inputMode={numeric ? 'numeric' : undefined}
        disabled={busy}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] ? `facts-${name}-error` : undefined}
        {...replayMask}
        {...form.register(name)}
      />
    </Field>
  );

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="worker-facts-dialog"
      className="sm:max-w-xl"
    >
      <form ref={formRef} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>Datele persoanei</DialogTitle>
          <DialogDescription {...replayMask}>{victim.displayName}</DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5 sm:grid-cols-2">
          {textField('corCode', true)}
          {textField('citizenship')}
          {dateField('firstEmploymentOn')}
          {dateField('occupationStartedOn')}
          <Field id="facts-maritalStatus" label={factLabels.maritalStatus}>
            <NativeSelect
              id="facts-maritalStatus"
              data-testid="facts-maritalStatus"
              disabled={busy}
              {...form.register('maritalStatus')}
            >
              <NativeSelectOption value="">Necompletat</NativeSelectOption>
              {maritalStatuses.map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {maritalStatusLabels[value]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          {textField('childrenInCare', true)}
          {textField('minorChildrenInCare', true)}
          {textField('otherDependants', true)}
          {employeeId && (
            <fieldset className="grid gap-2 sm:col-span-2">
              <legend className="mb-1 text-sm font-medium">Unde se salvează</legend>
              {(
                [
                  ['worker', 'La lucrător, pentru toate documentele lui'],
                  ['case', 'Doar în acest dosar, ca la data accidentului'],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex items-center gap-3 text-sm">
                  <input
                    type="radio"
                    name="facts-target"
                    value={value}
                    data-testid={`facts-target-${value}`}
                    checked={target === value}
                    disabled={busy}
                    onChange={() => setTarget(value)}
                    className="size-4 shrink-0 accent-primary"
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
        </DialogBody>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="worker-facts-error" className="mt-4">
            {errors.root.server.message}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="worker-facts-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
