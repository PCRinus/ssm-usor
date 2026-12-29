import { zodResolver } from '@hookform/resolvers/zod';
import {
  type FireSubstanceDetail,
  fireSubstanceDetailLabels,
  fireSubstanceDetails,
  type ReadSafetySheetResponse,
  type SafetySheetDraftField,
  safetySheetDraftFields,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { DialogClose } from '@ssm-usor/ui/components/dialog';
import { DrawerClose } from '@ssm-usor/ui/components/drawer';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { useIsPhone } from '@ssm-usor/ui/hooks/use-mobile';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import {
  getListFireSubstancesQueryKey,
  useCreateFireSubstance,
  useUpdateFireSubstance,
} from '@/api/generated/api';
import { apiErrorReason, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { replayShow } from '@/app/observability/replay-masking';
import { FormDialogContent, ResponsiveFormDialog } from '@/components/form-dialog';
import { DocumentFieldsNote, Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { Tag } from '@/features/imports/review-parts';
import { useSavedToast } from '@/features/missing-data/saved-toast';

import { SafetySheetReader, type SheetOutcome } from './safety-sheet-reader';
import { saveFailure } from './save-failure';
import {
  type FireSubstance,
  mergeSafetySheetDraft,
  newSubstanceForm,
  substanceDetailHint,
  substanceDetailPlaceholders,
  substanceFormSchema,
  type SubstanceFormValues,
  toSubstanceForm,
  toSubstanceRequest,
} from './substances-schema';

const isSheetField = (name: string): name is SafetySheetDraftField =>
  (safetySheetDraftFields as readonly string[]).includes(name);

// `null` is closed, `'new'` adds an entry, otherwise the entry to edit.
export type SubstanceEditing = FireSubstance | 'new' | null;

const detailIds: Record<FireSubstanceDetail, string> = {
  physicalChemicalProperties: 'fire-substance-properties',
  identificationCodes: 'fire-substance-codes',
  healthEnvironmentRisks: 'fire-substance-risks',
  protectionMeans: 'fire-substance-protection',
  interventionMeasures: 'fire-substance-intervention',
  extinguishingAgents: 'fire-substance-agents',
  storagePlace: 'fire-substance-storage',
  handling: 'fire-substance-handling',
};

export function SubstanceDialog({
  clientId,
  editing,
  onClose,
}: {
  clientId: string;
  editing: SubstanceEditing;
  onClose: () => void;
}) {
  return (
    <ResponsiveFormDialog open={editing !== null} onClose={onClose}>
      {editing && (
        <SubstanceForm
          key={editing === 'new' ? 'new' : editing.id}
          clientId={clientId}
          substance={editing === 'new' ? null : editing}
          onClose={onClose}
        />
      )}
    </ResponsiveFormDialog>
  );
}

function SubstanceForm({
  clientId,
  substance,
  onClose,
}: {
  clientId: string;
  substance: FireSubstance | null;
  onClose: () => void;
}) {
  const { request, queryClient } = useApi();
  const savedToast = useSavedToast();
  const create = useCreateFireSubstance({ request });
  const update = useUpdateFireSubstance({ request });
  const form = useForm<SubstanceFormValues>({
    resolver: zodResolver(substanceFormSchema),
    defaultValues: substance ? toSubstanceForm(substance) : newSubstanceForm(),
  });
  const formRef = useRevealErrors(form);
  const { errors } = form.formState;
  const [fromSheet, setFromSheet] = useState<ReadonlySet<SafetySheetDraftField>>(new Set());
  const [offers, setOffers] = useState<Partial<Record<SafetySheetDraftField, string>>>({});
  const [readingSheet, setReadingSheet] = useState(false);
  const phone = useIsPhone();
  const busy = form.formState.isSubmitting;

  // The answer arrives after renders the reading began in; it must see the marks as they are now.
  const fromSheetNow = useRef(fromSheet);
  useEffect(() => {
    fromSheetNow.current = fromSheet;
  }, [fromSheet]);

  const markFromSheet = (field: SafetySheetDraftField, marked: boolean) =>
    setFromSheet((current) => {
      if (current.has(field) === marked) return current;
      const next = new Set(current);
      if (marked) next.add(field);
      else next.delete(field);
      return next;
    });

  const applyDraft = ({ draft, droppedCodes }: ReadSafetySheetResponse): SheetOutcome => {
    const merged = mergeSafetySheetDraft(form.getValues(), draft, fromSheetNow.current);
    for (const field of merged.filled) {
      form.setValue(field, draft[field]!, {
        shouldDirty: true,
        shouldValidate: form.formState.isSubmitted,
      });
    }
    setFromSheet((current) => new Set([...current, ...merged.filled]));
    setOffers((current) => ({
      ...Object.fromEntries(Object.entries(current).filter(([field]) => !draft[field as never])),
      ...merged.offers,
    }));
    return {
      filled: merged.filled.length,
      offered: Object.keys(merged.offers).length,
      droppedCodes,
    };
  };

  const takeOffer = (field: SafetySheetDraftField) => {
    form.setValue(field, offers[field]!, {
      shouldDirty: true,
      shouldValidate: form.formState.isSubmitted,
    });
    markFromSheet(field, true);
    dropOffer(field);
  };

  const dropOffer = (field: SafetySheetDraftField) =>
    setOffers((current) => {
      if (!(field in current)) return current;
      const rest = { ...current };
      delete rest[field];
      return rest;
    });

  const register = (name: keyof SubstanceFormValues) =>
    form.register(name, {
      onChange: () => {
        if (!isSheetField(name)) return;
        markFromSheet(name, false);
        dropOffer(name);
      },
    });

  const describedBy = (name: keyof SubstanceFormValues, id: string, hint: boolean) =>
    [
      errors[name] ? `${id}-error` : hint ? `${id}-hint` : null,
      isSheetField(name) && fromSheet.has(name) ? `${id}-from-sheet` : null,
      isSheetField(name) && offers[name] ? `${id}-sheet-offer` : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined;

  const sheetNote = (name: keyof SubstanceFormValues, id: string) => {
    if (!isSheetField(name)) return null;
    const offer = offers[name];
    return (
      <>
        {fromSheet.has(name) && (
          <span id={`${id}-from-sheet`} className="w-fit">
            <Tag tone="info" testId={`${id}-from-sheet`}>
              Din fișă
            </Tag>
          </span>
        )}
        {offer && (
          <div
            id={`${id}-sheet-offer`}
            className="grid gap-1 text-sm"
            data-testid={`${id}-sheet-offer`}
          >
            <span className="text-muted-foreground">
              Păstrăm textul tău. În fișă: <span className="text-foreground">{offer}</span>
            </span>
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto w-fit px-0"
              data-testid={`${id}-take-sheet`}
              disabled={busy}
              onClick={() => takeOffer(name)}
            >
              Folosește textul din fișă
            </Button>
          </div>
        )}
      </>
    );
  };

  const onSubmit = form.handleSubmit(async (values) => {
    const data = toSubstanceRequest(values);
    try {
      if (substance) {
        await update.mutateAsync({ clientId, substanceId: substance.id, data });
      } else {
        await create.mutateAsync({ clientId, data });
      }
      await queryClient.invalidateQueries({ queryKey: getListFireSubstancesQueryKey(clientId) });
      savedToast(substance ? 'Substanța a fost salvată.' : 'Substanța a fost adăugată.');
      onClose();
    } catch (cause) {
      const notListed =
        cause instanceof ApiHttpError &&
        cause.status === 409 &&
        apiErrorReason(cause) === 'substances_not_listed';
      if (notListed) {
        await queryClient.invalidateQueries({
          queryKey: getListFireSubstancesQueryKey(clientId),
        });
      }
      form.setError('root.server', {
        message: notListed
          ? 'Clientul nu mai este marcat ca utilizând substanțe periculoase. Alege din nou „Se utilizează” și adaugă substanța.'
          : saveFailure(cause, 'substanța').message,
      });
    }
  });

  const text = (
    name: 'name' | 'classification' | 'quantity',
    id: string,
    label: string,
    hint?: string
  ) => (
    <Field
      id={id}
      label={label}
      mark={name === 'name' ? 'required' : { for: 'substances' }}
      hint={hint}
      error={errors[name]}
      className={name === 'quantity' ? undefined : 'sm:col-span-2'}
    >
      <Input
        id={id}
        data-testid={id}
        autoComplete="off"
        // The sheet's button comes first, but most entries are still typed by hand. A phone
        // would answer with its keyboard over the form.
        autoFocus={name === 'name' && !phone}
        disabled={busy}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={describedBy(name, id, Boolean(hint))}
        {...register(name)}
      />
      {sheetNote(name, id)}
    </Field>
  );

  // FormDialogCancel takes no test id; a plain close button goes through the same guard.
  const cancel = (
    <Button
      type="button"
      variant="ghost"
      data-slot="button"
      data-testid="fire-substance-cancel"
      disabled={busy || readingSheet}
    >
      Renunță
    </Button>
  );

  return (
    <FormDialogContent
      data-testid="fire-substance-dialog"
      className="sm:max-w-2xl"
      title={substance ? 'Modifică substanța' : 'Adaugă o substanță'}
      description="Denumirea, clasificarea și cantitatea se văd pe produs. Restul se copiază din fișa cu date de securitate a produsului, de la secțiunea arătată sub fiecare câmp."
      // Offers from a reading already charged are lost with the dialog, like typed text.
      dirty={form.formState.isDirty || Object.keys(offers).length > 0}
      // Closed while its sheet is read, the dialog would lose a reading already charged.
      saving={busy || readingSheet}
      form={{ ...replayShow, ref: formRef, onSubmit: (event) => void onSubmit(event) }}
      error={
        errors.root?.server && (
          <Notice variant="destructive" data-testid="fire-substance-error">
            {errors.root.server.message}
          </Notice>
        )
      }
      footer={
        <>
          {phone ? <DrawerClose render={cancel} /> : <DialogClose asChild>{cancel}</DialogClose>}
          <Button type="submit" data-testid="fire-substance-save" disabled={busy || readingSheet}>
            {busy ? 'Se salvează…' : substance ? 'Salvează' : 'Adaugă'}
          </Button>
        </>
      }
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <DocumentFieldsNote required className="sm:col-span-2" />
        <SafetySheetReader
          clientId={clientId}
          disabled={busy}
          onReading={setReadingSheet}
          onDraft={applyDraft}
        />
        {text('name', 'fire-substance-name', 'Denumirea')}
        {text(
          'classification',
          'fire-substance-classification',
          'Clasificarea (CLP)',
          'Din fișa cu date de securitate, secțiunea 2: clasa de pericol și frazele H, de exemplu „Flam. Gas 1, H220”.'
        )}
        {text(
          'quantity',
          'fire-substance-quantity',
          'Cantitatea deținută',
          'de exemplu, 2 butelii de 11 kg'
        )}
        <h3 className="border-t pt-5 font-semibold sm:col-span-2">
          Din fișa cu date de securitate
        </h3>
        {fireSubstanceDetails.map((detail) => {
          const id = detailIds[detail];
          const hint = substanceDetailHint(detail);
          return (
            <Field
              key={detail}
              id={id}
              label={fireSubstanceDetailLabels[detail].label}
              mark="optional"
              hint={hint}
              error={errors[detail]}
              className="sm:col-span-2"
            >
              <Textarea
                id={id}
                data-testid={id}
                rows={2}
                placeholder={substanceDetailPlaceholders[detail]}
                disabled={busy}
                aria-invalid={Boolean(errors[detail])}
                aria-describedby={describedBy(detail, id, true)}
                {...register(detail)}
              />
              {sheetNote(detail, id)}
            </Field>
          );
        })}
      </div>
    </FormDialogContent>
  );
}
