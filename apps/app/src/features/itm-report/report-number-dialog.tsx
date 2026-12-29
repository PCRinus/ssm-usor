import type { ItmReport } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';
import { type FormEvent, useState } from 'react';

import { DatePicker } from '@/components/date-picker';
import {
  FormDialogCancel,
  FormDialogContent,
  ResponsiveFormDialog,
} from '@/components/form-dialog';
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
    <ResponsiveFormDialog open={open} onClose={onClose}>
      {open && <ReportNumberForm report={report} onClose={onClose} />}
    </ResponsiveFormDialog>
  );
}

function ReportNumberForm({ report, onClose }: { report: ItmReport; onClose: () => void }) {
  const update = useUpdateItmReport(report.semester);
  const [reportNumber, setReportNumber] = useState(report.reportNumber ?? '');
  const [initialDate] = useState(report.reportDate ?? todayIso());
  const [reportDate, setReportDate] = useState(initialDate);
  const [invalidDate, setInvalidDate] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = update.isPending;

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
    <FormDialogContent
      data-testid="itm-report-number-dialog"
      className="sm:max-w-md"
      title="Numărul și data raportului"
      description="Numărul de ieșire din registrul firmei tale."
      form={{ onSubmit: (event) => void submit(event) }}
      dirty={reportNumber !== (report.reportNumber ?? '') || reportDate !== initialDate}
      saving={busy}
      error={
        failure && (
          <Notice variant="destructive" data-testid="itm-report-number-error">
            {failure}
          </Notice>
        )
      }
      footer={
        <>
          <FormDialogCancel disabled={busy} />
          <Button type="submit" data-testid="itm-report-number-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </>
      }
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="itm-report-number" label="Număr" mark="optional">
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
          mark="optional"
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
      </div>
    </FormDialogContent>
  );
}
