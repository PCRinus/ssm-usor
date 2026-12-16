import type { MedicalExam } from '@ssm-usor/contracts';

import { buildRiskFactorSheet } from '../src/risk-factor-sheets';
import {
  buildRiskSheetCopies,
  type RiskSheetCopiesFacts,
  type RiskSheetWorker,
} from '../src/worker-risk-factor-sheets';
import {
  constructionSheets,
  office as officeWorkplace,
  officeAnswers,
  severalSheets,
} from './risk-factor-sheet-samples';

const [office, , driver] = severalSheets.sheets;

const radiologySheet = buildRiskFactorSheet({
  position: {
    id: '00000000-0000-4000-8000-000000000041',
    name: 'Asistent medical radiologie',
    workZone: 'Cabinetul de radiologie',
  },
  answers: { ...officeAnswers, ionizingRadiation: true },
  workplaces: [officeWorkplace],
  workplaceIds: [],
  equipment: ['Șorț de protecție cu plumb', 'Dozimetru individual'],
});

export const issued: RiskSheetCopiesFacts['issued'] = {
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
  commuteMinutes: 0,
  sheet: {
    ...driver!,
    post: 'Conducător auto transport rutier de mărfuri periculoase și agabaritice, cu atribuții de încărcare și descărcare',
  },
};

export const copiesOf = (exam: MedicalExam | null, ...workers: RiskSheetWorker[]) =>
  buildRiskSheetCopies({
    branding: true,
    issued,
    client,
    request: exam && { exam, caenCode: '4322' },
    workers,
  });

export function workerRiskFactorSheetSamples() {
  return [
    { label: 'hiring', data: copiesOf('hiring', ana) },
    { label: 'periodic', data: copiesOf(null, { ...ana, sheet: constructionSheets.sheets[0]! }) },
    { label: 'no-commute', data: copiesOf(null, { ...ana, commuteMinutes: 0 }) },
    { label: 'ionizing', data: copiesOf('hiring', { ...ana, sheet: radiologySheet }) },
    { label: 'long', data: copiesOf('workplace_change', longNamed) },
    { label: 'batch', data: copiesOf('periodic', ana, longNamed) },
  ];
}
