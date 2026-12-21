import type { OrganizationExportKind } from '@ssm-usor/contracts';
import { byRomanianName } from '@ssm-usor/contracts/romanian';

import type { Database } from '../../database.types';
import type { AdminClient } from '../../lib/admin-db';
import { everyRow } from '../../lib/db';
import { printedDay } from '../../lib/romanian';
import { sanitizeFileName, sanitizeFolderName } from './archive/names';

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

const clientFolderMaxLength = 80;
const archiveFileOrgMaxLength = 100;

export function planClientFolderNames(clients: readonly ExportClientRow[]): Map<string, string> {
  const result = new Map<string, string>();
  const groups = [
    { root: 'Clienți', rows: clients.filter((client) => client.archived_at === null) },
    { root: 'Clienți arhivați', rows: clients.filter((client) => client.archived_at !== null) },
  ] as const;

  for (const group of groups) {
    const sorted = [...group.rows].sort((a, b) =>
      byRomanianName({ id: a.id, name: a.legal_name }, { id: b.id, name: b.legal_name })
    );
    const counts = new Map<string, number>();
    const bases = new Map<string, string>();
    for (const client of sorted) {
      const base = sanitizeFolderName(client.legal_name, { maxLength: clientFolderMaxLength });
      bases.set(client.id, base);
      const key = base.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    const used = new Set<string>();
    for (const client of sorted) {
      const base = bases.get(client.id)!;
      const colliding = (counts.get(base.toLowerCase()) ?? 0) > 1;
      const cui = client.cui?.trim();

      let candidate: string;
      if (colliding && cui) {
        const suffix = ` (${sanitizeFolderName(cui, { maxLength: 24 })})`;
        const prefix = sanitizeFolderName(client.legal_name, {
          maxLength: Math.max(1, clientFolderMaxLength - suffix.length),
        });
        candidate = sanitizeFolderName(`${prefix}${suffix}`, {
          maxLength: clientFolderMaxLength,
          used,
        });
      } else {
        candidate = sanitizeFolderName(client.legal_name, {
          maxLength: clientFolderMaxLength,
          used,
        });
      }

      used.add(candidate.toLowerCase());
      result.set(client.id, `${group.root}/${candidate}`);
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

export function loadClientsForExport(
  db: AdminClient,
  organizationId: string,
  includeArchived: boolean
): Promise<ExportClientRow[]> {
  return everyRow((from, to) => {
    let query = db
      .from('clients')
      .select('id, legal_name, cui, archived_at')
      .eq('organization_id', organizationId)
      .eq('stage', 'client')
      .order('id', { ascending: true })
      .range(from, to);
    if (!includeArchived) query = query.is('archived_at', null);
    return query;
  }, 'load clients for organization export');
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

export function archiveFileName(organizationName: string, readyAt: string) {
  const suffix = ` - arhivă ${printedDay(readyAt)}.zip`;
  const org = sanitizeFolderName(organizationName, { maxLength: archiveFileOrgMaxLength });
  return sanitizeFileName(`${org}${suffix}`, {
    maxLength: archiveFileOrgMaxLength + suffix.length,
  });
}
