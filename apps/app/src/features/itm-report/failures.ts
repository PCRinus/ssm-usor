import { itmReportErrorReasons } from '@ssm-usor/contracts';

import { apiErrorReason } from '@/api/http';
import { commonFailure } from '@/lib/api-errors';

const reasons: Record<string, string> = {
  [itmReportErrorReasons.frozen]:
    'Raportul a fost marcat ca trimis între timp, așa că valorile lui nu se mai schimbă.',
  [itmReportErrorReasons.semesterNotEnded]: 'Semestrul nu s-a încheiat încă.',
  [itmReportErrorReasons.formatNotOffered]: 'Modelul ales nu mai este oferit pentru sediul tău.',
  [itmReportErrorReasons.clientNotInReport]:
    'Clientul nu mai este printre cei ai semestrului. Reîncarcă pagina.',
  pdf_unavailable:
    'Serviciul care face PDF-ul nu răspunde acum. Încearcă din nou peste câteva momente.',
  template_missing: 'Modelul raportului nu este disponibil acum. Încearcă din nou mai târziu.',
};

export function reportFailure(cause: unknown, fallback: string) {
  const reason = apiErrorReason(cause);
  return (reason && reasons[reason]) || commonFailure(cause) || fallback;
}
