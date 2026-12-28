import {
  countOf,
  type ItmReport,
  itmReportColumnByKey,
  type ItmReportColumnKey,
  type ItmReportRow,
  type UpdateItmReportRequest,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Link } from '@tanstack/react-router';
import { Minus, RotateCcw } from 'lucide-react';
import { useState } from 'react';

import { FormDialogContent, ResponsiveFormDialog } from '@/components/form-dialog';

import { useUpdateItmReport } from './api';
import { reportFailure } from './failures';
import { columnTitle, formatValue } from './labels';

const overriddenColumns = (row: ItmReportRow) =>
  (Object.keys(row.cells) as ItmReportColumnKey[]).filter((column) => row.cells[column].overridden);

type Props = {
  report: ItmReport;
  row: ItmReportRow | null;
  onClose: () => void;
};

export function RowDialog(props: Props) {
  return (
    <ResponsiveFormDialog open={props.row !== null} onClose={props.onClose}>
      {props.row !== null && <Content {...props} row={props.row} />}
    </ResponsiveFormDialog>
  );
}

function Content({ report, row, onClose }: Props & { row: ItmReportRow }) {
  const update = useUpdateItmReport(report.semester);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = update.isPending;

  async function send(body: UpdateItmReportRequest) {
    setFailure(null);
    try {
      await update.mutateAsync(body);
      onClose();
    } catch (cause) {
      setFailure(reportFailure(cause, 'Nu am putut schimba rândul. Încearcă din nou.'));
    }
  }

  const overridden = overriddenColumns(row);

  return (
    <FormDialogContent
      data-testid="itm-report-row-dialog"
      className="sm:max-w-lg"
      title={row.cells.beneficiary.value}
      description={
        row.includedComputed
          ? `În raport: ${row.inclusionSource}.`
          : `Pus în raport de tine. Aplicația nu l-ar fi pus: ${row.inclusionSource}.`
      }
      dirty={false}
      saving={busy}
      error={
        failure && (
          <Notice variant="destructive" data-testid="itm-report-row-error">
            {failure}
          </Notice>
        )
      }
      footer={
        <>
          <Button asChild variant="link" className="px-0 sm:mr-auto">
            <Link to="/clienti/$clientId" params={{ clientId: row.clientId }}>
              Deschide clientul
            </Link>
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Închide
          </Button>
        </>
      }
    >
      <div className="grid gap-0 text-sm">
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
      </div>
    </FormDialogContent>
  );
}
