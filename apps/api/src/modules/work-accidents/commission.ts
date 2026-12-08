import { type DataClient, fromDatabaseError } from '../../lib/db';

export async function isWorkAccidentCommissionMember(
  db: DataClient,
  caseId: string,
  userId: string
) {
  const { data, error } = await db.rpc('is_work_accident_commission_member', {
    p_case_id: caseId,
    p_user_id: userId,
  });
  if (error) throw fromDatabaseError(error, 'check accident commission membership');
  return data;
}
