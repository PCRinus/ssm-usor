import { zodResolver } from '@hookform/resolvers/zod';
import {
  printedDate,
  type WorkAccidentDocumentTypeKey,
  workAccidentSendingAnswers,
  workAccidentSendingChannels,
  type WorkAccidentStepKey,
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
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { replayMask } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { DatePicker } from '@/components/date-picker';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { formatRoDateOf, isoToDate, todayIso } from '@/lib/dates';

import { findCaseDocument, revisionsOf, useCaseDocuments } from './case-documents';
import { CoverLetter } from './cover-letter';
import { currentEvidence } from './evidence-files';
import type { AccidentCase, AccidentStep } from './steps/step-parts';
import { caseFailure, useCaseActions } from './use-case-actions';
import { eventDay, stepTitle } from './work-accident-format';
import { answerLabels, channelLabels } from './work-accident-labels';

const sendingFormSchema = (min: string) =>
  z.object({
    sentOn: z
      .string()
      .refine((value) => isoToDate(value) !== undefined, 'Alege data trimiterii.')
      .refine(
        (value) => value >= min,
        `Alege o dată din ${printedDate(min)} încoace, ziua evenimentului.`
      ),
    recipient: z.string().trim().min(1, 'Scrie cui ai trimis.').max(300),
    channel: z.enum(workAccidentSendingChannels),
    registrationNumber: z.string().max(150),
    answer: z.union([z.enum(workAccidentSendingAnswers), z.literal('')]),
    answerNote: z.string().max(4000),
    evidenceFileIds: z.array(z.string()),
    documentRevisionIds: z.array(z.string()),
    complete: z.boolean(),
  });

type SendingFormValues = z.infer<ReturnType<typeof sendingFormSchema>>;

const stepDocumentTypes: Partial<Record<WorkAccidentStepKey, WorkAccidentDocumentTypeKey>> = {
  communication: 'accident_communication',
  dossier_to_itm: 'accident_dossier',
  dossier_rework: 'accident_dossier',
};

export function SendingDialog({
  open,
  accident,
  step,
  recipient,
  onClose,
}: {
  open: boolean;
  accident: AccidentCase;
  step: AccidentStep;
  recipient: string;
  onClose: () => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose}>
      {open && (
        <SendingForm accident={accident} step={step} recipient={recipient} onClose={onClose} />
      )}
    </FormDialog>
  );
}

function SendingForm({
  accident,
  step,
  recipient,
  onClose,
}: {
  accident: AccidentCase;
  step: AccidentStep;
  recipient: string;
  onClose: () => void;
}) {
  const actions = useCaseActions(accident);
  const min = eventDay(accident);
  const files = currentEvidence(accident.files);
  const caseDocuments = useCaseDocuments(accident);
  const issuedDocuments = (caseDocuments.data?.documents ?? []).flatMap((document) => {
    const { issued } = revisionsOf(document);
    return issued ? [{ document, revision: issued }] : [];
  });
  const stepDocument = stepDocumentTypes[step.step];
  const letterRevisionIds = new Set(
    findCaseDocument(caseDocuments.data, 'accident_cover_letter')?.revisions.map(({ id }) => id)
  );
  const form = useForm<SendingFormValues>({
    resolver: zodResolver(sendingFormSchema(min)),
    defaultValues: {
      sentOn: todayIso(),
      recipient,
      channel: step.step === 'communication' ? 'online_form' : 'post',
      registrationNumber: '',
      answer: '',
      answerNote: '',
      evidenceFileIds: [],
      documentRevisionIds: issuedDocuments
        .filter(({ document }) => document.typeKey === stepDocument)
        .map(({ revision }) => revision.id),
      complete: step.state !== 'done',
    },
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting: busy } = form.formState;
  useHoldOpen(busy);
  const chosen = useWatch({ control: form.control, name: 'evidenceFileIds' });
  const chosenDocuments = useWatch({ control: form.control, name: 'documentRevisionIds' });
  const recipientValue = useWatch({ control: form.control, name: 'recipient' });

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await actions.send({
        step: step.step,
        ...(step.victimId ? { victimId: step.victimId } : {}),
        sentOn: values.sentOn,
        recipient: values.recipient.trim(),
        channel: values.channel,
        registrationNumber: values.registrationNumber.trim() || null,
        answer: values.answer || null,
        answerNote: values.answerNote.trim() || null,
        evidenceFileIds: values.evidenceFileIds,
        documentRevisionIds: values.documentRevisionIds,
      });
    } catch (cause) {
      form.setError('root.server', {
        message: caseFailure(cause, 'Nu am putut salva trimiterea. Încearcă din nou.'),
      });
      return;
    }
    if (values.complete && step.state !== 'done') {
      try {
        await actions.step(step.step, {
          completed: true,
          ...(step.victimId ? { victimId: step.victimId } : {}),
        });
      } catch {
        toast.error(
          'Trimiterea a fost salvată, dar pasul nu s-a putut marca ca făcut. Marchează-l din pagină.'
        );
        onClose();
        return;
      }
    }
    toast.success('Trimiterea a fost salvată.');
    onClose();
  });

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="work-accident-sending"
      className="sm:max-w-xl"
    >
      <form ref={formRef} onSubmit={(event) => void onSubmit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>Înregistrează trimiterea</DialogTitle>
          <DialogDescription {...replayMask}>{stepTitle(step, accident.victims)}</DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5 sm:grid-cols-2">
          <Field id="sending-sent-on" label="Data trimiterii" mark="required" error={errors.sentOn}>
            <Controller
              control={form.control}
              name="sentOn"
              render={({ field }) => (
                <DatePicker
                  id="sending-sent-on"
                  testId="sending-sent-on"
                  value={field.value}
                  min={min}
                  max={todayIso()}
                  disabled={busy}
                  invalid={Boolean(errors.sentOn)}
                  describedBy={errors.sentOn ? 'sending-sent-on-error' : undefined}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  required
                />
              )}
            />
          </Field>
          <Field id="sending-channel" label="Cum ai trimis" mark="required">
            <NativeSelect
              id="sending-channel"
              data-testid="sending-channel"
              disabled={busy}
              {...form.register('channel')}
            >
              {workAccidentSendingChannels.map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {channelLabels[value]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field
            id="sending-recipient"
            label="Cui"
            mark="required"
            error={errors.recipient}
            className="sm:col-span-2"
          >
            <Input
              id="sending-recipient"
              data-testid="sending-recipient"
              autoComplete="off"
              disabled={busy}
              aria-invalid={Boolean(errors.recipient)}
              aria-describedby={errors.recipient ? 'sending-recipient-error' : undefined}
              {...form.register('recipient')}
            />
          </Field>
          <Field
            id="sending-number"
            label="Număr de înregistrare primit"
            mark="optional"
            className="sm:col-span-2"
          >
            <Input
              id="sending-number"
              data-testid="sending-number"
              autoComplete="off"
              disabled={busy}
              {...form.register('registrationNumber')}
            />
          </Field>
          <Field id="sending-answer" label="Răspunsul primit" mark="optional">
            <NativeSelect
              id="sending-answer"
              data-testid="sending-answer"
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
          <Field id="sending-answer-note" label="Despre răspuns" mark="optional">
            <Textarea
              id="sending-answer-note"
              rows={1}
              disabled={busy}
              {...form.register('answerNote')}
            />
          </Field>
          {issuedDocuments.length > 0 && (
            <fieldset className="grid gap-2 sm:col-span-2" data-testid="sending-documents">
              <legend className="mb-1 text-sm font-medium">Documente trimise</legend>
              {issuedDocuments.map(({ document, revision }) => (
                <div key={revision.id} className="flex items-start gap-2 text-sm">
                  <Checkbox
                    id={`sending-document-${revision.id}`}
                    data-testid="sending-document"
                    checked={chosenDocuments.includes(revision.id)}
                    disabled={busy}
                    onCheckedChange={(checked) =>
                      form.setValue(
                        'documentRevisionIds',
                        checked === true
                          ? [...chosenDocuments, revision.id]
                          : chosenDocuments.filter((id) => id !== revision.id)
                      )
                    }
                  />
                  <Label
                    htmlFor={`sending-document-${revision.id}`}
                    className="font-normal"
                    {...replayMask}
                  >
                    <span>
                      {document.title}
                      <span className="text-muted-foreground">
                        , emis pe {formatRoDateOf(revision.issuedAt ?? revision.createdAt)}
                      </span>
                    </span>
                  </Label>
                </div>
              ))}
            </fieldset>
          )}
          <CoverLetter
            accident={accident}
            step={step}
            busy={busy}
            planned={{
              recipient: recipientValue.trim() || recipient,
              documentRevisionIds: chosenDocuments,
              evidenceFileIds: chosen,
            }}
            onIssued={(revisionId) =>
              form.setValue('documentRevisionIds', [
                ...chosenDocuments.filter((id) => !letterRevisionIds.has(id)),
                revisionId,
              ])
            }
          />
          {files.length > 0 && (
            <fieldset className="grid gap-2 sm:col-span-2">
              <legend className="mb-1 text-sm font-medium">Probe trimise</legend>
              {files.map((file) => (
                <div key={file.id} className="flex items-start gap-2 text-sm">
                  <Checkbox
                    id={`sending-file-${file.id}`}
                    data-testid="sending-file"
                    checked={chosen.includes(file.id)}
                    disabled={busy}
                    onCheckedChange={(checked) =>
                      form.setValue(
                        'evidenceFileIds',
                        checked === true
                          ? [...chosen, file.id]
                          : chosen.filter((id) => id !== file.id)
                      )
                    }
                  />
                  <Label
                    htmlFor={`sending-file-${file.id}`}
                    className="font-normal"
                    {...replayMask}
                  >
                    {file.fileName}
                  </Label>
                </div>
              ))}
              {chosen.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  Fișierele bifate nu se mai pot șterge după ce salvezi trimiterea.
                </p>
              )}
            </fieldset>
          )}
          {step.state !== 'done' && (
            <div className="flex items-center gap-2 sm:col-span-2">
              <Controller
                control={form.control}
                name="complete"
                render={({ field }) => (
                  <Checkbox
                    id="sending-complete"
                    data-testid="sending-complete"
                    checked={field.value}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                    disabled={busy}
                  />
                )}
              />
              <Label htmlFor="sending-complete">Marchează pasul ca făcut</Label>
            </div>
          )}
        </DialogBody>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="sending-error" className="mt-4">
            {errors.root.server.message}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="sending-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Salvează trimiterea'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
