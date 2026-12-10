import { itmReportErrorReasons } from '@ssm-usor/contracts';

import { apiErrorReason, ApiHttpError } from '@/api/http';
import { commonFailure } from '@/lib/api-errors';

const reasons: Record<string, string> = {
  [itmReportErrorReasons.frozen]:
    'Raportul a fost marcat ca trimis între timp, așa că valorile lui nu se mai schimbă.',
  [itmReportErrorReasons.semesterNotEnded]: 'Semestrul nu s-a încheiat încă.',
  [itmReportErrorReasons.formatNotOffered]: 'Modelul ales nu mai este oferit pentru sediul tău.',
  [itmReportErrorReasons.clientNotInReport]:
    'Clientul nu mai este printre cei ai semestrului. Reîncarcă pagina.',
  [itmReportErrorReasons.columnDerived]:
    'În modelul ales, coloana Nu urmează coloana Da și nu se completează de mână. Reîncarcă pagina.',
  pdf_unavailable:
    'Serviciul care face PDF-ul nu răspunde acum. Încearcă din nou peste câteva momente.',
  template_missing: 'Modelul raportului nu este disponibil acum. Încearcă din nou mai târziu.',
};

export function reportFailure(cause: unknown, fallback: string) {
  const reason = apiErrorReason(cause);
  if (reason && reasons[reason]) return reasons[reason];
  if (cause instanceof ApiHttpError && cause.status === 503) {
    return 'Serviciul care face fișierul nu răspunde acum. Încearcă din nou peste câteva momente.';
  }
  return commonFailure(cause) || fallback;
}
