import type { Database } from '../../../database.types';
import { everyRow, fromDatabaseError } from '../../../lib/db';
import { readServiceContractRow } from '../../documents/rows';
import type { OrganizationExportQueueDeps } from '../queue';
import type { ArchiveFileSource, SliceExport, SliceListing } from '../slice-source';
import {
  boundedReadLimit,
  clientFilesBucketMaxBytes,
  dateOf,
  type PathRegistry,
  shouldSkipKey,
} from './paths';
import { collectServiceContractFiles, type ContractMeta } from './service-contract';

type ClientFileRow = Pick<
  Database['public']['Tables']['client_files']['Row'],
  'id' | 'employee_id' | 'original_file_name' | 'storage_path' | 'size_bytes' | 'updated_at'
> & {
  employees: {
    status: Database['public']['Enums']['employee_status'];
    archived_at: string | null;
  } | null;
};

export async function collectClientUploadedFiles(
  deps: OrganizationExportQueueDeps,
  paths: PathRegistry,
  clientPrefix: string,
  clientId: string,
  exportRow: SliceExport,
  excludedClientFileIds: ReadonlySet<string>,
  afterKey?: string
): Promise<SliceListing> {
  const [clientFiles, contractMetaResult, contractDocument] = await Promise.all([
    everyRow(
      (from, to) =>
        deps.db
          .from('client_files')
          .select(
            'id, employee_id, original_file_name, storage_path, size_bytes, updated_at, employees(status, archived_at)'
          )
          .eq('organization_id', exportRow.organizationId)
          .eq('client_id', clientId)
          .order('created_at')
          .order('id')
          .range(from, to)
          .returns<ClientFileRow[]>(),
      'list client files for export'
    ),
    deps.db
      .from('service_contracts')
      .select('contract_number, contract_date')
      .eq('organization_id', exportRow.organizationId)
      .eq('client_id', clientId)
      .maybeSingle(),
    readServiceContractRow(deps.db, clientId),
  ]);
  if (contractMetaResult.error) {
    throw fromDatabaseError(contractMetaResult.error, 'read service contract for export');
  }

  const folderPath = `${clientPrefix}/Fișiere`;
  const files: ArchiveFileSource[] = [];

  for (const row of clientFiles) {
    if (excludedClientFileIds.has(row.id)) continue;
    if (row.employee_id && row.employees) {
      if (row.employees.archived_at !== null) continue;
      if (!exportRow.includeArchived && row.employees.status !== 'active') continue;
    }
    const key = `client_files:${row.id}`;
    if (shouldSkipKey(key, afterKey)) continue;
    const storagePath = row.storage_path;
    const readLimit = boundedReadLimit(row.size_bytes, clientFilesBucketMaxBytes);
    files.push({
      key,
      path: paths.file(folderPath, row.original_file_name),
      size: row.size_bytes,
      maxBytes: readLimit,
      modifiedAt: dateOf(row.updated_at, exportRow.requestedAt),
      read: () => deps.files.readClientFile(storagePath, readLimit),
    });
  }

  const contractMeta: ContractMeta | null = contractMetaResult.data;
  files.push(
    ...collectServiceContractFiles(
      deps,
      paths,
      folderPath,
      contractDocument,
      contractMeta,
      exportRow.requestedAt,
      afterKey
    )
  );

  return { files, omissions: [] };
}
