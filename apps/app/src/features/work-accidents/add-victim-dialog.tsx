import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { toast } from '@ssm-usor/ui/lib/toast';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import {
  FormDialogCancel,
  FormDialogContent,
  ResponsiveFormDialog,
} from '@/components/form-dialog';
import { useRevealErrors } from '@/components/use-reveal-errors';

import { victimDraftInput, victimSchema } from './intake-schema';
import type { AccidentCase } from './steps/step-parts';
import { caseFormFailure, useCaseActions } from './use-case-actions';
import { toVictimInput } from './victim-input';
import { VictimsField, type VictimsForm } from './victims-field';

const addVictimsSchema = z.object({
  victims: z
    .array(victimSchema)
    .min(1, 'Adaugă persoana implicată.')
    .max(250, 'Poți trece cel mult 250 de persoane.'),
});

export function AddVictimDialog({
  accident,
  open,
  onClose,
}: {
  accident: AccidentCase;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <ResponsiveFormDialog open={open} onClose={onClose}>
      {open && <AddVictimForm accident={accident} onClose={onClose} />}
    </ResponsiveFormDialog>
  );
}

function AddVictimForm({ accident, onClose }: { accident: AccidentCase; onClose: () => void }) {
  const actions = useCaseActions(accident);
  const [expectedUpdatedAt] = useState(accident.updatedAt);
  const form = useForm<VictimsForm>({
    resolver: zodResolver(addVictimsSchema),
    defaultValues: { victims: [] },
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting: busy } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await actions.update({
        expectedUpdatedAt,
        victims: [
          ...accident.victims.map((victim) => toVictimInput(victim)),
          ...values.victims.map(victimDraftInput),
        ],
      });
      toast.success(
        values.victims.length === 1 ? 'Persoana a fost adăugată.' : 'Persoanele au fost adăugate.'
      );
      onClose();
    } catch (cause) {
      form.setError('root.server', {
        message: caseFormFailure(cause, 'Nu am putut adăuga persoana. Încearcă din nou.'),
      });
    }
  });

  return (
    <FormDialogContent
      data-testid="work-accident-add-victim"
      className="sm:max-w-2xl"
      title="Adaugă o persoană"
      form={{ ref: formRef, onSubmit: (event) => void onSubmit(event) }}
      dirty={form.formState.isDirty}
      saving={busy}
      error={
        errors.root?.server && (
          <Notice variant="destructive" data-testid="add-victim-error">
            {errors.root.server.message}
          </Notice>
        )
      }
      footer={
        <>
          <FormDialogCancel disabled={busy} />
          <Button type="submit" data-testid="add-victim-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Adaugă'}
          </Button>
        </>
      }
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <VictimsField
          clientId={accident.clientId}
          form={form}
          busy={busy}
          legend="Cine a mai fost implicat"
          required
          takenEmployeeIds={accident.victims.flatMap((victim) =>
            victim.person.type === 'employee' ? [victim.person.employeeId] : []
          )}
        />
      </div>
    </FormDialogContent>
  );
}
