import type { EvacuationPlanSummary } from '@ssm-usor/contracts';
import { evacuationPaperFormatSchema } from '@ssm-usor/evacuation-plan/schema';
import type { QueryData } from '@supabase/supabase-js';

import { type DataClient, everyRow, fromDatabaseError } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import { fileNameOf } from '../../lib/text';

export const planColumns =
  'id, organization_id, client_id, workplace_id, level_title, paper_format, posting_points, version, updated_at, pdf_path, clients(legal_name, stage, archived_at), client_workplaces(name, locality, archived_at, kind, office_has_activity)';

const plans = (db: DataClient) => db.from('client_evacuation_plans').select(planColumns);
export type PlanRow = QueryData<ReturnType<typeof plans>>[number];

export function listPlans(db: DataClient, clientId?: string) {
  return everyRow((from, to) => {
    const query = plans(db).order('updated_at', { ascending: false }).order('id').range(from, to);
    return clientId ? query.eq('client_id', clientId) : query;
  }, 'list evacuation plans');
}

export function clientPlanInventory(db: DataClient, clientId: string) {
  return everyRow(
    (from, to) =>
      db
        .from('client_evacuation_plans')
        .select(`${planColumns}, symbols:scene->symbols`)
        .eq('client_id', clientId)
        .order('updated_at', { ascending: false })
        .order('id')
        .range(from, to),
    'list evacuation plans with linked symbols'
  );
}

export async function readPlan(db: DataClient, id: string) {
  const { data, error } = await plans(db).eq('id', id).maybeSingle();
  if (error) throw fromDatabaseError(error, 'read evacuation plan');
  if (!data) throw new ApiError('not_found');
  return data;
}

export function activeFixedSpace(workplace: PlanRow['client_workplaces']) {
  return (
    !workplace.archived_at && workplace.kind === 'fixed_space' && workplace.office_has_activity
  );
}

export function summary(row: PlanRow, writable: boolean): EvacuationPlanSummary {
  const { clients: client, client_workplaces: workplace } = row;
  const archived = Boolean(client.archived_at || workplace.archived_at);
  return {
    id: row.id,
    clientId: row.client_id,
    clientName: client.legal_name,
    workplaceId: row.workplace_id,
    workplaceName: workplace.name,
    locality: workplace.locality,
    archived,
    editable: writable && !archived && client.stage === 'client' && activeFixedSpace(workplace),
    levelTitle: row.level_title,
    paperFormat: evacuationPaperFormatSchema.parse(row.paper_format),
    postingPoints: row.posting_points,
    version: row.version,
    updatedAt: row.updated_at,
  };
}

export function pdfFolder(
  organizationId: string,
  clientId: string,
  workplaceId: string,
  planId: string
) {
  return `${organizationId}/${clientId}/evacuation-plans/${workplaceId}/${planId}/`;
}

export function pdfPath(row: PlanRow) {
  const folder = pdfFolder(row.organization_id, row.client_id, row.workplace_id, row.id);
  if (
    !row.pdf_path.startsWith(folder) ||
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$/.test(row.pdf_path.slice(folder.length))
  ) {
    throw new ApiError('internal_error', 'Invalid evacuation plan PDF path.');
  }
  return row.pdf_path;
}

export function pdfName(row: PlanRow, number?: number) {
  const parts = [row.client_workplaces.name, row.level_title].map((part) =>
    Array.from(fileNameOf(part).replace(/\p{Cc}/gu, ''))
      .slice(0, 40)
      .join('')
  );
  const title = number ? `Plan de evacuare ${number}` : 'Plan de evacuare';
  return [title, ...parts].filter(Boolean).join(' - ') + '.pdf';
}
