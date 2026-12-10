import { addCalendarDays, type ItmReport, printedDate, semesterDays } from '@ssm-usor/contracts';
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
import { type FormEvent, useState } from 'react';

import { useHoldOpen } from '@/components/close-guard';
import { DatePicker } from '@/components/date-picker';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { HelpLink } from '@/components/help-link';
import { isoToDate, romanianTodayIso } from '@/lib/dates';

import { useMarkItmReportSent } from './api';
import { reportFailure } from './failures';

export function MarkSentDialog({
  report,
  open,
  onClose,
}: {
  report: ItmReport;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose}>
      {open && <MarkSentForm report={report} onClose={onClose} />}
    </FormDialog>
  );
}

function MarkSentForm({ report, onClose }: { report: ItmReport; onClose: () => void }) {
  const mark = useMarkItmReportSent(report.semester);
  const [sentOn, setSentOn] = useState(romanianTodayIso());
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [invalidDate, setInvalidDate] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = mark.isPending;
  useHoldOpen(busy);
  const firstDay = addCalendarDays(semesterDays(report.semester).lastDay, 1);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isoToDate(sentOn) === undefined || sentOn < firstDay || sentOn > romanianTodayIso()) {
      setInvalidDate(true);
      return;
    }
    setFailure(null);
    try {
      await mark.mutateAsync({
        sentOn,
        registrationNumber: registrationNumber.trim() || null,
      });
      onClose();
    } catch (cause) {
      setFailure(reportFailure(cause, 'Nu am putut marca raportul ca trimis. Încearcă din nou.'));
    }
  }

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="itm-report-sent-dialog"
      className="sm:max-w-md"
    >
      <form onSubmit={(event) => void submit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <div className="flex items-center justify-center gap-1 sm:justify-start">
            <DialogTitle>Marchează ca trimis</DialogTitle>
            <HelpLink topic="organizatie.raport-itm-trimis" label="Ajutor: Marcat ca trimis" />
          </div>
          <DialogDescription>
            De acum valorile raportului nu se mai schimbă singure. Poți anula oricând.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5">
          <Field
            id="itm-report-sent-on"
            label="Ziua trimiterii"
            mark="required"
            error={
              invalidDate
                ? { type: 'value', message: `Alege o zi între ${printedDate(firstDay)} și azi.` }
                : undefined
            }
          >
            <DatePicker
              id="itm-report-sent-on"
              testId="itm-report-sent-on"
              value={sentOn}
              min={firstDay}
              max={romanianTodayIso()}
              disabled={busy}
              invalid={invalidDate}
              describedBy={invalidDate ? 'itm-report-sent-on-error' : undefined}
              onChange={(value) => {
                setSentOn(value);
                setInvalidDate(false);
              }}
              required
            />
          </Field>
          <Field
            id="itm-report-registration-number"
            label="Numărul de înregistrare de la ITM"
            mark="optional"
          >
            <Input
              id="itm-report-registration-number"
              data-testid="itm-report-registration-number"
              maxLength={60}
              value={registrationNumber}
              disabled={busy}
              onChange={(event) => setRegistrationNumber(event.target.value)}
            />
          </Field>
        </DialogBody>
        {failure && (
          <Notice variant="destructive" data-testid="itm-report-sent-error" className="mt-4">
            {failure}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="itm-report-sent-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Marchează ca trimis'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
