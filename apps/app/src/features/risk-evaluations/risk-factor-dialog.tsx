import { zodResolver } from '@hookform/resolvers/zod';
import {
  isUnacceptableRiskLevel,
  preventionMeasureKinds,
  riskLevel,
  sheetComponents,
  type WorkSystemComponent,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { useIsPhone } from '@ssm-usor/ui/hooks/use-mobile';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Plus, X } from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';

import {
  getListRiskFactorSuggestionsQueryKey,
  type ListRiskFactorSuggestionsField,
  useListRiskFactorSuggestions,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { replayShow } from '@/app/observability/replay-masking';
import {
  FormDialogCancel,
  FormDialogContent,
  ResponsiveFormDialog,
} from '@/components/form-dialog';
import {
  DocumentFieldsNote,
  Field,
  FieldMark,
  type FieldRequirement,
} from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { useSavedToast } from '@/features/missing-data/saved-toast';

import { FactorGroupCombobox } from './factor-group-combobox';
import { groupUnder } from './factor-groups';
import type { FactorStore } from './factor-store';
import { ResponsiblePersonCombobox } from './responsible-person-combobox';
import {
  componentLabels,
  type EditableFactor,
  emptyFactorForm,
  factorFormSchema,
  type FactorFormValues,
  gravityClasses,
  gravityOptionLabel,
  measureKindLabels,
  probabilityClasses,
  probabilityOptionLabel,
  type RiskFactor,
  toFactorForm,
  toFactorRequest,
} from './risk-evaluation-schema';
import { riskLevelTint } from './risk-level-tint';

// `null` is closed, 'new' adds a factor, and a factor edits it.
export type FactorEditing = EditableFactor | 'new' | null;

// Floated so the legend is an ordinary grid item: a rendered legend sits on the fieldset's top
// border and cuts it.
const legendClass = 'float-left col-span-full text-sm font-semibold';

const addAnotherKey = 'ssm-usor:risk-factor-add-another';

function readAddAnother() {
  try {
    return localStorage.getItem(addAnotherKey) === 'true';
  } catch {
    return false;
  }
}

function saveAddAnother(on: boolean) {
  try {
    localStorage.setItem(addAnotherKey, String(on));
  } catch {
    // Without storage the box starts unticked on the next opening.
  }
}

export function RiskFactorDialog({
  factors,
  store,
  editing,
  onClose,
  context,
  clientId,
}: {
  factors: Pick<RiskFactor, 'component' | 'group'>[];
  store: FactorStore;
  editing: FactorEditing;
  onClose: () => void;
  /** The position or profile the factors belong to, under the title. */
  context?: string;
  /** The client whose people the person responsible is suggested from; none for a profile. */
  clientId?: string;
}) {
  return (
    <ResponsiveFormDialog open={editing !== null} onClose={onClose}>
      {editing && (
        <RiskFactorForm
          key={editing === 'new' ? 'new' : editing.id}
          context={context}
          clientId={clientId}
          after={factors.at(-1)}
          store={store}
          factor={editing === 'new' ? null : editing}
          onClose={onClose}
        />
      )}
    </ResponsiveFormDialog>
  );
}

function Suggestions({
  id,
  field,
  query,
}: {
  id: string;
  field: ListRiskFactorSuggestionsField;
  query: string;
}) {
  const { request } = useApi();
  const params = { field, query: query.trim() };
  const suggestions = useListRiskFactorSuggestions(params, {
    request,
    query: { queryKey: getListRiskFactorSuggestionsQueryKey(params), staleTime: 30_000 },
  });
  return (
    <datalist id={id}>
      {suggestions.data?.items.map((value) => (
        <option key={value} value={value} />
      ))}
    </datalist>
  );
}

function RiskFactorForm({
  context,
  clientId,
  after,
  store,
  factor,
  onClose,
}: {
  context: string | undefined;
  clientId: string | undefined;
  after: Pick<RiskFactor, 'component' | 'group'> | undefined;
  store: FactorStore;
  factor: EditableFactor | null;
  onClose: () => void;
}) {
  const phone = useIsPhone();
  const savedToast = useSavedToast();
  const form = useForm<FactorFormValues>({
    resolver: zodResolver(factorFormSchema),
    defaultValues: factor ? toFactorForm(factor) : emptyFactorForm(after),
  });
  const measures = useFieldArray({ control: form.control, name: 'measures' });
  const formRef = useRevealErrors(form);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [addAnother, setAddAnother] = useState(readAddAnother);
  const next = useRef<Pick<FactorFormValues, 'component' | 'group'> | null>(null);
  const { errors, isSubmitting: busy } = form.formState;
  const [component, actions, deadline, observations, gravity, probability] = useWatch({
    control: form.control,
    name: ['component', 'actions', 'deadline', 'observations', 'gravityClass', 'probabilityClass'],
  });
  const level = gravity && probability ? riskLevel(Number(gravity), Number(probability)) : null;
  const planMark: FieldRequirement =
    clientId && measures.fields.length > 0 ? { for: 'ssm' } : 'optional';
  const unacceptable = level !== null && isUnacceptableRiskLevel(level);

  // The fields stay disabled until the submission ends, and a disabled field takes no focus.
  useEffect(() => {
    if (busy || !next.current) return;
    form.reset({ ...emptyFactorForm(), ...next.current });
    next.current = null;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    // `reset` drops the registered fields until the next render, so `setFocus` finds none.
    formRef.current?.querySelector<HTMLElement>('#risk-factor-description')?.focus();
  }, [busy, form, formRef]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) =>
    form.handleSubmit(async (values) => {
      try {
        await store.save(factor?.id ?? null, toFactorRequest(values));
        if (!factor && addAnother) {
          // The usual corner would cover the editor's buttons, which the next factor needs.
          savedToast('Factorul a fost adăugat. Completează-l pe următorul.', {
            position: phone ? 'top-center' : 'bottom-left',
          });
          next.current = { component: values.component, group: values.group };
          return;
        }
        savedToast(factor ? 'Factorul a fost salvat.' : 'Factorul a fost adăugat.');
        onClose();
      } catch (cause) {
        form.setError('root.server', {
          message: store.failure(
            cause,
            'Nu am putut salva factorul. Verifică conexiunea și încearcă din nou.'
          ),
        });
      }
    })(event);

  const describedBy = (id: string, invalid: boolean, note: string | null = `${id}-hint`) =>
    invalid ? `${id}-error` : (note ?? undefined);

  const title = factor ? 'Modifică factorul' : 'Factor nou';
  const addAnotherBox = !factor && (
    <Label
      className="w-fit font-normal max-sm:order-1 max-sm:basis-full max-sm:py-1.5 sm:mr-2"
      title="Formularul se golește după salvare; componenta și grupa rămân."
    >
      <Checkbox
        data-testid="risk-factor-add-another"
        checked={addAnother}
        disabled={busy}
        onCheckedChange={(checked) => {
          setAddAnother(checked === true);
          saveAddAnother(checked === true);
        }}
      />
      Adaugă încă unul
    </Label>
  );
  const submit = (
    <Button type="submit" data-testid="risk-factor-save" disabled={busy}>
      {busy ? 'Se salvează…' : factor ? 'Salvează' : 'Adaugă'}
    </Button>
  );

  const fields = (
    <div className="grid gap-6 @container">
      {factor?.sourceProfile && (
        // Not a link: leaving for the library would drop what is typed here.
        <p data-testid="risk-factor-dialog-origin" className="text-sm text-muted-foreground">
          Factorul este și în evaluarea „{factor.sourceProfile.name}” din bibliotecă. Ce schimbi
          aici nu ajunge în bibliotecă.
        </p>
      )}
      <div className="grid gap-5 @md:grid-cols-2">
        <Field
          id="risk-factor-component"
          label="Componenta sistemului de muncă"
          mark="required"
          error={errors.component}
        >
          <NativeSelect
            required
            id="risk-factor-component"
            data-testid="risk-factor-component"
            disabled={busy}
            aria-invalid={Boolean(errors.component)}
            {...form.register('component', {
              onChange: (event: ChangeEvent<HTMLSelectElement>) => {
                if (!event.target.value) return;
                const group = form.getValues('group');
                const kept = groupUnder(event.target.value as WorkSystemComponent, group);
                if (kept !== group) form.setValue('group', kept);
              },
            })}
          >
            {!component && <NativeSelectOption value="">Alege componenta…</NativeSelectOption>}
            {sheetComponents.map((component) => (
              <NativeSelectOption key={component} value={component}>
                {componentLabels[component]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field
          id="risk-factor-group"
          label="Grupa"
          mark="required"
          error={errors.group}
          hint="Alege una dintre grupele componentei sau scrie alta."
        >
          <Controller
            control={form.control}
            name="group"
            render={({ field }) => (
              <FactorGroupCombobox
                id="risk-factor-group"
                testId="risk-factor-group"
                component={component}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                disabled={busy}
                invalid={Boolean(errors.group)}
                describedBy={describedBy('risk-factor-group', Boolean(errors.group))}
              />
            )}
          />
        </Field>
        <Field
          id="risk-factor-description"
          label="Descrierea factorului"
          mark="required"
          error={errors.description}
          hint="Forma concretă de manifestare la acest loc de muncă."
          className="@md:col-span-2"
        >
          <Textarea
            required
            id="risk-factor-description"
            data-testid="risk-factor-description"
            rows={2}
            maxLength={1000}
            disabled={busy}
            aria-invalid={Boolean(errors.description)}
            aria-describedby={describedBy('risk-factor-description', Boolean(errors.description))}
            {...form.register('description')}
          />
        </Field>
      </div>

      <fieldset className="grid gap-5 border-t pt-5 @md:grid-cols-2">
        <legend className={legendClass}>Evaluarea</legend>
        <Field
          id="risk-factor-gravity"
          label="Clasa de gravitate"
          mark="required"
          error={errors.gravityClass}
          hint="Consecința maximă previzibilă."
        >
          <NativeSelect
            required
            id="risk-factor-gravity"
            data-testid="risk-factor-gravity"
            disabled={busy}
            aria-invalid={Boolean(errors.gravityClass)}
            aria-describedby={describedBy('risk-factor-gravity', Boolean(errors.gravityClass))}
            {...form.register('gravityClass')}
          >
            <NativeSelectOption value="">Alege clasa…</NativeSelectOption>
            {gravityClasses.map((value) => (
              <NativeSelectOption key={value} value={String(value)}>
                {gravityOptionLabel(value)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field
          id="risk-factor-probability"
          label="Clasa de probabilitate"
          mark="required"
          error={errors.probabilityClass}
        >
          <NativeSelect
            required
            id="risk-factor-probability"
            data-testid="risk-factor-probability"
            disabled={busy}
            aria-invalid={Boolean(errors.probabilityClass)}
            aria-describedby={describedBy(
              'risk-factor-probability',
              Boolean(errors.probabilityClass),
              null
            )}
            {...form.register('probabilityClass')}
          >
            <NativeSelectOption value="">Alege clasa…</NativeSelectOption>
            {probabilityClasses.map((value) => (
              <NativeSelectOption key={value} value={String(value)}>
                {probabilityOptionLabel(value)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <div className="grid min-w-0 content-start gap-2 @md:col-span-2">
          <p className="text-sm leading-none font-medium">Nivel de risc</p>
          <div
            data-testid="risk-factor-level"
            data-unacceptable={unacceptable || undefined}
            aria-live="polite"
            className="grid gap-1"
          >
            {level === null ? (
              <p className="flex h-9 items-center text-2xl text-muted-foreground">
                <span aria-hidden="true">–</span>
                <span className="sr-only">Alege cele două clase.</span>
              </p>
            ) : (
              <>
                <p className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      'inline-grid size-9 place-items-center rounded-[9px] text-base font-medium tabular-nums',
                      riskLevelTint(level)
                    )}
                  >
                    <span className="sr-only">Nivel </span>
                    {level}
                  </span>
                  <span
                    className={cn(
                      'text-sm',
                      unacceptable
                        ? 'font-medium text-destructive-foreground'
                        : 'text-muted-foreground'
                    )}
                  >
                    {unacceptable ? 'Inacceptabil' : 'Acceptabil'}
                  </span>
                </p>
                {unacceptable && measures.fields.length === 0 && (
                  <p className="text-xs text-destructive-foreground">
                    Are nevoie de cel puțin o măsură de prevenire.
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </fieldset>

      {clientId && (unacceptable || measures.fields.length > 0) && <DocumentFieldsNote required />}
      <fieldset className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 border-t pt-5">
        <legend className="float-left text-sm font-semibold">
          Măsuri de prevenire
          <FieldMark mark={clientId && unacceptable ? { for: 'ssm' } : 'optional'} />
        </legend>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          data-testid="risk-factor-measure-add"
          disabled={busy || measures.fields.length >= 30}
          onClick={() => measures.append({ kind: 'technical', description: '' })}
        >
          <Plus aria-hidden="true" />
          Adaugă o măsură
        </Button>
        {measures.fields.length === 0 ? (
          <p className="col-span-2 text-sm text-muted-foreground">
            Un factor fără măsuri nu intră în planul de prevenire.
          </p>
        ) : (
          <ol className="col-span-2 grid gap-4 @md:gap-3">
            {measures.fields.map((measure, index) => {
              const error = errors.measures?.[index]?.description;
              const id = `risk-factor-measure-${index}`;
              return (
                <li
                  key={measure.id}
                  data-testid="risk-factor-measure"
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 [grid-template-areas:'kind_remove'_'text_text'] @md:grid-cols-[10.5rem_minmax(0,1fr)_auto] @md:items-start @md:[grid-template-areas:'kind_text_remove']"
                >
                  <div className="[grid-area:kind]">
                    <NativeSelect
                      aria-label={`Felul măsurii ${index + 1}`}
                      data-testid="risk-factor-measure-kind"
                      disabled={busy}
                      {...form.register(`measures.${index}.kind`)}
                    >
                      {preventionMeasureKinds.map((kind) => (
                        <NativeSelectOption key={kind} value={kind}>
                          {measureKindLabels[kind]}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="grid gap-2 [grid-area:text]">
                    <Textarea
                      id={id}
                      aria-label={`Măsura ${index + 1}`}
                      required
                      data-testid="risk-factor-measure-description"
                      rows={1}
                      maxLength={2000}
                      disabled={busy}
                      className="min-h-11 py-3"
                      aria-invalid={Boolean(error)}
                      aria-describedby={error ? `${id}-error` : undefined}
                      {...form.register(`measures.${index}.description`)}
                    />
                    {error && (
                      <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
                        {error.message}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 [grid-area:remove]"
                    data-testid="risk-factor-measure-remove"
                    aria-label={`Scoate măsura ${index + 1}`}
                    disabled={busy}
                    onClick={() => measures.remove(index)}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ol>
        )}
      </fieldset>

      <fieldset className="grid gap-5 border-t pt-5 @md:grid-cols-2">
        <legend className={legendClass}>Planul de prevenire</legend>
        <p
          id="risk-factor-plan-note"
          className="-mt-3 text-sm text-muted-foreground @md:col-span-2"
        >
          Cine răspunde de măsuri la client și până când. De obicei administratorul; apare în planul
          de prevenire și protecție.
        </p>
        <Field
          id="risk-factor-actions"
          label="Acțiuni în vederea realizării măsurilor"
          mark="optional"
          error={errors.actions}
          className="@md:col-span-2"
        >
          <Input
            id="risk-factor-actions"
            data-testid="risk-factor-plan-actions"
            list="risk-factor-actions-suggestions"
            autoComplete="off"
            disabled={busy}
            aria-invalid={Boolean(errors.actions)}
            aria-describedby={describedBy('risk-factor-actions', Boolean(errors.actions), null)}
            {...form.register('actions')}
          />
          <Suggestions id="risk-factor-actions-suggestions" field="actions" query={actions} />
        </Field>
        <Field
          id="risk-factor-deadline"
          label="Termen"
          subgrid="sm"
          mark={planMark}
          error={errors.deadline}
        >
          <Input
            id="risk-factor-deadline"
            data-testid="risk-factor-deadline"
            list="risk-factor-deadline-suggestions"
            autoComplete="off"
            placeholder="Permanent, 30.11.2026, trimestrial…"
            disabled={busy}
            aria-invalid={Boolean(errors.deadline)}
            aria-describedby={describedBy(
              'risk-factor-deadline',
              Boolean(errors.deadline),
              'risk-factor-plan-note'
            )}
            {...form.register('deadline')}
          />
          <Suggestions id="risk-factor-deadline-suggestions" field="deadline" query={deadline} />
        </Field>
        <Field
          id="risk-factor-responsible"
          label="Persoana care răspunde"
          subgrid="sm"
          mark={planMark}
          error={errors.responsiblePerson}
        >
          <Controller
            control={form.control}
            name="responsiblePerson"
            render={({ field }) => (
              <ResponsiblePersonCombobox
                id="risk-factor-responsible"
                clientId={clientId}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                disabled={busy}
                invalid={Boolean(errors.responsiblePerson)}
                describedBy={describedBy(
                  'risk-factor-responsible',
                  Boolean(errors.responsiblePerson),
                  'risk-factor-plan-note'
                )}
              />
            )}
          />
        </Field>
        <Field
          id="risk-factor-observations"
          label="Observații"
          mark="optional"
          error={errors.observations}
          className="@md:col-span-2"
        >
          <Input
            id="risk-factor-observations"
            data-testid="risk-factor-observations"
            list="risk-factor-observations-suggestions"
            autoComplete="off"
            disabled={busy}
            aria-invalid={Boolean(errors.observations)}
            aria-describedby={describedBy(
              'risk-factor-observations',
              Boolean(errors.observations),
              null
            )}
            {...form.register('observations')}
          />
          <Suggestions
            id="risk-factor-observations-suggestions"
            field="observations"
            query={observations}
          />
        </Field>
      </fieldset>
      {errors.root?.server && (
        <Notice variant="destructive" data-testid="risk-factor-error">
          {errors.root.server.message}
        </Notice>
      )}
    </div>
  );

  return (
    <FormDialogContent
      className="sm:max-w-3xl"
      data-testid="risk-factor-dialog"
      bodyRef={bodyRef}
      title={title}
      description={context}
      dirty={form.formState.isDirty}
      saving={busy}
      form={{ ...replayShow, ref: formRef, onSubmit: (event) => void onSubmit(event) }}
      footer={
        <>
          <FormDialogCancel className="sm:mr-auto" disabled={busy} />
          {addAnotherBox}
          {submit}
        </>
      }
    >
      {fields}
    </FormDialogContent>
  );
}
