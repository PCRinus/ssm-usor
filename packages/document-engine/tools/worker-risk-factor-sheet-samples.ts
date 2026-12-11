import type { MedicalExam } from '@ssm-usor/contracts';

import {
  buildRiskSheetCopies,
  type RiskSheetCopiesFacts,
  type RiskSheetWorker,
} from '../src/worker-risk-factor-sheets';
import { constructionSheets, severalSheets } from './risk-factor-sheet-samples';

const [office, , driver] = severalSheets.sheets;

export const issued: RiskSheetCopiesFacts['issued'] = {
  branding: true,
  issueDate: '19.01.2026',
  provider: { legalName: 'S.C. SERVICIU EXTERN DEMO S.R.L.' },
  specialist: { name: 'Ana IONESCU', professionalTitle: 'Evaluator de risc SSM' },
};

export const client: RiskSheetCopiesFacts['client'] = {
  legalName: 'S.C. INSTALAȚII TERMICE ȘI SANITARE BANAT CONSTRUCT S.R.L.',
  representativeName: 'Alexandra-Ioana CONSTANTINESCU-MUNTEANU',
  representativeRole: 'Administrator',
  ...severalSheets.unit,
};

export const ana: RiskSheetWorker = {
  lastName: 'Dobre',
  firstName: 'Ana',
  cnp: '2880612080011',
  birthDate: '1988-06-12',
  qualification: 'Economist',
  contractTitle: 'Manager magazin',
  commuteMinutes: 35,
  workplace: 'Sediu',
  sheet: office!,
};

export const longNamed: RiskSheetWorker = {
  ...ana,
  lastName: 'Constantinescu-Mărgineanu-Zaharia',
  firstName: 'Radu-Constantin Alexandru',
  cnp: '1850314080018',
  birthDate: null,
  qualification: null,
  contractTitle: 'Conducător auto transport rutier de mărfuri periculoase și agabaritice',
  commuteMinutes: null,
  sheet: {
    ...driver!,
    post: 'Conducător auto transport rutier de mărfuri periculoase și agabaritice, cu atribuții de încărcare și descărcare',
  },
};

export const copiesOf = (exam: MedicalExam | null, ...workers: RiskSheetWorker[]) =>
  buildRiskSheetCopies({
    issued,
    client,
    request: exam && { exam, caenCode: '4322' },
    workers,
  });

export function workerRiskFactorSheetSamples() {
  return [
    { label: 'hiring', data: copiesOf('hiring', ana) },
    { label: 'periodic', data: copiesOf(null, { ...ana, sheet: constructionSheets.sheets[0]! }) },
    { label: 'no-commute', data: copiesOf(null, { ...ana, commuteMinutes: null }) },
    { label: 'long', data: copiesOf('workplace_change', longNamed) },
    { label: 'batch', data: copiesOf('periodic', ana, longNamed) },
  ];
}
