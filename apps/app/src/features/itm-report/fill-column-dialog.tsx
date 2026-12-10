import {
  countOf,
  type ItmReport,
  type ItmReportFillableColumnKey,
  itmReportFillableColumns,
  type ItmReportRow,
} from '@ssm-usor/contracts';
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
import { type FormEvent, useState } from 'react';

import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';

import { useUpdateItmReport } from './api';
import { reportFailure } from './failures';
import { columnTitle, invalidValue, isEmptyValue, parseValue, valueHint } from './labels';

export function FillColumnDialog({
  report,
  rows,
  open,
  onClose,
}: {
  report: ItmReport;
  rows: readonly ItmReportRow[];
  open: boolean;
  onClose: () => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose}>
      {open && <FillColumnForm report={report} rows={rows} onClose={onClose} />}
    </FormDialog>
  );
}

function FillColumnForm({
  report,
  rows,
  onClose,
}: {
  report: ItmReport;
  rows: readonly ItmReportRow[];
  onClose: () => void;
}) {
  const update = useUpdateItmReport(report.semester);
  const [columnKey, setColumnKey] = useState<ItmReportFillableColumnKey>(
    itmReportFillableColumns[0]!.key
  );
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = update.isPending;
  useHoldOpen(busy);

  const column = itmReportFillableColumns.find(({ key }) => key === columnKey)!;
  const empty = rows.filter((row) => isEmptyValue(row.cells[columnKey].value));
  const valueId = 'itm-report-fill-value';

  async function fill(event: FormEvent) {
    event.preventDefault();
    const value = parseValue(column.kind, text);
    if (value === undefined || value === null) {
      setInvalid(value === null ? 'Scrie valoarea.' : invalidValue[column.kind]);
      return;
    }
    setFailure(null);
    try {
      // `fillColumn` would cover the values the app found too; only the empty cells get it.
      await update.mutateAsync({
        cells: empty.map((row) => ({
          action: 'set',
          clientId: row.clientId,
          column: columnKey,
          value,
        })),
      });
      onClose();
    } catch (cause) {
      setFailure(reportFailure(cause, 'Nu am putut completa coloana. Încearcă din nou.'));
    }
  }

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="itm-report-fill-dialog"
      className="sm:max-w-lg"
    >
      <form onSubmit={(event) => void fill(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>Completează o coloană</DialogTitle>
          <DialogDescription>
            Aceeași valoare pe rândurile unde coloana e goală. Fiecare celulă rămâne marcată
            „Modificat de tine” și o poți readuce la valoarea calculată.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5">
          <Field id="itm-report-fill-column" label="Coloana">
            <NativeSelect
              id="itm-report-fill-column"
              data-testid="itm-report-fill-column"
              value={columnKey}
              disabled={busy}
              onChange={(event) => {
                setColumnKey(event.target.value as ItmReportFillableColumnKey);
                setText('');
                setInvalid(null);
              }}
            >
              {itmReportFillableColumns.map(({ key, number }) => (
                <NativeSelectOption key={key} value={key}>
                  {number} · {columnTitle(key)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field
            id={valueId}
            label="Valoarea"
            hint={valueHint[column.kind]}
            error={invalid ? { type: 'value', message: invalid } : undefined}
          >
            {column.kind === 'text' ? (
              <Textarea
                id={valueId}
                data-testid={valueId}
                rows={3}
                value={text}
                disabled={busy}
                aria-invalid={invalid !== null}
                aria-describedby={invalid ? `${valueId}-error` : undefined}
                onChange={(event) => {
                  setText(event.target.value);
                  setInvalid(null);
                }}
              />
            ) : (
              <Input
                id={valueId}
                data-testid={valueId}
                className="w-40"
                inputMode={column.kind === 'hours' ? 'decimal' : 'numeric'}
                value={text}
                disabled={busy}
                aria-invalid={invalid !== null}
                aria-describedby={invalid ? `${valueId}-error` : `${valueId}-hint`}
                onChange={(event) => {
                  setText(event.target.value);
                  setInvalid(null);
                }}
              />
            )}
          </Field>
          <p className="text-sm text-muted-foreground" data-testid="itm-report-fill-count">
            {empty.length === 0
              ? 'Coloana e completată pe toate rândurile.'
              : `Goală pe ${empty.length} din ${countOf(rows.length, 'rând', 'rânduri')}.`}
          </p>
        </DialogBody>
        {failure && (
          <Notice variant="destructive" data-testid="itm-report-fill-error" className="mt-4">
            {failure}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button
            type="submit"
            data-testid="itm-report-fill-save"
            disabled={busy || empty.length === 0}
          >
            {busy ? 'Se completează…' : `Completează ${countOf(empty.length, 'rând', 'rânduri')}`}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
