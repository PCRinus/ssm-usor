import {
  caenClassName,
  countOf,
  decodeCnp,
  examRequestRequired,
  type MedicalExam,
  medicalExamLabels,
  medicalExams,
  printedDate,
} from '@ssm-usor/contracts';

import texts from '../tools/import/risk-factor-sheets.ro.json' with { type: 'json' };
import { boxed, type PrintedRiskFactorSheet } from './risk-factor-sheets';

export const workerRiskFactorSheetTypeKey = 'worker_risk_factor_sheet';

export type RiskSheetWorker = {
  lastName: string;
  firstName: string;
  cnp: string;
  birthDate: string | null;
  qualification: string | null;
  contractTitle: string;
  /**
   * One way: the employee's form and training sheet print it beside the route from home to work.
   * 0 for a worker who does not commute; a copy is never drawn up while it is not known.
   */
  commuteMinutes: number;
  /** "Punct de lucru „Atelier”"; null for a worker without a workplace. */
  workplace: string | null;
  /** Their post's, as the issued document 14 printed it. */
  sheet: PrintedRiskFactorSheet;
};

export type RiskSheetCopiesFacts = {
  branding: boolean;
  /** What the issued document 14 printed. */
  issued: {
    issueDate: string;
    provider: { legalName: string };
    specialist: { name: string; professionalTitle: string };
  };
  /** As it is today: whoever represents the employer now signs the copy. */
  client: {
    legalName: string;
    representativeName: string;
    representativeRole: string;
    address: string;
    phone: string;
  };
  /** Null leaves the exam request out; only the request prints the client's activity. */
  request: { exam: MedicalExam; caenCode: string } | null;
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

function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  return [
    ...(hours > 0 ? [countOf(hours, 'oră', 'ore')] : []),
    ...(minutes % 60 > 0 ? [countOf(minutes % 60, 'minut', 'minute')] : []),
  ].join(' și ');
}

const commuteLine = (minutes: number) =>
  minutes === 0
    ? `${boxed('da', false)}, câte ore/zi? —; ${boxed('nu', true)}`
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

const activityLine = (caenCode: string) =>
  [caenCode, caenClassName(caenCode)].filter(Boolean).join(' – ');

function birthLine({ birthDate, cnp }: RiskSheetWorker) {
  const date = birthDate ?? decodeCnp(cnp).birthDate;
  return date ? printedDate(date) : toFillIn;
}

// The sheet of a post with several workplaces names them all; the request is about one person.
const workplaceOf = ({ sheet, workplace }: RiskSheetWorker) =>
  (sheet.buildings.length > 1 && workplace) || sheet.place;

export function buildRiskSheetCopies({
  branding,
  issued,
  client,
  request,
  workers,
}: RiskSheetCopiesFacts) {
  return {
    branding,
    ...issued,
    client: {
      legalName: client.legalName,
      representativeName: client.representativeName.trim(),
      representativeRole: client.representativeRole.trim(),
    },
    riskFactorSheets: {
      unit: { address: client.address, phone: client.phone.trim() },
    },
    copies: workers.map((worker) => ({
      ...worker.sheet,
      workerName: `${worker.lastName.trim().toLocaleUpperCase('ro')} ${worker.firstName.trim()}`,
      workerCnp: worker.cnp,
      commute: commuteLine(worker.commuteMinutes),
      request: request && {
        underHiringRules: examRequestRequired(request.exam),
        activity: activityLine(request.caenCode),
        examLines: examLines(request.exam),
        born: birthLine(worker),
        occupation: filled(worker.qualification),
        contractTitle: filled(worker.contractTitle),
        workplace: workplaceOf(worker),
      },
    })),
  };
}
