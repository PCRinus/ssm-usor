import { zodResolver } from '@hookform/resolvers/zod';
import { printedDate } from '@ssm-usor/contracts';
import type { HelpTopic } from '@ssm-usor/help-topics/topics';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { useHoldOpen } from '@/components/close-guard';
import { DatePicker } from '@/components/date-picker';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { isoToDate, todayIso } from '@/lib/dates';

export type DateDialogRequest = {
  title: string;
  description?: string;
  label: string;
  help?: HelpTopic;
  value: string | null;
  // The event's day: nothing in the case happens before it.
  min: string;
  // Asked for an extension, whose reason the API requires.
  note?: { label: string; value: string | null };
  future?: boolean;
  testId: string;
  save: (date: string, note: string | null) => Promise<void>;
  failure: (cause: unknown) => string;
};

export function DateDialog({
  request,
  onClose,
}: {
  request: DateDialogRequest | null;
  onClose: () => void;
}) {
  return (
    <FormDialog open={request !== null} onClose={onClose}>
      {request && <DateForm request={request} onClose={onClose} />}
    </FormDialog>
  );
}

function DateForm({ request, onClose }: { request: DateDialogRequest; onClose: () => void }) {
  const schema = z.object({
    date: z
      .string()
      .refine((value) => isoToDate(value) !== undefined, 'Alege data.')
      .refine(
        (value) => value >= request.min,
        `Alege o dată din ${printedDate(request.min)} încoace, ziua evenimentului.`
      ),
    note: request.note
      ? z
          .string()
          .trim()
          .min(1, 'Scrie motivul.')
          .max(4000, 'Textul are cel mult 4000 de caractere.')
      : z.string().max(4000, 'Textul are cel mult 4000 de caractere.'),
  });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      date: request.value ?? (request.future ? '' : todayIso()),
      note: request.note?.value ?? '',
    },
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting: busy } = form.formState;
  useHoldOpen(busy);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await request.save(values.date, request.note ? values.note.trim() : null);
      onClose();
    } catch (cause) {
      form.setError('root.server', { message: request.failure(cause) });
    }
  });

  return (
    <DialogContent showCloseButton={!busy} data-testid={request.testId} className="sm:max-w-md">
      <form ref={formRef} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>{request.title}</DialogTitle>
          {request.description && <DialogDescription>{request.description}</DialogDescription>}
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5">
          <Field
            id="date-dialog-date"
            label={request.label}
            help={request.help}
            mark="required"
            error={errors.date}
          >
            <Controller
              control={form.control}
              name="date"
              render={({ field }) => (
                <DatePicker
                  id="date-dialog-date"
                  testId="date-dialog-date"
                  value={field.value}
                  min={request.min}
                  max={request.future ? undefined : todayIso()}
                  disabled={busy}
                  invalid={Boolean(errors.date)}
                  describedBy={errors.date ? 'date-dialog-date-error' : undefined}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  required
                />
              )}
            />
          </Field>
          {request.note && (
            <Field
              id="date-dialog-note"
              label={request.note.label}
              mark="required"
              error={errors.note}
            >
              <Textarea
                id="date-dialog-note"
                data-testid="date-dialog-note"
                rows={3}
                disabled={busy}
                aria-invalid={Boolean(errors.note)}
                aria-describedby={errors.note ? 'date-dialog-note-error' : undefined}
                {...form.register('note')}
              />
            </Field>
          )}
        </DialogBody>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="date-dialog-error" className="mt-4">
            {errors.root.server.message}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="date-dialog-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
