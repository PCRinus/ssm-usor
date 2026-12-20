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

const clientFolderMaxLength = 80;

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

  // Request-time planning fixes `Clienți/<name>` or `Clienți arhivați/<name>` in folderName, so
  // continuations never move folders if archived_at changes mid-export.
  const clientPrefix = target.folderName
    ? target.folderName.replace(/^\/+|\/+$/g, '')
    : paths.folder(
        client.archived_at !== null ? 'Clienți arhivați' : 'Clienți',
        client.legal_name,
        clientFolderMaxLength
      );

  const selected = new Set(exportRow.kinds);
  const files: ArchiveFileSource[] = [];
  const omissions: string[] = [];
  const afterKey = context?.afterKey;
  let employeeFolders: Record<string, string> | undefined;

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
    employeeFolders = result.employeeFolders;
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
      afterKey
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
      exportRow,
      afterKey
    );
    files.push(...result.files);
    omissions.push(...result.omissions);
  }

  return sortListing({
    files,
    omissions,
    ...(employeeFolders ? { employeeFolders } : {}),
  });
}

export const listSliceFiles: ListSliceFiles = async (deps, target, exportRow, context) => {
  const selected = new Set(exportRow.kinds);
  const paths = new PathRegistry();
  if (context?.existingPaths && context.existingPaths.length > 0) {
    paths.seedFiles(context.existingPaths);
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
        ? sortListing(await collectOffers(deps, paths, exportRow, afterKey))
        : { files: [], omissions: [] };
  }
};
