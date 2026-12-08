import { zodResolver } from '@hookform/resolvers/zod';
import { fiamCodeLists, fiamMaterialAgents, fiamOptionKey } from '@ssm-usor/contracts/fiam-codes';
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
import { type ReactNode, useId } from 'react';
import { Controller, type FieldPath, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { replayMask } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { DatePicker } from '@/components/date-picker';
import { Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { isoToDate } from '@/lib/dates';

import { caseFailure } from '../use-case-actions';
import { FiamCodePicker, FiamCodesPicker } from './fiam-code-picker';
import { type FiamAnswers, type FiamData, mergedAnswers, useSaveFiamAnswers } from './fiam-data';
import type { FiamDialogProps } from './fiam-dialog-props';
import { InvalidityFields } from './invalidity-fields';

type ListName = keyof typeof fiamCodeLists;

const wholeNumber = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .refine(
      (value) => value === '' || (/^\d+$/.test(value) && +value >= min && +value <= max),
      message
    );
const optionalDay = z
  .string()
  .refine((value) => value === '' || isoToDate(value) !== undefined, 'Alege o zi.');

const fiamFormSchema = z.object({
  registerSequence: wholeNumber(1, 9999, 'Scrie un număr de la 1 în sus.'),
  itmReportNumber: z.string().trim().max(100),
  itmReportDate: optionalDay,
  employerType: z.string(),
  legalForm: z.string(),
  ownership: z.string(),
  safetyOrganization: z.array(z.string()),
  employmentStatus: z.string(),
  citizenship: z.string(),
  disability: z.boolean(),
  shiftLength: z.string(),
  workDaysPerWeek: wholeNumber(1, 7, 'Scrie un număr de zile de la 1 la 7.'),
  shiftStartedAt: z
    .string()
    .refine((value) => value === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(value), 'Alege ora.'),
  hospitalDays: wholeNumber(0, 36500, 'Scrie un număr de zile.'),
  invalidityGrade: z.string(),
  invalidityDecisionNumber: z.string().trim().max(100),
  invalidityDecisionDate: optionalDay,
  injuryType: z.string(),
  bodyPart: z.string(),
  activityFrequency: z.string(),
  activityParticipation: z.string(),
  activityTraining: z.string(),
  ppeRequired: z.boolean(),
  ppeUsed: z.boolean(),
  rescue: z.array(z.string()),
  preventedDanger: z.boolean(),
  workAbroad: z.boolean(),
  sports: z.boolean(),
  organisedVisit: z.boolean(),
  employmentTest: z.boolean(),
  assault: z.boolean(),
  workstation: z.string(),
  workEnvironment: z.string(),
  workingProcess: z.string(),
  physicalActivity: z.string(),
  physicalAgent: z.string(),
  deviation: z.string(),
  deviationAgent: z.string(),
  contact: z.string(),
  contactAgent: z.string(),
  workerCauses: z.array(z.string()),
  equipmentCauses: z.array(z.string()),
  taskCauses: z.array(z.string()),
  environmentCauses: z.array(z.string()),
});

type FiamFormValues = z.infer<typeof fiamFormSchema>;
type TextField = {
  [Field in keyof FiamFormValues]: FiamFormValues[Field] extends string ? Field : never;
}[keyof FiamFormValues];
type Flag =
  | 'disability'
  | 'ppeRequired'
  | 'ppeUsed'
  | 'preventedDanger'
  | 'workAbroad'
  | 'sports'
  | 'organisedVisit'
  | 'employmentTest'
  | 'assault';

const numberText = (value: number | undefined) => (value === undefined ? '' : String(value));

function formValues(answers: FiamAnswers): FiamFormValues {
  return {
    registerSequence: numberText(answers.registerSequence),
    itmReportNumber: answers.itmReportNumber ?? '',
    itmReportDate: answers.itmReportDate ?? '',
    employerType: answers.employerType ?? '',
    legalForm: answers.legalForm ?? '',
    ownership: answers.ownership ?? '',
    safetyOrganization: answers.safetyOrganization ?? ['servicii_externe'],
    employmentStatus: answers.employmentStatus ?? '',
    citizenship: answers.citizenship ?? '',
    disability: answers.disability ?? false,
    shiftLength: answers.shiftLength ?? '',
    workDaysPerWeek: numberText(answers.workDaysPerWeek),
    shiftStartedAt: answers.shiftStartedAt ?? '',
    hospitalDays: numberText(answers.hospitalDays),
    invalidityGrade: answers.invalidityGrade ?? '',
    invalidityDecisionNumber: answers.invalidityDecisionNumber ?? '',
    invalidityDecisionDate: answers.invalidityDecisionDate ?? '',
    injuryType: answers.injuryType ?? '',
    bodyPart: answers.bodyPart ?? '',
    activityFrequency: answers.activityFrequency ?? '',
    activityParticipation: answers.activityParticipation ?? '',
    activityTraining: answers.activityTraining ?? '',
    ppeRequired: answers.ppeRequired ?? false,
    ppeUsed: answers.ppeUsed ?? false,
    rescue: answers.rescue ?? [],
    preventedDanger: answers.preventedDanger ?? false,
    workAbroad: answers.workAbroad ?? false,
    sports: answers.sports ?? false,
    organisedVisit: answers.organisedVisit ?? false,
    employmentTest: answers.employmentTest ?? false,
    assault: answers.assault ?? false,
    workstation: answers.workstation ?? '',
    workEnvironment: answers.workEnvironment ?? '',
    workingProcess: answers.workingProcess ?? '',
    physicalActivity: answers.physicalActivity ?? '',
    physicalAgent: answers.physicalAgent ?? '',
    deviation: answers.deviation ?? '',
    deviationAgent: answers.deviationAgent ?? '',
    contact: answers.contact ?? '',
    contactAgent: answers.contactAgent ?? '',
    workerCauses: answers.workerCauses ?? [],
    equipmentCauses: answers.equipmentCauses ?? [],
    taskCauses: answers.taskCauses ?? [],
    environmentCauses: answers.environmentCauses ?? [],
  };
}

const toNumber = (value: string) => (value.trim() === '' ? undefined : Number(value));

function changedAnswers(values: FiamFormValues): Partial<Record<keyof FiamAnswers, unknown>> {
  return {
    ...values,
    registerSequence: toNumber(values.registerSequence),
    workDaysPerWeek: toNumber(values.workDaysPerWeek),
    hospitalDays: toNumber(values.hospitalDays),
    itmReportNumber: values.itmReportNumber.trim(),
    invalidityDecisionNumber: values.invalidityDecisionNumber.trim(),
    ppeUsed: values.ppeRequired && values.ppeUsed,
  };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="grid gap-5 border-t pt-5 first:border-t-0 first:pt-0 sm:col-span-2 sm:grid-cols-2"
    >
      <h3 id={id} className="text-base font-semibold sm:col-span-2">
        {title}
      </h3>
      {children}
    </section>
  );
}

export default function FiamForm({
  accident,
  victim,
  data,
  draftExists,
  onClose,
}: FiamDialogProps & { data: FiamData }) {
  const save = useSaveFiamAnswers(accident, victim.id);
  const form = useForm<FiamFormValues>({
    resolver: zodResolver(fiamFormSchema),
    defaultValues: formValues(data.answers),
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting: busy } = form.formState;
  useHoldOpen(busy);
  const ppeRequired = useWatch({ control: form.control, name: 'ppeRequired' });
  const invalidity = data.incapacityOutcome === 'invalidity';

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await save(mergedAnswers(data.answers, changedAnswers(values)));
      toast.success(
        draftExists
          ? 'Datele FIAM au fost salvate. Generează din nou ciorna ca să le cuprindă.'
          : 'Datele FIAM au fost salvate.'
      );
      onClose();
    } catch (cause) {
      form.setError('root.server', {
        message: caseFailure(cause, 'Nu am putut salva datele FIAM. Încearcă din nou.'),
      });
    }
  });

  const describe = (name: FieldPath<FiamFormValues>, id: string) =>
    form.getFieldState(name).error ? `${id}-error` : undefined;

  function select(name: TextField, list: ListName, label: string, id: string) {
    return (
      <Field id={id} label={label} error={errors[name]}>
        <NativeSelect id={id} data-testid={id} disabled={busy} {...form.register(name)}>
          <NativeSelectOption value="">Alege</NativeSelectOption>
          {fiamCodeLists[list].map((option) => (
            <NativeSelectOption key={fiamOptionKey(option)} value={fiamOptionKey(option)}>
              {option.code !== null ? `${option.code} – ${option.label}` : option.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
    );
  }

  function picker(
    name:
      | 'injuryType'
      | 'bodyPart'
      | 'workEnvironment'
      | 'workingProcess'
      | 'physicalActivity'
      | 'deviation'
      | 'contact',
    list: ListName,
    label: string
  ) {
    const id = `fiam-${name}`;
    return (
      <Field id={id} label={label} className="sm:col-span-2">
        <Controller
          control={form.control}
          name={name}
          render={({ field }) => (
            <FiamCodePicker
              id={id}
              testId={id}
              options={fiamCodeLists[list]}
              placeholder="Alege codul"
              value={field.value}
              onChange={field.onChange}
              disabled={busy}
            />
          )}
        />
      </Field>
    );
  }

  function agent(name: 'physicalAgent' | 'deviationAgent' | 'contactAgent', label: string) {
    const id = `fiam-${name}`;
    return (
      <Field id={id} label={label} className="sm:col-span-2">
        <Controller
          control={form.control}
          name={name}
          render={({ field }) => (
            <FiamCodePicker
              id={id}
              testId={id}
              options={fiamMaterialAgents}
              placeholder="Alege agentul material"
              value={field.value}
              onChange={field.onChange}
              disabled={busy}
            />
          )}
        />
      </Field>
    );
  }

  function causes(
    name: 'workerCauses' | 'equipmentCauses' | 'taskCauses' | 'environmentCauses',
    label: string
  ) {
    const id = `fiam-${name}`;
    return (
      <Field id={id} label={label} className="sm:col-span-2">
        <Controller
          control={form.control}
          name={name}
          render={({ field }) => (
            <FiamCodesPicker
              id={id}
              testId={id}
              options={fiamCodeLists[name]}
              placeholder="Alege cauzele"
              value={field.value}
              onChange={field.onChange}
              disabled={busy}
            />
          )}
        />
      </Field>
    );
  }

  function flag(name: Flag, label: string) {
    const id = `fiam-${name}`;
    return (
      <Controller
        control={form.control}
        name={name}
        render={({ field }) => (
          <span className="flex items-start gap-2 sm:col-span-2">
            <Checkbox
              id={id}
              data-testid={id}
              checked={field.value}
              disabled={busy}
              onCheckedChange={(checked) => field.onChange(checked === true)}
            />
            <Label htmlFor={id} className="font-normal leading-snug">
              {label}
            </Label>
          </span>
        )}
      />
    );
  }

  function choices(name: 'safetyOrganization' | 'rescue', label: string) {
    return (
      <Controller
        control={form.control}
        name={name}
        render={({ field }) => (
          <fieldset className="grid gap-2 sm:col-span-2">
            <legend className="mb-1 text-sm font-medium">{label}</legend>
            {fiamCodeLists[name].map((option) => {
              const key = fiamOptionKey(option);
              const id = `fiam-${name}-${key}`;
              return (
                <span key={key} className="flex items-start gap-2">
                  <Checkbox
                    id={id}
                    data-testid={id}
                    checked={field.value.includes(key)}
                    disabled={busy}
                    onCheckedChange={(checked) =>
                      field.onChange(
                        checked === true
                          ? [...field.value, key]
                          : field.value.filter((each) => each !== key)
                      )
                    }
                  />
                  <Label htmlFor={id} className="font-normal">
                    {option.label}
                  </Label>
                </span>
              );
            })}
          </fieldset>
        )}
      />
    );
  }

  return (
    <DialogContent showCloseButton={!busy} data-testid="fiam-dialog" className="sm:max-w-3xl">
      <form ref={formRef} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>Datele FIAM</DialogTitle>
          <DialogDescription {...replayMask}>{victim.displayName}</DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-6 sm:grid-cols-2" {...replayMask}>
          <Section title="Înregistrarea">
            <Field
              id="fiam-registerSequence"
              label="Numărul accidentului în registrul angajatorului"
              error={errors.registerSequence}
            >
              <Input
                id="fiam-registerSequence"
                data-testid="fiam-registerSequence"
                inputMode="numeric"
                autoComplete="off"
                disabled={busy}
                aria-invalid={Boolean(errors.registerSequence)}
                aria-describedby={describe('registerSequence', 'fiam-registerSequence')}
                {...form.register('registerSequence')}
              />
            </Field>
            {data.route === 'itm' && (
              <>
                <Field id="fiam-itmReportNumber" label="Numărul procesului-verbal ITM">
                  <Input
                    id="fiam-itmReportNumber"
                    data-testid="fiam-itmReportNumber"
                    autoComplete="off"
                    disabled={busy}
                    {...form.register('itmReportNumber')}
                  />
                </Field>
                <Field
                  id="fiam-itmReportDate"
                  label="Data procesului-verbal ITM"
                  error={errors.itmReportDate}
                >
                  <Controller
                    control={form.control}
                    name="itmReportDate"
                    render={({ field }) => (
                      <DatePicker
                        id="fiam-itmReportDate"
                        testId="fiam-itmReportDate"
                        value={field.value}
                        disabled={busy}
                        invalid={Boolean(errors.itmReportDate)}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                      />
                    )}
                  />
                </Field>
              </>
            )}
          </Section>
          <Section title="Angajatorul">
            {select('employerType', 'employerType', 'Tipul angajatorului', 'fiam-employerType')}
            {data.derived.legalForm === null &&
              select('legalForm', 'legalForm', 'Forma juridică', 'fiam-legalForm')}
            {data.derived.ownership === null &&
              select('ownership', 'ownership', 'Forma de proprietate', 'fiam-ownership')}
            {choices('safetyOrganization', 'Organizarea activității de prevenire și protecție')}
          </Section>
          <Section title="Persoana accidentată">
            {select(
              'employmentStatus',
              'employmentStatus',
              'Statutul profesional',
              'fiam-employmentStatus'
            )}
            {data.derived.citizenship === null &&
              select('citizenship', 'citizenship', 'Cetățenia', 'fiam-citizenship')}
            {data.derived.shiftLength === null &&
              select('shiftLength', 'shiftLength', 'Durata schimbului', 'fiam-shiftLength')}
            <Field
              id="fiam-workDaysPerWeek"
              label="Zile lucrătoare pe săptămână"
              error={errors.workDaysPerWeek}
            >
              <Input
                id="fiam-workDaysPerWeek"
                data-testid="fiam-workDaysPerWeek"
                inputMode="numeric"
                autoComplete="off"
                disabled={busy}
                aria-invalid={Boolean(errors.workDaysPerWeek)}
                aria-describedby={describe('workDaysPerWeek', 'fiam-workDaysPerWeek')}
                {...form.register('workDaysPerWeek')}
              />
            </Field>
            <Field
              id="fiam-shiftStartedAt"
              label="Ora la care a început schimbul"
              error={errors.shiftStartedAt}
            >
              <Input
                id="fiam-shiftStartedAt"
                data-testid="fiam-shiftStartedAt"
                type="time"
                disabled={busy}
                aria-invalid={Boolean(errors.shiftStartedAt)}
                aria-describedby={describe('shiftStartedAt', 'fiam-shiftStartedAt')}
                {...form.register('shiftStartedAt')}
              />
            </Field>
            {flag('disability', 'Persoană cu handicap')}
          </Section>
          <Section title="Incapacitatea">
            <Field
              id="fiam-hospitalDays"
              label="Zile de spitalizare"
              mark="optional"
              error={errors.hospitalDays}
            >
              <Input
                id="fiam-hospitalDays"
                data-testid="fiam-hospitalDays"
                inputMode="numeric"
                autoComplete="off"
                disabled={busy}
                aria-invalid={Boolean(errors.hospitalDays)}
                aria-describedby={describe('hospitalDays', 'fiam-hospitalDays')}
                {...form.register('hospitalDays')}
              />
            </Field>
            {invalidity && <InvalidityFields form={form} busy={busy} />}
          </Section>
          <Section title="Leziunea">
            {picker('injuryType', 'injuryType', 'Tipul leziunii')}
            {picker('bodyPart', 'bodyPart', 'Partea de corp rănită')}
          </Section>
          <Section title="Activitatea">
            {select(
              'activityFrequency',
              'activityFrequency',
              'Activitatea o făcea în mod',
              'fiam-activityFrequency'
            )}
            {select(
              'activityParticipation',
              'activityParticipation',
              'În activitate acționa',
              'fiam-activityParticipation'
            )}
            {select(
              'activityTraining',
              'activityTraining',
              'Pentru activitate era',
              'fiam-activityTraining'
            )}
            {flag('ppeRequired', 'Trebuia să poarte echipament de protecție')}
            {ppeRequired && flag('ppeUsed', 'Purta echipamentul de protecție')}
            {choices('rescue', 'Acționa din proprie inițiativă pentru salvare')}
            {flag(
              'preventedDanger',
              'Acționa din proprie inițiativă ca să prevină sau să înlăture un pericol'
            )}
            {flag('workAbroad', 'Îndeplinea îndatoriri de serviciu în afara țării')}
            {flag('sports', 'Participa la o activitate cultural-sportivă')}
            {flag(
              'organisedVisit',
              'Participa la o vizită organizată la o persoană fizică sau juridică'
            )}
            {flag(
              'employmentTest',
              'Era în perioada de testare profesională, în vederea angajării'
            )}
            {flag('assault', 'A fost agresată în timpul sarcinilor de serviciu')}
          </Section>
          <Section title="Cum s-a produs">
            {select('workstation', 'workstation', 'Punctul de lucru', 'fiam-workstation')}
            {picker('workEnvironment', 'workEnvironment', 'Mediul de muncă')}
            {picker('workingProcess', 'workingProcess', 'Activitatea desfășurată')}
            {picker('physicalActivity', 'physicalActivity', 'Acțiunea fizică efectivă')}
            {agent('physicalAgent', 'Agentul material al acțiunii fizice')}
            {picker('deviation', 'deviation', 'Abaterea')}
            {agent('deviationAgent', 'Agentul material al abaterii')}
            {picker('contact', 'contact', 'Contactul, modalitatea de rănire')}
            {agent('contactAgent', 'Agentul material al contactului')}
          </Section>
          <Section title="Cauzele">
            {causes('workerCauses', 'Cauze dependente de executant')}
            {causes('equipmentCauses', 'Cauze dependente de mijloacele de producție')}
            {causes('taskCauses', 'Cauze dependente de sarcina de muncă')}
            {causes('environmentCauses', 'Cauze dependente de mediul de muncă')}
          </Section>
        </DialogBody>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="fiam-error" className="mt-4">
            {errors.root.server.message}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="fiam-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
