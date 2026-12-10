import {
  countOf,
  type ItmReport,
  itmReportColumnByKey,
  type ItmReportColumnKey,
  type ItmReportRow,
} from '@ssm-usor/contracts';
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
import { Notice } from '@ssm-usor/ui/components/notice';
import { Link } from '@tanstack/react-router';
import { Minus, RotateCcw } from 'lucide-react';
import { useState } from 'react';

import type { UpdateItmReportRequest } from '@/api/generated/api';

import { useUpdateItmReport } from './api';
import { reportFailure } from './failures';
import { columnTitle, formatValue } from './labels';

const overriddenColumns = (row: ItmReportRow) =>
  (Object.keys(row.cells) as ItmReportColumnKey[]).filter((column) => row.cells[column].overridden);

export function RowDialog({
  report,
  row,
  onClose,
}: {
  report: ItmReport;
  row: ItmReportRow | null;
  onClose: () => void;
}) {
  const update = useUpdateItmReport(report.semester);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = update.isPending;

  function close() {
    if (busy) return;
    setFailure(null);
    onClose();
  }

  async function send(body: UpdateItmReportRequest) {
    setFailure(null);
    try {
      await update.mutateAsync(body);
      onClose();
    } catch (cause) {
      setFailure(reportFailure(cause, 'Nu am putut schimba rândul. Încearcă din nou.'));
    }
  }

  const overridden = row ? overriddenColumns(row) : [];

  return (
    <Dialog open={row !== null} onOpenChange={(next) => !next && close()}>
      {row && (
        <DialogContent
          showCloseButton={!busy}
          data-testid="itm-report-row-dialog"
          className="sm:max-w-lg"
        >
          <DialogHeader>
            <DialogTitle>{row.cells.beneficiary.value}</DialogTitle>
            <DialogDescription>
              {row.includedComputed
                ? `În raport: ${row.inclusionSource}.`
                : `Pus în raport de tine. Aplicația nu l-ar fi pus: ${row.inclusionSource}.`}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="mt-2 grid gap-0 text-sm">
            {overridden.length > 0 && (
              <div className="grid gap-3 border-t py-4" data-testid="itm-report-row-overrides">
                <div>
                  <p className="font-medium">
                    {overridden.length === 1
                      ? 'O valoare modificată de tine'
                      : `${countOf(overridden.length, 'valoare modificată', 'valori modificate')} de tine`}
                  </p>
                  <ul className="mt-1 grid gap-0.5 text-muted-foreground">
                    {overridden.map((column) => {
                      const { kind } = itmReportColumnByKey[column];
                      const cell = row.cells[column];
                      return (
                        <li key={column}>
                          {columnTitle(column)}: {formatValue(kind, cell.value) ?? 'gol'} în loc de{' '}
                          {formatValue(kind, cell.computed) ?? 'gol'}, calculat
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <Button
                  type="button"
                  variant="bordered"
                  className="justify-self-start max-sm:w-full"
                  data-testid="itm-report-row-reset"
                  disabled={busy}
                  onClick={() =>
                    void send({
                      cells: overridden.map((column) => ({
                        action: 'reset',
                        clientId: row.clientId,
                        column,
                      })),
                    })
                  }
                >
                  <RotateCcw aria-hidden="true" />
                  Revino la valorile calculate
                </Button>
              </div>
            )}
            <div className="grid gap-3 border-t py-4">
              <div>
                <p className="font-medium">Nu l-ai servit în semestru?</p>
                <p className="text-muted-foreground">
                  Îl scoți din raport. Rămâne sub tabel, de unde îl pui înapoi oricând.
                </p>
              </div>
              <Button
                type="button"
                variant="destructive-soft"
                className="justify-self-start max-sm:w-full"
                data-testid="itm-report-row-exclude"
                disabled={busy}
                onClick={() =>
                  void send({
                    rows: [
                      {
                        clientId: row.clientId,
                        inclusion: row.includedComputed ? 'exclude' : 'computed',
                      },
                    ],
                  })
                }
              >
                <Minus aria-hidden="true" />
                Scoate din raport
              </Button>
            </div>
          </DialogBody>
          {failure && (
            <Notice variant="destructive" data-testid="itm-report-row-error">
              {failure}
            </Notice>
          )}
          <DialogFooter className="mt-2 items-center sm:justify-between">
            <Button asChild variant="link" className="px-0">
              <Link to="/clienti/$clientId" params={{ clientId: row.clientId }}>
                Deschide clientul
              </Link>
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={close}>
              Închide
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
