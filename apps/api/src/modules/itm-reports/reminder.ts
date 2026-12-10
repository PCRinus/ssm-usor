import {
  type DashboardSummary,
  itmReportDeadline,
  latestEndedSemester,
  romanianCalendarDay,
  semesterInstants,
} from '@ssm-usor/contracts';

import { type DataClient, fromDatabaseError } from '../../lib/db';

// ADR 051 "The reminder". Owners only: the policies hide the report from other members, so for
// them it would always read as not sent.
export async function loadItmReportTodo(
  db: DataClient,
  organizationId: string,
  now: Date
): Promise<DashboardSummary['todo']['itmReport']> {
  const today = romanianCalendarDay(now);
  const semester = latestEndedSemester(today);
  const [organization, report] = await Promise.all([
    db.from('organizations').select('created_at').eq('id', organizationId).single(),
    db
      .from('itm_reports')
      .select('sent_on')
      .eq('organization_id', organizationId)
      .eq('year', semester.year)
      .eq('half', semester.half)
      .maybeSingle(),
  ]);
  if (organization.error) throw fromDatabaseError(organization.error, 'organization created at');
  if (report.error) throw fromDatabaseError(report.error, 'itm report sent');

  const existedBeforeTheEnd =
    Date.parse(organization.data.created_at) < Date.parse(semesterInstants(semester).to);
  if (!existedBeforeTheEnd || report.data?.sent_on) return null;
  const deadline = itmReportDeadline(semester);
  return { semester, deadline, overdue: today > deadline };
}
