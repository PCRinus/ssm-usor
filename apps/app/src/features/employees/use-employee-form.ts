import { zodResolver } from '@hookform/resolvers/zod';
import { clientConflictReasons, employeeConflictReasons } from '@ssm-usor/contracts';
import { toast } from '@ssm-usor/ui/lib/toast';
import { useNavigate } from '@tanstack/react-router';
import { type FormEventHandler, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import {
  getGetTrainingSheetsQueryKey,
  getListJobPositionsQueryKey,
  getListWorkplacesQueryKey,
  useCreateEmployee,
  useListWorkplaces,
  useUpdateEmployee,
} from '@/api/generated/api';
import { apiErrorBody, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { keepOpener } from '@/app/opener';
import { useReturnToOpener } from '@/app/use-return-to-opener';
import { maskPeople } from '@/components/mask-people';
import { useJobPositionOptions } from '@/features/job-positions/use-job-position-options';
import { useSavedToast } from '@/features/missing-data/saved-toast';
import {
  employeesOverStepMessage,
  isEmployeesOverStepError,
  refreshEmployeesOverStep,
} from '@/features/subscription/employees-over-step';
import {
  commonFailure,
  type IssueTarget,
  noOrganizationMessage,
  setApiIssues,
} from '@/lib/api-errors';

import { refreshWorkforce } from './employee-cache';
import {
  birthDateFromCnp,
  type Employee,
  employeeFormSchema,
  type EmployeeFormValues,
  employeeMessages,
  emptyEmployeeForm,
  toCreateEmployeeRequest,
  toEmployeeForm,
  toUpdateEmployeeRequest,
} from './employee-form-schema';

const formFields = new Set<keyof EmployeeFormValues>(Object.keys(emptyEmployeeForm) as never[]);

function isFormField(path: string): path is keyof EmployeeFormValues {
  return formFields.has(path as keyof EmployeeFormValues);
}

const issueTargets: Partial<Record<string, IssueTarget<EmployeeFormValues>>> = {
  jobPositionId: {
    field: 'jobPosition',
    message: 'Postul ales nu mai există la acest client. Alege altul.',
  },
  hiredAt: { field: 'hiredAt', message: 'Data angajării nu poate fi după data încetării.' },
  workplaceId: {
    field: 'workplaceId',
    message: 'Punctul de lucru ales nu mai este activ la acest client. Alege altul.',
  },
};

function issueTarget(path: string): IssueTarget<EmployeeFormValues> | undefined {
  return issueTargets[path] ?? (isFormField(path) ? { field: path } : undefined);
}

// With an employee, the form corrects what was entered about them; without, it adds one.
export function useEmployeeForm(clientId: string, employee?: Employee) {
  const { request, queryClient, key } = useApi();
  const navigate = useNavigate();
  const returnToRecord = useReturnToOpener(
    employee ? `/clienti/${clientId}/angajati/${employee.id}` : undefined
  );
  const savedToast = useSavedToast();
  const form = useForm<EmployeeFormValues>({
    resolver: zodResolver(employeeFormSchema),
    defaultValues: employee ? toEmployeeForm(employee) : emptyEmployeeForm,
  });
  const create = useCreateEmployee({ request });
  const update = useUpdateEmployee({ request });
  const [savingAction, setSavingAction] = useState<'open' | 'another' | null>(null);
  const [resetCount, setResetCount] = useState(0);
  const lastFocusedReset = useRef(0);
  const isSaving = savingAction !== null || create.isPending || update.isPending;
  const workplaces = useListWorkplaces(clientId, {
    request,
    query: { queryKey: key(getListWorkplacesQueryKey(clientId)) },
  });
  const positions = useJobPositionOptions(clientId);

  // A new employee of a client with one active workplace where activity takes place works there
  // (ADR 021, ADR 041); the person can still clear it, and a later refetch does not put it back.
  const working = workplaces.data?.items.filter((workplace) => workplace.officeHasActivity);
  const onlyWorkplace = working?.length === 1 ? working[0]!.id : null;
  useEffect(() => {
    if (employee || !onlyWorkplace) return;
    if (form.getValues('workplaceId') || form.getFieldState('workplaceId').isDirty) return;
    form.resetField('workplaceId', { defaultValue: onlyWorkplace });
  }, [employee, onlyWorkplace, form, resetCount]);

  useEffect(() => {
    if (resetCount === 0 || resetCount === lastFocusedReset.current || isSaving) return;
    lastFocusedReset.current = resetCount;
    const lastName = document.getElementById('lastName');
    lastName?.focus();
    lastName?.scrollIntoView?.({ block: 'center' });
  }, [resetCount, isSaving]);

  // The contract title follows the position until the person types one of their own: it is
  // filled while it is empty or still reads what the last choice put there. A saved title
  // that reads the same as the employee's post counts as such a choice.
  const filledTitle = useRef(employee?.jobPosition.name ?? '');
  function choosePosition(value: string, name: string) {
    form.setValue('jobPosition', value, { shouldDirty: true, shouldValidate: true });
    const current = form.getValues('jobTitle').trim();
    if (current === '' || current === filledTitle.current) {
      filledTitle.current = name;
      form.setValue('jobTitle', name, { shouldDirty: true, shouldValidate: Boolean(name) });
    }
  }

  // A valid CNP fills the birth date when it is still empty; the person can change it,
  // and validation reports a mismatch.
  function prefillBirthDate() {
    const encoded = birthDateFromCnp(form.getValues('cnp'));
    if (encoded && !form.getValues('birthDate')) {
      form.setValue('birthDate', encoded, { shouldDirty: true, shouldValidate: false });
    }
  }

  async function save(values: EmployeeFormValues, mode: 'open' | 'another'): Promise<boolean> {
    if (mode === 'open') setSavingAction('open');
    try {
      if (employee) {
        const data = toUpdateEmployeeRequest(values, employee);
        await update.mutateAsync({ clientId, employeeId: employee.id, data });
        await queryClient.invalidateQueries({
          queryKey: getGetTrainingSheetsQueryKey(clientId, employee.id),
        });
        await refreshWorkforce(queryClient, clientId, { employeeId: employee.id });
        savedToast('Datele lucrătorului au fost salvate.', { returning: true });
        if (returnToRecord()) return true;
        await navigate({
          to: '/clienti/$clientId/angajati/$employeeId',
          params: { clientId, employeeId: employee.id },
          state: keepOpener,
        });
        return true;
      }
      const created = await create.mutateAsync({
        clientId,
        data: toCreateEmployeeRequest(values),
      });
      await refreshWorkforce(queryClient, clientId, { employeeId: created.employee.id });
      toast.success(maskPeople`${values.lastName} ${values.firstName} a fost adăugat.`);
      if (mode === 'another') return true;
      await navigate({
        to: '/clienti/$clientId/angajati/$employeeId',
        params: { clientId, employeeId: created.employee.id },
        replace: true,
        state: keepOpener,
      });
      return true;
    } catch (cause) {
      if (isEmployeesOverStepError(cause)) {
        await refreshEmployeesOverStep(queryClient);
        form.setError('root.server', { message: employeesOverStepMessage });
        return false;
      }
      if (cause instanceof ApiHttpError) {
        const body = apiErrorBody(cause);
        if (cause.status === 409) {
          if (body?.reason === clientConflictReasons.clientArchived) {
            form.setError('root.server', {
              message: employee
                ? 'Clientul este arhivat; lucrătorii lui nu se mai schimbă.'
                : 'Clientul este arhivat; nu mai pot fi adăugați lucrători.',
            });
          } else if (body?.reason === employeeConflictReasons.cnpTaken) {
            form.setError('cnp', { message: employeeMessages.cnpTaken });
          } else if (body?.reason === employeeConflictReasons.numberTaken) {
            form.setError('employeeNumber', { message: employeeMessages.numberTaken });
          } else {
            form.setError('root.server', {
              message: 'Datele intră în conflict cu alt lucrător al clientului.',
            });
          }
          return false;
        }
        if (cause.status === 400 && body?.issues?.length) {
          if (body.issues.some((issue) => issue.path === 'workplaceId')) {
            await queryClient.invalidateQueries({
              queryKey: getListWorkplacesQueryKey(clientId),
            });
          }
          if (body.issues.some((issue) => issue.path === 'jobPositionId')) {
            await queryClient.invalidateQueries({
              queryKey: getListJobPositionsQueryKey(clientId),
            });
          }
          if (setApiIssues(form.setError, body.issues, issueTarget)) return false;
        }
        if (cause.status === 404) {
          form.setError('root.server', {
            message: employee
              ? 'Lucrătorul nu mai există la acest client.'
              : 'Clientul nu mai există în organizația ta.',
          });
          return false;
        }
        const common = commonFailure(cause);
        if (common) {
          form.setError('root.server', { message: common });
          return false;
        }
        if (cause.status === 403) {
          form.setError('root.server', {
            message: noOrganizationMessage,
          });
          return false;
        }
      }
      form.setError('root.server', {
        message: 'Nu am putut salva lucrătorul. Verifică conexiunea și încearcă din nou.',
      });
      return false;
    } finally {
      if (mode === 'open') setSavingAction(null);
    }
  }

  const onSubmit: FormEventHandler<HTMLFormElement> = (event) => {
    event.preventDefault();
    if (isSaving) return;
    void form.handleSubmit((values) => save(values, 'open'))(event);
  };
  const onSubmitAndAddAnother = () => {
    if (isSaving) return;
    void (async () => {
      setSavingAction('another');
      let saved = false;
      try {
        await form.handleSubmit(async (values) => {
          saved = await save(values, 'another');
        })();
        if (saved) {
          filledTitle.current = '';
          form.reset(emptyEmployeeForm);
          setResetCount((count) => count + 1);
        }
      } finally {
        setSavingAction(null);
      }
    })();
  };

  return {
    form,
    onSubmit,
    onSubmitAndAddAnother,
    prefillBirthDate,
    choosePosition,
    workplaces: workplaces.data?.items,
    workingSiteCount: working?.length,
    positionsPending: positions.isPending,
    resetCount,
    savingAction,
    isSaving,
  };
}
