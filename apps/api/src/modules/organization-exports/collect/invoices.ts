import type { Database } from '../../../database.types';
import { everyRow } from '../../../lib/db';
import { printedDay } from '../../../lib/romanian';
import type { OrganizationExportQueueDeps } from '../queue';
import type { ArchiveFileSource, SliceExport, SliceListing } from '../slice-source';
import { billingInvoicesBucketMaxBytes, dateOf, type PathRegistry, shouldSkipKey } from './paths';

type InvoiceExportRow = Pick<
  Database['public']['Tables']['billing_invoices']['Row'],
  | 'stripe_invoice_id'
  | 'kind'
  | 'oblio_series'
  | 'oblio_number'
  | 'issued_at'
  | 'pdf_path'
  | 'created_at'
>;

function omissionLabel(row: InvoiceExportRow): string {
  const docKind = row.kind === 'proforma' ? 'Proforma' : 'Factura';
  if (row.oblio_series && row.oblio_number) {
    return `${docKind} ${row.oblio_series}-${row.oblio_number}: PDF-ul nu este salvat încă.`;
  }
  return `${docKind} din ${printedDay(row.issued_at ?? row.created_at)}: PDF-ul nu este salvat încă.`;
}

export async function collectInvoices(
  deps: OrganizationExportQueueDeps,
  paths: PathRegistry,
  exportRow: SliceExport,
  afterKey?: string
): Promise<SliceListing> {
  const rows = await everyRow(
    (from, to) =>
      deps.db
        .from('billing_invoices')
        .select(
          'stripe_invoice_id, kind, oblio_series, oblio_number, issued_at, pdf_path, created_at'
        )
        .eq('organization_id', exportRow.organizationId)
        .order('created_at')
        .order('stripe_invoice_id')
        .range(from, to)
        .returns<InvoiceExportRow[]>(),
    'list billing invoices for export'
  );

  const files: ArchiveFileSource[] = [];
  const omissions: string[] = [];

  for (const row of rows) {
    if (!row.pdf_path) {
      omissions.push(omissionLabel(row));
      continue;
    }
    const key = `billing_invoices:${row.stripe_invoice_id}:pdf`;
    if (shouldSkipKey(key, afterKey)) continue;
    const pdfPath = row.pdf_path;
    const rawName = pdfPath.split('/').pop() || `${row.stripe_invoice_id}.pdf`;
    files.push({
      key,
      path: paths.file('Facturi', rawName),
      size: null,
      maxBytes: billingInvoicesBucketMaxBytes,
      modifiedAt: dateOf(row.issued_at ?? row.created_at, exportRow.requestedAt),
      read: () => deps.files.readBillingInvoice(pdfPath, billingInvoicesBucketMaxBytes),
    });
  }

  return { files, omissions };
}
