import {
  defaultItmReportFormat,
  type ItmReportDocument,
  itmReportFormatRules,
  type ItmReportSemester,
  itmReportSignerSlots,
} from '@ssm-usor/contracts';

import type { Database } from '../../../database.types';
import { everyRow, fromDatabaseError } from '../../../lib/db';
import { pdfConverterFor } from '../../../lib/pdf';
import { computeItmReport, countyOf, toItmReportDocument } from '../../itm-reports/compute';
import { loadItmReportSources } from '../../itm-reports/load';
import { itmReportServicesFor, renderItmReport } from '../../itm-reports/render';
import { frozenReport, type StoredReportRow, toStored } from '../../itm-reports/store';
import type { OrganizationExportQueueDeps } from '../queue';
import type { ArchiveFileSource, SliceExport, SliceListing } from '../slice-source';
import {
  cellString,
  csvFile,
  dateOf,
  documentsBucketMaxBytes,
  type PathRegistry,
  shouldSkipKey,
} from './paths';

type Tables = Database['public']['Tables'];

type ReportRow = StoredReportRow & {
  id: string;
  year: number;
  half: number;
};

type SigningRow = Pick<
  Tables['itm_report_signings']['Row'],
  'id' | 'year' | 'half' | 'round' | 'storage_path' | 'updated_at'
>;

type SignatureRow = Tables['itm_report_signatures']['Row'];

const reportSummaryHeaders = [
  'An',
  'Semestru',
  'Model',
  'Număr raport',
  'Data raport',
  'Stare',
  'Trimis la',
  'Număr înregistrare ITM',
] as const;

const signatureEvidenceColumns = [
  'id',
  'organization_id',
  'itm_report_signing_id',
  'request_id',
  'slot',
  'signer_account_id',
  'signer_name',
  'signer_job_title',
  'channel',
  'address',
  'code_sent_at',
  'code_verified_at',
  'signed_at',
  'digest_before',
  'digest_after',
  'certificate_serial',
  'client_ip',
  'user_agent',
  'signing_session_id',
  'created_at',
] as const satisfies readonly (keyof SignatureRow)[];

const semesterKey = (year: number, half: number) => `${year}-${half}`;

export async function collectItmReports(
  deps: OrganizationExportQueueDeps,
  paths: PathRegistry,
  exportRow: SliceExport,
  afterKey?: string
): Promise<SliceListing> {
  const organizationId = exportRow.organizationId;

  const reports = await everyRow(
    (from, to) =>
      deps.db
        .from('itm_reports')
        .select(
          'id, year, half, format, report_number, report_date, overrides, frozen, frozen_at, sent_on, itm_registration_number, updated_at'
        )
        .eq('organization_id', organizationId)
        .order('year')
        .order('half')
        .order('id')
        .range(from, to)
        .returns<ReportRow[]>(),
    'list ITM reports for export'
  );

  if (reports.length === 0) return { files: [], omissions: [] };

  const [orgResult, signings, signatures] = await Promise.all([
    deps.db.from('organizations').select('county_code').eq('id', organizationId).single(),
    everyRow(
      (from, to) =>
        deps.db
          .from('itm_report_signings')
          .select('id, year, half, round, storage_path, updated_at')
          .eq('organization_id', organizationId)
          .is('voided_at', null)
          .order('year')
          .order('half')
          .order('round', { ascending: false })
          .order('id')
          .range(from, to)
          .returns<SigningRow[]>(),
      'list ITM report signings for export'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('itm_report_signatures')
          .select('*')
          .eq('organization_id', organizationId)
          .order('signed_at')
          .order('created_at')
          .order('id')
          .range(from, to)
          .returns<SignatureRow[]>(),
      'list ITM report signatures for export'
    ),
  ]);
  if (orgResult.error) throw fromDatabaseError(orgResult.error, 'read organization for ITM export');

  const defaultFormat = defaultItmReportFormat(countyOf(orgResult.data.county_code));

  const signingBySemester = new Map<string, SigningRow>();
  for (const signing of signings) {
    const key = semesterKey(signing.year, signing.half);
    if (!signingBySemester.has(key)) signingBySemester.set(key, signing);
  }

  const signaturesBySigning = new Map<string, SignatureRow[]>();
  for (const sig of signatures) {
    const list = signaturesBySigning.get(sig.itm_report_signing_id) ?? [];
    list.push(sig);
    signaturesBySigning.set(sig.itm_report_signing_id, list);
  }

  const files: ArchiveFileSource[] = [];

  const summaryRows = reports.map((row) => {
    const signing = signingBySemester.get(semesterKey(row.year, row.half));
    const frozen = row.sent_on || signing ? frozenReport(row) : null;
    const format = frozen?.format ?? row.format ?? defaultFormat;
    return [
      row.year,
      `S${row.half}`,
      format,
      row.report_number,
      row.report_date,
      row.sent_on ? 'Trimis' : 'Ciornă',
      row.sent_on,
      row.itm_registration_number,
    ];
  });

  const summaryKey = `itm_reports:${organizationId}:summary`;
  if (!shouldSkipKey(summaryKey, afterKey)) {
    files.push(
      csvFile(
        summaryKey,
        paths.file('Rapoarte ITM', 'Rapoarte ITM.csv'),
        reportSummaryHeaders,
        summaryRows,
        exportRow.requestedAt
      )
    );
  }

  for (const row of reports) {
    const semester: ItmReportSemester = { year: row.year, half: row.half === 1 ? 1 : 2 };
    const signing = signingBySemester.get(semesterKey(semester.year, semester.half));
    const signingSignatures = signing ? (signaturesBySigning.get(signing.id) ?? []) : [];
    const signedSlots = new Set(signingSignatures.map((sig) => sig.slot));
    const allSlotsSigned =
      signing !== undefined && itmReportSignerSlots.every((slot) => signedSlots.has(slot));
    const frozen = row.sent_on || signing ? frozenReport(row) : null;
    const format = frozen?.format ?? row.format ?? defaultFormat;
    const extension = itmReportFormatRules[format].file;
    const reportDir = paths.folder('Rapoarte ITM', `S${semester.half} ${semester.year}`, 24);
    const baseName = `raport-semestrial-itm-S${semester.half}-${semester.year}`;
    const reportModifiedAt = dateOf(row.updated_at, exportRow.requestedAt);

    let cachedDocument: Promise<ItmReportDocument> | null = null;
    const loadDocument = () => {
      if (!cachedDocument) {
        cachedDocument = (async () => {
          if (frozen) return toItmReportDocument(frozen);
          const sources = await loadItmReportSources(deps.db, semester, organizationId);
          return toItmReportDocument(computeItmReport(sources, toStored(row)));
        })();
      }
      return cachedDocument;
    };

    const fileKey = `itm_reports:${row.id}:file`;
    if (!shouldSkipKey(fileKey, afterKey)) {
      files.push({
        key: fileKey,
        path: paths.file(reportDir, `${baseName}.${extension}`),
        size: null,
        maxBytes: documentsBucketMaxBytes,
        modifiedAt: reportModifiedAt,
        read: async () => {
          const services = itmReportServicesFor(deps.db, deps.files, null);
          return (await renderItmReport(await loadDocument(), 'file', services)).bytes;
        },
      });
    }

    if (allSlotsSigned) {
      const signedPdfKey = `itm_reports:${row.id}:signed_pdf`;
      if (!shouldSkipKey(signedPdfKey, afterKey)) {
        const storagePath = signing.storage_path;
        files.push({
          key: signedPdfKey,
          path: paths.file(reportDir, `${baseName}-semnat.pdf`),
          size: null,
          maxBytes: documentsBucketMaxBytes,
          modifiedAt: dateOf(signing.updated_at, reportModifiedAt),
          read: () => deps.files.readDocument(storagePath, documentsBucketMaxBytes),
        });
      }
      const evidenceKey = `itm_reports:${row.id}:signatures_csv`;
      if (!shouldSkipKey(evidenceKey, afterKey)) {
        const evidenceRows = signingSignatures.map((sig) =>
          signatureEvidenceColumns.map((column) => cellString(sig[column]))
        );
        files.push(
          csvFile(
            evidenceKey,
            paths.file(reportDir, `${baseName}-dovezi-semnaturi.csv`),
            signatureEvidenceColumns,
            evidenceRows,
            dateOf(signing.updated_at, reportModifiedAt)
          )
        );
      }
    } else {
      const pdfKey = `itm_reports:${row.id}:pdf`;
      if (!shouldSkipKey(pdfKey, afterKey)) {
        files.push({
          key: pdfKey,
          path: paths.file(reportDir, `${baseName}.pdf`),
          size: null,
          maxBytes: documentsBucketMaxBytes,
          modifiedAt: reportModifiedAt,
          read: async () => {
            const services = itmReportServicesFor(deps.db, deps.files, pdfConverterFor(deps.env));
            return (await renderItmReport(await loadDocument(), 'pdf', services)).bytes;
          },
        });
      }
    }
  }

  return { files, omissions: [] };
}
