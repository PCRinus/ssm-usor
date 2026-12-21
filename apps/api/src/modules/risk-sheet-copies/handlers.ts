import type { RouteHandler } from '@hono/zod-openapi';
import {
  type ClientRiskSheetCopiesResponse,
  type EmployeeRiskSheetCopyResponse,
  includesExamRequest,
  type MedicalExam,
  noRiskSheetCopiesReason,
  type RiskSheetCopyReason,
  type RiskSheetCopyRequestReason,
} from '@ssm-usor/contracts';
import { workerRiskFactorSheetTypeKey } from '@ssm-usor/document-engine/worker-risk-factor-sheets';
import type { Context } from 'hono';

import { contentDisposition, fileNameWords } from '../../lib/content-disposition';
import { createDataClient, type DataClient } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { createFileStore } from '../../lib/files';
import { requirePdfConverter } from '../../lib/pdf';
import { printedNames } from '../../lib/printed-names';
import { loadBuiltInTemplate, merge, mergeBuiltIn } from '../../lib/templates';
import { fileNameOf } from '../../lib/text';
import {
  clientReasons,
  copiesData,
  type IssuedSheets,
  loadCurrentWorkers,
  loadIssuedSheets,
  loadWorker,
  printsIonizingPart,
  requestReasons,
  workerReasons,
  type WorkerRow,
} from './copies';
import type {
  getClientRiskSheetCopiesPdfRoute,
  getClientRiskSheetCopiesRoute,
  getEmployeeRiskSheetCopyPdfRoute,
  getEmployeeRiskSheetCopyRoute,
  getEmployeeRiskSheetCopyWordRoute,
} from './routes';

type Exam = { exam: MedicalExam; withRequest?: boolean };

// A Worker has 128 MB: about 200 copies merged into one Word file take it all.
const copiesPerFile = 50;

const refused = (reason: RiskSheetCopyReason | RiskSheetCopyRequestReason) =>
  ApiError.conflict(reason, 'The copy of the risk-factor sheet cannot be drawn up.');

const refusedFor = (
  reasons: readonly RiskSheetCopyReason[],
  sheets: IssuedSheets,
  exam: Exam
): RiskSheetCopyReason | RiskSheetCopyRequestReason | undefined =>
  reasons[0] ?? (includesExamRequest(exam) ? requestReasons(sheets)[0] : undefined);

async function mergeCopies(
  c: Context<ApiEnv>,
  db: DataClient,
  sheets: IssuedSheets,
  workers: readonly WorkerRow[],
  exam: Exam
) {
  const { bytes } = await mergeBuiltIn(
    db,
    createFileStore(c).readTemplate,
    workerRiskFactorSheetTypeKey,
    copiesData(sheets, workers, exam),
    'risk-factor sheet copy',
    printedNames
  );
  return bytes;
}

async function employeeSheets(db: DataClient, ids: { clientId: string; employeeId: string }) {
  const [sheets, worker] = await Promise.all([
    loadIssuedSheets(db, ids.clientId),
    loadWorker(db, ids.clientId, ids.employeeId),
  ]);
  return { sheets, worker, reasons: [...clientReasons(sheets), ...workerReasons(sheets, worker)] };
}

export const getEmployeeRiskSheetCopy: RouteHandler<
  typeof getEmployeeRiskSheetCopyRoute,
  ApiEnv
> = async (c) => {
  const { sheets, worker, reasons } = await employeeSheets(
    createDataClient(c),
    c.req.valid('param')
  );
  return c.json(
    {
      ready: reasons.length === 0,
      reasons,
      requestReasons: requestReasons(sheets),
      issueDate: sheets.issued?.issueDate ?? null,
      ionizingRadiation: printsIonizingPart(sheets, [worker]),
    } satisfies EmployeeRiskSheetCopyResponse,
    200
  );
};

async function employeeCopy(
  c: Context<ApiEnv>,
  ids: { clientId: string; employeeId: string },
  exam: Exam
) {
  const db = createDataClient(c);
  const { sheets, worker, reasons } = await employeeSheets(db, ids);
  const reason = refusedFor(reasons, sheets, exam);
  if (reason) throw refused(reason);
  return {
    docx: await mergeCopies(c, db, sheets, [worker], exam),
    baseName: `Fisa-medicina-muncii-${fileNameWords(`${worker.last_name} ${worker.first_name}`).join('-')}`,
  };
}

export const getEmployeeRiskSheetCopyWord: RouteHandler<
  typeof getEmployeeRiskSheetCopyWordRoute,
  ApiEnv
> = async (c) => {
  const { docx, baseName } = await employeeCopy(c, c.req.valid('param'), c.req.valid('query'));
  return c.body(new Uint8Array(docx), 200, {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'Content-Disposition': contentDisposition('attachment', `${baseName}.docx`),
  });
};

export const getEmployeeRiskSheetCopyPdf: RouteHandler<
  typeof getEmployeeRiskSheetCopyPdfRoute,
  ApiEnv
> = async (c) => {
  const pdf = requirePdfConverter(c);
  const { docx, baseName } = await employeeCopy(c, c.req.valid('param'), c.req.valid('query'));
  return c.body(new Uint8Array(await pdf.convertDocx(docx)), 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': contentDisposition('attachment', `${baseName}.pdf`),
  });
};

async function clientSheets(db: DataClient, clientId: string) {
  const sheets = await loadIssuedSheets(db, clientId);
  const reasons = clientReasons(sheets);
  const workers = reasons.length === 0 ? await loadCurrentWorkers(db, clientId) : [];
  const checked = workers.map((worker) => ({ worker, reasons: workerReasons(sheets, worker) }));
  return {
    sheets,
    reasons,
    ready: checked.filter((each) => each.reasons.length === 0).map(({ worker }) => worker),
    leftOut: checked.filter((each) => each.reasons.length > 0),
  };
}

export const getClientRiskSheetCopies: RouteHandler<
  typeof getClientRiskSheetCopiesRoute,
  ApiEnv
> = async (c) => {
  const { sheets, reasons, ready, leftOut } = await clientSheets(
    createDataClient(c),
    c.req.valid('param').clientId
  );
  return c.json(
    {
      reasons,
      requestReasons: requestReasons(sheets),
      issueDate: sheets.issued?.issueDate ?? null,
      readyCount: ready.length,
      ionizingRadiation: printsIonizingPart(sheets, ready),
      leftOut: leftOut.map(({ worker, reasons }) => ({
        employee: { id: worker.id, lastName: worker.last_name, firstName: worker.first_name },
        jobPosition: worker.job_positions,
        reasons,
      })),
    } satisfies ClientRiskSheetCopiesResponse,
    200
  );
};

export const getClientRiskSheetCopiesPdf: RouteHandler<
  typeof getClientRiskSheetCopiesPdfRoute,
  ApiEnv
> = async (c) => {
  const pdf = requirePdfConverter(c);
  const db = createDataClient(c);
  const { sheets, reasons, ready } = await clientSheets(db, c.req.valid('param').clientId);
  const reason = refusedFor(reasons, sheets, c.req.valid('query'));
  if (reason) throw refused(reason);
  if (ready.length === 0) {
    throw ApiError.conflict(
      noRiskSheetCopiesReason,
      'No current worker of the client can have a copy.'
    );
  }
  const query = c.req.valid('query');
  const template = await loadBuiltInTemplate(
    db,
    createFileStore(c).readTemplate,
    workerRiskFactorSheetTypeKey,
    'risk-factor sheet copy'
  );
  const files: Uint8Array[] = [];
  for (let start = 0; start < ready.length; start += copiesPerFile) {
    const workers = ready.slice(start, start + copiesPerFile);
    files.push(
      merge(template.bytes, copiesData(sheets, workers, query), workerRiskFactorSheetTypeKey, {
        printing: printedNames,
      }).bytes
    );
  }
  return c.body(new Uint8Array(await pdf.convertDocuments(files)), 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': contentDisposition(
      'attachment',
      `${fileNameOf(sheets.client.legal_name)} - fișele pentru medicina muncii.pdf`
    ),
  });
};
