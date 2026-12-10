import { zodResolver } from '@hookform/resolvers/zod';
import { printedDate } from '@ssm-usor/contracts';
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
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { toast } from '@ssm-usor/ui/lib/toast';
import { type ReactNode, useId, useState } from 'react';
import { Controller, type FieldPath, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { replayMask } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { DatePicker } from '@/components/date-picker';
import { Field } from '@/components/form-field';
import { HelpLink } from '@/components/help-link';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { isoToDate } from '@/lib/dates';

import type { AccidentCase } from '../steps/step-parts';
import { caseFormFailure } from '../use-case-actions';
import type { Victim } from '../victim-input';
import { stepTitles } from '../work-accident-labels';
import { FiamCodePicker, FiamCodesPicker } from './fiam-code-picker';
import {
  type FiamAnswers,
  type FiamCaseAnswers,
  type FiamData,
  mergedAnswers,
  useSaveFiamAnswers,
} from './fiam-data';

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
  fiamNumber: z.string().trim().max(50, 'Numărul FIAM are cel mult 50 de caractere.'),
  registerSequence: wholeNumber(1, 9999, 'Scrie un număr de la 1 în sus.'),
  employerType: z.string(),
  legalForm: z.string(),
  ownership: z.string(),
  safetyOrganization: z.array(z.string()),
  outsideSurname: z.string().trim().max(150, 'Numele de familie are cel mult 150 de caractere.'),
  outsideGivenName: z.string().trim().max(150, 'Prenumele are cel mult 150 de caractere.'),
  outsideDomicile: z.string().trim().max(300, 'Domiciliul are cel mult 300 de caractere.'),
  outsideOccupation: z.string().trim().max(200, 'Ocupația are cel mult 200 de caractere.'),
  workplaceStartedOn: optionalDay,
  shifts: wholeNumber(1, 24, 'Scrie un număr de schimburi de la 1 la 24.'),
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
  invalidityDecisionNumber: z
    .string()
    .trim()
    .max(100, 'Numărul deciziei are cel mult 100 de caractere.'),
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

const caseFields = [
  'registerSequence',
  'employerType',
  'legalForm',
  'ownership',
  'safetyOrganization',
] as const;
const numberFields = ['registerSequence', 'shifts', 'workDaysPerWeek', 'hospitalDays'] as const;
const isOneOf = <Name extends string>(names: readonly Name[], name: string): name is Name =>
  (names as readonly string[]).includes(name);

function formValues(answers: FiamAnswers, caseAnswers: FiamCaseAnswers): FiamFormValues {
  const values = Object.entries(fiamFormSchema.shape).map(([name, schema]) => {
    const saved: unknown = isOneOf(caseFields, name)
      ? caseAnswers[name]
      : answers[name as keyof FiamAnswers];
    if (isOneOf(numberFields, name)) return [name, saved === undefined ? '' : String(saved)];
    const empty = schema instanceof z.ZodArray ? [] : schema instanceof z.ZodBoolean ? false : '';
    return [name, saved ?? empty];
  });
  return {
    ...(Object.fromEntries(values) as FiamFormValues),
    safetyOrganization: caseAnswers.safetyOrganization ?? ['servicii_externe'],
  };
}

const toNumber = (value: string) => (value.trim() === '' ? undefined : Number(value));

type Kind = 'form' | 'case' | 'annex';

const kinds = {
  form: {
    testId: 'fiam-dialog',
    title: 'Datele FIAM',
    width: 'sm:max-w-3xl',
    saved: 'Datele FIAM au fost salvate.',
    regenerate: 'Generează din nou ciorna ca să le cuprindă.',
    failure: 'Nu am putut salva datele FIAM. Încearcă din nou.',
  },
  case: {
    testId: 'fiam-case-dialog',
    title: 'Datele comune FIAM',
    width: 'sm:max-w-3xl',
    saved: 'Datele comune FIAM au fost salvate.',
    regenerate: 'Generează din nou ciornele ca să le cuprindă.',
    failure: 'Nu am putut salva datele FIAM. Încearcă din nou.',
  },
  annex: {
    testId: 'fiam-annex-dialog',
    title: 'Datele anexei FIAM',
    width: 'sm:max-w-xl',
    saved: 'Datele anexei au fost salvate.',
    regenerate: 'Generează din nou ciorna ca să le cuprindă.',
    failure: 'Nu am putut salva datele anexei. Încearcă din nou.',
  },
} satisfies Record<Kind, Record<string, string>>;

function submittedAnswers(values: FiamFormValues, data: FiamData, kind: Kind) {
  const {
    fiamNumber,
    registerSequence,
    employerType,
    legalForm,
    ownership,
    safetyOrganization,
    ...person
  } = values;

  if (kind === 'case') {
    return {
      expectedUpdatedAt: data.updatedAt,
      caseAnswers: {
        ...mergedAnswers(data.caseAnswers, {
          registerSequence: toNumber(registerSequence),
          employerType,
          legalForm,
          ownership,
        }),
        safetyOrganization,
      },
    };
  }

  const hospitalDays = toNumber(person.hospitalDays);
  return {
    expectedUpdatedAt: data.updatedAt,
    answers: mergedAnswers(
      data.answers,
      kind === 'annex'
        ? {
            fiamNumber,
            hospitalDays,
            invalidityGrade: person.invalidityGrade,
            invalidityDecisionNumber: person.invalidityDecisionNumber,
            invalidityDecisionDate: person.invalidityDecisionDate,
          }
        : {
            ...person,
            shifts: toNumber(person.shifts),
            workDaysPerWeek: toNumber(person.workDaysPerWeek),
            hospitalDays,
            ppeUsed: person.ppeRequired && person.ppeUsed,
          }
    ),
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

function codeLabel(list: ListName, value: string) {
  return fiamCodeLists[list].find((option) => fiamOptionKey(option) === value)?.label ?? value;
}

function DerivedRow({
  name,
  label,
  value,
  source,
}: {
  name: TextField | 'itmReportNumber' | 'itmReportReceivedOn';
  label: string;
  value: string;
  source: string;
}) {
  const id = `fiam-${name}-derived`;
  return (
    <Field id={id} label={label} hint={source}>
      <Textarea
        size="line"
        id={id}
        data-testid={id}
        value={value}
        readOnly
        aria-describedby={`${id}-hint`}
        className="bg-muted"
      />
    </Field>
  );
}

export default function FiamForm({
  kind,
  accident,
  victim,
  data: latestData,
  draftExists,
  onClose,
}: {
  kind: Kind;
  accident: AccidentCase;
  victim: Victim;
  data: FiamData;
  // A draft generated earlier keeps the data it was generated with.
  draftExists: boolean;
  onClose: () => void;
}) {
  const text = kinds[kind];
  const [data] = useState(latestData);
  const save = useSaveFiamAnswers(accident, victim.id);
  const form = useForm<FiamFormValues>({
    resolver: zodResolver(fiamFormSchema),
    defaultValues: formValues(data.answers, data.caseAnswers),
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting: busy } = form.formState;
  useHoldOpen(busy);
  const ppeRequired = useWatch({ control: form.control, name: 'ppeRequired' });

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await save(submittedAnswers(values, data, kind));
      toast.success(draftExists ? `${text.saved} ${text.regenerate}` : text.saved);
      onClose();
    } catch (cause) {
      form.setError('root.server', { message: caseFormFailure(cause, text.failure) });
    }
  });

  const describe = (name: FieldPath<FiamFormValues>, id: string) =>
    form.getFieldState(name).error ? `${id}-error` : undefined;

  function select(
    name: TextField,
    list: ListName,
    label: string,
    id: string,
    emptyLabel = 'Alege'
  ) {
    return (
      <Field id={id} label={label} error={errors[name]}>
        <NativeSelect id={id} data-testid={id} disabled={busy} {...form.register(name)}>
          <NativeSelectOption value="">{emptyLabel}</NativeSelectOption>
          {fiamCodeLists[list].map((option) => (
            <NativeSelectOption key={fiamOptionKey(option)} value={fiamOptionKey(option)}>
              {option.code !== null ? `${option.code} – ${option.label}` : option.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
    );
  }

  function code(name: 'legalForm' | 'ownership' | 'citizenship', label: string, source: string) {
    const value = data.derived[name];
    return value === null ? (
      select(name, name, label, `fiam-${name}`)
    ) : (
      <DerivedRow name={name} label={label} value={codeLabel(name, value)} source={source} />
    );
  }

  function input(name: TextField, label: string, inputMode?: 'numeric') {
    const id = `fiam-${name}`;
    return (
      <Field id={id} label={label} error={errors[name]}>
        <Input
          id={id}
          data-testid={id}
          autoComplete="off"
          disabled={busy}
          inputMode={inputMode}
          aria-invalid={Boolean(errors[name])}
          aria-describedby={describe(name, id)}
          {...form.register(name)}
        />
      </Field>
    );
  }

  function date(name: 'workplaceStartedOn' | 'invalidityDecisionDate', label: string) {
    const id = `fiam-${name}`;
    return (
      <Field id={id} label={label} error={errors[name]}>
        <Controller
          control={form.control}
          name={name}
          render={({ field }) => (
            <DatePicker
              id={id}
              testId={id}
              value={field.value}
              disabled={busy}
              invalid={Boolean(errors[name])}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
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
              const suggested =
                name === 'safetyOrganization' &&
                key === 'servicii_externe' &&
                data.caseAnswers.safetyOrganization === undefined;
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
                    {suggested && <span className="text-muted-foreground"> (propus)</span>}
                  </Label>
                </span>
              );
            })}
          </fieldset>
        )}
      />
    );
  }

  const incapacity = (
    <>
      <Field
        id="fiam-hospitalDays"
        label="Zile de spitalizare"
        mark={kind === 'form' ? 'optional' : undefined}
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
      {data.incapacityOutcome === 'invalidity' && (
        <>
          <Field id="fiam-invalidityGrade" label="Gradul de invaliditate">
            <NativeSelect
              id="fiam-invalidityGrade"
              data-testid="fiam-invalidityGrade"
              disabled={busy}
              {...form.register('invalidityGrade')}
            >
              <NativeSelectOption value="">Alege</NativeSelectOption>
              {fiamCodeLists.invalidityGrade.map((option) => (
                <NativeSelectOption key={option.code} value={option.code}>
                  {option.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          {input('invalidityDecisionNumber', 'Numărul deciziei de invaliditate')}
          {date('invalidityDecisionDate', 'Data deciziei de invaliditate')}
        </>
      )}
    </>
  );

  return (
    <DialogContent showCloseButton={!busy} data-testid={text.testId} className={text.width}>
      <form ref={formRef} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <div className="flex items-center justify-center gap-1 sm:justify-start">
            <DialogTitle>{text.title}</DialogTitle>
            {kind === 'form' && (
              <HelpLink topic="accidente.coduri-fiam" label="Ajutor: Codurile din FIAM" />
            )}
          </div>
          <DialogDescription {...replayMask}>
            {kind === 'case'
              ? 'Se folosesc în toate formularele FIAM din dosar.'
              : victim.displayName}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-6 sm:grid-cols-2" {...replayMask}>
          {kind === 'annex' ? (
            <>
              {input('fiamNumber', 'Numărul FIAM dat de ITM')}
              {incapacity}
            </>
          ) : kind === 'case' ? (
            <Section title="Evenimentul și angajatorul">
              {input(
                'registerSequence',
                'Numărul accidentului în registrul angajatorului',
                'numeric'
              )}
              {select('employerType', 'employerType', 'Tipul angajatorului', 'fiam-employerType')}
              {code('legalForm', 'Forma juridică', 'Din denumirea clientului')}
              {code(
                'ownership',
                'Forma de proprietate',
                'Din forma de proprietate de la datele cazului'
              )}
              {data.route === 'itm' && (
                <>
                  <DerivedRow
                    name="itmReportNumber"
                    label="Numărul procesului-verbal ITM"
                    value={data.itmReport?.number ?? '—'}
                    source={`Din pasul „${stepTitles.itm_report}”`}
                  />
                  <DerivedRow
                    name="itmReportReceivedOn"
                    label="Data primirii procesului-verbal ITM"
                    value={data.itmReport ? printedDate(data.itmReport.receivedOn) : '—'}
                    source={`Din pasul „${stepTitles.itm_report}”`}
                  />
                </>
              )}
              {choices('safetyOrganization', 'Organizarea activității de prevenire și protecție')}
            </Section>
          ) : (
            <>
              <Section title="Persoana accidentată">
                {select(
                  'employmentStatus',
                  'employmentStatus',
                  'Statutul profesional',
                  'fiam-employmentStatus'
                )}
                {code(
                  'citizenship',
                  'Cetățenia',
                  data.derived.citizenshipSource === 'case'
                    ? 'Din datele persoanei din dosar'
                    : 'Din fișa lucrătorului'
                )}
                {!data.hasWorkerRecord && (
                  <>
                    {input('outsideSurname', 'Nume de familie')}
                    {input('outsideGivenName', 'Prenume')}
                    {input('outsideDomicile', 'Domiciliul')}
                    {input('outsideOccupation', 'Ocupația')}
                  </>
                )}
                {data.derived.shifts !== null && (
                  <DerivedRow
                    name="shifts"
                    label="Număr de schimburi propus"
                    value={String(data.derived.shifts)}
                    source="Din „Schimburi lucrate”, la datele cazului"
                  />
                )}
                {input(
                  'shifts',
                  data.derived.shifts === null ? 'Numărul de schimburi' : 'Alt număr de schimburi',
                  'numeric'
                )}
                {data.derived.shiftLength !== null && (
                  <DerivedRow
                    name="shiftLength"
                    label="Durata propusă a schimbului"
                    value={codeLabel('shiftLength', data.derived.shiftLength)}
                    source="Din „Ore lucrate în ziua respectivă”, la datele cazului"
                  />
                )}
                {select(
                  'shiftLength',
                  'shiftLength',
                  data.derived.shiftLength === null
                    ? 'Durata schimbului'
                    : 'Altă durată a schimbului',
                  'fiam-shiftLength',
                  data.derived.shiftLength === null ? 'Alege' : 'Folosește durata propusă'
                )}
                {data.derived.workplaceStartedOn && (
                  <DerivedRow
                    name="workplaceStartedOn"
                    label="Data propusă pentru încadrarea la locul de muncă"
                    value={printedDate(data.derived.workplaceStartedOn)}
                    source="Din data angajării din fișa lucrătorului"
                  />
                )}
                {date(
                  'workplaceStartedOn',
                  data.derived.workplaceStartedOn
                    ? 'Altă dată de încadrare la locul de muncă'
                    : 'Data încadrării la locul de muncă'
                )}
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
              <Section title="Incapacitatea">{incapacity}</Section>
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
                {flag('assault', 'Victimă a unei agresiuni în timpul sarcinilor de serviciu')}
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
            </>
          )}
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
