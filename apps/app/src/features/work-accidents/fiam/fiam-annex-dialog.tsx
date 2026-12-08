import { zodResolver } from '@hookform/resolvers/zod';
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
import { Notice } from '@ssm-usor/ui/components/notice';
import { toast } from '@ssm-usor/ui/lib/toast';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { replayMask } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { isoToDate } from '@/lib/dates';

import { caseFormFailure } from '../use-case-actions';
import { type FiamData, mergedAnswers, useSaveFiamAnswers } from './fiam-data';
import type { FiamDialogProps } from './fiam-dialog-props';
import { InvalidityFields } from './invalidity-fields';

const annexFormSchema = z.object({
  fiamNumber: z.string().trim().max(50),
  hospitalDays: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || (/^\d+$/.test(value) && +value <= 36500),
      'Scrie un număr de zile.'
    ),
  invalidityGrade: z.string(),
  invalidityDecisionNumber: z.string().trim().max(100),
  invalidityDecisionDate: z
    .string()
    .refine((value) => value === '' || isoToDate(value) !== undefined, 'Alege o zi.'),
});

type AnnexFormValues = z.infer<typeof annexFormSchema>;

export default function FiamAnnexForm({
  accident,
  victim,
  data,
  draftExists,
  onClose,
}: FiamDialogProps & { data: FiamData }) {
  const save = useSaveFiamAnswers(accident, victim.id);
  const [{ answers, updatedAt }] = useState(data);
  const form = useForm<AnnexFormValues>({
    resolver: zodResolver(annexFormSchema),
    defaultValues: {
      fiamNumber: answers.fiamNumber ?? '',
      hospitalDays: answers.hospitalDays === undefined ? '' : String(answers.hospitalDays),
      invalidityGrade: answers.invalidityGrade ?? '',
      invalidityDecisionNumber: answers.invalidityDecisionNumber ?? '',
      invalidityDecisionDate: answers.invalidityDecisionDate ?? '',
    },
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting: busy } = form.formState;
  useHoldOpen(busy);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await save({
        expectedUpdatedAt: updatedAt,
        answers: mergedAnswers(answers, {
          ...values,
          hospitalDays: values.hospitalDays === '' ? undefined : Number(values.hospitalDays),
        }),
      });
      toast.success(
        draftExists
          ? 'Datele anexei au fost salvate. Generează din nou ciorna ca să le cuprindă.'
          : 'Datele anexei au fost salvate.'
      );
      onClose();
    } catch (cause) {
      form.setError('root.server', {
        message: caseFormFailure(cause, 'Nu am putut salva datele anexei. Încearcă din nou.'),
      });
    }
  });

  return (
    <DialogContent showCloseButton={!busy} data-testid="fiam-annex-dialog" className="sm:max-w-xl">
      <form ref={formRef} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>Datele anexei FIAM</DialogTitle>
          <DialogDescription {...replayMask}>{victim.displayName}</DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5 sm:grid-cols-2" {...replayMask}>
          <Field id="fiam-fiamNumber" label="Numărul FIAM dat de ITM">
            <Input
              id="fiam-fiamNumber"
              data-testid="fiam-fiamNumber"
              autoComplete="off"
              disabled={busy}
              {...form.register('fiamNumber')}
            />
          </Field>
          <Field id="fiam-hospitalDays" label="Zile de spitalizare" error={errors.hospitalDays}>
            <Input
              id="fiam-hospitalDays"
              data-testid="fiam-hospitalDays"
              inputMode="numeric"
              autoComplete="off"
              disabled={busy}
              aria-invalid={Boolean(errors.hospitalDays)}
              aria-describedby={errors.hospitalDays ? 'fiam-hospitalDays-error' : undefined}
              {...form.register('hospitalDays')}
            />
          </Field>
          {data.incapacityOutcome === 'invalidity' && <InvalidityFields form={form} busy={busy} />}
        </DialogBody>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="fiam-error" className="mt-4">
            {errors.root.server.message}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="fiam-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
