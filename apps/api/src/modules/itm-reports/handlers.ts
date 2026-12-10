import type { RouteHandler } from '@hono/zod-openapi';
import {
  isDerivedItmReportColumn,
  type ItmReport,
  itmReportDeadline,
  itmReportErrorReasons,
  type ItmReportListResponse,
  type ItmReportSemester,
  type ItmReportSummary,
  latestEndedSemester,
  romanianCalendarDay,
  semesterDays,
  semesterHasEnded,
} from '@ssm-usor/contracts';

import { contentDisposition } from '../../lib/content-disposition';
import { createDataClient, type DataClient, fromDatabaseError, saveByKey } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { createFileStore } from '../../lib/files';
import { sentColumns } from '../../lib/partial-update';
import { createPdfConverter } from '../../lib/pdf';
import { computeItmReport, type StoredItmReport, toItmReportDocument } from './compute';
import { loadItmReportSources } from './load';
import { renderItmReport } from './render';
import type {
  getItmReportFileRoute,
  getItmReportRoute,
  listItmReportsRoute,
  markItmReportSentRoute,
  unmarkItmReportSentRoute,
  updateItmReportRoute,
} from './routes';
import {
  asJson,
  changedOverrides,
  frozenReport,
  readStoredReport,
  type StoredReportRow,
  toStored,
} from './store';

const today = () => romanianCalendarDay(new Date());

async function currentReport(db: DataClient, semester: ItmReportSemester) {
  const row = await readStoredReport(db, semester);
  const frozen = row && frozenReport(row);
  if (frozen) return { row, report: frozen };
  const sources = await loadItmReportSources(db, semester);
  return { row, report: computeItmReport(sources, toStored(row)), sources };
}

type Columns = Partial<{
  format: StoredItmReport['format'];
  report_number: string | null;
  report_date: string | null;
  overrides: ReturnType<typeof asJson>;
  frozen: ReturnType<typeof asJson> | null;
  frozen_at: string | null;
  sent_on: string | null;
  itm_registration_number: string | null;
}>;

const frozenError = () =>
  ApiError.conflict(
    itmReportErrorReasons.frozen,
    'The report is marked sent and no longer changes.'
  );

async function save(
  db: DataClient,
  organizationId: string,
  semester: ItmReportSemester,
  columns: Columns,
  { draftOnly = false } = {}
) {
  const { year, half } = semester;
  return saveByKey({
    update: () => {
      const query = db.from('itm_reports').update(columns).eq('year', year).eq('half', half);
      return (draftOnly ? query.is('frozen', null) : query).select('id').maybeSingle();
    },
    insert: () =>
      db
        .from('itm_reports')
        .insert({ ...columns, organization_id: organizationId, year, half })
        .select('id')
        .single(),
    // The row exists, yet the update guarded by `frozen` matched nothing: it froze after it was read.
    refusal: (error, step) =>
      draftOnly && step === 'insert' && error.code === '23505'
        ? frozenError()
        : fromDatabaseError(error, 'save itm report'),
  });
}

export const listItmReports: RouteHandler<typeof listItmReportsRoute, ApiEnv> = async (c) => {
  const db = createDataClient(c);
  const { data, error } = await db.from('itm_reports').select('year, half, sent_on');
  if (error) throw fromDatabaseError(error, 'itm reports');
  const summary = (semester: ItmReportSemester, sentOn: string | null): ItmReportSummary => ({
    semester,
    deadline: itmReportDeadline(semester),
    state: sentOn ? 'sent' : 'draft',
    sentOn,
  });
  const items = new Map<string, ItmReportSummary>();
  const latest = latestEndedSemester(today());
  items.set(`${latest.year}-${latest.half}`, summary(latest, null));
  for (const row of data) {
    const semester = { year: row.year, half: row.half === 1 ? 1 : 2 } as const;
    items.set(`${row.year}-${row.half}`, summary(semester, row.sent_on));
  }
  return c.json(
    {
      items: [...items.values()].sort(
        (a, b) => b.semester.year - a.semester.year || b.semester.half - a.semester.half
      ),
    } satisfies ItmReportListResponse,
    200
  );
};

export const getItmReport: RouteHandler<typeof getItmReportRoute, ApiEnv> = async (c) => {
  const { report } = await currentReport(createDataClient(c), c.req.valid('param'));
  return c.json({ report }, 200);
};

export const updateItmReport: RouteHandler<typeof updateItmReportRoute, ApiEnv> = async (c) => {
  const semester = c.req.valid('param');
  const body = c.req.valid('json');
  const db = createDataClient(c);
  const { row, report, sources } = await currentReport(db, semester);
  if (!sources) throw frozenError();

  if (body.format && !report.offeredFormats.includes(body.format)) {
    throw ApiError.conflict(
      itmReportErrorReasons.formatNotOffered,
      'The format is not offered to the organization.'
    );
  }
  const clientIds = new Set(report.rows.map((reportRow) => reportRow.clientId));
  const unknown = [...(body.rows ?? []), ...(body.cells ?? [])].find(
    (change) => !clientIds.has(change.clientId)
  );
  if (unknown) {
    throw ApiError.conflict(
      itmReportErrorReasons.clientNotInReport,
      'A client is not a row of the report.'
    );
  }

  const format = body.format === undefined ? report.format : (body.format ?? report.defaultFormat);
  if (
    body.cells?.some(
      (change) => change.action === 'set' && isDerivedItmReportColumn(format, change.column)
    )
  ) {
    throw ApiError.conflict(
      itmReportErrorReasons.columnDerived,
      'The format draws this column from another one.'
    );
  }

  const stored = toStored(row);
  const overrides =
    body.rows || body.fillColumn || body.cells
      ? changedOverrides(stored?.overrides ?? { cells: {}, rows: {} }, body, report)
      : undefined;
  const columns = sentColumns({
    format: body.format,
    report_number: body.reportNumber,
    report_date: body.reportDate,
    overrides: overrides && asJson(overrides),
  });
  await save(db, c.get('membership').organizationId, semester, columns, { draftOnly: true });
  const updated: StoredItmReport = {
    format: body.format === undefined ? (stored?.format ?? null) : body.format,
    reportNumber:
      body.reportNumber === undefined ? (stored?.reportNumber ?? null) : body.reportNumber,
    reportDate: body.reportDate === undefined ? (stored?.reportDate ?? null) : body.reportDate,
    overrides: overrides ?? stored?.overrides ?? { cells: {}, rows: {} },
    sentOn: null,
    registrationNumber: null,
    frozenAt: null,
  };
  return c.json({ report: computeItmReport(sources, updated) }, 200);
};

const invalidSentOn = (message: string) =>
  new ApiError('validation_error', message, [{ path: 'sentOn', message }]);

export const markItmReportSent: RouteHandler<typeof markItmReportSentRoute, ApiEnv> = async (c) => {
  const semester = c.req.valid('param');
  const { sentOn, registrationNumber } = c.req.valid('json');
  const day = today();
  if (!semesterHasEnded(semester, day)) {
    throw ApiError.conflict(
      itmReportErrorReasons.semesterNotEnded,
      'A report is sent after its semester ends.'
    );
  }
  if (sentOn <= semesterDays(semester).lastDay) {
    throw invalidSentOn('The report is sent after its semester ends.');
  }
  if (sentOn > day) throw invalidSentOn('The day the report was sent is not in the future.');

  const db = createDataClient(c);
  const { row, report } = await currentReport(db, semester);
  const frozenAt = row?.frozen_at ?? new Date().toISOString();
  const sent = { sent_on: sentOn, itm_registration_number: registrationNumber ?? null };
  await save(
    db,
    c.get('membership').organizationId,
    semester,
    row?.frozen ? sent : { ...sent, frozen: asJson(report), frozen_at: frozenAt }
  );
  return c.json({ report: sentReport(report, sentOn, registrationNumber ?? null, frozenAt) }, 200);
};

const sentReport = (
  report: ItmReport,
  sentOn: string,
  registrationNumber: string | null,
  frozenAt: string
): ItmReport => ({ ...report, state: 'sent', sentOn, registrationNumber, frozenAt });

export const unmarkItmReportSent: RouteHandler<typeof unmarkItmReportSentRoute, ApiEnv> = async (
  c
) => {
  const semester = c.req.valid('param');
  const db = createDataClient(c);
  const row: StoredReportRow | null = await readStoredReport(db, semester);
  if (row?.sent_on) {
    // Only the mark froze it while signing is not built (ADR 051 step 6); a report whose signing
    // has started will stay frozen when the mark is undone.
    const { error } = await db
      .from('itm_reports')
      .update({ sent_on: null, itm_registration_number: null, frozen: null, frozen_at: null })
      .eq('year', semester.year)
      .eq('half', semester.half);
    if (error) throw fromDatabaseError(error, 'unmark itm report sent');
  }
  const { report } = await currentReport(db, semester);
  return c.json({ report }, 200);
};

export const getItmReportFile: RouteHandler<typeof getItmReportFileRoute, ApiEnv> = async (c) => {
  const { output } = c.req.valid('query');
  const pdf = createPdfConverter(c);
  if (output === 'pdf' && !pdf) {
    throw new ApiError('service_unavailable', 'No converter makes the PDF here.');
  }
  const db = createDataClient(c);
  const { report } = await currentReport(db, c.req.valid('param'));
  const rendered = await renderItmReport(toItmReportDocument(report), output, {
    db,
    readTemplate: createFileStore(c).readTemplate,
    pdf,
  });
  return c.body(new Uint8Array(rendered.bytes), 200, {
    'Content-Type': rendered.contentType,
    'Content-Disposition': contentDisposition('attachment', rendered.fileName),
  });
};
