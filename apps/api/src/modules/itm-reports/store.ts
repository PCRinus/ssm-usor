import {
  frozenItmReportSchema,
  type ItmReport,
  type ItmReportOverrides,
  itmReportOverridesSchema,
  type ItmReportSemester,
  type UpdateItmReportRequest,
} from '@ssm-usor/contracts';

import type { Json } from '../../database.types';
import type { DataClient } from '../../lib/db';
import { fromDatabaseError } from '../../lib/db';
import { emptyOverrides, type StoredItmReport } from './compute';

const storedColumns =
  'format, report_number, report_date, overrides, frozen, frozen_at, sent_on, itm_registration_number, updated_at';

export async function readStoredReport(db: DataClient, { year, half }: ItmReportSemester) {
  const { data, error } = await db
    .from('itm_reports')
    .select(storedColumns)
    .eq('year', year)
    .eq('half', half)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'itm report');
  return data;
}

export type StoredReportRow = NonNullable<Awaited<ReturnType<typeof readStoredReport>>>;

export function toStored(row: StoredReportRow | null): StoredItmReport | null {
  if (!row) return null;
  return {
    format: row.format,
    reportNumber: row.report_number,
    reportDate: row.report_date,
    overrides: itmReportOverridesSchema.safeParse(row.overrides).data ?? emptyOverrides(),
  };
}

/** The values stored when it froze, with the state as it is now. */
export function frozenReport(row: StoredReportRow): ItmReport | null {
  if (!row.frozen) return null;
  return {
    ...frozenItmReportSchema.parse(row.frozen),
    state: row.sent_on ? 'sent' : 'draft',
    sentOn: row.sent_on,
    registrationNumber: row.itm_registration_number,
    frozenAt: row.frozen_at,
    signing: null,
    voidedSigning: null,
  };
}

export function changedOverrides(
  overrides: ItmReportOverrides,
  change: Pick<UpdateItmReportRequest, 'rows' | 'fillColumn' | 'cells'>,
  report: Pick<ItmReport, 'rows'>
): ItmReportOverrides {
  const rows = { ...overrides.rows };
  const cells = Object.fromEntries(
    Object.entries(overrides.cells).map(([clientId, values]) => [clientId, { ...values }])
  );
  for (const { clientId, inclusion } of change.rows ?? []) {
    if (inclusion === 'computed') delete rows[clientId];
    else rows[clientId] = inclusion === 'include';
  }
  if (change.fillColumn) {
    const { column, value } = change.fillColumn;
    for (const row of report.rows) {
      if (rows[row.clientId] ?? row.includedComputed) {
        cells[row.clientId] = { ...cells[row.clientId], [column]: value };
      }
    }
  }
  for (const cell of change.cells ?? []) {
    const values = { ...cells[cell.clientId] };
    if (cell.action === 'set') values[cell.column] = cell.value;
    else delete values[cell.column];
    cells[cell.clientId] = values;
  }
  return {
    rows,
    cells: Object.fromEntries(
      Object.entries(cells).filter(([, values]) => Object.keys(values).length > 0)
    ),
  };
}

export const asJson = (value: object) => value as NonNullable<Json>;

export function frozenValues(report: ItmReport) {
  const values: Partial<ItmReport> = { ...report };
  delete values.signing;
  delete values.voidedSigning;
  return asJson(values);
}
