import { Trans, useLingui } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Label } from '@ssm-usor/ui/components/label';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { LoaderCircle } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { reportPortalStatementCorrection } from '@/api/generated/api';
import { isClientOutdatedError } from '@/api/http';
import { useApiRequest } from '@/lib/request';

import type { PortalStatement } from './statement-values';

export function StatementCorrectionDialog({
  participantId,
  statementId,
  organizationName,
  open,
  onOpenChange,
  onReported,
}: {
  participantId: string;
  statementId: string;
  organizationName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReported: (statement: PortalStatement) => void;
}) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || note.trim() === '') return;
    setBusy(true);
    setFailed(false);
    try {
      const { statement } = await reportPortalStatementCorrection(
        participantId,
        statementId,
        { note: note.trim() },
        apiRequest
      );
      onReported(statement);
      setNote('');
      onOpenChange(false);
    } catch (cause) {
      if (!isClientOutdatedError(cause)) setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="statement-correction-dialog"
        className="bg-card [&_[data-slot=dialog-header]>[data-slot=dialog-title]]:pl-0"
      >
        <form onSubmit={(event) => void send(event)} className="gap-4">
          <DialogHeader className="text-left">
            <DialogTitle>
              <Trans>Ce nu e corect?</Trans>
            </DialogTitle>
            <DialogDescription className="text-[0.9375rem] leading-relaxed">
              <Trans>
                Îi spunem specialistului {organizationName}, care corectează datele. Până atunci
                poți scrie declarația; o semnezi după ce datele sunt corecte.
              </Trans>
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="grid gap-2">
            <Label htmlFor="statement-correction-note">
              <Trans>Ce trebuie corectat</Trans>
            </Label>
            <Textarea
              id="statement-correction-note"
              data-testid="statement-correction-note"
              rows={4}
              maxLength={2000}
              value={note}
              placeholder={t`De exemplu: domiciliul s-a schimbat, acum stau în…`}
              onChange={(event) => setNote(event.target.value)}
            />
            {failed && (
              <p role="alert" className="text-sm text-destructive">
                <Trans>Nu am putut trimite. Verifică conexiunea și încearcă din nou.</Trans>
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button
              type="submit"
              data-testid="statement-correction-send"
              className="min-h-12"
              disabled={busy || note.trim() === ''}
            >
              {busy && <LoaderCircle aria-hidden="true" className="animate-spin" />}
              <Trans>Trimite specialistului</Trans>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
