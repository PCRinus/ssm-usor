import { listPlans, pdfName, pdfPath } from '../../evacuation-plans/rows';
import type { OrganizationExportQueueDeps } from '../queue';
import type { ArchiveFileSource, SliceExport, SliceListing } from '../slice-source';
import { dateOf, documentsBucketMaxBytes, type PathRegistry, shouldSkipKey } from './paths';

export async function collectClientEvacuationPlans(
  deps: OrganizationExportQueueDeps,
  paths: PathRegistry,
  clientPrefix: string,
  clientId: string,
  exportRow: SliceExport,
  afterKey?: string
): Promise<SliceListing> {
  const plans = await listPlans(deps.db, clientId);
  if (plans.length === 0) return { files: [], omissions: [] };

  const folderPath = `${clientPrefix}/Planuri de evacuare`;
  const files: ArchiveFileSource[] = [];
  for (const [index, plan] of plans.entries()) {
    const key = `client_evacuation_plans:${plan.id}:pdf`;
    if (shouldSkipKey(key, afterKey)) continue;
    const storagePath = pdfPath(plan);
    files.push({
      key,
      path: paths.file(folderPath, pdfName(plan, index + 1)),
      size: null,
      maxBytes: documentsBucketMaxBytes,
      modifiedAt: dateOf(plan.updated_at, exportRow.requestedAt),
      read: () => deps.files.readDocument(storagePath, documentsBucketMaxBytes),
    });
  }

  return { files, omissions: [] };
}
