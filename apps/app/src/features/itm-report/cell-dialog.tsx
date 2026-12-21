import {
  type ItmReport,
  type ItmReportCellChange,
  itmReportColumnByKey,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTitleRow,
} from '@ssm-usor/ui/components/dialog';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { RotateCcw } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { HelpLink } from '@/components/help-link';
import { maskPeople } from '@/components/mask-people';
import { Masked } from '@/components/replay';

import { useUpdateItmReport } from './api';
import { reportFailure } from './failures';
import {
  columnRule,
  columnTitle,
  controlTypesTimis,
  editableValue,
  formatValue,
  hoursUnit,
  invalidValue,
  parseValue,
  valueHint,
} from './labels';
import type { CellTarget } from './report-table';

export function CellDialog({
  report,
  target,
  onClose,
}: {
  report: ItmReport;
  target: CellTarget | null;
  onClose: () => void;
}) {
  return (
    <FormDialog open={target !== null} onClose={onClose}>
      {target && (
        <CellForm
          key={`${target.row.clientId}-${target.column}`}
          report={report}
          target={target}
          onClose={onClose}
        />
      )}
    </FormDialog>
  );
}

function CellForm({
  report,
  target: { row, column },
  onClose,
}: {
  report: ItmReport;
  target: CellTarget;
  onClose: () => void;
}) {
  const update = useUpdateItmReport(report.semester);
  const cell = row.cells[column];
  const { kind, number } = itmReportColumnByKey[column];
  const [text, setText] = useState(editableValue(cell.value));
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = update.isPending;
  useHoldOpen(busy);

  const computed =
    kind === 'hours' && typeof cell.computed === 'number'
      ? hoursUnit(cell.computed)
      : formatValue(kind, cell.computed);
  const hasComputed = cell.computed !== null || cell.source !== null;
  const rule = columnRule(report.format, column);
  const suggestions = column === 'controls' && report.format === 'timis' ? controlTypesTimis : [];
  const id = 'itm-report-cell-value';

  async function send(change: ItmReportCellChange) {
    setFailure(null);
    try {
      await update.mutateAsync({ cells: [change] });
      onClose();
    } catch (cause) {
      setFailure(reportFailure(cause, 'Nu am putut salva valoarea. Încearcă din nou.'));
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const value = parseValue(kind, text);
    if (value === undefined) {
      setInvalid(true);
      return;
    }
    if (value === cell.value) {
      onClose();
      return;
    }
    void send({ action: 'set', clientId: row.clientId, column, value });
  }

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="itm-report-cell-dialog"
      className="sm:max-w-lg"
    >
      <form onSubmit={save} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitleRow>
            <DialogTitle>{columnTitle(column)}</DialogTitle>
            <HelpLink
              topic="organizatie.raport-itm-coloane"
              label="Ajutor: De unde vine fiecare coloană"
            />
          </DialogTitleRow>
          <DialogDescription>
            {row.cells.beneficiary.value} · coloana {number}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5">
          {hasComputed && (
            <div className="grid gap-1 text-sm" data-testid="itm-report-cell-computed">
              <p className="font-medium">
                Calculat de aplicație:{' '}
                {computed === null ? (
                  <span className="font-normal">gol</span>
                ) : column === 'people' ? (
                  <Masked>{computed}</Masked>
                ) : (
                  computed
                )}
              </p>
              {cell.source && <p className="text-muted-foreground">{cell.source}</p>}
            </div>
          )}
          {rule && (
            <div className="grid gap-2 text-sm">
              <p data-testid="itm-report-cell-rule">{rule}</p>
              {suggestions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {suggestions.map((suggestion) => (
                    <Button
                      key={suggestion}
                      type="button"
                      size="sm"
                      variant={text === suggestion ? 'default' : 'secondary'}
                      aria-pressed={text === suggestion}
                      disabled={busy}
                      onClick={() => {
                        setText(suggestion);
                        setInvalid(false);
                      }}
                    >
                      {suggestion}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}
          <Field
            id={id}
            label="Ce scrie în raport"
            hint={valueHint[kind]}
            error={invalid ? { type: 'value', message: invalidValue[kind] } : undefined}
          >
            {kind === 'text' ? (
              <Textarea
                id={id}
                data-testid={id}
                rows={3}
                value={text}
                disabled={busy}
                aria-invalid={invalid}
                aria-describedby={invalid ? `${id}-error` : undefined}
                onChange={(event) => {
                  setText(event.target.value);
                  setInvalid(false);
                }}
              />
            ) : (
              <Input
                id={id}
                data-testid={id}
                className="w-40"
                inputMode={kind === 'hours' ? 'decimal' : 'numeric'}
                value={text}
                disabled={busy}
                aria-invalid={invalid}
                aria-describedby={invalid ? `${id}-error` : `${id}-hint`}
                onChange={(event) => {
                  setText(event.target.value);
                  setInvalid(false);
                }}
              />
            )}
          </Field>
        </DialogBody>
        {failure && (
          <Notice variant="destructive" data-testid="itm-report-cell-error" className="mt-4">
            {failure}
          </Notice>
        )}
        <DialogFooter className="mt-6 sm:justify-between">
          {cell.overridden ? (
            <Button
              type="button"
              variant="bordered"
              data-testid="itm-report-cell-reset"
              disabled={busy}
              onClick={() => void send({ action: 'reset', clientId: row.clientId, column })}
            >
              <RotateCcw aria-hidden="true" />
              {computed !== null && column === 'people' ? (
                <span>{maskPeople`Revino la ${computed}`}</span>
              ) : hasComputed ? (
                `Revino la ${computed ?? 'gol'}`
              ) : (
                'Revino la gol'
              )}
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
              Renunță
            </Button>
            <Button type="submit" data-testid="itm-report-cell-save" disabled={busy}>
              {busy ? 'Se salvează…' : 'Salvează'}
            </Button>
          </div>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
