import {
  countOf,
  isDerivedItmReportColumn,
  type ItmReport,
  itmReportColumnByKey,
  type ItmReportColumnKey,
  itmReportEventMarks,
  type ItmReportRow,
} from '@ssm-usor/contracts';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@ssm-usor/ui/components/table';
import { cn } from '@ssm-usor/ui/lib/utils';
import type { ReactNode } from 'react';

import { replayMask } from '@/app/observability/replay-masking';
import { EditedTag } from '@/features/imports/review-parts';

import { formatValue, hoursUnit, type ScreenColumn, screenColumns } from './labels';

export type CellTarget = { row: ItmReportRow; column: ItmReportColumnKey };

const cellButton =
  '-mx-1.5 -my-1 block w-[calc(100%+0.75rem)] cursor-pointer rounded-md px-1.5 py-1 text-left outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50';

const nameOf = (row: ItmReportRow) => row.cells.beneficiary.value ?? 'Client fără nume';

function expectedButEmpty(row: ItmReportRow, column: ItmReportColumnKey) {
  const { value } = row.cells[column];
  if (value !== null && value !== '') return false;
  if (column === 'activities') return true;
  return column === 'cause' && (row.cells.eventsYes.value ?? 0) > 0;
}

function shownValue(report: ItmReport, row: ItmReportRow, column: ScreenColumn['key']) {
  const { kind } = itmReportColumnByKey[column];
  const marks = itmReportEventMarks(report.format, row.cells.eventsYes.value);
  if (marks && (column === 'eventsYes' || column === 'eventsNo')) {
    return (column === 'eventsYes' ? marks.yes : marks.no) || null;
  }
  return formatValue(kind, row.cells[column].value);
}

function CellContent({
  report,
  row,
  column,
  frozen,
}: {
  report: ItmReport;
  row: ItmReportRow;
  column: ScreenColumn['key'];
  frozen: boolean;
}) {
  const cell = row.cells[column];
  const { kind } = itmReportColumnByKey[column];
  const value = shownValue(report, row, column);
  const shown =
    value !== null ? (
      <span>{value}</span>
    ) : !frozen && expectedButEmpty(row, column) ? (
      <span className="text-warning-foreground">De completat</span>
    ) : (
      <span className="text-muted-foreground">—</span>
    );
  if (frozen) return shown;
  if (cell.overridden) {
    const computed =
      kind === 'hours' && typeof cell.computed === 'number'
        ? hoursUnit(cell.computed)
        : formatValue(kind, cell.computed);
    return (
      <>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {shown}
          <EditedTag />
        </span>
        {(cell.computed !== null || cell.source !== null) && (
          <SubLine>{computed === null ? 'calculat: gol' : `calculat: ${computed}`}</SubLine>
        )}
      </>
    );
  }
  return (
    <>
      {shown}
      {cell.source && <SubLine>{cell.source}</SubLine>}
    </>
  );
}

function SubLine({ children }: { children: ReactNode }) {
  return (
    <span className="mt-0.5 block text-[0.8125rem] leading-5 text-muted-foreground">
      {children}
    </span>
  );
}

function TotalCell({ report, column }: { report: ItmReport; column: ScreenColumn['key'] }) {
  const { totals } = report;
  let value: string | null = null;
  if (column === 'people') value = countOf(totals.people, 'persoană', 'persoane');
  else if (column === 'hours') value = formatValue('hours', totals.hours);
  else if (column in totals) {
    const total = totals[column as keyof typeof totals];
    value = total === null ? null : String(total);
  }
  return (
    <TableCell data-testid={`itm-report-total-${column}`} className="align-top">
      {value}
    </TableCell>
  );
}

export function ReportTable({
  report,
  rows,
  frozen,
  onCell,
  onRow,
}: {
  report: ItmReport;
  rows: readonly ItmReportRow[];
  frozen: boolean;
  onCell: (target: CellTarget) => void;
  onRow: (row: ItmReportRow) => void;
}) {
  return (
    <Table data-testid="itm-report-table">
      <TableHeader>
        <TableRow>
          <TableHead className="w-12">Nr.</TableHead>
          <TableHead className="min-w-40 sm:min-w-56">
            <ColumnNumber number={2} />
            Beneficiar
          </TableHead>
          {screenColumns.map((column) => (
            <TableHead key={column.key} data-testid={`itm-report-head-${column.key}`}>
              <ColumnNumber number={itmReportColumnByKey[column.key].number} />
              {column.header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => (
          <TableRow
            key={row.clientId}
            data-testid="itm-report-row"
            className="hover:bg-transparent"
          >
            <TableCell className="align-top tabular-nums">{index + 1}</TableCell>
            <TableCell className="align-top font-medium whitespace-normal">
              {frozen ? (
                nameOf(row)
              ) : (
                <button
                  type="button"
                  className={cellButton}
                  data-testid="itm-report-client"
                  onClick={() => onRow(row)}
                >
                  {nameOf(row)}
                  {!row.includedComputed && <SubLine>adăugat de tine</SubLine>}
                </button>
              )}
            </TableCell>
            {screenColumns.map((column) => (
              <TableCell
                key={column.key}
                data-testid={`itm-report-cell-${column.key}`}
                className={cn('align-top', column.wrap && ['whitespace-normal', column.wrap])}
                {...(column.key === 'people' && replayMask)}
              >
                {frozen ? (
                  <CellContent report={report} row={row} column={column.key} frozen />
                ) : isDerivedItmReportColumn(report.format, column.key) ? (
                  <CellContent report={report} row={row} column={column.key} frozen={false} />
                ) : (
                  <button
                    type="button"
                    className={cellButton}
                    aria-label={`${column.title}, ${nameOf(row)}`}
                    onClick={() => onCell({ row, column: column.key })}
                  >
                    <CellContent report={report} row={row} column={column.key} frozen={false} />
                  </button>
                )}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
      <TableFooter className="bg-muted/60 font-semibold">
        <TableRow className="hover:bg-transparent">
          <TableCell />
          <TableCell>TOTAL</TableCell>
          {screenColumns.map((column) => (
            <TotalCell key={column.key} report={report} column={column.key} />
          ))}
        </TableRow>
      </TableFooter>
    </Table>
  );
}

function ColumnNumber({ number }: { number: number }) {
  return <span className="mr-1.5">{number}</span>;
}
