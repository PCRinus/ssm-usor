import type { ItmReportDocument } from '@ssm-usor/contracts';

import type { DataClient } from '../../lib/db';
import type { PdfConverter } from '../../lib/pdf';

export type ItmReportRenderServices = {
  db: DataClient;
  readTemplate: (storagePath: string) => Promise<Uint8Array>;
  // Null where no converter is configured; only `pdf` output needs it.
  pdf: PdfConverter | null;
};

export type RenderedItmReport = {
  bytes: Uint8Array;
  fileName: string;
  contentType: string;
};

/** `file` is the format's own file, .docx or .xlsx (`itmReportFormatRules`); `pdf` the same pages as a PDF. */
export type RenderItmReport = (
  document: ItmReportDocument,
  output: 'file' | 'pdf',
  services: ItmReportRenderServices
) => Promise<RenderedItmReport>;

export const renderItmReport: RenderItmReport = () => {
  throw new Error('ITM report rendering is not built yet');
};
