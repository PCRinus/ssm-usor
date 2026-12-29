import {
  countOf,
  type ItmReport,
  type ItmReportFillableColumnKey,
  itmReportFillableColumns,
  type ItmReportRow,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { type FormEvent, useState } from 'react';

import {
  FormDialogCancel,
  FormDialogContent,
  ResponsiveFormDialog,
} from '@/components/form-dialog';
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
    <ResponsiveFormDialog open={open} onClose={onClose}>
      {open && <FillColumnForm report={report} rows={rows} onClose={onClose} />}
    </ResponsiveFormDialog>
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
    <FormDialogContent
      data-testid="itm-report-fill-dialog"
      className="sm:max-w-lg"
      title="Completează o coloană"
      description={
        <>
          Aceeași valoare pe rândurile unde coloana e goală. Fiecare celulă rămâne marcată
          „Modificat de tine” și o poți readuce la valoarea calculată.
        </>
      }
      form={{ onSubmit: (event) => void fill(event) }}
      dirty={text !== '' || columnKey !== itmReportFillableColumns[0]!.key}
      saving={busy}
      error={
        failure && (
          <Notice variant="destructive" data-testid="itm-report-fill-error">
            {failure}
          </Notice>
        )
      }
      footer={
        <>
          <FormDialogCancel disabled={busy} />
          <Button
            type="submit"
            data-testid="itm-report-fill-save"
            disabled={busy || empty.length === 0}
          >
            {busy ? 'Se completează…' : `Completează ${countOf(empty.length, 'rând', 'rânduri')}`}
          </Button>
        </>
      }
    >
      <div className="grid gap-5">
        <Field id="itm-report-fill-column" label="Coloana" mark="required">
          <NativeSelect
            required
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
          mark="required"
          hint={valueHint[column.kind]}
          error={invalid ? { type: 'value', message: invalid } : undefined}
        >
          {column.kind === 'text' ? (
            <Textarea
              id={valueId}
              data-testid={valueId}
              required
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
              required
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
      </div>
    </FormDialogContent>
  );
}
