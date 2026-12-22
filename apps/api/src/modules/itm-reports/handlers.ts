import type { RouteHandler } from '@hono/zod-openapi';
import {
  isDerivedItmReportColumn,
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
import type { Context } from 'hono';

import type { Database } from '../../database';
import { createLastingAdminClient } from '../../lib/admin-db';
import { contentDisposition } from '../../lib/content-disposition';
import { createDataClient, type DataClient, fromDatabaseError, saveByKey } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { adminFileStore } from '../../lib/files';
import { stableJson } from '../../lib/json';
import { sentColumns } from '../../lib/partial-update';
import { pdfUnavailable } from '../../lib/pdf';
import { createSigner } from '../../lib/signer';
import { backupProducer } from '../signing/pdf-publication';
import { notifySigners } from '../signing/requests';
import { memberSigners } from '../signing/signers';
import {
  computeItmReport,
  emptyOverrides,
  itmReportHeader,
  type StoredItmReport,
  toItmReportDocument,
} from './compute';
import { loadItmReportOrganization, loadItmReportSources } from './load';
import { itmReportServices, renderItmReport } from './render';
import type {
  getItmReportFileRoute,
  getItmReportRoute,
  getItmReportSigningProposalsRoute,
  getSignedItmReportFileRoute,
  listItmReportsRoute,
  markItmReportSentRoute,
  startItmReportSigningRoute,
  unmarkItmReportSentRoute,
  updateItmReportRoute,
} from './routes';
import {
  itmReportSigningProposals,
  readItmReportSigning,
  readItmReportSignings,
  readSignedItmReport,
  startItmReportSigning,
} from './signing';
import {
  asJson,
  changedOverrides,
  frozenReport,
  frozenValues,
  readStoredReport,
  type StoredReportRow,
  toStored,
} from './store';

const today = () => romanianCalendarDay(new Date());

// The values stand frozen while the report is marked sent or a round of signing is live; a value
// frozen by a round voided since is stale, and the report follows the records again.
async function currentReport(db: DataClient, organizationId: string, semester: ItmReportSemester) {
  const row = await readStoredReport(db, semester);
  const signings = row
    ? await readItmReportSignings(db, organizationId, semester)
    : { signing: null, voidedSigning: null };
  const frozen = row && (row.sent_on || signings.signing) ? frozenReport(row) : null;
  if (frozen) return { row, report: { ...frozen, ...signings } };
  const sources = await loadItmReportSources(db, semester, organizationId);
  return { row, report: { ...computeItmReport(sources, toStored(row)), ...signings }, sources };
}

const organizationOf = (c: Context<ApiEnv>) => c.get('membership').organizationId;

const frozenError = () =>
  ApiError.conflict(
    itmReportErrorReasons.frozen,
    'The report is marked sent and no longer changes.'
  );

async function save(
  db: DataClient,
  organizationId: string,
  semester: ItmReportSemester,
  columns: Database['public']['Tables']['itm_reports']['Update'],
  { draftOnly = false } = {}
) {
  const { year, half } = semester;
  return saveByKey({
    update: () => {
      const query = db.from('itm_reports').update(columns).eq('year', year).eq('half', half);
      return (draftOnly ? query.is('sent_on', null) : query).select('id').maybeSingle();
    },
    insert: () =>
      db
        .from('itm_reports')
        .insert({ ...columns, organization_id: organizationId, year, half })
        .select('id')
        .single(),
    // The row exists, yet the update guarded by `sent_on` matched nothing: it was marked sent after it was read.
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
  const { report } = await currentReport(
    createDataClient(c),
    organizationOf(c),
    c.req.valid('param')
  );
  return c.json({ report }, 200);
};

export const updateItmReport: RouteHandler<typeof updateItmReportRoute, ApiEnv> = async (c) => {
  const semester = c.req.valid('param');
  const body = c.req.valid('json');
  const db = createDataClient(c);
  const organizationId = organizationOf(c);
  const row = await readStoredReport(db, semester);
  if (row?.sent_on) throw frozenError();
  const sources = await loadItmReportSources(db, semester, organizationId);
  const stored = toStored(row);
  const report = computeItmReport(sources, stored);
  const signing = row?.frozen ? await readItmReportSigning(db, organizationId, semester) : null;
  // During a round the owner sees and changes the rows it signs, not the ones computed now.
  const shown = (signing && row && frozenReport(row)) || report;

  if (body.format && !report.offeredFormats.includes(body.format)) {
    throw ApiError.conflict(
      itmReportErrorReasons.formatNotOffered,
      'The format is not offered to the organization.'
    );
  }
  const clientIds = new Set(shown.rows.map((reportRow) => reportRow.clientId));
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

  const overrides =
    body.rows || body.fillColumn || body.cells
      ? changedOverrides(stored?.overrides ?? emptyOverrides(), body, shown)
      : undefined;
  const updated: StoredItmReport = {
    format: body.format === undefined ? (stored?.format ?? null) : body.format,
    reportNumber:
      body.reportNumber === undefined ? (stored?.reportNumber ?? null) : body.reportNumber,
    reportDate: body.reportDate === undefined ? (stored?.reportDate ?? null) : body.reportDate,
    overrides: overrides ?? stored?.overrides ?? emptyOverrides(),
  };
  // A change voids the live round (ADR 051); a request that changes nothing must not.
  if (sameStored(updated, stored)) {
    return c.json({ report: (await currentReport(db, organizationId, semester)).report }, 200);
  }
  if (signing && updated.format !== (stored?.format ?? null)) throw formatLocked();

  const columns = sentColumns({
    format: body.format,
    report_number: body.reportNumber,
    report_date: body.reportDate,
    overrides: overrides && asJson(overrides),
  });
  await save(
    db,
    organizationId,
    semester,
    row?.frozen ? { ...columns, frozen: null, frozen_at: null } : columns,
    { draftOnly: true }
  );
  const { voidedSigning } = row
    ? await readItmReportSignings(db, organizationId, semester)
    : { voidedSigning: null };
  return c.json({ report: { ...computeItmReport(sources, updated), voidedSigning } }, 200);
};

const formatLocked = () =>
  ApiError.conflict(
    itmReportErrorReasons.formatLocked,
    'The format no longer changes once signing has started.'
  );

const sameStored = (a: StoredItmReport, b: StoredItmReport | null) =>
  stableJson(a) ===
  stableJson(
    b ?? { format: null, reportNumber: null, reportDate: null, overrides: emptyOverrides() }
  );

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
  const organizationId = organizationOf(c);
  const { row, report } = await currentReport(db, organizationId, semester);
  const kept = row?.frozen_at && (row.sent_on || report.signing);
  const frozenAt = kept ? row.frozen_at! : new Date().toISOString();
  const sent = { sent_on: sentOn, itm_registration_number: registrationNumber ?? null };
  await save(
    db,
    organizationId,
    semester,
    kept ? sent : { ...sent, frozen: frozenValues(report), frozen_at: frozenAt }
  );
  return c.json(
    {
      report: {
        ...report,
        state: 'sent' as const,
        sentOn,
        registrationNumber: registrationNumber ?? null,
        frozenAt,
      },
    },
    200
  );
};

export const unmarkItmReportSent: RouteHandler<typeof unmarkItmReportSentRoute, ApiEnv> = async (
  c
) => {
  const semester = c.req.valid('param');
  const db = createDataClient(c);
  const organizationId = organizationOf(c);
  const row: StoredReportRow | null = await readStoredReport(db, semester);
  if (row?.sent_on) {
    // A live round signs the values frozen when it started, which must not move under it.
    const signing = await readItmReportSigning(db, organizationId, semester);
    const { error } = await db
      .from('itm_reports')
      .update({
        sent_on: null,
        itm_registration_number: null,
        ...(signing ? {} : { frozen: null, frozen_at: null }),
      })
      .eq('year', semester.year)
      .eq('half', semester.half);
    if (error) throw fromDatabaseError(error, 'unmark itm report sent');
  }
  const { report } = await currentReport(db, organizationId, semester);
  return c.json({ report }, 200);
};

export const getItmReportFile: RouteHandler<typeof getItmReportFileRoute, ApiEnv> = async (c) => {
  const { output } = c.req.valid('query');
  const db = createDataClient(c);
  const services = itmReportServices(c, db);
  if (output === 'pdf' && !services.pdf) throw pdfUnavailable();
  const { report } = await currentReport(db, organizationOf(c), c.req.valid('param'));
  const rendered = await renderItmReport(toItmReportDocument(report), output, services);
  return c.body(new Uint8Array(rendered.bytes), 200, {
    'Content-Type': rendered.contentType,
    'Content-Disposition': contentDisposition('attachment', rendered.fileName),
  });
};

const semesterNotEnded = () =>
  ApiError.conflict(
    itmReportErrorReasons.semesterNotEnded,
    'A report is signed after its semester ends.'
  );

export const getItmReportSigningProposals: RouteHandler<
  typeof getItmReportSigningProposalsRoute,
  ApiEnv
> = async (c) =>
  c.json(
    { proposals: await itmReportSigningProposals(createDataClient(c), organizationOf(c)) },
    200
  );

export const startItmReportSigningHandler: RouteHandler<
  typeof startItmReportSigningRoute,
  ApiEnv
> = async (c) => {
  const semester = c.req.valid('param');
  const { confirmed, replacingRound } = c.req.valid('json');
  if (!semesterHasEnded(semester, today())) throw semesterNotEnded();
  const db = createDataClient(c);
  const organizationId = organizationOf(c);
  const row = await readStoredReport(db, semester);
  if (row?.sent_on) throw frozenError();
  const live = row ? await readItmReportSigning(db, organizationId, semester) : null;
  if ((live?.round ?? null) !== replacingRound) {
    throw ApiError.conflict(
      itmReportErrorReasons.changed,
      'The signing of the report changed since it was read.'
    );
  }
  if (live?.slots.some((slot) => slot.state === 'pending')) {
    throw ApiError.conflict(
      itmReportErrorReasons.signingStarted,
      'Signing is under way; a change to the report starts it over.'
    );
  }
  if (live?.slots.every((slot) => slot.state === 'signed')) {
    throw ApiError.conflict(
      itmReportErrorReasons.signed,
      'Both slots are signed; a change to the report starts it over.'
    );
  }
  // A round with nothing left to wait for starts over on the rows it was signing, which the page
  // shows. The signers are the organization's people now, so the header that names them is too.
  const signed = live
    ? {
        ...(await currentReport(db, organizationId, semester)).report,
        header: itmReportHeader(await loadItmReportOrganization(db)),
      }
    : computeItmReport(await loadItmReportSources(db, semester, organizationId), toStored(row));
  await startItmReportSigning(
    {
      db,
      admin: createLastingAdminClient(c),
      enqueue: backupProducer(c),
      files: adminFileStore(c.env),
      services: itmReportServices(c, db),
      signer: createSigner(c),
    },
    {
      organizationId,
      startedBy: c.get('user').id,
      semester,
      updatedAt: row?.updated_at ?? null,
      report: signed,
      confirmed,
    }
  );
  const { report } = await currentReport(db, organizationId, semester);
  await notifyItmReportSigners(c, db, organizationId, semester);
  return c.json({ report }, 200);
};

async function notifyItmReportSigners(
  c: Context<ApiEnv>,
  db: DataClient,
  organizationId: string,
  { year, half }: ItmReportSemester
) {
  try {
    const { data, error } = await db
      .from('signature_requests')
      .select('id, slot, signer_account_id, itm_report_signings!inner(year, half)')
      .eq('organization_id', organizationId)
      .eq('state', 'pending')
      .eq('itm_report_signings.year', year)
      .eq('itm_report_signings.half', half)
      .is('itm_report_signings.voided_at', null);
    if (error) throw fromDatabaseError(error, 'itm report signature requests');
    await notifySigners(c, db, await memberSigners(db), data);
  } catch {
    console.error('ITM report signers not notified: the requests could not be read.');
  }
}

export const getSignedItmReportFile: RouteHandler<
  typeof getSignedItmReportFileRoute,
  ApiEnv
> = async (c) => {
  const semester = c.req.valid('param');
  const bytes = await readSignedItmReport(
    createDataClient(c),
    adminFileStore(c.env),
    organizationOf(c),
    semester
  );
  return c.body(new Uint8Array(bytes), 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': contentDisposition(
      'attachment',
      `raport-semestrial-itm-S${semester.half}-${semester.year}-semnat.pdf`
    ),
  });
};
