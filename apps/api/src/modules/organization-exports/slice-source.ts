import type { OrganizationExportKind } from '@ssm-usor/contracts';

import type { OrganizationExportQueueDeps } from './queue';

export type ArchiveFileSource = {
  path: string;
  size: number | null;
  modifiedAt: Date;
  read: () => Promise<Uint8Array>;
};

export type SliceListing = {
  files: ArchiveFileSource[];
  omissions: string[];
};

export type SliceTarget = {
  sliceKind: 'client' | 'library' | 'itm_reports' | 'invoices' | 'offers';
  clientId: string | null;
  folderName: string | null;
};

export type SliceExport = {
  id: string;
  organizationId: string;
  kinds: OrganizationExportKind[];
  includeArchived: boolean;
  requestedAt: Date;
  requestedByName: string | null;
};

export type ListSliceFiles = (
  deps: OrganizationExportQueueDeps,
  target: SliceTarget,
  exportRow: SliceExport
) => Promise<SliceListing>;
