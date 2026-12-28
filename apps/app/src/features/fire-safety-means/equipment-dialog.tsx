import { zodResolver } from '@hookform/resolvers/zod';
import {
  countOf,
  extinguisherCode,
  fireEquipmentKindLabels,
  fireEquipmentKinds,
  type FireExtinguishingAgent,
  fireExtinguishingAgentLabels,
  fireExtinguishingAgents,
} from '@ssm-usor/contracts';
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
import { Controller, useForm, useWatch } from 'react-hook-form';

import {
  getListFireEquipmentQueryKey,
  getListWorkplacesQueryKey,
  useCreateFireEquipment,
  useUpdateFireEquipment,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { replayShow } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { DatePicker } from '@/components/date-picker';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import type { Workplace } from '@/features/clients/workplace-schema';
import { useSavedToast } from '@/features/missing-data/saved-toast';

import { ExtinguisherCode } from './extinguisher-code';
import {
  capacityUnits,
  copiedEquipmentForm,
  equipmentFormSchema,
  type EquipmentFormValues,
  type FireEquipment,
  newEquipmentForm,
  toEquipmentForm,
  toEquipmentRequest,
} from './fire-means-schema';
import { saveFailure } from './save-failure';

// `null` is closed; otherwise the workplace whose card asked, and the unit to edit or null.
// `copyOf` fills a new entry from a unit already there.
export type EquipmentEditing = {
  workplaceId: string;
  unit: FireEquipment | null;
  copyOf?: FireEquipment;
} | null;

export function EquipmentDialog({
  clientId,
  workplaces,
  editing,
  onClose,
}: {
  clientId: string;
  workplaces: readonly Workplace[];
  editing: EquipmentEditing;
  onClose: () => void;
}) {
  return (
    <FormDialog open={editing !== null} onClose={onClose}>
      {editing && (
        <EquipmentForm
          key={editing.unit?.id ?? `new-${editing.copyOf?.id ?? editing.workplaceId}`}
          clientId={clientId}
          workplaces={workplaces}
          workplaceId={editing.workplaceId}
          unit={editing.unit}
          copyOf={editing.copyOf}
          onClose={onClose}
        />
      )}
    </FormDialog>
  );
}

function EquipmentForm({
  clientId,
  workplaces,
  workplaceId,
  unit,
  copyOf,
  onClose,
}: {
  clientId: string;
  workplaces: readonly Workplace[];
  workplaceId: string;
  unit: FireEquipment | null;
  copyOf?: FireEquipment;
  onClose: () => void;
}) {
  const { request, queryClient } = useApi();
  const savedToast = useSavedToast();
  const create = useCreateFireEquipment({ request });
  const update = useUpdateFireEquipment({ request });
  const form = useForm<EquipmentFormValues>({
    resolver: zodResolver(equipmentFormSchema),
    defaultValues: unit
      ? toEquipmentForm(unit)
      : copyOf
        ? copiedEquipmentForm(copyOf)
        : newEquipmentForm(workplaceId),
  });
  const formRef = useRevealErrors(form);
  const { errors } = form.formState;
  const busy = create.isPending || update.isPending || form.formState.isSubmitting;
  useHoldOpen(busy);
  const [kind, agent, capacity, count] = useWatch({
    control: form.control,
    name: ['kind', 'agent', 'capacity', 'count'],
  });
  // Several units cannot share one inventory number.
  const several = !unit && Number(count) > 1;
  const extinguisher = kind === 'extinguisher';
  const chosenAgent = (fireExtinguishingAgents as readonly string[]).includes(agent)
    ? (agent as FireExtinguishingAgent)
    : null;
  const capacityValue = /^[0-9]+$/.test(capacity.trim()) ? Number(capacity) : null;
  const code =
    chosenAgent && capacityValue !== null && capacityValue >= 1 && capacityValue <= 250
      ? extinguisherCode(chosenAgent, capacityValue)
      : null;

  const onSubmit = form.handleSubmit(async (values) => {
    const total = unit ? 1 : Number(values.count);
    const data = toEquipmentRequest(total > 1 ? { ...values, label: '' } : values);
    let added = 0;
    try {
      if (unit) await update.mutateAsync({ clientId, equipmentId: unit.id, data });
      else for (; added < total; added += 1) await create.mutateAsync({ clientId, data });
      await queryClient.invalidateQueries({ queryKey: getListFireEquipmentQueryKey(clientId) });
      savedToast(
        unit
          ? 'Echipamentul a fost salvat.'
          : total > 1
            ? `Am adăugat ${countOf(total, 'echipament', 'echipamente')}.`
            : 'Echipamentul a fost adăugat.'
      );
      onClose();
    } catch (cause) {
      const failure = saveFailure(cause, 'echipamentul');
      if (failure.field === 'workplaceId') {
        await queryClient.invalidateQueries({ queryKey: getListWorkplacesQueryKey(clientId) });
      }
      if (added === 0) {
        form.setError(failure.field ?? 'root.server', { message: failure.message });
        return;
      }
      await queryClient.invalidateQueries({ queryKey: getListFireEquipmentQueryKey(clientId) });
      // Trying again adds only what is still missing.
      form.setValue('count', String(total - added));
      form.setError('root.server', {
        message: `Am adăugat ${added} din ${total}. ${failure.message}`,
      });
    }
  });

  const text = (
    name: 'label' | 'location' | 'manufacturedYear' | 'maintainer',
    id: string,
    label: string,
    extra: {
      placeholder?: string;
      numeric?: boolean;
      wide?: boolean;
      disabled?: boolean;
      hint?: string;
    } = {}
  ) => (
    <Field
      id={id}
      label={label}
      mark="optional"
      hint={extra.hint}
      error={errors[name]}
      className={extra.wide ? 'sm:col-span-2' : undefined}
    >
      <Input
        id={id}
        data-testid={id}
        autoComplete="off"
        inputMode={extra.numeric ? 'numeric' : undefined}
        placeholder={extra.placeholder}
        disabled={busy || extra.disabled}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] ? `${id}-error` : extra.hint ? `${id}-hint` : undefined}
        {...form.register(name)}
      />
    </Field>
  );

  const date = (name: 'lastServiceOn' | 'nextServiceOn', id: string, label: string) => (
    <Field id={id} label={label} mark="optional" error={errors[name]}>
      <Controller
        control={form.control}
        name={name}
        render={({ field }) => (
          <DatePicker
            id={id}
            testId={id}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            keepUnfinished
            disabled={busy}
            invalid={Boolean(errors[name])}
            describedBy={errors[name] ? `${id}-error` : undefined}
          />
        )}
      />
    </Field>
  );

  return (
    <DialogContent
      data-testid="fire-equipment-dialog"
      className="sm:max-w-2xl"
      showCloseButton={!busy}
    >
      <form
        {...replayShow}
        ref={formRef}
        onSubmit={(event) => void onSubmit(event)}
        aria-busy={busy}
        noValidate
      >
        <DialogHeader>
          <DialogTitle>{unit ? 'Modifică echipamentul' : 'Adaugă echipament'}</DialogTitle>
          <DialogDescription>
            Fiecare stingător se trece separat, cu datele lui de service. Documentele SU le numără
            pe tipuri.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5 sm:grid-cols-2">
          {workplaces.length > 1 && (
            <Field
              id="fire-equipment-workplace"
              label="Punct de lucru"
              mark="required"
              error={errors.workplaceId}
              className="sm:col-span-2"
            >
              <NativeSelect
                id="fire-equipment-workplace"
                data-testid="fire-equipment-workplace"
                disabled={busy}
                aria-invalid={Boolean(errors.workplaceId)}
                aria-describedby={errors.workplaceId ? 'fire-equipment-workplace-error' : undefined}
                {...form.register('workplaceId')}
              >
                {workplaces.map((workplace) => (
                  <NativeSelectOption key={workplace.id} value={workplace.id}>
                    {workplace.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
          {workplaces.length <= 1 && errors.workplaceId && (
            <Notice variant="destructive" className="sm:col-span-2">
              {errors.workplaceId.message}
            </Notice>
          )}
          <Field
            id="fire-equipment-kind"
            label="Tipul"
            mark="required"
            className={unit ? 'sm:col-span-2' : undefined}
          >
            <NativeSelect
              id="fire-equipment-kind"
              data-testid="fire-equipment-kind"
              disabled={busy}
              {...form.register('kind')}
            >
              {fireEquipmentKinds.map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {fireEquipmentKindLabels[value]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          {!unit && (
            <Field
              id="fire-equipment-count"
              label="Câte bucăți"
              mark="required"
              error={errors.count}
              hint={several ? 'Fiecare bucată se trece separat, cu aceleași date.' : undefined}
            >
              <Input
                id="fire-equipment-count"
                data-testid="fire-equipment-count"
                inputMode="numeric"
                autoComplete="off"
                disabled={busy}
                aria-invalid={Boolean(errors.count)}
                aria-describedby={
                  errors.count
                    ? 'fire-equipment-count-error'
                    : several
                      ? 'fire-equipment-count-hint'
                      : undefined
                }
                {...form.register('count')}
              />
            </Field>
          )}
          {extinguisher && (
            <fieldset
              data-testid="fire-equipment-extinguisher"
              className="grid gap-4 rounded-lg border bg-muted/40 p-4 sm:col-span-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto]"
            >
              <legend className="sr-only">Stingătorul</legend>
              <Field
                id="fire-equipment-agent"
                label="Agentul de stingere"
                mark="required"
                error={errors.agent}
              >
                <NativeSelect
                  id="fire-equipment-agent"
                  data-testid="fire-equipment-agent"
                  disabled={busy}
                  aria-invalid={Boolean(errors.agent)}
                  aria-describedby={errors.agent ? 'fire-equipment-agent-error' : undefined}
                  {...form.register('agent')}
                >
                  <NativeSelectOption value="">Alege agentul</NativeSelectOption>
                  {fireExtinguishingAgents.map((value) => (
                    <NativeSelectOption key={value} value={value}>
                      {fireExtinguishingAgentLabels[value]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              <Field
                id="fire-equipment-capacity"
                label="Capacitatea"
                mark="required"
                error={errors.capacity}
              >
                <div className="relative">
                  <Input
                    id="fire-equipment-capacity"
                    data-testid="fire-equipment-capacity"
                    inputMode="numeric"
                    autoComplete="off"
                    className="pr-12"
                    disabled={busy}
                    aria-invalid={Boolean(errors.capacity)}
                    aria-describedby={errors.capacity ? 'fire-equipment-capacity-error' : undefined}
                    {...form.register('capacity')}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground"
                  >
                    {chosenAgent ? capacityUnits[chosenAgent] : 'kg/l'}
                  </span>
                </div>
              </Field>
              <div className="grid content-start justify-items-start gap-2" aria-live="polite">
                <span className="text-sm font-medium">Codul</span>
                {code ? (
                  <ExtinguisherCode code={code} large />
                ) : (
                  <span className="flex h-11 items-center text-sm text-muted-foreground">—</span>
                )}
              </div>
              <div className="flex items-center gap-2 sm:col-span-full">
                <Controller
                  control={form.control}
                  name="wheeled"
                  render={({ field }) => (
                    <Checkbox
                      id="fire-equipment-wheeled"
                      data-testid="fire-equipment-wheeled"
                      checked={field.value}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                      disabled={busy}
                    />
                  )}
                />
                <Label htmlFor="fire-equipment-wheeled">Stingător carosabil (pe roți)</Label>
              </div>
            </fieldset>
          )}
          {text('label', 'fire-equipment-label', 'Numărul de inventar', {
            disabled: several,
            hint: several ? 'Îl treci apoi la fiecare bucată, din Modifică.' : undefined,
          })}
          {text('manufacturedYear', 'fire-equipment-year', 'Anul fabricației', {
            numeric: true,
          })}
          {text('location', 'fire-equipment-location', 'Amplasamentul', {
            placeholder: 'de exemplu, lângă casa de marcat',
            wide: true,
          })}
          {date('lastServiceOn', 'fire-equipment-last-service', 'Ultimul service')}
          {date('nextServiceOn', 'fire-equipment-next-service', 'Următorul service')}
          {text('maintainer', 'fire-equipment-maintainer', 'Firma de service', { wide: true })}
        </DialogBody>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="fire-equipment-error" className="mt-4">
            {errors.root.server.message}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="fire-equipment-save" disabled={busy}>
            {busy
              ? 'Se salvează…'
              : unit
                ? 'Salvează'
                : several && Number(count) <= 20
                  ? `Adaugă ${countOf(Number(count), 'bucată', 'bucăți')}`
                  : 'Adaugă'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
