import type { OrganizationExportKind } from '@ssm-usor/contracts';

import type { OrganizationExportQueueDeps } from './queue';

export type ArchiveFileSource = {
  key: string;
  path: string;
  size: number | null;
  maxBytes?: number;
  modifiedAt: Date;
  read: (reportOmission?: (omission: string) => void) => Promise<Uint8Array>;
};

export type SliceListing = {
  files: ArchiveFileSource[];
  omissions: string[];
  folders?: Record<string, string>;
};

export type SliceCursor = {
  afterKey: string;
  folders?: Record<string, string>;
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
};

export type SliceListingContext = {
  afterKey?: string;
  folders?: Readonly<Record<string, string>>;
  existingPaths?: readonly string[];
};

export type ListSliceFiles = (
  deps: OrganizationExportQueueDeps,
  target: SliceTarget,
  exportRow: SliceExport,
  context?: SliceListingContext
) => Promise<SliceListing>;

export function compareArchiveFileKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
