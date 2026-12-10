import { zodResolver } from '@hookform/resolvers/zod';
import { clientConflictReasons, maxWorkAccidentEvidenceBytes } from '@ssm-usor/contracts';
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
import { cn } from '@ssm-usor/ui/lib/utils';
import { useState } from 'react';
import { Controller, useForm, type UseFormReturn, useWatch } from 'react-hook-form';

import {
  getListWorkplacesQueryKey,
  uploadWorkAccidentEvidence,
  useCreateWorkAccident,
  useListWorkplaces,
} from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { useApi } from '@/api/use-api';
import { replayMask } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { Field, FieldMessage } from '@/components/form-field';
import { HelpLink } from '@/components/help-link';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { clientFileAccept } from '@/features/client-files/client-file-format';
import { commonFailure } from '@/lib/api-errors';

import { EventDetailsFields, OtherPlaceFields } from './event-details-fields';
import {
  emptyIntakeForm,
  type EventDetailsValues,
  intakeFormSchema,
  type IntakeFormValues,
  intakeOutlook,
  otherPlace,
  toCreateRequest,
} from './intake-schema';
import { VictimsField, type VictimsForm } from './victims-field';
import { deadlineToneText, stepDeadline } from './work-accident-format';
import { routeLabels } from './work-accident-labels';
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
  const [reserved, setReserved] = useState<string | null>(null);
  function finish(caseId: string | null) {
    setReserved(null);
    onClose();
    if (caseId) onCreated(caseId);
  }
  return (
    <FormDialog open={open} onClose={() => finish(reserved)}>
      {open && (
        <IntakeForm
          clientId={clientId}
          reserved={reserved}
          onReserved={setReserved}
          onClose={() => finish(reserved)}
          onCreated={finish}
        />
      )}
    </FormDialog>
  );
}

function IntakeForm({
  clientId,
  reserved,
  onReserved,
  onClose,
  onCreated,
}: {
  clientId: string;
  reserved: string | null;
  onReserved: (caseId: string) => void;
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
  const { errors, isSubmitting: busy } = form.formState;
  const [certificate, setCertificate] = useState<File | null>(null);
  const [certificateError, setCertificateError] = useState<string | null>(null);
  useHoldOpen(busy);
  const [place, kind, victims, itmOverride, date, time, start] = useWatch({
    control: form.control,
    name: ['place', 'kind', 'victims', 'itmOverride', 'date', 'time', 'start'],
  });
  const outlook = intakeOutlook({ kind, victims, itmOverride, date, time }, new Date());

  const onSubmit = form.handleSubmit(async (values) => {
    const medical = values.start === 'medical_certificate';
    const fileError =
      medical && (!certificate || certificate.size > maxWorkAccidentEvidenceBytes)
        ? !certificate
          ? 'Alege certificatul medical.'
          : 'Fișierul are peste 25 MB.'
        : null;
    setCertificateError(fileError);
    if (fileError) {
      document.getElementById('intake-certificate')?.focus();
      return;
    }
    let caseId = reserved;
    try {
      if (!caseId) {
        const { case: created } = await create.mutateAsync({
          clientId,
          data: toCreateRequest(values),
        });
        caseId = created.id;
        if (medical) onReserved(caseId);
      }
      if (medical && certificate) {
        await uploadWorkAccidentEvidence(
          clientId,
          caseId,
          certificate,
          {
            fileName: certificate.name,
            explanation: 'Certificatul medical',
            purpose: 'medical_certificate',
          },
          request
        );
      }
      await refreshWorkAccidents(queryClient, clientId);
      toast.success(medical ? 'Dosarul a fost deschis.' : 'Evenimentul a fost anunțat.');
      onCreated(caseId);
    } catch (cause) {
      form.setError('root.server', {
        message:
          commonFailure(cause) ??
          (apiErrorReason(cause) === clientConflictReasons.clientArchived
            ? 'Clientul este arhivat; nu se mai pot anunța evenimente.'
            : caseId
              ? 'Dosarul a fost deschis. Încearcă din nou să încarci certificatul.'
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
          <div className="flex items-center justify-center gap-1 sm:justify-start">
            <DialogTitle>Anunță un eveniment</DialogTitle>
            <HelpLink topic="accidente.prezentare" label="Ajutor: Anunță un eveniment" />
          </div>
          <DialogDescription>
            Completezi acum ce se știe; restul adaugi pe parcurs.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5 sm:grid-cols-2">
          {!reserved && (
            <Field id="intake-start" label="Cum începe dosarul" className="sm:col-span-2">
              <NativeSelect
                id="intake-start"
                data-testid="intake-start"
                disabled={busy}
                {...form.register('start')}
              >
                <NativeSelectOption value="event">De la eveniment</NativeSelectOption>
                <NativeSelectOption value="medical_certificate">
                  De la un certificat medical
                </NativeSelectOption>
              </NativeSelect>
            </Field>
          )}
          {start === 'medical_certificate' && (
            <Field
              id="intake-certificate"
              label="Certificat medical cu cod „accident de muncă”"
              mark="required"
              className="sm:col-span-2"
              error={certificateError ? { type: 'manual', message: certificateError } : undefined}
            >
              <Input
                id="intake-certificate"
                data-testid="intake-certificate"
                type="file"
                accept={clientFileAccept}
                disabled={busy}
                aria-invalid={Boolean(certificateError)}
                aria-describedby={certificateError ? 'intake-certificate-error' : undefined}
                onChange={(event) => {
                  setCertificate(event.target.files?.[0] ?? null);
                  setCertificateError(null);
                }}
                {...replayMask}
              />
            </Field>
          )}
          {!reserved && (
            <>
              <EventDetailsFields
                form={form as unknown as UseFormReturn<EventDetailsValues>}
                idPrefix="intake"
                busy={busy}
                kindClassName="sm:col-span-2"
                placePicker={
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
                        detail={[workplace.locality, workplace.addressLine]
                          .filter(Boolean)
                          .join(', ')}
                        form={form}
                        disabled={busy}
                      />
                    ))}
                    <PlaceOption value={otherPlace} label="Alt loc" form={form} disabled={busy} />
                    <FieldMessage id="intake-place-error" error={errors.place} />
                    {place === otherPlace && (
                      <OtherPlaceFields
                        form={form as unknown as UseFormReturn<EventDetailsValues>}
                        idPrefix="intake"
                        busy={busy}
                        className="grid gap-4 pt-2 sm:grid-cols-2 sm:pl-7"
                      />
                    )}
                  </fieldset>
                }
              >
                <VictimsField
                  clientId={clientId}
                  // It touches only `victims`; the form's other fields make `watch` unassignable.
                  form={form as unknown as UseFormReturn<VictimsForm>}
                  busy={busy}
                  legend="Cine a fost implicat"
                  required={kind !== 'dangerous_incident'}
                />
              </EventDetailsFields>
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
                    <HelpLink
                      topic="accidente.cine-cerceteaza"
                      label="Ajutor: Cine cercetează"
                      className="ml-1"
                    />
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
            </>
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
            {busy
              ? 'Se salvează…'
              : reserved
                ? 'Încarcă certificatul'
                : start === 'medical_certificate'
                  ? 'Deschide dosarul'
                  : 'Anunță evenimentul'}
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
      <HelpLink
        topic="accidente.termene"
        label="Ajutor: Termenele angajatorului"
        className="ml-1"
      />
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
