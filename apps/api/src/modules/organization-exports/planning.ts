import type { OrganizationExportKind } from '@ssm-usor/contracts';
import { byRomanianName } from '@ssm-usor/contracts/romanian';

import type { Database } from '../../database.types';
import type { AdminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import { printedDay } from '../../lib/romanian';

export const clientLevelExportKinds = [
  'client_documentation',
  'employees',
  'uploaded_files',
  'work_accidents',
  'evacuation_plans',
] as const satisfies readonly OrganizationExportKind[];

export const organizationLevelExportKinds = [
  'library',
  'itm_reports',
  'invoices',
  'offers',
] as const satisfies readonly OrganizationExportKind[];

export type OrganizationExportSliceKind =
  Database['public']['Enums']['organization_export_slice_kind'];

export type ExportClientRow = {
  id: string;
  legal_name: string;
  cui: string | null;
  archived_at: string | null;
};

export type PlannedExportPart = {
  slice_kind: OrganizationExportSliceKind;
  client_id: string | null;
  folder_name: string | null;
  part_order: number;
};

export type CreatedExportPart = PlannedExportPart & { id: string };

const clientFolderMaxLength = 80;
const archiveFileOrgMaxLength = 100;
const pageSize = 1000;
const insertBatchSize = 500;

export function sanitizePathSegment(raw: string, maxLength = clientFolderMaxLength) {
  const cleaned = raw
    .replace(/[–—]/g, '-')
    // Characters Windows refuses in file and folder names, plus ASCII control characters.
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  const cut = cleaned.slice(0, maxLength).replace(/[. ]+$/g, '');
  return cut || 'Fără nume';
}

function fitWithSuffix(base: string, suffix: string, maxLength: number) {
  const room = Math.max(1, maxLength - suffix.length);
  const trimmed = base.slice(0, room).replace(/[. ]+$/g, '');
  return `${trimmed || 'Fără nume'}${suffix}`;
}

export function planClientFolderNames(clients: readonly ExportClientRow[]): Map<string, string> {
  const result = new Map<string, string>();
  const groups = [
    clients.filter((client) => client.archived_at === null),
    clients.filter((client) => client.archived_at !== null),
  ];

  for (const group of groups) {
    const sorted = [...group].sort((a, b) =>
      byRomanianName({ id: a.id, name: a.legal_name }, { id: b.id, name: b.legal_name })
    );
    const bases = new Map<string, string>();
    const counts = new Map<string, number>();
    for (const client of sorted) {
      const base = sanitizePathSegment(client.legal_name, clientFolderMaxLength);
      bases.set(client.id, base);
      const key = base.toLocaleLowerCase('ro');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    const used = new Set<string>();
    for (const client of sorted) {
      const base = bases.get(client.id)!;
      const colliding = (counts.get(base.toLocaleLowerCase('ro')) ?? 0) > 1;
      const cui = client.cui?.trim();
      let candidate =
        colliding && cui
          ? fitWithSuffix(base, ` (${sanitizePathSegment(cui, 24)})`, clientFolderMaxLength)
          : base;

      if (used.has(candidate.toLocaleLowerCase('ro'))) {
        for (let n = 2; ; n += 1) {
          const numbered = fitWithSuffix(candidate, ` (${n})`, clientFolderMaxLength);
          if (!used.has(numbered.toLocaleLowerCase('ro'))) {
            candidate = numbered;
            break;
          }
        }
      }

      used.add(candidate.toLocaleLowerCase('ro'));
      result.set(client.id, candidate);
    }
  }

  return result;
}

export function hasClientLevelKind(kinds: readonly OrganizationExportKind[]) {
  const selected = new Set(kinds);
  return clientLevelExportKinds.some((kind) => selected.has(kind));
}

export function planExportParts(
  clients: readonly ExportClientRow[],
  kinds: readonly OrganizationExportKind[]
): PlannedExportPart[] {
  const parts: PlannedExportPart[] = [];
  let order = 0;

  if (hasClientLevelKind(kinds)) {
    const orderedClients = [...clients].sort((a, b) => {
      const aArchived = a.archived_at !== null ? 1 : 0;
      const bArchived = b.archived_at !== null ? 1 : 0;
      if (aArchived !== bArchived) return aArchived - bArchived;
      return byRomanianName({ id: a.id, name: a.legal_name }, { id: b.id, name: b.legal_name });
    });
    const folderNames = planClientFolderNames(orderedClients);
    for (const client of orderedClients) {
      parts.push({
        slice_kind: 'client',
        client_id: client.id,
        folder_name: folderNames.get(client.id)!,
        part_order: order++,
      });
    }
  }

  const selected = new Set(kinds);
  for (const kind of organizationLevelExportKinds) {
    if (selected.has(kind)) {
      parts.push({
        slice_kind: kind,
        client_id: null,
        folder_name: null,
        part_order: order++,
      });
    }
  }

  return parts;
}

export async function loadClientsForExport(
  db: AdminClient,
  organizationId: string,
  includeArchived: boolean
): Promise<ExportClientRow[]> {
  const rows: ExportClientRow[] = [];
  for (let from = 0; ; from += pageSize) {
    let query = db
      .from('clients')
      .select('id, legal_name, cui, archived_at')
      .eq('organization_id', organizationId)
      .eq('stage', 'client')
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);
    if (!includeArchived) query = query.is('archived_at', null);
    const { data, error } = await query;
    if (error) throw fromDatabaseError(error, 'load clients for organization export');
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

export async function planExportPartsForOrganization(
  db: AdminClient,
  organizationId: string,
  kinds: readonly OrganizationExportKind[],
  includeArchived: boolean
): Promise<PlannedExportPart[]> {
  const clients = hasClientLevelKind(kinds)
    ? await loadClientsForExport(db, organizationId, includeArchived)
    : [];
  return planExportParts(clients, kinds);
}

export async function createPlannedExportParts(
  db: AdminClient,
  exportId: string,
  organizationId: string,
  kinds: readonly OrganizationExportKind[],
  includeArchived: boolean
): Promise<CreatedExportPart[]> {
  const planned = await planExportPartsForOrganization(db, organizationId, kinds, includeArchived);
  if (planned.length === 0) return [];

  const created: CreatedExportPart[] = [];
  for (let start = 0; start < planned.length; start += insertBatchSize) {
    const batch = planned.slice(start, start + insertBatchSize).map((part) => ({
      export_id: exportId,
      organization_id: organizationId,
      slice_kind: part.slice_kind,
      client_id: part.client_id,
      folder_name: part.folder_name,
      part_order: part.part_order,
    }));
    const { data, error } = await db
      .from('organization_export_parts')
      .insert(batch)
      .select('id, slice_kind, client_id, folder_name, part_order');
    if (error) throw fromDatabaseError(error, 'insert organization export parts');
    created.push(...data);
  }
  return created.sort((a, b) => a.part_order - b.part_order);
}

export function archiveFileName(organizationName: string, readyAt: string) {
  return `${sanitizePathSegment(organizationName, archiveFileOrgMaxLength)} - arhivă ${printedDay(readyAt)}.zip`;
}
