import { listPlans, pdfName, pdfPath } from '../../evacuation-plans/rows';
import type { OrganizationExportQueueDeps } from '../queue';
import type { ArchiveFileSource, SliceExport, SliceListing } from '../slice-source';
import { dateOf, type PathRegistry } from './paths';

export async function collectClientEvacuationPlans(
  deps: OrganizationExportQueueDeps,
  paths: PathRegistry,
  clientPrefix: string,
  clientId: string,
  exportRow: SliceExport
): Promise<SliceListing> {
  const plans = await listPlans(deps.db, clientId);
  if (plans.length === 0) return { files: [], omissions: [] };

  const folderPath = `${clientPrefix}/Planuri de evacuare`;
  const files: ArchiveFileSource[] = plans.map((plan, index) => {
    const storagePath = pdfPath(plan);
    return {
      path: paths.file(folderPath, pdfName(plan, index + 1)),
      size: null,
      modifiedAt: dateOf(plan.updated_at, exportRow.requestedAt),
      read: () => deps.files.readDocument(storagePath),
    };
  });

  return { files, omissions: [] };
}
