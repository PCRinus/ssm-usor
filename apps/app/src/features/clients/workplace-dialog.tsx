import { zodResolver } from '@hookform/resolvers/zod';
import {
  clientConflictReasons,
  countOf,
  type FireExtinguisherNorm,
  fireExtinguisherNormLabels,
  fireExtinguisherNorms,
  lightingKindLabels,
  lightingKinds,
  sanitaryFacilities,
  sanitaryFacilityLabels,
  workplaceConflictReasons,
  workplaceHasAreaAndNorm,
  workplaceKindLabels,
  workplaceKinds,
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
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { toast } from '@ssm-usor/ui/lib/toast';
import type { ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import {
  getGetClientOverviewQueryKey,
  getGetDocumentReadinessQueryKey,
  getListClientDocumentsQueryKey,
  getListWorkplacesQueryKey,
  useCreateWorkplace,
  useUpdateWorkplace,
} from '@/api/generated/api';
import { apiErrorBody, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { replayShow } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { HelpLink } from '@/components/help-link';
import { Segmented } from '@/components/segmented';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { commonFailure } from '@/lib/api-errors';
import { LocalityCombobox } from '@/lib/localities/locality-combobox';

import { CountyCombobox } from './county-combobox';
import {
  emptyWorkplaceForm,
  toWorkplaceForm,
  toWorkplaceRequest,
  toWorkplaceRiskSheetRequest,
  type Workplace,
  workplaceFormSchema,
  type WorkplaceFormValues,
} from './workplace-schema';

// Section I of the sheet posted at the workplace (OMAI 163/2007 annex 1), whose examples are
// the placeholders.
const sheetTexts = [
  {
    name: 'combustibleMaterials',
    id: 'workplace-combustible-materials',
    label: 'Materiale combustibile',
    placeholder: 'de exemplu, produse finite din lemn, lacuri, solvenți',
    optional: false,
    help: 'detalii.fisa-loc-de-munca',
  },
  {
    name: 'ignitionSources',
    id: 'workplace-ignition-sources',
    label: 'Surse de aprindere',
    placeholder: 'de natură electrică, termică, autoaprindere',
    optional: false,
    help: 'detalii.fisa-loc-de-munca',
  },
  {
    name: 'fireRiskEquipment',
    id: 'workplace-fire-risk-equipment',
    label: 'Echipamente și mijloace de lucru',
    placeholder: 'motoare electrice, instalații de ventilație, scule',
    optional: false,
    help: 'detalii.fisa-loc-de-munca',
  },
  {
    name: 'specificMeasures',
    id: 'workplace-specific-measures',
    label: 'Măsuri specifice',
    placeholder: 'asigurarea funcționării sistemului de evacuare a gazelor',
    optional: true,
    help: 'detalii.masuri-specifice',
  },
] as const;

// `null` is closed, 'new' adds a workplace, and a workplace edits it.
export type WorkplaceEditing = Workplace | 'new' | null;

export const workplacesOfArchivedClientMessage =
  'Clientul este arhivat; punctele lui de lucru nu se mai schimbă.';

const officeNeedsWorkplaceMessage =
  'Clientul nu are alt punct de lucru activ. Adaugă întâi punctul de lucru în care se desfășoară activitatea.';

const officeHasEmployeesMessage = (count: number) =>
  `La sediul social lucrează ${countOf(count, 'angajat actual', 'angajați actuali')}. ${
    count === 1 ? 'Mută-l' : 'Mută-i'
  } întâi, din fișa angajatului, la punctul de lucru unde lucrează.`;

export type WorkplaceDraft = {
  values: WorkplaceFormValues;
  onSave: (values: WorkplaceFormValues) => void;
  aside?: ReactNode;
};

export function WorkplaceDialog({
  clientId,
  editing,
  draft,
  onClose,
  initialName,
  onSaved,
  onCloseAutoFocus,
  initialField,
}: {
  clientId: string;
  editing: WorkplaceEditing;
  draft?: WorkplaceDraft | null;
  onClose: () => void;
  /** What a new workplace's name starts as: what was typed where the dialog was opened from. */
  initialName?: string;
  /** The workplace as saved, for a caller that goes on to use it. */
  onSaved?: (workplace: Workplace) => void;
  /** Where the focus goes on closing, when what opened the dialog is gone by then. */
  onCloseAutoFocus?: (event: Event) => void;
  initialField?: string;
}) {
  return (
    <FormDialog open={editing !== null || Boolean(draft)} onClose={onClose}>
      {draft && (
        <WorkplaceForm
          clientId={clientId}
          workplace={null}
          draft={draft}
          onCloseAutoFocus={onCloseAutoFocus}
          onClose={onClose}
        />
      )}
      {!draft && editing && (
        <WorkplaceForm
          key={editing === 'new' ? 'new' : editing.id}
          clientId={clientId}
          workplace={editing === 'new' ? null : editing}
          initialName={initialName}
          onSaved={onSaved}
          onCloseAutoFocus={onCloseAutoFocus}
          initialField={initialField}
          onClose={onClose}
        />
      )}
    </FormDialog>
  );
}

function WorkplaceForm({
  clientId,
  workplace,
  draft,
  initialName = '',
  onSaved,
  onCloseAutoFocus,
  initialField,
  onClose,
}: {
  clientId: string;
  workplace: Workplace | null;
  draft?: WorkplaceDraft;
  initialName?: string;
  onSaved?: (workplace: Workplace) => void;
  onCloseAutoFocus?: (event: Event) => void;
  initialField?: string;
  onClose: () => void;
}) {
  const { request, queryClient } = useApi();
  const create = useCreateWorkplace({ request });
  const update = useUpdateWorkplace({ request });
  const form = useForm<WorkplaceFormValues>({
    resolver: zodResolver(workplaceFormSchema),
    defaultValues: draft
      ? draft.values
      : workplace
        ? toWorkplaceForm(workplace)
        : { ...emptyWorkplaceForm, name: initialName },
  });
  const formRef = useRevealErrors(form);
  const { errors } = form.formState;
  const busy = create.isPending || update.isPending;
  useHoldOpen(busy);
  const [countyCode, kind, norm, isRegisteredOffice, officeHasActivity, roomSizeVaries] = useWatch({
    control: form.control,
    name: [
      'countyCode',
      'kind',
      'extinguisherNorm',
      'isRegisteredOffice',
      'officeHasActivity',
      'roomSizeVaries',
    ],
  });
  const hasAreaAndNorm = workplaceHasAreaAndNorm(kind);
  // The import's review asks the office's activity as a decision of its own.
  const asksActivity = !draft && isRegisteredOffice;
  const carriesFireSafety = !asksActivity || officeHasActivity;
  const asksRiskSheet = carriesFireSafety && !draft;

  const onSubmit = form.handleSubmit(async (values) => {
    if (draft) {
      draft.onSave(values);
      onClose();
      return;
    }
    const data = {
      ...toWorkplaceRequest(values),
      ...(asksRiskSheet && toWorkplaceRiskSheetRequest(values)),
    };
    try {
      const saved = workplace
        ? await update.mutateAsync({ clientId, workplaceId: workplace.id, data })
        : await create.mutateAsync({ clientId, data });
      const postSheet = new RegExp(`^/clients/${clientId}/job-positions/[^/]+/risk-factor-sheet$`);
      // Each post's sheet shows its workplaces' answers, and document 14 waits on them.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListWorkplacesQueryKey(clientId) }),
        queryClient.invalidateQueries({ queryKey: getGetDocumentReadinessQueryKey(clientId) }),
        queryClient.invalidateQueries({ queryKey: getListClientDocumentsQueryKey(clientId) }),
        queryClient.invalidateQueries({ queryKey: getGetClientOverviewQueryKey(clientId) }),
        queryClient.invalidateQueries({
          predicate: ({ queryKey: [path] }) => typeof path === 'string' && postSheet.test(path),
        }),
      ]);
      toast.success(
        workplace ? 'Punctul de lucru a fost salvat.' : 'Punctul de lucru a fost adăugat.'
      );
      onSaved?.(saved.workplace);
      onClose();
    } catch (cause) {
      const body = apiErrorBody(cause);
      if (body?.reason === workplaceConflictReasons.officeNeedsWorkplace) {
        form.setError('officeHasActivity', { message: officeNeedsWorkplaceMessage });
        return;
      }
      if (body?.reason === workplaceConflictReasons.officeHasEmployees) {
        form.setError('officeHasActivity', {
          message: officeHasEmployeesMessage(body.employeeCount ?? 1),
        });
        return;
      }
      if (body?.reason === clientConflictReasons.clientArchived) {
        form.setError('root.server', { message: workplacesOfArchivedClientMessage });
        return;
      }
      if (cause instanceof ApiHttpError && cause.status === 409) {
        form.setError('isRegisteredOffice', {
          message: 'Clientul are deja un sediu social. Modifică-l pe acela sau debifează opțiunea.',
        });
        return;
      }
      form.setError('root.server', {
        message:
          commonFailure(cause) ??
          (cause instanceof ApiHttpError && cause.status === 404
            ? 'Punctul de lucru nu mai există la acest client.'
            : 'Nu am putut salva punctul de lucru. Verifică conexiunea și încearcă din nou.'),
      });
    }
  });

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="workplace-dialog"
      className="sm:max-w-2xl"
      aria-describedby={undefined}
      onCloseAutoFocus={onCloseAutoFocus}
      onOpenAutoFocus={(event) => {
        const field = initialField && document.getElementById(initialField);
        if (!field) return;
        event.preventDefault();
        field.focus();
        field.scrollIntoView({ block: 'center' });
      }}
    >
      <form
        {...replayShow}
        ref={formRef}
        onSubmit={(event) => {
          // The dialog also opens from the employee form's workplace picker. React events bubble
          // through the component tree past the portal, and saving a workplace must not submit
          // the form behind it.
          event.stopPropagation();
          void onSubmit(event);
        }}
        aria-busy={busy}
        noValidate
      >
        <DialogHeader>
          <DialogTitle>
            {workplace || draft ? 'Modifică punctul de lucru' : 'Adaugă un punct de lucru'}
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5 sm:grid-cols-2">
          <Field
            id="workplace-name"
            label="Denumire"
            mark="required"
            help="detalii.denumire-punct"
            error={errors.name}
            className="sm:col-span-2"
          >
            <Input
              id="workplace-name"
              data-testid="workplace-name"
              autoComplete="off"
              placeholder="Sediu social, Magazin Timișoara…"
              disabled={busy}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'workplace-name-error' : undefined}
              {...form.register('name')}
            />
          </Field>
          <div className="grid gap-2 sm:col-span-2">
            <div className="flex items-center gap-2">
              <Controller
                control={form.control}
                name="isRegisteredOffice"
                render={({ field }) => (
                  <Checkbox
                    id="workplace-registered-office"
                    data-testid="workplace-registered-office"
                    checked={field.value}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                    disabled={busy}
                    aria-describedby={
                      errors.isRegisteredOffice ? 'workplace-registered-office-error' : undefined
                    }
                  />
                )}
              />
              <Label htmlFor="workplace-registered-office">Este sediul social</Label>
              <HelpLink topic="detalii.sediu-social" label="Ajutor: Este sediul social" />
            </div>
            {errors.isRegisteredOffice && (
              <p
                id="workplace-registered-office-error"
                data-testid="workplace-registered-office-error"
                role="alert"
                className="text-sm text-destructive"
              >
                {errors.isRegisteredOffice.message}
              </p>
            )}
          </div>
          {asksActivity && (
            <div className="grid gap-1 sm:col-span-2">
              <div className="flex items-center gap-2">
                <Controller
                  control={form.control}
                  name="officeHasActivity"
                  render={({ field }) => (
                    <Checkbox
                      id="workplace-office-activity"
                      data-testid="workplace-office-activity"
                      checked={field.value}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                      disabled={busy}
                      aria-describedby={
                        errors.officeHasActivity
                          ? 'workplace-office-activity-error'
                          : 'workplace-office-activity-hint'
                      }
                    />
                  )}
                />
                <Label htmlFor="workplace-office-activity">
                  La sediul social se desfășoară activitate
                </Label>
                <HelpLink
                  topic="detalii.sediu-fara-activitate"
                  label="Ajutor: La sediul social se desfășoară activitate"
                />
              </div>
              <p id="workplace-office-activity-hint" className="pl-6 text-xs text-muted-foreground">
                Debifează când sediul e doar o adresă, de exemplu un domiciliu sau un sediu găzduit.
                Documentele SU îl lasă atunci deoparte și nu cer pentru el date SU sau stingătoare.
              </p>
              {errors.officeHasActivity && (
                <p
                  id="workplace-office-activity-error"
                  data-testid="workplace-office-activity-error"
                  role="alert"
                  className="pl-6 text-sm text-destructive"
                >
                  {errors.officeHasActivity.message}
                </p>
              )}
            </div>
          )}
          <Field
            id="workplace-county"
            label="Județ"
            mark="optional"
            help="detalii.adresa-punct"
            error={errors.countyCode}
            className="sm:col-span-2"
          >
            <Controller
              control={form.control}
              name="countyCode"
              render={({ field }) => (
                <CountyCombobox
                  id="workplace-county"
                  testId="workplace-county"
                  value={field.value}
                  onChange={(code) => {
                    field.onChange(code);
                    form.setValue('locality', '', { shouldDirty: true });
                  }}
                  onBlur={field.onBlur}
                  disabled={busy}
                  invalid={Boolean(errors.countyCode)}
                  describedBy={errors.countyCode ? 'workplace-county-error' : undefined}
                />
              )}
            />
          </Field>
          <Field
            id="workplace-locality"
            label="Localitate"
            mark="optional"
            help="detalii.adresa-punct"
            error={errors.locality}
            className="sm:col-span-2"
          >
            <Controller
              control={form.control}
              name="locality"
              render={({ field }) => (
                <LocalityCombobox
                  id="workplace-locality"
                  testId="workplace-locality"
                  countyCode={countyCode}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  disabled={busy}
                  invalid={Boolean(errors.locality)}
                  describedBy={errors.locality ? 'workplace-locality-error' : undefined}
                />
              )}
            />
          </Field>
          <Field
            id="workplace-address"
            label="Adresă"
            mark="optional"
            help="detalii.adresa-punct"
            error={errors.addressLine}
            className="sm:col-span-2"
          >
            <Input
              id="workplace-address"
              data-testid="workplace-address"
              autoComplete="off"
              disabled={busy}
              aria-invalid={Boolean(errors.addressLine)}
              aria-describedby={errors.addressLine ? 'workplace-address-error' : undefined}
              {...form.register('addressLine')}
            />
          </Field>
          {asksRiskSheet && (
            <section
              aria-labelledby="workplace-risk-sheet-title"
              className="mt-2 grid gap-5 border-t pt-6 sm:col-span-2 sm:grid-cols-2"
            >
              <div className="grid gap-1 sm:col-span-2">
                <div className="flex items-center gap-1">
                  <h3 id="workplace-risk-sheet-title" className="font-semibold">
                    Fișa pentru medicina muncii
                  </h3>
                  <HelpLink
                    topic="detalii.fisa-medicina-muncii"
                    label="Ajutor: Fișa pentru medicina muncii"
                  />
                </div>
                <p className="text-sm text-muted-foreground">
                  Se scriu în fișa fiecărui post care lucrează aici.
                </p>
              </div>
              <fieldset className="grid gap-3 sm:col-span-2">
                <legend className="mb-2 text-sm leading-none">
                  Anexe igienico-sanitare
                  <HelpLink
                    topic="detalii.anexe-sanitare"
                    label="Ajutor: Anexe igienico-sanitare"
                    className="ml-1"
                  />
                </legend>
                <Controller
                  control={form.control}
                  name="sanitaryFacilities"
                  render={({ field }) => (
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                      {sanitaryFacilities.map((facility, index) => (
                        <div key={facility} className="flex items-center gap-2">
                          <Checkbox
                            id={
                              index === 0 ? 'workplace-sanitary' : `workplace-sanitary-${facility}`
                            }
                            data-testid={`workplace-sanitary-${facility}`}
                            checked={field.value.includes(facility)}
                            disabled={busy}
                            onCheckedChange={(checked) => {
                              field.onChange(
                                checked === true
                                  ? [...field.value, facility]
                                  : field.value.filter((item) => item !== facility)
                              );
                              if (checked === true) form.setValue('noSanitaryFacilities', false);
                            }}
                          />
                          <Label
                            htmlFor={
                              index === 0 ? 'workplace-sanitary' : `workplace-sanitary-${facility}`
                            }
                            className="font-normal"
                          >
                            {sanitaryFacilityLabels[facility]}
                          </Label>
                        </div>
                      ))}
                    </div>
                  )}
                />
                <Controller
                  control={form.control}
                  name="noSanitaryFacilities"
                  render={({ field }) => (
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id="workplace-sanitary-none"
                        data-testid="workplace-sanitary-none"
                        checked={field.value}
                        disabled={busy}
                        onCheckedChange={(checked) => {
                          field.onChange(checked === true);
                          if (checked === true) form.setValue('sanitaryFacilities', []);
                        }}
                      />
                      <Label htmlFor="workplace-sanitary-none" className="font-normal">
                        niciuna
                      </Label>
                    </div>
                  )}
                />
              </fieldset>
              <Field
                id="workplace-other-sanitary"
                label="Alte anexe"
                mark="optional"
                error={errors.otherSanitaryFacilities}
                className="sm:col-span-2"
              >
                <Input
                  id="workplace-other-sanitary"
                  data-testid="workplace-other-sanitary"
                  autoComplete="off"
                  disabled={busy}
                  aria-invalid={Boolean(errors.otherSanitaryFacilities)}
                  aria-describedby={
                    errors.otherSanitaryFacilities ? 'workplace-other-sanitary-error' : undefined
                  }
                  {...form.register('otherSanitaryFacilities')}
                />
              </Field>
              <div className="grid gap-2 sm:col-span-2">
                <div className="text-sm leading-none">
                  <span>Iluminat</span>
                  <HelpLink topic="detalii.iluminat" label="Ajutor: Iluminat" className="ml-1" />
                </div>
                <div className="grid gap-2 sm:flex sm:flex-wrap sm:gap-3">
                  <Controller
                    control={form.control}
                    name="sufficientLighting"
                    render={({ field }) => (
                      <Segmented
                        id="workplace-lighting"
                        name="workplace-lighting"
                        label="Iluminat suficient"
                        options={[
                          { value: 'yes', label: 'Suficient' },
                          { value: 'no', label: 'Insuficient' },
                        ]}
                        value={field.value === '' ? null : field.value}
                        disabled={busy}
                        testIdPrefix="workplace-lighting"
                        onPick={field.onChange}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="lightingKind"
                    render={({ field }) => (
                      <Segmented
                        name="workplace-lighting-kind"
                        label="Felul iluminatului"
                        options={lightingKinds.map((value) => ({
                          value,
                          label:
                            lightingKindLabels[value].charAt(0).toUpperCase() +
                            lightingKindLabels[value].slice(1),
                        }))}
                        value={field.value === '' ? null : field.value}
                        disabled={busy}
                        phone="one-row"
                        testIdPrefix="workplace-lighting-kind"
                        onPick={field.onChange}
                      />
                    )}
                  />
                </div>
              </div>
              {kind !== 'mobile_site' && (
                <div className="grid gap-3 sm:col-span-2">
                  <div className="text-sm leading-none">
                    <span>Dimensiunile încăperii</span>
                    <HelpLink
                      topic="detalii.dimensiuni-incapere"
                      label="Ajutor: Dimensiunile încăperii"
                      className="ml-1"
                    />
                  </div>
                  {!roomSizeVaries && (
                    <div className="grid grid-cols-3 gap-3 sm:max-w-md">
                      {(
                        [
                          ['roomLengthM', 'workplace-room-length', 'Lungime (m)'],
                          ['roomWidthM', 'workplace-room-width', 'Lățime (m)'],
                          ['roomHeightM', 'workplace-room-height', 'Înălțime (m)'],
                        ] as const
                      ).map(([name, id, label]) => (
                        <div key={name} className="grid content-start gap-1.5">
                          <Label htmlFor={id} className="font-normal text-muted-foreground">
                            {label}
                          </Label>
                          <Input
                            id={id}
                            data-testid={id}
                            inputMode="decimal"
                            autoComplete="off"
                            className="tabular-nums"
                            disabled={busy}
                            aria-invalid={Boolean(errors[name])}
                            aria-describedby={errors[name] ? 'workplace-room-error' : undefined}
                            {...form.register(name)}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                  {!roomSizeVaries &&
                    (errors.roomLengthM ?? errors.roomWidthM ?? errors.roomHeightM) && (
                      <p
                        id="workplace-room-error"
                        data-testid="workplace-room-error"
                        role="alert"
                        className="text-sm text-destructive"
                      >
                        {(errors.roomLengthM ?? errors.roomWidthM ?? errors.roomHeightM)?.message}
                      </p>
                    )}
                  <Controller
                    control={form.control}
                    name="roomSizeVaries"
                    render={({ field }) => (
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id="workplace-room-varies"
                          data-testid="workplace-room-varies"
                          checked={field.value}
                          disabled={busy}
                          onCheckedChange={(checked) => field.onChange(checked === true)}
                        />
                        <Label htmlFor="workplace-room-varies" className="font-normal">
                          Se lucrează în mai multe încăperi, de mărimi diferite
                        </Label>
                      </div>
                    )}
                  />
                </div>
              )}
            </section>
          )}
          {carriesFireSafety && (
            <section
              aria-labelledby="workplace-fire-title"
              className="mt-2 grid gap-5 border-t pt-6 sm:col-span-2 sm:grid-cols-2"
            >
              <div className="grid gap-1 sm:col-span-2">
                <div className="flex items-center gap-1">
                  <h3 id="workplace-fire-title" className="font-semibold">
                    Apărare împotriva incendiilor
                  </h3>
                  <HelpLink topic="detalii.date-su" label="Ajutor: Apărare împotriva incendiilor" />
                </div>
                <p className="text-sm text-muted-foreground">
                  Documentele SU cer câmpurile fără „opțional”. Poți salva și fără ele.
                </p>
              </div>
              <Field
                id="workplace-activity"
                label="Activitatea"
                help="detalii.activitate"
                error={errors.activity}
                className="sm:col-span-2"
              >
                <Input
                  id="workplace-activity"
                  data-testid="workplace-activity"
                  autoComplete="off"
                  placeholder="Gelaterie, Birouri…"
                  disabled={busy}
                  aria-invalid={Boolean(errors.activity)}
                  aria-describedby={errors.activity ? 'workplace-activity-error' : undefined}
                  {...form.register('activity')}
                />
              </Field>
              <Field
                id="workplace-kind"
                label="Felul locului de muncă"
                help="detalii.fel-loc-de-munca"
                className="sm:col-span-2"
              >
                <NativeSelect
                  id="workplace-kind"
                  data-testid="workplace-kind"
                  disabled={busy}
                  {...form.register('kind')}
                >
                  {workplaceKinds.map((value) => (
                    <NativeSelectOption key={value} value={value}>
                      {workplaceKindLabels[value]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              {hasAreaAndNorm && (
                <>
                  <Field
                    id="workplace-floor-area"
                    label="Suprafața utilă (m²)"
                    help="detalii.suprafata-utila"
                    error={errors.floorAreaM2}
                  >
                    <Input
                      id="workplace-floor-area"
                      data-testid="workplace-floor-area"
                      inputMode="numeric"
                      autoComplete="off"
                      disabled={busy}
                      aria-invalid={Boolean(errors.floorAreaM2)}
                      aria-describedby={
                        errors.floorAreaM2 ? 'workplace-floor-area-error' : undefined
                      }
                      {...form.register('floorAreaM2')}
                    />
                  </Field>
                  <Field
                    id="workplace-norm"
                    label="Norma de dotare cu stingătoare"
                    hint={
                      norm && fireExtinguisherNormLabels[norm as FireExtinguisherNorm].description
                    }
                    help="detalii.norma-stingatoare"
                    error={errors.extinguisherNorm}
                  >
                    <NativeSelect
                      id="workplace-norm"
                      data-testid="workplace-norm"
                      disabled={busy}
                      aria-invalid={Boolean(errors.extinguisherNorm)}
                      aria-describedby={
                        errors.extinguisherNorm
                          ? 'workplace-norm-error'
                          : norm
                            ? 'workplace-norm-hint'
                            : undefined
                      }
                      {...form.register('extinguisherNorm')}
                    >
                      <NativeSelectOption value="">Alege norma</NativeSelectOption>
                      {fireExtinguisherNorms.map((value) => {
                        const { label, rate } = fireExtinguisherNormLabels[value];
                        return (
                          <NativeSelectOption key={value} value={value}>
                            {rate ? `${label} (${rate})` : label}
                          </NativeSelectOption>
                        );
                      })}
                    </NativeSelect>
                  </Field>
                </>
              )}
              <Field
                id="workplace-assembly-point"
                label="Punctul de adunare"
                help="detalii.punct-de-adunare"
                error={errors.assemblyPoint}
                className="sm:col-span-2"
              >
                <Input
                  id="workplace-assembly-point"
                  data-testid="workplace-assembly-point"
                  autoComplete="off"
                  placeholder="de exemplu, parcarea din fața clădirii"
                  disabled={busy}
                  aria-invalid={Boolean(errors.assemblyPoint)}
                  aria-describedby={
                    errors.assemblyPoint ? 'workplace-assembly-point-error' : undefined
                  }
                  {...form.register('assemblyPoint')}
                />
              </Field>
              {sheetTexts.map(({ name, id, label, placeholder, optional, help }) => (
                <Field
                  key={name}
                  id={id}
                  label={label}
                  mark={optional ? 'optional' : undefined}
                  help={help}
                  error={errors[name]}
                  className="sm:col-span-2"
                >
                  <Textarea
                    id={id}
                    data-testid={id}
                    rows={2}
                    placeholder={placeholder}
                    disabled={busy}
                    aria-invalid={Boolean(errors[name])}
                    aria-describedby={errors[name] ? `${id}-error` : undefined}
                    {...form.register(name)}
                  />
                </Field>
              ))}
            </section>
          )}
          {draft?.aside && <div className="sm:col-span-2">{draft.aside}</div>}
        </DialogBody>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="workplace-error" className="mt-4">
            {errors.root.server.message}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="workplace-save" disabled={busy}>
            {busy ? 'Se salvează…' : workplace || draft ? 'Salvează' : 'Adaugă'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
