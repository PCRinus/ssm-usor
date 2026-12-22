import type { ItmReportSemester, TrainingDomain, TrainingStateFilter } from '@ssm-usor/contracts';
import { linkOptions } from '@tanstack/react-router';

import { semesterKey } from '@/features/itm-report/labels';

export const dashboardLinks = {
  signatures: () => linkOptions({ to: '/semnaturi' }),
  itmReport: (semester: ItmReportSemester) =>
    linkOptions({ to: '/organizatie/raport-itm', search: { semestru: semesterKey(semester) } }),
  draftsToIssue: () =>
    linkOptions({
      to: '/clienti',
      search: { sort: 'documentation' as const, order: 'asc' as const },
    }),
  clients: () => linkOptions({ to: '/clienti' }),
  clientsMissingData: () =>
    linkOptions({ to: '/clienti', search: { attention: ['missingBasicData' as const] } }),
  contractsEnding: () =>
    linkOptions({ to: '/clienti', search: { contract: ['endingWithin60Days' as const] } }),
  workAccident: (clientId: string, caseId: string) =>
    linkOptions({
      to: '/clienti/$clientId/accidente-de-munca/$caseId',
      params: { clientId, caseId },
    }),
  employees: () => linkOptions({ to: '/angajati' }),
  employeeSignaturesPending: () =>
    linkOptions({ to: '/angajati', search: { attention: ['signaturesPending' as const] } }),
  testsPending: () => linkOptions({ to: '/angajati', search: { test: ['pending' as const] } }),
  trainingState: (trainingState: TrainingStateFilter, domain: TrainingDomain) =>
    linkOptions({
      to: '/angajati',
      search: domain === 'ssm' ? { ssmTraining: [trainingState] } : { suTraining: [trainingState] },
    }),
  documentsBehind: (suOnly: boolean) =>
    linkOptions({ to: suOnly ? '/legislatie/documente-su' : '/legislatie/documente-ssm' }),
};

export type DashboardTarget = ReturnType<(typeof dashboardLinks)[keyof typeof dashboardLinks]>;
