import { zodResolver } from '@hookform/resolvers/zod';
import { clientConflictReasons, type StaffCategory } from '@ssm-usor/contracts';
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
import { cn } from '@ssm-usor/ui/lib/utils';
import type { ChangeEvent, ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import {
  getGetRiskFactorSheetQueryKey,
  getListJobPositionsQueryKey,
  useCreateJobPosition,
  useUpdateJobPosition,
} from '@/api/generated/api';
import { apiErrorBody, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { replayShow } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { useSavedToast } from '@/features/missing-data/saved-toast';
import { commonFailure } from '@/lib/api-errors';

import {
  emptyJobPositionForm,
  intervalOptionsFor,
  type JobPosition,
  type JobPositionFormInput,
  jobPositionFormSchema,
  type JobPositionFormValues,
  staffCategoryLabels,
  toJobPositionForm,
  toJobPositionRequest,
} from './job-position-schema';

// `null` is closed, 'new' adds a position, and a position edits it.
export type JobPositionEditing = JobPosition | 'new' | null;

export type JobPositionDraft = {
  values: JobPositionFormInput;
  onSave: (values: JobPositionFormValues) => void;
  aside?: ReactNode;
};

export function JobPositionDialog({
  clientId,
  editing,
  draft,
  onClose,
  initialName,
  onSaved,
  onCloseAutoFocus,
}: {
  clientId: string;
  editing: JobPositionEditing;
  draft?: JobPositionDraft | null;
  onClose: () => void;
  /** What a new position's name starts as: what was typed where the dialog was opened from. */
  initialName?: string;
  /** The position as saved, for a caller that goes on to use it. */
  onSaved?: (position: JobPosition) => void;
  /** Where the focus goes on closing, when what opened the dialog is gone by then. */
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <FormDialog open={editing !== null || Boolean(draft)} onClose={onClose}>
      {draft && (
        <JobPositionForm
          clientId={clientId}
          position={null}
          draft={draft}
          onCloseAutoFocus={onCloseAutoFocus}
          onClose={onClose}
        />
      )}
      {!draft && editing && (
        <JobPositionForm
          key={editing === 'new' ? 'new' : editing.id}
          clientId={clientId}
          position={editing === 'new' ? null : editing}
          initialName={initialName}
          onSaved={onSaved}
          onCloseAutoFocus={onCloseAutoFocus}
          onClose={onClose}
        />
      )}
    </FormDialog>
  );
}

function JobPositionForm({
  clientId,
  position,
  draft,
  initialName = '',
  onSaved,
  onCloseAutoFocus,
  onClose,
}: {
  clientId: string;
  position: JobPosition | null;
  draft?: JobPositionDraft;
  initialName?: string;
  onSaved?: (position: JobPosition) => void;
  onCloseAutoFocus?: (event: Event) => void;
  onClose: () => void;
}) {
  const { request, queryClient } = useApi();
  const savedToast = useSavedToast();
  const create = useCreateJobPosition({ request });
  const update = useUpdateJobPosition({ request });
  const form = useForm<JobPositionFormInput, unknown, JobPositionFormValues>({
    resolver: zodResolver(jobPositionFormSchema),
    defaultValues: draft
      ? draft.values
      : position
        ? toJobPositionForm(position)
        : { ...emptyJobPositionForm, name: initialName },
  });
  const formRef = useRevealErrors(form);
  const { errors } = form.formState;
  const busy = create.isPending || update.isPending;
  useHoldOpen(busy);
  const staffCategory = useWatch({ control: form.control, name: 'staffCategory' });

  const onSubmit = form.handleSubmit(async (values) => {
    if (draft) {
      draft.onSave(values);
      onClose();
      return;
    }
    const data = toJobPositionRequest(values);
    try {
      const saved = position
        ? await update.mutateAsync({ clientId, jobPositionId: position.id, data })
        : await create.mutateAsync({ clientId, data });
      await queryClient.invalidateQueries({ queryKey: getListJobPositionsQueryKey(clientId) });
      if (position) {
        // Employees carry the name of their post, in the list and on their own page.
        await queryClient.invalidateQueries({
          predicate: ({ queryKey }) =>
            String(queryKey[0]).startsWith(`/clients/${clientId}/employees`),
        });
        // The sheet suggests answers from the post's activities.
        await queryClient.invalidateQueries({
          queryKey: getGetRiskFactorSheetQueryKey(clientId, position.id),
        });
      }
      savedToast(position ? 'Postul de lucru a fost salvat.' : 'Postul de lucru a fost adăugat.');
      onSaved?.(saved.jobPosition);
      onClose();
    } catch (cause) {
      const body = apiErrorBody(cause);
      if (body?.reason === 'job_position_name_taken') {
        form.setError('name', {
          message:
            'Clientul are deja un post cu această denumire. Dacă munca diferă, deosebește-le prin nume: „Manager magazin – birou”.',
        });
        return;
      }
      if (body?.reason === clientConflictReasons.clientArchived) {
        form.setError('root.server', {
          message: 'Clientul este arhivat; posturile lui de lucru nu se mai schimbă.',
        });
        return;
      }
      form.setError('root.server', {
        message:
          commonFailure(cause) ??
          (cause instanceof ApiHttpError && cause.status === 404
            ? 'Postul de lucru nu mai există la acest client.'
            : 'Nu am putut salva postul de lucru. Verifică conexiunea și încearcă din nou.'),
      });
    }
  });

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="job-position-dialog"
      className="sm:max-w-2xl"
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <form
        {...replayShow}
        ref={formRef}
        onSubmit={(event) => {
          // The dialog also opens from inside other forms (the employee's position picker). It is
          // drawn elsewhere on the page, but React events bubble through the component tree, and
          // saving a position must not submit the form behind it.
          event.stopPropagation();
          void onSubmit(event);
        }}
        aria-busy={busy}
        noValidate
      >
        <DialogHeader>
          <DialogTitle>
            {position || draft ? 'Modifică postul de lucru' : 'Adaugă un post de lucru'}
          </DialogTitle>
          <DialogDescription>
            Riscurile, echipamentul și instruirea sunt legate de post. Funcția din contract se
            păstrează separat pentru fiecare lucrător
            {position || draft ? ', chiar dacă redenumești postul.' : '.'}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className={cn('mt-5 grid gap-5', draft?.aside && 'sm:grid-cols-2')}>
          <Field id="job-position-name" label="Denumire" mark="required" error={errors.name}>
            <Input
              id="job-position-name"
              data-testid="job-position-name"
              autoComplete="off"
              placeholder="Sudor, Lucrător comercial, Contabil…"
              disabled={busy}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'job-position-name-error' : undefined}
              {...form.register('name')}
            />
          </Field>
          <Field
            id="job-position-category"
            label="Categorie de personal"
            mark="required"
            help="posturi.categorie"
            error={errors.staffCategory}
            hint="Hotărăște la ce interval se face instruirea periodică, dacă postul nu are unul al lui."
          >
            <NativeSelect
              id="job-position-category"
              data-testid="job-position-category"
              disabled={busy}
              aria-invalid={Boolean(errors.staffCategory)}
              aria-describedby={
                errors.staffCategory ? 'job-position-category-error' : 'job-position-category-hint'
              }
              className="w-full"
              {...form.register('staffCategory', {
                // The select drops an option that is gone; the form state has to follow it.
                onChange: (event: ChangeEvent<HTMLSelectElement>) => {
                  const allowed = intervalOptionsFor(event.target.value as StaffCategory);
                  const interval = form.getValues('trainingIntervalMonths');
                  if (!allowed.some(({ months }) => String(months) === interval)) {
                    form.setValue('trainingIntervalMonths', '', { shouldDirty: true });
                  }
                },
              })}
            >
              {staffCategory === '' && (
                <NativeSelectOption value="" disabled>
                  Alege categoria
                </NativeSelectOption>
              )}
              <NativeSelectOption value="execution">
                {staffCategoryLabels.execution}
              </NativeSelectOption>
              <NativeSelectOption value="technical_administrative">
                {staffCategoryLabels.technical_administrative}
              </NativeSelectOption>
            </NativeSelect>
          </Field>
          <Field
            id="job-position-interval"
            label="Interval de instruire"
            mark="optional"
            error={errors.trainingIntervalMonths}
            hint="Doar când postul se instruiește altfel decât restul categoriei lui."
          >
            <NativeSelect
              id="job-position-interval"
              data-testid="job-position-interval"
              disabled={busy}
              aria-invalid={Boolean(errors.trainingIntervalMonths)}
              aria-describedby={
                errors.trainingIntervalMonths
                  ? 'job-position-interval-error'
                  : 'job-position-interval-hint'
              }
              {...form.register('trainingIntervalMonths')}
            >
              <NativeSelectOption value="">Cel al categoriei</NativeSelectOption>
              {(staffCategory ? intervalOptionsFor(staffCategory) : []).map(({ months, label }) => (
                <NativeSelectOption key={months} value={months}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field
            id="job-position-zone"
            label="Zona de lucru"
            mark="optional"
            error={errors.workZone}
            hint="Felul locului, nu o adresă: „Birou”, „Atelier, teren”, „Gelaterie”."
          >
            <Input
              id="job-position-zone"
              data-testid="job-position-zone"
              autoComplete="off"
              disabled={busy}
              aria-invalid={Boolean(errors.workZone)}
              aria-describedby={
                errors.workZone ? 'job-position-zone-error' : 'job-position-zone-hint'
              }
              {...form.register('workZone')}
            />
          </Field>
          <Field
            id="job-position-activities"
            label="Activități desfășurate"
            className="col-span-full"
            mark="optional"
            error={errors.activities}
            hint="Ce face efectiv omul de pe acest post. Deosebește două posturi cu nume apropiate."
          >
            <Textarea
              id="job-position-activities"
              data-testid="job-position-activities"
              rows={4}
              disabled={busy}
              aria-invalid={Boolean(errors.activities)}
              aria-describedby={
                errors.activities ? 'job-position-activities-error' : 'job-position-activities-hint'
              }
              {...form.register('activities')}
            />
          </Field>
          {draft?.aside}
        </DialogBody>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="job-position-error" className="mt-4">
            {errors.root.server.message}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="job-position-save" disabled={busy}>
            {busy ? 'Se salvează…' : position || draft ? 'Salvează' : 'Adaugă'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
