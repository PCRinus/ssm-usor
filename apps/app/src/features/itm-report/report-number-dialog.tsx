import type { ItmReport } from '@ssm-usor/contracts';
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
import { isOptionalIsoDate, todayIso } from '@/lib/dates';

import { useUpdateItmReport } from './api';
import { reportFailure } from './failures';

export function ReportNumberDialog({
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
      {open && <ReportNumberForm report={report} onClose={onClose} />}
    </FormDialog>
  );
}

function ReportNumberForm({ report, onClose }: { report: ItmReport; onClose: () => void }) {
  const update = useUpdateItmReport(report.semester);
  const [reportNumber, setReportNumber] = useState(report.reportNumber ?? '');
  const [reportDate, setReportDate] = useState(report.reportDate ?? todayIso());
  const [invalidDate, setInvalidDate] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = update.isPending;
  useHoldOpen(busy);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!isOptionalIsoDate(reportDate)) {
      setInvalidDate(true);
      return;
    }
    setFailure(null);
    try {
      await update.mutateAsync({
        reportNumber: reportNumber.trim() || null,
        reportDate: reportDate || null,
      });
      onClose();
    } catch (cause) {
      setFailure(reportFailure(cause, 'Nu am putut salva numărul raportului. Încearcă din nou.'));
    }
  }

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="itm-report-number-dialog"
      className="sm:max-w-md"
    >
      <form onSubmit={(event) => void submit(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>Numărul și data raportului</DialogTitle>
          <DialogDescription>Numărul de ieșire din registrul firmei tale.</DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5 sm:grid-cols-2">
          <Field id="itm-report-number" label="Număr">
            <Input
              id="itm-report-number"
              data-testid="itm-report-number"
              maxLength={40}
              value={reportNumber}
              disabled={busy}
              onChange={(event) => setReportNumber(event.target.value)}
            />
          </Field>
          <Field
            id="itm-report-date"
            label="Data"
            error={invalidDate ? { type: 'value', message: 'Alege data.' } : undefined}
          >
            <DatePicker
              id="itm-report-date"
              testId="itm-report-date"
              value={reportDate}
              disabled={busy}
              invalid={invalidDate}
              describedBy={invalidDate ? 'itm-report-date-error' : undefined}
              onChange={(value) => {
                setReportDate(value);
                setInvalidDate(false);
              }}
            />
          </Field>
        </DialogBody>
        {failure && (
          <Notice variant="destructive" data-testid="itm-report-number-error" className="mt-4">
            {failure}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="itm-report-number-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
