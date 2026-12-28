import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from '@ssm-usor/ui/lib/toast';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { type FormEventHandler, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import { useCreateClient, useUpdateClient } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { keepOpener } from '@/app/opener';
import { useReturnToOpener } from '@/app/use-return-to-opener';

import { storeClient } from './client-cache';
import {
  type Client,
  clientFormSchema,
  type ClientFormValues,
  type ClientStage,
  emptyClientForm,
  toClientForm,
  toCreateClientRequest,
  toUpdateClientRequest,
} from './client-form-schema';
import { clientWording, reportClientSaveError } from './client-save-error';
import { useClientCompanyLookup } from './use-company-lookup';

const defaultRepresentativeRole = 'Administrator';

// With a lead, the form corrects what was entered about it; without, it adds a client or a
// lead. A client is corrected card by card on its Detalii tab instead.
export function useClientForm(lead?: Client, newStage: ClientStage = 'client') {
  const stage = lead ? 'lead' : newStage;
  const words = clientWording[stage];
  const { request, queryClient } = useApi();
  const navigate = useNavigate();
  const router = useRouter();
  const returnToRecord = useReturnToOpener(lead ? `/oferte/${lead.id}` : undefined);
  const form = useForm<ClientFormValues>({
    resolver: zodResolver(clientFormSchema),
    defaultValues: lead ? toClientForm(lead) : emptyClientForm,
  });
  const create = useCreateClient({ request });
  const update = useUpdateClient({ request });
  const { lookup, lookupCui, resetLookup } = useClientCompanyLookup(form);
  const [savingAction, setSavingAction] = useState<'open' | 'another' | null>(null);
  const [resetCount, setResetCount] = useState(0);
  const roleTouched = useRef(false);
  const isSaving = savingAction !== null || create.isPending || update.isPending;

  useEffect(() => {
    if (resetCount === 0 || isSaving) return;
    const cui = document.getElementById('cui');
    cui?.focus();
    cui?.scrollIntoView?.({ block: 'center' });
  }, [resetCount, isSaving]);

  function handleRepresentativeNameChange(value: string) {
    if (roleTouched.current) return;
    const currentRole = form.getValues('legalRepresentativeRole').trim();
    if (value.trim().length > 0) {
      if (!currentRole) {
        form.setValue('legalRepresentativeRole', defaultRepresentativeRole, {
          shouldDirty: false,
        });
      }
    } else if (currentRole === defaultRepresentativeRole) {
      form.setValue('legalRepresentativeRole', '', { shouldDirty: false });
    }
  }

  function markRepresentativeRoleTouched() {
    roleTouched.current = true;
  }

  async function save(values: ClientFormValues, mode: 'open' | 'another') {
    setSavingAction(mode);
    try {
      if (lead) {
        const saved = await update.mutateAsync({
          clientId: lead.id,
          data: toUpdateClientRequest(values, 'lead'),
        });
        await storeClient(queryClient, saved);
        await router.invalidate();
        toast.success('Datele ofertei au fost salvate.');
        if (returnToRecord()) return;
        await navigate({
          to: '/oferte/$leadId',
          params: { leadId: lead.id },
          state: keepOpener,
        });
        return;
      }
      const created = await create.mutateAsync({ data: toCreateClientRequest(values, stage) });
      await storeClient(queryClient, created);
      toast.success(words.added(created.client.legalName));
      if (stage === 'client' && mode === 'another') {
        roleTouched.current = false;
        resetLookup();
        form.reset(emptyClientForm);
        setResetCount((count) => count + 1);
        return;
      }
      await (stage === 'lead'
        ? navigate({ to: '/oferte/$leadId', params: { leadId: created.client.id }, replace: true })
        : navigate({
            to: '/clienti/$clientId',
            params: { clientId: created.client.id },
            replace: true,
          }));
    } catch (cause) {
      reportClientSaveError(form, cause, stage);
    } finally {
      setSavingAction(null);
    }
  }

  const onSubmit: FormEventHandler<HTMLFormElement> = (event) =>
    void form.handleSubmit((values) => save(values, 'open'))(event);
  const onSubmitAndAddAnother = () => void form.handleSubmit((values) => save(values, 'another'))();

  return {
    form,
    onSubmit,
    onSubmitAndAddAnother,
    handleRepresentativeNameChange,
    markRepresentativeRoleTouched,
    lookup,
    lookupCui,
    stage,
    savingAction,
    isSaving,
  };
}
