import { clientFileErrorReasons } from '@ssm-usor/contracts';

import { type DataClient, fromDatabaseError } from '../../lib/db';
import { ApiError } from '../../lib/errors';

export async function requireEmployeeScanFile(
  db: DataClient,
  { clientId, employeeId, fileId }: { clientId: string; employeeId: string; fileId: string }
) {
  const { data, error } = await db
    .from('client_files')
    .select('id, employee_id, import_id, import_file_id, import_page')
    .eq('id', fileId)
    .eq('client_id', clientId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'check employee scan file');
  if (!data || data.employee_id !== employeeId) {
    throw ApiError.conflict(
      clientFileErrorReasons.notOfEmployee,
      'The scan must be a file of this employee.'
    );
  }
  if (data.import_id !== null || data.import_file_id !== null || data.import_page !== null) {
    throw ApiError.conflict(
      clientFileErrorReasons.importedNotAllowed,
      'An imported file cannot be attached as a signed scan.'
    );
  }
}
