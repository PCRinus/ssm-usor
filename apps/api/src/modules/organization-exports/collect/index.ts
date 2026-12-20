import { fromDatabaseError } from '../../../lib/db';
import { hasClientLevelKind } from '../planning';
import type { OrganizationExportQueueDeps } from '../queue';
import {
  type ArchiveFileSource,
  compareArchiveFileKeys,
  type ListSliceFiles,
  type SliceExport,
  type SliceListing,
  type SliceListingContext,
  type SliceTarget,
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

function sortListing(listing: SliceListing): SliceListing {
  listing.files.sort((a, b) => compareArchiveFileKeys(a.key, b.key));
  return listing;
}

async function listClientSlice(
  deps: OrganizationExportQueueDeps,
  target: SliceTarget,
  exportRow: SliceExport,
  paths: PathRegistry,
  context?: SliceListingContext
): Promise<SliceListing> {
  if (!target.clientId || !hasClientLevelKind(exportRow.kinds)) {
    return { files: [], omissions: [] };
  }

  // Request-time planning already filtered archived clients and fixed the root folder in
  // folderName, so a client archived mid-export keeps its slice and folder.
  const { data: client, error } = await deps.db
    .from('clients')
    .select('id, stage')
    .eq('id', target.clientId)
    .eq('organization_id', exportRow.organizationId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'read client for organization export');

  if (!client || client.stage !== 'client') return { files: [], omissions: [] };

  const clientPrefix = target.folderName?.replace(/^\/+|\/+$/g, '');
  if (!clientPrefix) {
    throw new Error(`Client export slice for ${client.id} is missing folderName`);
  }

  const selected = new Set(exportRow.kinds);
  const files: ArchiveFileSource[] = [];
  const omissions: string[] = [];
  const afterKey = context?.afterKey;
  const folders: Record<string, string> = { ...context?.folders };

  if (selected.has('client_documentation')) {
    const result = await collectClientDocuments(
      deps,
      paths,
      clientPrefix,
      client.id,
      exportRow,
      afterKey
    );
    files.push(...result.files);
    omissions.push(...result.omissions);
  }

  let claimedClientFileIds = new Set<string>();
  if (selected.has('employees')) {
    const result = await collectClientEmployees(
      deps,
      paths,
      clientPrefix,
      client.id,
      exportRow,
      context
    );
    files.push(...result.files);
    omissions.push(...result.omissions);
    claimedClientFileIds = result.claimedClientFileIds;
    if (result.folders) Object.assign(folders, result.folders);
  }

  if (selected.has('uploaded_files')) {
    const result = await collectClientUploadedFiles(
      deps,
      paths,
      clientPrefix,
      client.id,
      exportRow,
      claimedClientFileIds,
      afterKey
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
      exportRow,
      context
    );
    files.push(...result.files);
    omissions.push(...result.omissions);
    if (result.folders) Object.assign(folders, result.folders);
  }

  if (selected.has('evacuation_plans')) {
    const result = await collectClientEvacuationPlans(
      deps,
      paths,
      clientPrefix,
      client.id,
      exportRow,
      afterKey
    );
    files.push(...result.files);
    omissions.push(...result.omissions);
  }

  return sortListing({
    files,
    omissions,
    ...(Object.keys(folders).length > 0 ? { folders } : {}),
  });
}

export const listSliceFiles: ListSliceFiles = async (deps, target, exportRow, context) => {
  const selected = new Set(exportRow.kinds);
  const paths = new PathRegistry();
  if (context?.existingPaths && context.existingPaths.length > 0) {
    paths.seedFiles(context.existingPaths);
  }
  if (context?.folders) {
    for (const folderPath of Object.values(context.folders)) {
      paths.reserveFolder(folderPath);
    }
  }
  const afterKey = context?.afterKey;

  switch (target.sliceKind) {
    case 'client':
      return listClientSlice(deps, target, exportRow, paths, context);
    case 'library':
      return selected.has('library')
        ? sortListing(await collectLibrary(deps, paths, exportRow, afterKey))
        : { files: [], omissions: [] };
    case 'itm_reports':
      return selected.has('itm_reports')
        ? sortListing(await collectItmReports(deps, paths, exportRow, afterKey))
        : { files: [], omissions: [] };
    case 'invoices':
      return selected.has('invoices')
        ? sortListing(await collectInvoices(deps, paths, exportRow, afterKey))
        : { files: [], omissions: [] };
    case 'offers':
      return selected.has('offers')
        ? sortListing(await collectOffers(deps, paths, exportRow, context))
        : { files: [], omissions: [] };
  }
};
