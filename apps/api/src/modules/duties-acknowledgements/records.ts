import { type DataClient, fromDatabaseError } from '../../lib/db';

export async function currentDutiesAcknowledgementScanId(
  db: DataClient,
  {
    organizationId,
    clientId,
    employeeId,
  }: { organizationId?: string; clientId: string; employeeId: string }
) {
  let query = db
    .from('employee_duty_acknowledgements')
    .select('client_file_id')
    .eq('employee_id', employeeId)
    .eq('client_id', clientId);
  if (organizationId) query = query.eq('organization_id', organizationId);
  const { data, error } = await query
    .order('recorded_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'duty acknowledgement scan');
  return data?.client_file_id ?? null;
}
