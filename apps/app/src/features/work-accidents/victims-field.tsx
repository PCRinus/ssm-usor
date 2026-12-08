import { workAccidentConsequences } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import {
  type FieldError,
  type FieldErrors,
  useFieldArray,
  type UseFormReturn,
  useWatch,
} from 'react-hook-form';

import { replayMask } from '@/app/observability/replay-masking';
import { Field, FieldMessage } from '@/components/form-field';
import { EmployeeCombobox } from '@/features/employees/employee-combobox';

import { newVictim, type VictimDraft } from './intake-schema';
import { consequenceLabels } from './work-accident-labels';

export type VictimsForm = { victims: VictimDraft[] };

const errorId = 'intake-victims-error';

export function VictimsField({
  clientId,
  form,
  busy,
  legend,
  required,
  takenEmployeeIds = [],
}: {
  clientId: string;
  form: UseFormReturn<VictimsForm>;
  busy: boolean;
  legend: string;
  required: boolean;
  takenEmployeeIds?: readonly string[];
}) {
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'victims',
    keyName: 'fieldKey',
  });
  const [picked, setPicked] = useState('');
  const victimErrors = form.formState.errors.victims as
    (FieldErrors<VictimsForm>['victims'] & { message?: string }) | undefined;
  const listError = victimErrors?.root ?? (victimErrors?.message ? victimErrors : undefined);

  return (
    <fieldset
      className="grid gap-3 sm:col-span-2"
      aria-describedby={listError ? errorId : undefined}
      data-testid="intake-victims"
    >
      <legend className="mb-2 text-sm font-medium">
        {legend}
        {required && (
          <>
            <span aria-hidden="true" className="ml-1 text-destructive">
              *
            </span>
            <span className="sr-only">(obligatoriu)</span>
          </>
        )}
      </legend>
      {fields.map((victim, index) => (
        <VictimRow
          key={victim.fieldKey}
          index={index}
          form={form}
          busy={busy}
          onRemove={() => remove(index)}
        />
      ))}
      <div className="grid gap-2 sm:flex sm:items-start">
        <div className="min-w-0 flex-1">
          <EmployeeCombobox
            id="intake-employee"
            testId="intake-employee"
            clientId={clientId}
            value={picked}
            disabled={busy}
            onSelect={(employee) => {
              setPicked('');
              if (!employee) return;
              const chosen = form
                .getValues('victims')
                .flatMap((victim) =>
                  victim.person.type === 'employee' ? [victim.person.employeeId] : []
                );
              if ([...chosen, ...takenEmployeeIds].includes(employee.id)) return;
              append(
                newVictim({
                  type: 'employee',
                  employeeId: employee.id,
                  name: `${employee.firstName} ${employee.lastName}`,
                  detail: employee.jobTitle,
                })
              );
              form.clearErrors('victims');
            }}
          />
        </div>
        <Button
          type="button"
          variant="secondary"
          data-testid="intake-add-outside"
          disabled={busy}
          onClick={() => {
            append(newVictim({ type: 'outside', name: '', employerName: '' }));
            form.clearErrors('victims');
          }}
        >
          <UserPlus aria-hidden="true" />
          Adaugă o persoană din afară
        </Button>
      </div>
      <FieldMessage id={errorId} error={listError} />
    </fieldset>
  );
}

function VictimRow({
  index,
  form,
  busy,
  onRemove,
}: {
  index: number;
  form: UseFormReturn<VictimsForm>;
  busy: boolean;
  onRemove: () => void;
}) {
  const victim = useWatch({ control: form.control, name: `victims.${index}` });
  const errors = form.formState.errors.victims?.[index];
  const id = `intake-victim-${index}`;
  const personErrors = errors?.person as
    { name?: FieldError; employerName?: FieldError } | undefined;
  const outside = victim.person.type === 'outside';
  const describe = (error: FieldError | undefined, field: string) =>
    error ? `${id}-${field}-error` : undefined;
  return (
    <div
      data-testid="intake-victim"
      className="grid gap-4 rounded-lg border p-3 sm:grid-cols-2"
      {...replayMask}
    >
      {outside ? (
        <>
          <Field id={`${id}-name`} label="Numele" mark="required" error={personErrors?.name}>
            <Input
              id={`${id}-name`}
              data-testid="intake-victim-name"
              autoComplete="off"
              disabled={busy}
              aria-invalid={Boolean(personErrors?.name)}
              aria-describedby={describe(personErrors?.name, 'name')}
              {...form.register(`victims.${index}.person.name`)}
            />
          </Field>
          <Field
            id={`${id}-employer`}
            label="Angajatorul persoanei"
            mark="required"
            error={personErrors?.employerName}
          >
            <Input
              id={`${id}-employer`}
              data-testid="intake-victim-employer"
              autoComplete="off"
              disabled={busy}
              aria-invalid={Boolean(personErrors?.employerName)}
              aria-describedby={describe(personErrors?.employerName, 'employer')}
              {...form.register(`victims.${index}.person.employerName`)}
            />
          </Field>
        </>
      ) : (
        <p className="grid gap-0.5 text-sm sm:col-span-2">
          <span className="font-medium" data-testid="intake-victim-label">
            {victim.person.name}
          </span>
          <span className="text-muted-foreground">
            {victim.person.type === 'employee' ? victim.person.detail : null}
          </span>
        </p>
      )}
      <Field id={`${id}-consequence`} label="Urmări cunoscute acum">
        <NativeSelect
          id={`${id}-consequence`}
          data-testid="intake-victim-consequence"
          disabled={busy}
          {...form.register(`victims.${index}.consequence`)}
        >
          {workAccidentConsequences.map((value) => (
            <NativeSelectOption key={value} value={value}>
              {consequenceLabels[value]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Field id={`${id}-registration`} label="Înregistrează accidentul">
        <NativeSelect
          id={`${id}-registration`}
          data-testid="intake-victim-registration"
          disabled={busy}
          {...form.register(`victims.${index}.registration`)}
        >
          <NativeSelectOption value="client">Clientul</NativeSelectOption>
          {outside && (
            <NativeSelectOption value="own_employer">Angajatorul persoanei</NativeSelectOption>
          )}
          <NativeSelectOption value="other_employer">Alt angajator</NativeSelectOption>
        </NativeSelect>
      </Field>
      {victim.registration === 'other_employer' && (
        <Field
          id={`${id}-registering`}
          label="Angajatorul care înregistrează"
          mark="required"
          error={errors?.registeringEmployer}
          className="sm:col-span-2"
        >
          <Input
            id={`${id}-registering`}
            data-testid="intake-victim-registering"
            autoComplete="off"
            disabled={busy}
            aria-invalid={Boolean(errors?.registeringEmployer)}
            aria-describedby={describe(errors?.registeringEmployer, 'registering')}
            {...form.register(`victims.${index}.registeringEmployer`)}
          />
        </Field>
      )}
      <div className="sm:col-span-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="intake-victim-remove"
          aria-label={`Scoate: ${victim.person.name.trim() || `persoana ${index + 1}`}`}
          disabled={busy}
          onClick={onRemove}
        >
          Scoate
        </Button>
      </div>
    </div>
  );
}
