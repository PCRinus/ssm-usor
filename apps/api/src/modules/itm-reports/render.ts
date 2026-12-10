import {
  countyNames,
  isBuiltItmReportFormat,
  type ItmReportDocument,
  type ItmReportDocumentRow,
  itmReportEventMarks,
  type ItmReportFormat,
  itmReportFormatRules,
  type ItmReportValues,
  printedDate,
} from '@ssm-usor/contracts';
import { itmWorkbookTemplate } from '@ssm-usor/document-engine';
import type { Context } from 'hono';

import type { DataClient } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { createFileStore } from '../../lib/files';
import { createPdfConverter, type PdfConverter, pdfUnavailable } from '../../lib/pdf';
import { builtInTemplates, merge } from '../../lib/templates';
import { fillWorkbook, type WorkbookValue } from './xlsx';

export const wordReportTypeKeys = {
  standard: 'itm_semiannual_report',
  caras_severin: 'itm_semiannual_report_caras_severin',
} as const satisfies Partial<Record<ItmReportFormat, string>>;

type WordFormat = keyof typeof wordReportTypeKeys;

export type ItmReportOutput = 'file' | 'pdf';

export type ItmReportServices = {
  readWordTemplate(typeKey: string): Promise<Uint8Array>;
  pdf: PdfConverter | null;
};

export type RenderedItmReport = { bytes: Uint8Array; contentType: string; fileName: string };

const contentTypes = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
} as const;

const text = (value: string | null) => value ?? '';

const dated = (isoDate: string | null) => (isoDate ? printedDate(isoDate) : '');

const printedNumber = (value: number | null) =>
  value === null ? '' : String(value).replace('.', ',');

function legalRepresentative({ header }: ItmReportDocument) {
  return [header.legalRepresentativeRole, header.legalRepresentativeName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(', ');
}

/** The header as both templates print it; the app keeps no fax, so it prints empty. */
function printedHeader(report: ItmReportDocument) {
  const { header } = report;
  return {
    serviceName: text(header.organizationName),
    reportNumber: text(report.reportNumber),
    reportDate: dated(report.reportDate),
    locality: text(header.locality),
    address: text(header.addressLine),
    county: header.countyCode ? countyNames[header.countyCode] : '',
    postalCode: text(header.postalCode),
    phone: text(header.phone),
    fax: '',
    email: text(header.email),
    cui: text(header.cui),
    tradeRegisterNumber: text(header.tradeRegisterNumber),
    tradeRegisterDate: dated(header.tradeRegisterDate),
    certificateNumber: text(header.authorizationCertificateNumber),
    certificateDate: dated(header.authorizationCertificateDate),
    legalRepresentative: legalRepresentative(report),
    headOfServiceName: text(header.headOfServiceName),
  };
}

function wordRow(format: WordFormat) {
  return ({ values }: ItmReportDocumentRow, index: number) => {
    const marks = itmReportEventMarks(format, values.eventsYes)!;
    return {
      number: String(index + 1),
      activities: text(values.activities),
      beneficiary: text(values.beneficiary),
      caen: text(values.caen),
      employees: printedNumber(values.employees),
      participants: printedNumber(values.participants),
      yesMark: marks.yes,
      noMark: marks.no,
      minorAccidents: printedNumber(values.minorAccidents),
      workAccidents: printedNumber(values.workAccidents),
      commuteAccidents: printedNumber(values.commuteAccidents),
      dangerousIncidents: printedNumber(values.dangerousIncidents),
      occupationalDiseases: printedNumber(values.occupationalDiseases),
      cause: text(values.cause),
      people: text(values.people),
      hours: printedNumber(values.hours),
      controls: text(values.controls),
      remarks: text(values.remarks),
    };
  };
}

function wordData(report: ItmReportDocument, format: WordFormat) {
  const { semester, totals } = report;
  return {
    header: printedHeader(report),
    semester: { label: semester.half === 1 ? 'I' : 'II', year: String(semester.year) },
    rows: report.rows.map(wordRow(format)),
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
] as const satisfies readonly (keyof ItmReportValues)[];

function workbookRow(
  { values }: ItmReportDocumentRow,
  index: number
): Record<string, WorkbookValue> {
  return {
    ...values,
    number: index + 1,
    // Timiș and Bihor count every event column, 0 when there was none.
    ...Object.fromEntries(eventCounts.map((name) => [name, values[name] ?? 0])),
  };
}

function timisWorkbook(report: ItmReportDocument) {
  const { semester } = report;
  return fillWorkbook(itmWorkbookTemplate('timis'), {
    values: {
      ...printedHeader(report),
      semesterNumber: `0${semester.half}`,
      year: String(semester.year),
      'totals.people': report.totals.people,
    },
    rows: report.rows.map(workbookRow),
  });
}

function bihorWorkbook(report: ItmReportDocument) {
  return fillWorkbook(itmWorkbookTemplate('bihor'), {
    values: printedHeader(report),
    rows: report.rows.map(workbookRow),
  });
}

async function reportFile(report: ItmReportDocument, services: ItmReportServices) {
  const format = isBuiltItmReportFormat(report.format) ? report.format : 'standard';
  const extension = itmReportFormatRules[format].file;
  if (format === 'timis') return { bytes: timisWorkbook(report), extension };
  if (format === 'bihor') return { bytes: bihorWorkbook(report), extension };
  const wordFormat = format === 'caras_severin' ? format : 'standard';
  const typeKey = wordReportTypeKeys[wordFormat];
  const template = await services.readWordTemplate(typeKey);
  const { bytes } = merge(template, wordData(report, wordFormat), typeKey);
  return { bytes, extension };
}

/** `file` is the format's own file, .docx or .xlsx (`itmReportFormatRules`); `pdf` the same pages as a PDF. */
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
    async readWordTemplate(typeKey) {
      const [template] = await builtInTemplates(db, [typeKey]);
      if (!template) {
        console.error(`The template ${typeKey} is not registered: run pnpm templates:register.`);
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
