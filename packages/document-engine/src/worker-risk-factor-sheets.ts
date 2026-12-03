import {
  caenClassName,
  countOf,
  decodeCnp,
  type MedicalExam,
  medicalExamLabels,
  medicalExams,
  printedDate,
} from '@ssm-usor/contracts';

import texts from '../tools/import/risk-factor-sheets.ro.json' with { type: 'json' };
import {
  boxed,
  type PrintedRiskFactorSheet,
  type PrintedRiskFactorSheets,
} from './risk-factor-sheets';

/** Workers' copies of their posts' sheets of document 14, with the exam request (ADR 048). */
export const workerRiskFactorSheetTypeKey = 'worker_risk_factor_sheet';

export type RiskSheetWorker = {
  lastName: string;
  firstName: string;
  cnp: string;
  birthDate: string | null;
  qualification: string | null;
  contractTitle: string;
  /** One way: the employee's form and training sheet print it beside the route from home to work. */
  commuteMinutes: number | null;
  /** Their post's, as the issued document 14 printed it. */
  sheet: PrintedRiskFactorSheet;
};

export type RiskSheetCopiesFacts = {
  /** What the issued document 14 printed. */
  issued: {
    branding: boolean;
    issueDate: string;
    client: { legalName: string; representativeName: string; representativeRole: string };
    provider: { legalName: string };
    specialist: { name: string; professionalTitle: string };
    unit: PrintedRiskFactorSheets['unit'];
  };
  caenCode: string | null;
  /** Null leaves the exam request out. */
  request: MedicalExam | null;
  workers: readonly RiskSheetWorker[];
};

const asked = new Set(
  [...JSON.stringify(texts.sheet).matchAll(/\{\{#?(\w+)\}\}/g)].map((match) => match[1]!)
);
asked.delete('issueDate');

/** A sheet issued before the form gained a field has no answer to print in it. */
export function onCurrentForm(sheet: PrintedRiskFactorSheet) {
  const answered = new Set(
    Object.entries(sheet).flatMap(([name, value]) => [
      name,
      ...(Array.isArray(value) ? value.flatMap((row) => Object.keys(row)) : []),
    ])
  );
  return [...asked].every((name) => answered.has(name));
}

const toFillIn = '____________________';
const filled = (text: string | null) => text?.trim() || toFillIn;
// Document 14 prints a dash for an address or a phone number the client does not have on record.
const known = (text: string) => (text === '—' ? toFillIn : text);

function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  return [
    ...(hours > 0 ? [countOf(hours, 'oră', 'ore')] : []),
    ...(minutes % 60 > 0 ? [countOf(minutes % 60, 'minut', 'minute')] : []),
  ].join(' și ');
}

// Never "nu" from a blank: nobody has said that the worker does not commute.
const commuteLine = (minutes: number | null) =>
  minutes === null
    ? `${boxed('da', false)}, câte ore/zi? ${toFillIn}; ${boxed('nu', false)}`
    : `${boxed('da', true)}, câte ore/zi? ${duration(2 * minutes)} (${duration(minutes)} la dus și tot atât la întors); ${boxed('nu', false)}`;

// The boxes' rows on the model.
const examRows = [medicalExams.slice(0, 3), medicalExams.slice(3, 6), medicalExams.slice(6)];
const examLines = (requested: MedicalExam) =>
  examRows.map((exams) => ({
    exams: exams
      .map((exam) =>
        boxed(medicalExamLabels[exam].toLocaleUpperCase('ro'), exam === requested).replaceAll(
          ' ',
          '\u00a0'
        )
      )
      .join('    '),
  }));

const activityLine = (caenCode: string | null) =>
  [caenCode, caenClassName(caenCode)].filter(Boolean).join(' – ') || toFillIn;

function birthLine({ birthDate, cnp }: RiskSheetWorker) {
  const date = birthDate ?? decodeCnp(cnp).birthDate;
  return date ? printedDate(date) : toFillIn;
}

/** The merge data of one file: a copy per worker, each on pages of its own. */
export function buildRiskSheetCopies({ issued, caenCode, request, workers }: RiskSheetCopiesFacts) {
  const { unit, ...printed } = issued;
  return {
    ...printed,
    riskFactorSheets: { unit: { address: known(unit.address), phone: known(unit.phone) } },
    copies: workers.map((worker) => ({
      ...worker.sheet,
      workerName: `${worker.lastName.trim().toLocaleUpperCase('ro')} ${worker.firstName.trim()}`,
      workerCnp: worker.cnp,
      commute: commuteLine(worker.commuteMinutes),
      request: request && {
        activity: activityLine(caenCode),
        examLines: examLines(request),
        born: birthLine(worker),
        occupation: filled(worker.qualification),
        contractTitle: filled(worker.contractTitle),
      },
    })),
  };
}
