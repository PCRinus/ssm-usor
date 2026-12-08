import { toast } from '@ssm-usor/ui/lib/toast';

import { getWorkAccidentStatementFileLink } from '@/api/generated/api';
import type { useApi } from '@/api/use-api';

import { statementFailure } from './statement-format';

export type StatementFileKind = 'signed' | 'typed_copy' | 'paper_original' | 'id_photo';

// The link answers with an attachment, so following it downloads without leaving the page.
export async function openStatementFile(
  request: ReturnType<typeof useApi>['request'],
  clientId: string,
  caseId: string,
  statementId: string,
  kind: StatementFileKind
) {
  try {
    const { url } = await getWorkAccidentStatementFileLink(
      clientId,
      caseId,
      statementId,
      kind,
      request
    );
    window.location.assign(url);
  } catch (cause) {
    toast.error(statementFailure(cause, 'Nu am putut descărca fișierul. Încearcă din nou.'));
  }
}
