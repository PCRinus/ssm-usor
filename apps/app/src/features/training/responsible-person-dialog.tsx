import { zodResolver } from '@hookform/resolvers/zod';
import {
  clientConflictReasons,
  requiredWorkersRepresentatives,
  responsiblePersonConflictReasons,
  type ResponsiblePersonRole,
  samePerson,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import {
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Input } from '@ssm-usor/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useEffect, useEffectEvent } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import {
  getGetClientDocumentDetailsQueryKey,
  getGetClientQueryKey,
  getListResponsiblePersonsQueryKey,
  getListWorkplacesQueryKey,
  type ResponsiblePersonListResponse,
  useCreateResponsiblePerson,
  useGetClient,
  useGetClientDocumentDetails,
  useListResponsiblePersons,
  useListWorkplaces,
  useUpdateResponsiblePerson,
  type WorkplaceListResponse,
} from '@/api/generated/api';
import { apiErrorBody, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { replayShow } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { Field, FieldMessage, personalError } from '@/components/form-field';
import { Masked } from '@/components/replay';
import { useRevealErrors } from '@/components/use-reveal-errors';
import {
  type Administrator,
  administratorValue,
  EmployeeCombobox,
} from '@/features/employees/employee-combobox';
import { useSavedToast } from '@/features/missing-data/saved-toast';
import { commonFailure } from '@/lib/api-errors';

import {
  emptyResponsiblePersonForm,
  type ResponsiblePerson,
  responsiblePersonFormSchema,
  type ResponsiblePersonFormValues,
  responsibleRoleLabels,
  toResponsiblePersonForm,
  toResponsiblePersonRequest,
} from './responsible-person-schema';

// Only the dialog reads this way; saved roles and badges keep the order of the database enum.
const dialogRoleOrder: readonly ResponsiblePersonRole[] = [
  'workplace_manager',
  'first_aid',
  'imminent_danger',
  'risk_evaluation_team',
  'fire_safety_coordinator',
  'fire_intervention_leader',
  'workers_representative',
];

// `null` is closed, 'new' adds a person, and a person edits them.
export type ResponsiblePersonEditing = ResponsiblePerson | 'new' | null;

export const responsiblePersonsOfArchivedClientMessage =
  'Clientul este arhivat; persoanele lui responsabile nu se mai schimbă.';

// `pointedRole` comes with a row of missing data: ticked for a new person, and for someone who
// holds it, the checkbox to untick.
export function ResponsiblePersonDialog({
  clientId,
  editing,
  pointedRole = null,
  onClose,
}: {
  clientId: string;
  editing: ResponsiblePersonEditing;
  pointedRole?: ResponsiblePersonRole | null;
  onClose: () => void;
}) {
  return (
    <FormDialog open={editing !== null} onClose={onClose}>
      {editing && (
        <ResponsiblePersonForm
          key={editing === 'new' ? 'new' : editing.id}
          clientId={clientId}
          person={editing === 'new' ? null : editing}
          pointedRole={pointedRole}
          onClose={onClose}
        />
      )}
    </FormDialog>
  );
}

function ResponsiblePersonForm({
  clientId,
  person,
  pointedRole,
  onClose,
}: {
  clientId: string;
  person: ResponsiblePerson | null;
  pointedRole: ResponsiblePersonRole | null;
  onClose: () => void;
}) {
  const { request, queryClient, key } = useApi();
  const savedToast = useSavedToast();
  const create = useCreateResponsiblePerson({ request });
  const update = useUpdateResponsiblePerson({ request });
  // The page shows the legal representative from the same query, so it is already loaded.
  const details = useGetClientDocumentDetails(clientId, {
    request,
    query: { queryKey: key(getGetClientDocumentDetailsQueryKey(clientId)) },
  });
  // The client page loaded it; refetched because adding employees does not invalidate it, and
  // its count is the one generation goes by (ADR 010).
  const client = useGetClient(clientId, {
    request,
    query: { queryKey: key(getGetClientQueryKey(clientId)), refetchOnMount: 'always' },
  });
  const workplaces = useListWorkplaces(clientId, {
    request,
    query: { queryKey: key(getListWorkplacesQueryKey(clientId)) },
  });
  const persons = useListResponsiblePersons(clientId, {
    request,
    query: { queryKey: key(getListResponsiblePersonsQueryKey(clientId)) },
  });
  const form = useForm<ResponsiblePersonFormValues>({
    resolver: zodResolver(responsiblePersonFormSchema),
    defaultValues: person
      ? toResponsiblePersonForm(person)
      : { ...emptyResponsiblePersonForm, roles: pointedRole ? [pointedRole] : [] },
  });
  const formRef = useRevealErrors(form);
  const { errors } = form.formState;
  const busy = create.isPending || update.isPending;
  useHoldOpen(busy);
  const [typedTitle, employeeId, typedName] = useWatch({
    control: form.control,
    name: ['jobTitle', 'employeeId', 'fullName'],
  });
  const savedDetails = details.data?.documentDetails;
  const legalRepresentativeName = savedDetails?.legalRepresentativeName?.trim();
  const administrator: Administrator | null | undefined = !savedDetails
    ? undefined
    : legalRepresentativeName
      ? {
          fullName: legalRepresentativeName,
          jobTitle: savedDetails.legalRepresentativeRole?.trim() || 'Administrator',
          employeeId: savedDetails.legalRepresentativeEmployeeId ?? null,
        }
      : null;
  const administratorChosen =
    administrator != null &&
    (administrator.employeeId
      ? employeeId === administrator.employeeId
      : !employeeId && samePerson(typedName, administrator.fullName));
  // Someone picked while adding who is listed already gets the new roles on that entry: one
  // employee has one entry. Once the create went through, the list holds the person just added.
  const listed =
    person || create.isSuccess
      ? undefined
      : persons.data?.items.find((item) =>
          employeeId
            ? item.employeeId === employeeId
            : administratorChosen &&
              !item.employeeId &&
              samePerson(item.fullName, administrator.fullName)
        );
  const stored = person ?? listed;
  // Adding never takes a role away: that is done on the person's entry. The representative
  // stays free, so a legal representative holding it can be fixed.
  const kept = (role: ResponsiblePersonRole) =>
    Boolean(listed?.roles.includes(role)) &&
    !(role === 'workers_representative' && administratorChosen);
  const takeOverListed = useEffectEvent(() => {
    if (!listed) return;
    const before = form.getValues();
    const added = listed.roles.filter((role) => !before.roles.includes(role));
    const fill = { shouldDirty: true, shouldValidate: form.formState.isSubmitted };
    form.setValue('fullName', listed.fullName, fill);
    form.setValue('jobTitle', listed.jobTitle, fill);
    form.setValue('workplaceId', listed.workplaceId ?? '', fill);
    form.setValue('roles', [...before.roles, ...added], fill);
    return () => {
      form.setValue(
        'roles',
        form.getValues('roles').filter((role) => !added.includes(role)),
        fill
      );
      form.setValue('workplaceId', before.workplaceId, fill);
    };
  });
  useEffect(() => takeOverListed(), [listed?.id]);
  const employeeCount = client.data?.client.currentEmployeeCount;
  // Below 10 employees the role does not exist (H.G. 1425/2006 art. 53), unless the person
  // already holds it, to be unticked, or a decision 1.5 generated earlier asks for it through a
  // row of missing data.
  const representativeOffered =
    (stored?.roles.includes('workers_representative') ?? false) ||
    pointedRole === 'workers_representative' ||
    (employeeCount !== undefined && requiredWorkersRepresentatives(employeeCount) > 0);
  const roles = representativeOffered
    ? dialogRoleOrder
    : dialogRoleOrder.filter((role) => role !== 'workers_representative');
  const contractTitle = stored?.employeeJobTitle;
  const contractTitleHint =
    contractTitle && contractTitle !== typedTitle.trim()
      ? `În contractul lucrătorului este acum „${contractTitle}”.`
      : undefined;

  const onSubmit = form.handleSubmit(async (values) => {
    // From the entry as it is now: a refetch since it was taken over may have added a role.
    const data = toResponsiblePersonRequest({
      ...values,
      roles: [...values.roles, ...(listed?.roles.filter(kept) ?? [])],
    });
    try {
      if (stored) {
        await update.mutateAsync({ clientId, responsiblePersonId: stored.id, data });
      } else {
        await create.mutateAsync({ clientId, data });
      }
      await queryClient.invalidateQueries({
        queryKey: getListResponsiblePersonsQueryKey(clientId),
      });
      savedToast(stored ? 'Persoana a fost salvată.' : 'Persoana a fost adăugată.');
      onClose();
    } catch (cause) {
      const status = cause instanceof ApiHttpError ? cause.status : null;
      const body = apiErrorBody(cause);
      if (
        status === 409 &&
        body?.reason === responsiblePersonConflictReasons.workersRepresentativeIsLegalRepresentative
      ) {
        const legalRepresentative = details.data?.documentDetails.legalRepresentativeName;
        form.setError('roles', {
          type: personalError,
          message: legalRepresentative
            ? `„${values.fullName.trim()}” are același nume ca reprezentantul legal al clientului, „${legalRepresentative}”, și nu poate fi și reprezentantul lucrătorilor.`
            : `${values.fullName.trim()} este reprezentantul legal al clientului și nu poate fi și reprezentantul lucrătorilor.`,
        });
        return;
      }
      if (body?.reason === clientConflictReasons.clientArchived) {
        form.setError('root.server', { message: responsiblePersonsOfArchivedClientMessage });
        return;
      }
      if (status === 409) {
        // Added meanwhile: with the list fresh, the form takes that entry over.
        await queryClient.invalidateQueries({
          queryKey: getListResponsiblePersonsQueryKey(clientId),
        });
        const added = queryClient
          .getQueryData<ResponsiblePersonListResponse>(
            key(getListResponsiblePersonsQueryKey(clientId))
          )
          ?.items.some((item) => item.employeeId === values.employeeId);
        if (!person && added) return;
        form.setError('employeeId', {
          message: 'Lucrătorul este deja în listă. Modifică responsabilitățile lui de acolo.',
        });
        return;
      }
      if (status === 400 && body?.issues?.some((issue) => issue.path === 'employeeId')) {
        form.setError('employeeId', { message: 'Lucrătorul nu aparține acestui client.' });
        return;
      }
      if (status === 400 && body?.issues?.some((issue) => issue.path === 'workplaceId')) {
        await queryClient.invalidateQueries({ queryKey: getListWorkplacesQueryKey(clientId) });
        const chosen = queryClient
          .getQueryData<WorkplaceListResponse>(key(getListWorkplacesQueryKey(clientId)))
          ?.items.find((workplace) => workplace.id === values.workplaceId);
        form.setError('workplaceId', {
          message:
            chosen && !chosen.officeHasActivity
              ? 'La sediul social nu se desfășoară activitate. Alege alt punct de lucru sau toate punctele de lucru.'
              : 'Punctul de lucru a fost arhivat. Alege altul sau toate punctele de lucru.',
        });
        return;
      }
      form.setError('root.server', {
        message:
          commonFailure(cause) ??
          (status === 404
            ? 'Persoana nu mai există la acest client.'
            : 'Nu am putut salva persoana. Verifică conexiunea și încearcă din nou.'),
      });
    }
  });

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="responsible-dialog"
      className="sm:max-w-2xl"
      onOpenAutoFocus={
        person && pointedRole
          ? (event) => {
              event.preventDefault();
              document.getElementById(`responsible-role-${pointedRole}`)?.focus();
            }
          : undefined
      }
    >
      <form ref={formRef} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>
            {person ? 'Modifică persoana responsabilă' : 'Adaugă o persoană responsabilă'}
          </DialogTitle>
        </DialogHeader>
        {person && pointedRole === 'workers_representative' && (
          <Notice variant="warning" data-testid="responsible-clash" className="mt-5">
            <Masked>{person.fullName}</Masked> are același nume ca reprezentantul legal al
            clientului, așa că nu poate fi și reprezentantul lucrătorilor. Debifează rolul aici și
            numește alt lucrător.
          </Notice>
        )}
        <DialogBody className="mt-5 grid gap-5 sm:grid-cols-2">
          <Field
            id="responsible-employee"
            label="Lucrător"
            mark="optional"
            hint="Alege un lucrător sau administratorul, ori completează numele și funcția."
            error={errors.employeeId}
            className="sm:col-span-2"
          >
            <Controller
              control={form.control}
              name="employeeId"
              render={({ field }) => (
                <EmployeeCombobox
                  id="responsible-employee"
                  clientId={clientId}
                  value={
                    administratorChosen && !administrator.employeeId
                      ? administratorValue
                      : field.value
                  }
                  administrator={administrator}
                  disabled={busy}
                  invalid={Boolean(errors.employeeId)}
                  describedBy={
                    errors.employeeId ? 'responsible-employee-error' : 'responsible-employee-hint'
                  }
                  onSelectAdministrator={() => {
                    if (!administrator) return;
                    field.onChange(administrator.employeeId ?? '');
                    form.clearErrors('employeeId');
                    const fill = { shouldDirty: true, shouldValidate: true };
                    form.setValue('fullName', administrator.fullName, fill);
                    form.setValue('jobTitle', administrator.jobTitle, fill);
                    form.setValue(
                      'roles',
                      form.getValues('roles').filter((role) => role !== 'workers_representative'),
                      { shouldDirty: true }
                    );
                  }}
                  onSelect={(employee) => {
                    field.onChange(employee?.id ?? '');
                    form.clearErrors('employeeId');
                    if (!employee) {
                      if (administratorChosen) {
                        form.setValue('fullName', '', { shouldDirty: true });
                        form.setValue('jobTitle', '', { shouldDirty: true });
                      }
                      return;
                    }
                    // Documents print the first names, then the family name.
                    const fill = { shouldDirty: true, shouldValidate: true };
                    form.setValue('fullName', `${employee.firstName} ${employee.lastName}`, fill);
                    form.setValue('jobTitle', employee.jobTitle, fill);
                  }}
                />
              )}
            />
          </Field>
          {listed && (
            <Notice variant="info" data-testid="responsible-listed" className="sm:col-span-2">
              <Masked>{listed.fullName}</Masked> este deja în listă — îi adăugăm și rolul ales.
            </Notice>
          )}
          <Field
            id="responsible-name"
            label="Nume și prenume"
            mark="required"
            error={errors.fullName}
          >
            <Input
              id="responsible-name"
              data-testid="responsible-name"
              autoComplete="off"
              disabled={busy}
              aria-invalid={Boolean(errors.fullName)}
              aria-describedby={errors.fullName ? 'responsible-name-error' : undefined}
              {...form.register('fullName')}
            />
          </Field>
          <Field
            id="responsible-job-title"
            label="Funcția"
            mark="required"
            hint={contractTitleHint}
            error={errors.jobTitle}
          >
            <Input
              id="responsible-job-title"
              data-testid="responsible-job-title"
              autoComplete="off"
              disabled={busy}
              aria-invalid={Boolean(errors.jobTitle)}
              aria-describedby={
                errors.jobTitle
                  ? 'responsible-job-title-error'
                  : contractTitleHint && 'responsible-job-title-hint'
              }
              {...form.register('jobTitle')}
            />
          </Field>
          <Field
            id="responsible-workplace"
            label="Punct de lucru"
            mark="optional"
            hint="Pentru fișa de la locul de muncă din documentele SU."
            error={errors.workplaceId}
            className="sm:col-span-2"
          >
            {workplaces.isPending ? (
              <Skeleton className="h-11 w-full" />
            ) : (
              <NativeSelect
                id="responsible-workplace"
                data-testid="responsible-workplace"
                {...replayShow}
                disabled={busy}
                aria-invalid={Boolean(errors.workplaceId)}
                aria-describedby={
                  errors.workplaceId ? 'responsible-workplace-error' : 'responsible-workplace-hint'
                }
                {...form.register('workplaceId')}
              >
                <NativeSelectOption value="">Toate punctele de lucru</NativeSelectOption>
                {workplaces.data?.items
                  .filter(
                    (workplace) =>
                      workplace.officeHasActivity || workplace.id === stored?.workplaceId
                  )
                  .map((workplace) => (
                    <NativeSelectOption key={workplace.id} value={workplace.id}>
                      {workplace.name}
                    </NativeSelectOption>
                  ))}
                {stored?.workplaceId &&
                  workplaces.data &&
                  !workplaces.data.items.some(
                    (workplace) => workplace.id === stored.workplaceId
                  ) && (
                    <NativeSelectOption value={stored.workplaceId}>
                      Punct de lucru arhivat
                    </NativeSelectOption>
                  )}
              </NativeSelect>
            )}
          </Field>
          <fieldset
            className="mt-1 grid gap-3 sm:col-span-2"
            aria-describedby={errors.roles ? 'responsible-roles-error' : undefined}
          >
            <legend className="mb-3 flex items-center gap-1 text-sm leading-none font-medium">
              Responsabilități
              <span aria-hidden="true" className="text-destructive">
                *
              </span>
              <span className="sr-only">(obligatoriu, cel puțin una)</span>
            </legend>
            <Controller
              control={form.control}
              name="roles"
              render={({ field }) => (
                <>
                  {roles.map((role) => {
                    const id = `responsible-role-${role}`;
                    const blocked =
                      role === 'workers_representative' &&
                      administratorChosen &&
                      !field.value.includes(role);
                    return (
                      <div key={role} className="flex items-start gap-3">
                        <Checkbox
                          id={id}
                          data-testid={id}
                          className="mt-0.5"
                          checked={kept(role) || field.value.includes(role)}
                          disabled={busy || blocked || kept(role)}
                          aria-describedby={`${id}-description`}
                          onCheckedChange={(checked) =>
                            field.onChange(
                              checked === true
                                ? [...field.value, role]
                                : field.value.filter((item) => item !== role)
                            )
                          }
                        />
                        <div className="grid gap-0.5">
                          <label
                            htmlFor={id}
                            className={cn(
                              'text-sm font-medium',
                              blocked && 'text-muted-foreground'
                            )}
                          >
                            {responsibleRoleLabels[role].label}
                          </label>
                          <p id={`${id}-description`} className="text-xs text-muted-foreground">
                            {blocked
                              ? 'Nu poate fi reprezentantul legal. Se alege dintre lucrătorii clientului.'
                              : responsibleRoleLabels[role].description}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            />
            <FieldMessage
              id="responsible-roles-error"
              error={
                errors.roles
                  ? { type: errors.roles.type, message: errors.roles.message }
                  : undefined
              }
            />
          </fieldset>
        </DialogBody>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="responsible-error" className="mt-4">
            {errors.root.server.message}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="responsible-save" disabled={busy}>
            {busy ? 'Se salvează…' : stored ? 'Salvează' : 'Adaugă'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
