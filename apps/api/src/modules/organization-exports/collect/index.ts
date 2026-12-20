import { fromDatabaseError } from '../../../lib/db';
import { hasClientLevelKind } from '../planning';
import type { OrganizationExportQueueDeps } from '../queue';
import type {
  ArchiveFileSource,
  ListSliceFiles,
  SliceExport,
  SliceListing,
  SliceTarget,
} from '../slice-source';
import { collectClientDocuments } from './documents';
import { collectClientEmployees } from './employees';
import { collectClientEvacuationPlans } from './evacuation-plans';
import { collectInvoices } from './invoices';
import { collectItmReports } from './itm-reports';
import { collectLibrary } from './library';
import { collectOffers } from './offers';
import { PathRegistry } from './paths';
import { collectClientUploadedFiles } from './uploaded-files';
import { collectClientWorkAccidents } from './work-accidents';

const clientFolderMaxLength = 80;

async function listClientSlice(
  deps: OrganizationExportQueueDeps,
  target: SliceTarget,
  exportRow: SliceExport
): Promise<SliceListing> {
  if (!target.clientId || !hasClientLevelKind(exportRow.kinds)) {
    return { files: [], omissions: [] };
  }

  const { data: client, error } = await deps.db
    .from('clients')
    .select('id, legal_name, stage, archived_at')
    .eq('id', target.clientId)
    .eq('organization_id', exportRow.organizationId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'read client for organization export');

  if (!client || client.stage !== 'client') return { files: [], omissions: [] };
  if (client.archived_at !== null && !exportRow.includeArchived) {
    return { files: [], omissions: [] };
  }

  const paths = new PathRegistry();
  const rootFolder = client.archived_at !== null ? 'Clienți arhivați' : 'Clienți';
  const clientPrefix = paths.folder(
    rootFolder,
    target.folderName ?? client.legal_name,
    clientFolderMaxLength
  );

  const selected = new Set(exportRow.kinds);
  const files: ArchiveFileSource[] = [];
  const omissions: string[] = [];

  if (selected.has('client_documentation')) {
    const result = await collectClientDocuments(deps, paths, clientPrefix, client.id, exportRow);
    files.push(...result.files);
    omissions.push(...result.omissions);
  }

  let claimedClientFileIds = new Set<string>();
  if (selected.has('employees')) {
    const result = await collectClientEmployees(deps, paths, clientPrefix, client.id, exportRow);
    files.push(...result.files);
    omissions.push(...result.omissions);
    claimedClientFileIds = result.claimedClientFileIds;
  }

  if (selected.has('uploaded_files')) {
    const result = await collectClientUploadedFiles(
      deps,
      paths,
      clientPrefix,
      client.id,
      exportRow,
      claimedClientFileIds
    );
    files.push(...result.files);
    omissions.push(...result.omissions);
  }

  if (selected.has('work_accidents')) {
    const result = await collectClientWorkAccidents(
      deps,
      paths,
      clientPrefix,
      client.id,
      exportRow
    );
    files.push(...result.files);
    omissions.push(...result.omissions);
  }

  if (selected.has('evacuation_plans')) {
    const result = await collectClientEvacuationPlans(
      deps,
      paths,
      clientPrefix,
      client.id,
      exportRow
    );
    files.push(...result.files);
    omissions.push(...result.omissions);
  }

  return { files, omissions };
}

export const listSliceFiles: ListSliceFiles = async (deps, target, exportRow) => {
  const selected = new Set(exportRow.kinds);
  const paths = new PathRegistry();

  switch (target.sliceKind) {
    case 'client':
      return listClientSlice(deps, target, exportRow);
    case 'library':
      return selected.has('library')
        ? collectLibrary(deps, paths, exportRow)
        : { files: [], omissions: [] };
    case 'itm_reports':
      return selected.has('itm_reports')
        ? collectItmReports(deps, paths, exportRow)
        : { files: [], omissions: [] };
    case 'invoices':
      return selected.has('invoices')
        ? collectInvoices(deps, paths, exportRow)
        : { files: [], omissions: [] };
    case 'offers':
      return selected.has('offers')
        ? collectOffers(deps, paths, exportRow)
        : { files: [], omissions: [] };
  }
};
