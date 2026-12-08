import { zodResolver } from '@hookform/resolvers/zod';
import { clientConflictReasons, workAccidentKinds } from '@ssm-usor/contracts';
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
import { cn } from '@ssm-usor/ui/lib/utils';
import { Controller, useForm, type UseFormReturn, useWatch } from 'react-hook-form';

import {
  getListWorkplacesQueryKey,
  useCreateWorkAccident,
  useListWorkplaces,
} from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { useApi } from '@/api/use-api';
import { replayMask } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { DatePicker } from '@/components/date-picker';
import { FormDialog } from '@/components/form-dialog';
import { Field, FieldMessage } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { CountyCombobox } from '@/features/clients/county-combobox';
import { commonFailure } from '@/lib/api-errors';
import { todayIso } from '@/lib/dates';

import { deadlineToneText } from './deadline-tone';
import {
  emptyIntakeForm,
  intakeFormSchema,
  type IntakeFormValues,
  intakeOutlook,
  otherPlace,
  toCreateRequest,
} from './intake-schema';
import { VictimsField, type VictimsForm } from './victims-field';
import { stepDeadline } from './work-accident-format';
import { kindLabels, routeLabels } from './work-accident-labels';
import { refreshWorkAccidents } from './work-accident-queries';

export function IntakeDialog({
  open,
  clientId,
  onClose,
  onCreated,
}: {
  open: boolean;
  clientId: string;
  onClose: () => void;
  onCreated: (caseId: string) => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose}>
      {open && <IntakeForm clientId={clientId} onClose={onClose} onCreated={onCreated} />}
    </FormDialog>
  );
}

function IntakeForm({
  clientId,
  onClose,
  onCreated,
}: {
  clientId: string;
  onClose: () => void;
  onCreated: (caseId: string) => void;
}) {
  const { request, queryClient, key } = useApi();
  const create = useCreateWorkAccident({ request });
  const workplaces = useListWorkplaces(clientId, {
    request,
    query: { queryKey: key(getListWorkplacesQueryKey(clientId)) },
  });
  const form = useForm<IntakeFormValues>({
    resolver: zodResolver(intakeFormSchema),
    defaultValues: emptyIntakeForm,
  });
  const formRef = useRevealErrors(form);
  const { errors } = form.formState;
  const busy = create.isPending;
  useHoldOpen(busy);
  const [place, kind, victims, itmOverride, date, time] = useWatch({
    control: form.control,
    name: ['place', 'kind', 'victims', 'itmOverride', 'date', 'time'],
  });
  const outlook = intakeOutlook({ kind, victims, itmOverride, date, time }, new Date());

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const { case: created } = await create.mutateAsync({
        clientId,
        data: toCreateRequest(values),
      });
      await refreshWorkAccidents(queryClient, clientId);
      toast.success('Evenimentul a fost anunțat.');
      onClose();
      onCreated(created.id);
    } catch (cause) {
      form.setError('root.server', {
        message:
          commonFailure(cause) ??
          (apiErrorReason(cause) === clientConflictReasons.clientArchived
            ? 'Clientul este arhivat; nu se mai pot anunța evenimente.'
            : 'Nu am putut salva evenimentul. Verifică conexiunea și încearcă din nou.'),
      });
    }
  });

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="work-accident-intake"
      className="sm:max-w-2xl"
    >
      <form ref={formRef} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>Anunță un eveniment</DialogTitle>
          <DialogDescription>
            Completezi acum ce se știe; restul adaugi pe parcurs.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5 sm:grid-cols-2">
          <Field id="intake-date" label="Data evenimentului" mark="required" error={errors.date}>
            <Controller
              control={form.control}
              name="date"
              render={({ field }) => (
                <DatePicker
                  id="intake-date"
                  testId="intake-date"
                  value={field.value}
                  max={todayIso()}
                  disabled={busy}
                  invalid={Boolean(errors.date)}
                  describedBy={errors.date ? 'intake-date-error' : undefined}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  required
                />
              )}
            />
          </Field>
          <Field id="intake-time" label="Ora" mark="required" error={errors.time}>
            <Input
              id="intake-time"
              data-testid="intake-time"
              type="time"
              disabled={busy}
              aria-invalid={Boolean(errors.time)}
              aria-describedby={errors.time ? 'intake-time-error' : undefined}
              {...form.register('time')}
            />
          </Field>
          <Field
            id="intake-kind"
            label="Felul evenimentului"
            mark="required"
            error={errors.kind}
            className="sm:col-span-2"
          >
            <NativeSelect
              id="intake-kind"
              data-testid="intake-kind"
              disabled={busy}
              aria-invalid={Boolean(errors.kind)}
              aria-describedby={errors.kind ? 'intake-kind-error' : undefined}
              {...form.register('kind')}
            >
              <NativeSelectOption value="" disabled>
                Alege
              </NativeSelectOption>
              {workAccidentKinds.map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {kindLabels[value]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <fieldset
            className="grid gap-2 sm:col-span-2"
            aria-describedby={errors.place ? 'intake-place-error' : undefined}
          >
            <legend className="mb-2 text-sm font-medium">
              Unde s-a întâmplat
              <span aria-hidden="true" className="ml-1 text-destructive">
                *
              </span>
              <span className="sr-only">(obligatoriu)</span>
            </legend>
            {(workplaces.data?.items ?? []).map((workplace) => (
              <PlaceOption
                key={workplace.id}
                value={workplace.id}
                label={workplace.name}
                detail={[workplace.locality, workplace.addressLine].filter(Boolean).join(', ')}
                form={form}
                disabled={busy}
              />
            ))}
            <PlaceOption value={otherPlace} label="Alt loc" form={form} disabled={busy} />
            <FieldMessage id="intake-place-error" error={errors.place} />
            {place === otherPlace && (
              <div className="grid gap-4 pt-2 sm:grid-cols-2 sm:pl-7">
                <Field
                  id="intake-other-address"
                  label="Adresa"
                  mark="required"
                  error={errors.otherAddress}
                >
                  <Input
                    id="intake-other-address"
                    data-testid="intake-other-address"
                    autoComplete="off"
                    disabled={busy}
                    aria-invalid={Boolean(errors.otherAddress)}
                    aria-describedby={
                      errors.otherAddress ? 'intake-other-address-error' : undefined
                    }
                    {...form.register('otherAddress')}
                  />
                </Field>
                <Field
                  id="intake-other-company"
                  label="Firma care deține locul"
                  mark="required"
                  error={errors.otherCompany}
                >
                  <Input
                    id="intake-other-company"
                    data-testid="intake-other-company"
                    autoComplete="off"
                    disabled={busy}
                    aria-invalid={Boolean(errors.otherCompany)}
                    aria-describedby={
                      errors.otherCompany ? 'intake-other-company-error' : undefined
                    }
                    {...form.register('otherCompany')}
                  />
                </Field>
                <Field id="intake-other-county" label="Județul" mark="optional">
                  <Controller
                    control={form.control}
                    name="otherCounty"
                    render={({ field }) => (
                      <CountyCombobox
                        id="intake-other-county"
                        testId="intake-other-county"
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        disabled={busy}
                      />
                    )}
                  />
                </Field>
              </div>
            )}
          </fieldset>
          <Field
            id="intake-exact-place"
            label="Locul exact"
            mark="optional"
            error={errors.exactPlace}
            className="sm:col-span-2"
          >
            <Textarea
              id="intake-exact-place"
              data-testid="intake-exact-place"
              rows={2}
              disabled={busy}
              {...form.register('exactPlace')}
            />
          </Field>
          <VictimsField
            clientId={clientId}
            // It touches only `victims`; the form's other fields make `watch` unassignable.
            form={form as unknown as UseFormReturn<VictimsForm>}
            busy={busy}
            legend="Cine a fost implicat"
            required={kind !== 'dangerous_incident'}
          />
          <Field
            id="intake-description"
            label="Ce s-a întâmplat"
            mark="required"
            error={errors.description}
            className="sm:col-span-2"
          >
            <Textarea
              id="intake-description"
              data-testid="intake-description"
              rows={4}
              disabled={busy}
              aria-invalid={Boolean(errors.description)}
              aria-describedby={errors.description ? 'intake-description-error' : undefined}
              {...replayMask}
              {...form.register('description')}
            />
          </Field>
          {outlook && (
            <div
              data-testid="intake-outlook"
              className="grid gap-3 rounded-lg border bg-muted/50 p-4 text-sm sm:col-span-2"
            >
              <p>
                Cercetează:{' '}
                <span className="font-semibold" data-testid="intake-route">
                  {routeLabels[outlook.route]}
                </span>
              </p>
              {outlook.communication && (
                <CommunicationDeadline step={outlook.communication} route={outlook.route} />
              )}
              {outlook.suggested !== 'itm' && (
                <div className="flex items-center gap-2">
                  <Controller
                    control={form.control}
                    name="itmOverride"
                    render={({ field }) => (
                      <Checkbox
                        id="intake-itm"
                        data-testid="intake-itm"
                        checked={field.value}
                        onCheckedChange={(checked) => field.onChange(checked === true)}
                        disabled={busy}
                      />
                    )}
                  />
                  <Label htmlFor="intake-itm">Cercetează ITM</Label>
                </div>
              )}
            </div>
          )}
        </DialogBody>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="intake-error" className="mt-4">
            {errors.root.server.message}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="intake-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Anunță evenimentul'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function CommunicationDeadline({
  step,
  route,
}: {
  step: NonNullable<ReturnType<typeof intakeOutlook>>['communication'] & object;
  route: NonNullable<ReturnType<typeof intakeOutlook>>['route'];
}) {
  const deadline = stepDeadline(step, route);
  if (!deadline.text) return null;
  return (
    <p data-testid="intake-communication">
      Comunicarea evenimentului:{' '}
      <span className={cn('font-semibold', deadlineToneText[deadline.tone])}>{deadline.text}</span>
    </p>
  );
}

function PlaceOption({
  value,
  label,
  detail,
  form,
  disabled,
}: {
  value: string;
  label: string;
  detail?: string;
  form: UseFormReturn<IntakeFormValues>;
  disabled: boolean;
}) {
  return (
    <label
      data-testid="intake-place"
      className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm has-checked:border-primary has-checked:bg-muted/50"
    >
      <input
        type="radio"
        value={value}
        disabled={disabled}
        className="mt-0.5 size-4 shrink-0 accent-primary"
        {...form.register('place')}
      />
      <span className="grid min-w-0 gap-0.5">
        <span className="font-medium">{label}</span>
        {detail && <span className="text-muted-foreground">{detail}</span>}
      </span>
    </label>
  );
}
