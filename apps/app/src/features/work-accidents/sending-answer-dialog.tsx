import { zodResolver } from '@hookform/resolvers/zod';
import { workAccidentSendingAnswers } from '@ssm-usor/contracts';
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
import { toast } from '@ssm-usor/ui/lib/toast';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { replayMask } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';

import type { AccidentCase } from './steps/step-parts';
import { caseFailure, useCaseActions } from './use-case-actions';
import { stepTitle } from './work-accident-format';
import { answerLabels } from './work-accident-labels';

type Sending = AccidentCase['sendings'][number];

const answerFormSchema = z.object({
  registrationNumber: z.string().max(150),
  answer: z.union([z.enum(workAccidentSendingAnswers), z.literal('')]),
  answerNote: z.string().max(4000),
});

type AnswerFormValues = z.infer<typeof answerFormSchema>;

export function SendingAnswerDialog({
  accident,
  sending,
  onClose,
}: {
  accident: AccidentCase;
  sending: Sending | null;
  onClose: () => void;
}) {
  return (
    <FormDialog open={sending !== null} onClose={onClose}>
      {sending && <AnswerForm accident={accident} sending={sending} onClose={onClose} />}
    </FormDialog>
  );
}

function AnswerForm({
  accident,
  sending,
  onClose,
}: {
  accident: AccidentCase;
  sending: Sending;
  onClose: () => void;
}) {
  const actions = useCaseActions(accident);
  const form = useForm<AnswerFormValues>({
    resolver: zodResolver(answerFormSchema),
    defaultValues: {
      registrationNumber: sending.registrationNumber ?? '',
      answer: sending.answer ?? '',
      answerNote: sending.answerNote ?? '',
    },
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting: busy } = form.formState;
  useHoldOpen(busy);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await actions.answer(sending.id, {
        registrationNumber: values.registrationNumber.trim() || null,
        answer: values.answer || null,
        answerNote: values.answerNote.trim() || null,
      });
      toast.success('Răspunsul a fost salvat.');
      onClose();
    } catch (cause) {
      form.setError('root.server', {
        message: caseFailure(cause, 'Nu am putut salva răspunsul. Încearcă din nou.'),
      });
    }
  });

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="work-accident-answer"
      className="sm:max-w-lg"
    >
      <form ref={formRef} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>Răspunsul la trimitere</DialogTitle>
          <DialogDescription {...replayMask}>
            {stepTitle(sending, accident.victims)} · {sending.recipient}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5">
          <Field id="answer-number" label="Număr de înregistrare primit" mark="optional">
            <Input
              id="answer-number"
              data-testid="answer-number"
              autoComplete="off"
              disabled={busy}
              {...form.register('registrationNumber')}
            />
          </Field>
          <Field id="answer-answer" label="Răspunsul primit" mark="optional">
            <NativeSelect
              id="answer-answer"
              data-testid="answer-answer"
              disabled={busy}
              {...form.register('answer')}
            >
              <NativeSelectOption value="">Niciun răspuns încă</NativeSelectOption>
              {workAccidentSendingAnswers.map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {answerLabels[value]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field id="answer-note" label="Despre răspuns" mark="optional">
            <Textarea
              id="answer-note"
              data-testid="answer-note"
              rows={3}
              disabled={busy}
              {...replayMask}
              {...form.register('answerNote')}
            />
          </Field>
        </DialogBody>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="answer-error" className="mt-4">
            {errors.root.server.message}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="answer-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
