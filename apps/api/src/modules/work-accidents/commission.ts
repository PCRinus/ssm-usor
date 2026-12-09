import type {
  StatementSigningParty,
  WorkAccidentRoute,
  WorkAccidentStatementForm,
} from '@ssm-usor/contracts';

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

export function effectiveCaseRoute(accident: {
  suggested_route: WorkAccidentRoute;
  route_override: WorkAccidentRoute | null;
}): WorkAccidentRoute {
  return accident.route_override ?? accident.suggested_route;
}

export function statementFormOf(route: WorkAccidentRoute): WorkAccidentStatementForm {
  return route === 'minor' ? 'minor' : 'commission';
}

export function statementFilerParty(
  route: WorkAccidentRoute
): Exclude<StatementSigningParty, 'declarant'> {
  return route === 'minor' ? 'statement_taker' : 'commission_member';
}

export function isStatementFormOutdated(
  statement: { state: string; role: string; form: string | null },
  route: WorkAccidentRoute
) {
  return (
    statement.role !== 'medical_declaration' &&
    (statement.state === 'signed' || statement.state === 'in_dossier') &&
    statement.form !== null &&
    statement.form !== statementFormOf(route)
  );
}

// Matches `public.can_file_work_accident_statement`; callers already run on an authenticated
// organization client whose RLS enforces membership.
export async function statementFilerCheck(
  db: DataClient,
  caseId: string,
  route: WorkAccidentRoute,
  userId: string
): Promise<(statement: { requested_by: string | null }) => boolean> {
  if (route === 'minor') return (statement) => statement.requested_by === userId;
  const onCommission = await isWorkAccidentCommissionMember(db, caseId, userId);
  return () => onCommission;
}

export async function canFileWorkAccidentStatement(
  db: DataClient,
  statement: { case_id: string; requested_by: string | null },
  route: WorkAccidentRoute,
  userId: string
) {
  return (await statementFilerCheck(db, statement.case_id, route, userId))(statement);
}
