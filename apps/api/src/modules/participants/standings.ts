import type { PortalStanding } from '@ssm-usor/contracts';

import { type DataClient, everyRow } from '../../lib/db';

export async function portalStandings(db: DataClient, clientId: string) {
  const now = new Date().toISOString();
  const [participants, invitations] = await Promise.all([
    everyRow(
      (from, to) =>
        db
          .from('client_participants')
          .select('employee_id')
          .eq('client_id', clientId)
          .not('employee_id', 'is', null)
          .is('revoked_at', null)
          .order('id')
          .range(from, to),
      'client participants'
    ),
    everyRow(
      (from, to) =>
        db
          .from('participant_invitations')
          .select('employee_id')
          .eq('client_id', clientId)
          .not('employee_id', 'is', null)
          .is('accepted_at', null)
          .is('revoked_at', null)
          .gt('expires_at', now)
          .order('id')
          .range(from, to),
      'client invitations'
    ),
  ]);
  const standings = new Map<string, PortalStanding>();
  for (const row of invitations) standings.set(row.employee_id!, 'invited');
  for (const row of participants) standings.set(row.employee_id!, 'participant');
  return standings;
}

export async function uninvitedOfImports(db: DataClient, clientId: string, importIds: string[]) {
  const counts = new Map<string, number>();
  if (importIds.length === 0) return counts;
  const [employees, standings] = await Promise.all([
    everyRow(
      (from, to) =>
        db
          .rpc('import_portal_invitees', { p_client_id: clientId, p_import_ids: importIds })
          .select('employee_id, import_id')
          .eq('status', 'active')
          .order('import_id')
          .order('employee_id')
          .range(from, to),
      'uninvited import employees'
    ),
    portalStandings(db, clientId),
  ]);
  for (const { employee_id, import_id } of employees) {
    if (!standings.has(employee_id)) counts.set(import_id, (counts.get(import_id) ?? 0) + 1);
  }
  return counts;
}
