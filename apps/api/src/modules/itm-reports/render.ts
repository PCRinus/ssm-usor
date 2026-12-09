import { printedDate } from '@ssm-usor/contracts';
import { itmWorkbookTemplate } from '@ssm-usor/document-engine';
import type { Context } from 'hono';

import type { DataClient } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { createFileStore } from '../../lib/files';
import { createPdfConverter, type PdfConverter, pdfUnavailable } from '../../lib/pdf';
import { builtInTemplates, merge } from '../../lib/templates';
import type { ItmReportDocument } from './document';

type ItmReportRow = ItmReportDocument['rows'][number];
import { fillWorkbook, type WorkbookValue } from './xlsx';

export const standardReportTypeKey = 'itm_semiannual_report';

export type ItmReportOutput = 'file' | 'pdf';

export type ItmReportServices = {
  readStandardTemplate(): Promise<Uint8Array>;
  pdf: PdfConverter | null;
};

export type RenderedItmReport = { bytes: Uint8Array; contentType: string; fileName: string };

const contentTypes = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
} as const;

const dated = (isoDate: string) => (isoDate ? printedDate(isoDate) : '');

const printedNumber = (value: number | null) =>
  value === null ? '' : String(value).replace('.', ',');

function legalRepresentative({ header }: ItmReportDocument) {
  const role = header.legalRepresentativeRole?.trim();
  return role ? `${role}, ${header.legalRepresentativeName}` : header.legalRepresentativeName;
}

function standardData(report: ItmReportDocument) {
  const { header, semester, totals } = report;
  return {
    header: {
      ...header,
      fax: header.fax ?? '',
      tradeRegisterDate: dated(header.tradeRegisterDate),
      certificateDate: dated(header.certificateDate),
      reportDate: dated(header.reportDate),
      legalRepresentative: legalRepresentative(report),
    },
    semester: { label: semester.half === 1 ? 'I' : 'II', year: String(semester.year) },
    rows: report.rows.map((row, index) => {
      // The law's form asks whether events happened: an X answers it, where counts would not.
      const happened = (row.eventsYes ?? 0) > 0;
      return {
        number: String(index + 1),
        activities: row.activities,
        beneficiary: row.beneficiary,
        caen: row.caen,
        employees: printedNumber(row.employees),
        participants: printedNumber(row.participants),
        yesMark: happened ? 'X' : '',
        noMark: happened ? '' : 'X',
        minorAccidents: printedNumber(row.minorAccidents),
        workAccidents: printedNumber(row.workAccidents),
        commuteAccidents: printedNumber(row.commuteAccidents),
        dangerousIncidents: printedNumber(row.dangerousIncidents),
        occupationalDiseases: printedNumber(row.occupationalDiseases),
        cause: row.cause,
        people: row.people,
        hours: printedNumber(row.hours),
        controls: row.controls,
        remarks: row.remarks,
      };
    }),
    totals: {
      minorAccidents: printedNumber(totals.minorAccidents),
      workAccidents: printedNumber(totals.workAccidents),
      commuteAccidents: printedNumber(totals.commuteAccidents),
      dangerousIncidents: printedNumber(totals.dangerousIncidents),
      occupationalDiseases: printedNumber(totals.occupationalDiseases),
      people: printedNumber(totals.people),
      hours: printedNumber(totals.hours),
    },
  };
}

const eventCounts = [
  'eventsYes',
  'eventsNo',
  'minorAccidents',
  'workAccidents',
  'commuteAccidents',
  'dangerousIncidents',
  'occupationalDiseases',
] as const satisfies readonly (keyof ItmReportRow)[];

function timisRow(row: ItmReportRow, index: number): Record<string, WorkbookValue> {
  return {
    ...row,
    number: index + 1,
    // Timiș counts every event column, 0 when there was none.
    ...Object.fromEntries(eventCounts.map((name) => [name, row[name] ?? 0])),
  };
}

function timisWorkbook(report: ItmReportDocument) {
  const { header, semester } = report;
  return fillWorkbook(itmWorkbookTemplate('timis'), {
    values: {
      serviceName: header.serviceName,
      reportNumber: header.reportNumber,
      reportDate: dated(header.reportDate),
      locality: header.locality,
      address: header.address,
      county: header.county,
      postalCode: header.postalCode,
      phone: header.phone,
      fax: header.fax ?? '',
      email: header.email,
      cui: header.cui,
      tradeRegisterNumber: header.tradeRegisterNumber,
      tradeRegisterDate: dated(header.tradeRegisterDate),
      certificateNumber: header.certificateNumber,
      certificateDate: dated(header.certificateDate),
      semesterNumber: `0${semester.half}`,
      year: String(semester.year),
      'totals.people': report.totals.people,
      legalRepresentative: legalRepresentative(report),
      headOfServiceName: header.headOfServiceName,
    },
    rows: report.rows.map(timisRow),
  });
}

async function reportFile(report: ItmReportDocument, services: ItmReportServices) {
  if (report.format === 'timis') {
    return { bytes: timisWorkbook(report), extension: 'xlsx' as const };
  }
  // Bihor, Caraș-Severin and Brașov print the standard until their own formats are built.
  const template = await services.readStandardTemplate();
  const { bytes } = merge(template, standardData(report), standardReportTypeKey);
  return { bytes, extension: 'docx' as const };
}

export async function renderItmReport(
  report: ItmReportDocument,
  output: ItmReportOutput,
  services: ItmReportServices
): Promise<RenderedItmReport> {
  const name = `raport-semestrial-itm-S${report.semester.half}-${report.semester.year}`;
  if (output === 'pdf' && !services.pdf) throw pdfUnavailable();
  const file = await reportFile(report, services);
  if (output === 'file') {
    return {
      bytes: file.bytes,
      contentType: contentTypes[file.extension],
      fileName: `${name}.${file.extension}`,
    };
  }
  const pdf = services.pdf!;
  const bytes =
    file.extension === 'xlsx'
      ? await pdf.convertXlsx(file.bytes)
      : await pdf.convertDocx(file.bytes);
  return { bytes, contentType: contentTypes.pdf, fileName: `${name}.pdf` };
}

export function itmReportServices(c: Context<ApiEnv>, db: DataClient): ItmReportServices {
  const files = createFileStore(c);
  return {
    async readStandardTemplate() {
      const [template] = await builtInTemplates(db, [standardReportTypeKey]);
      if (!template) {
        console.error(
          `The template ${standardReportTypeKey} is not registered: run pnpm templates:register.`
        );
        throw new ApiError(
          'service_unavailable',
          'The report template is not available yet.',
          undefined,
          'template_missing'
        );
      }
      return files.readTemplate(template.storagePath);
    },
    pdf: createPdfConverter(c),
  };
}
