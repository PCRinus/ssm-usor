import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { toast } from '@ssm-usor/ui/lib/toast';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { type ServiceContractResponse, useSendServiceContract } from '@/api/generated/api';
import { apiErrorReason, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import {
  FormDialogCancel,
  FormDialogContent,
  ResponsiveFormDialog,
} from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { wordingRefusalHere } from '@/features/impersonation/refusal';
import { commonFailure } from '@/lib/api-errors';

const schema = z.object({
  to: z
    .string()
    .trim()
    .min(1, 'Introdu adresa la care trimiți contractul.')
    .refine((value) => z.email().safeParse(value).success, 'Introdu o adresă de email validă.'),
  note: z.string().trim().max(1000, 'Mesajul are cel mult 1000 de caractere.'),
});
type Values = z.infer<typeof schema>;

interface SendContractProps {
  clientId: string;
  clientName: string;
  contactEmail: string | null;
  revision: number;
  onClose: () => void;
  onSent: (response: ServiceContractResponse) => Promise<void>;
}

export function SendContractDialog({ open, ...props }: SendContractProps & { open: boolean }) {
  return (
    <ResponsiveFormDialog open={open} onClose={props.onClose}>
      {open && <SendContractForm {...props} />}
    </ResponsiveFormDialog>
  );
}

function SendContractForm({
  clientId,
  clientName,
  contactEmail,
  revision,
  onClose,
  onSent,
}: SendContractProps) {
  const { request } = useApi();
  const send = useSendServiceContract({ request: wordingRefusalHere(request) });
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { to: contactEmail ?? '', note: '' },
  });
  const formRef = useRevealErrors(form);
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async ({ to, note }) => {
    try {
      const response = await send.mutateAsync({ clientId, data: { to, note: note || null } });
      await onSent(response);
      toast.success(`Contractul a fost trimis la ${to}.`);
      onClose();
    } catch (cause) {
      const reason = apiErrorReason(cause);
      form.setError('root.server', {
        message:
          commonFailure(cause) ??
          (reason === 'contract_pdf_missing'
            ? 'Contractul emis nu are PDF, așa că nu poate fi trimis de aici. Descarcă-l și trimite-l din emailul tău.'
            : reason === 'contract_not_issued'
              ? 'Contractul nu mai este emis. Reîncarcă pagina.'
              : cause instanceof ApiHttpError && cause.status === 503
                ? 'Emailul nu a putut fi trimis acum. Încearcă din nou peste câteva momente.'
                : 'Nu am putut trimite contractul. Verifică conexiunea și încearcă din nou.'),
      });
    }
  });

  return (
    <FormDialogContent
      data-testid="send-contract-dialog"
      className="sm:max-w-lg"
      title="Trimiți contractul prin email?"
      description={
        <>
          PDF-ul reviziei {revision} pleacă atașat către {clientName}, în numele tău. Răspunsul vine
          la adresa ta de email, unde primești și o copie a mesajului.
        </>
      }
      dirty={form.formState.isDirty}
      saving={send.isPending}
      form={{ ref: formRef, onSubmit: (event) => void onSubmit(event) }}
      error={
        errors.root?.server && (
          <Notice variant="destructive" data-testid="send-contract-error">
            {errors.root.server.message}
          </Notice>
        )
      }
      footer={
        <>
          <FormDialogCancel disabled={send.isPending} />
          <Button type="submit" data-testid="send-contract-confirm" disabled={send.isPending}>
            {send.isPending ? 'Se trimite…' : 'Trimite'}
          </Button>
        </>
      }
    >
      <div className="grid gap-5">
        <Field id="send-to" label="Către" mark="required" error={errors.to}>
          <Input
            id="send-to"
            type="email"
            data-testid="send-contract-to"
            autoComplete="off"
            disabled={send.isPending}
            aria-invalid={Boolean(errors.to)}
            aria-describedby={errors.to ? 'send-to-error' : undefined}
            {...form.register('to')}
          />
        </Field>
        <Field
          id="send-note"
          label="Mesajul tău"
          mark="optional"
          hint="Apare deasupra textului standard: „Vă transmitem atașat contractul… Vă rugăm să ni-l returnați semnat.”"
          error={errors.note}
        >
          <Textarea
            id="send-note"
            data-testid="send-contract-note"
            className="min-h-24"
            maxLength={1000}
            disabled={send.isPending}
            aria-describedby={errors.note ? 'send-note-error' : 'send-note-hint'}
            {...form.register('note')}
          />
        </Field>
      </div>
    </FormDialogContent>
  );
}
