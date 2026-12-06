import { countOf } from '@ssm-usor/contracts';
import { Notice } from '@ssm-usor/ui/components/notice';
import { getRouteApi } from '@tanstack/react-router';
import { Receipt } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';

import { getBillingInvoicePdf } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { keepOpener } from '@/app/opener';
import { DataTable } from '@/components/data-table/data-table';
import { EmptyState, ListEmpty } from '@/components/empty-state';
import { HelpLink } from '@/components/help-link';
import { ListCount } from '@/components/list-card-header';

import { billingErrorMessage } from './billing-errors';
import { invoiceColumns } from './invoice-columns';
import {
  defaultInvoiceSort,
  type Invoice,
  type InvoiceSort,
  type InvoiceSortKey,
  sortInvoices,
} from './invoice-list';
import { leaveFor } from './leave';

const route = getRouteApi('/_authenticated/organizatie/abonament/');

const rowKey = (invoice: Invoice) => invoice.stripeInvoiceId;

export function InvoicesCard({
  invoices,
  vatPayer,
  emptyText,
}: {
  invoices: Invoice[];
  vatPayer: boolean;
  emptyText: string;
}) {
  const { request } = useApi();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sort: InvoiceSort = {
    sort: search.sort ?? defaultInvoiceSort.sort,
    order: search.order ?? defaultInvoiceSort.order,
  };
  const rows = useMemo(
    () => sortInvoices(invoices, { sort: sort.sort, order: sort.order }),
    [invoices, sort.sort, sort.order]
  );

  // A tab opened after the link arrives would be taken for a popup and blocked, so it opens on
  // the click and is pointed at the PDF once the link is there.
  const open = useCallback(
    async (invoice: Invoice) => {
      setError(null);
      setOpening(invoice.stripeInvoiceId);
      const tab = window.open('', '_blank');
      if (tab) tab.opener = null;
      try {
        const link = await getBillingInvoicePdf(invoice.stripeInvoiceId, request);
        if (tab) tab.location.href = link.url;
        else leaveFor(link.url);
      } catch (cause) {
        tab?.close();
        setError(billingErrorMessage(cause));
      } finally {
        setOpening(null);
      }
    },
    [request]
  );

  const columns = useMemo(
    () => invoiceColumns({ invoices, vatPayer, opening, onOpen: (invoice) => void open(invoice) }),
    [invoices, vatPayer, opening, open]
  );

  const empty = invoices.length === 0;

  return (
    <section
      data-testid="invoices-card"
      aria-labelledby="invoices-title"
      className="grid min-w-0 gap-3"
    >
      <div className="flex min-h-9 items-center gap-3">
        <div className="flex items-center gap-1">
          <h2
            id="invoices-title"
            data-slot="section-card-title"
            className="text-lg leading-snug font-semibold"
          >
            Facturi
          </h2>
          <HelpLink topic="organizatie.plata-si-facturi" label="Ajutor: plată și facturi" />
        </div>
        {!empty && (
          <ListCount testId="invoices-count">
            {countOf(invoices.length, 'factură', 'facturi')}
          </ListCount>
        )}
      </div>
      <div className="min-w-0 overflow-hidden rounded-lg border bg-card">
        {error && (
          <div className="border-b px-4 py-3 sm:px-5">
            <Notice variant="destructive">{error}</Notice>
          </div>
        )}
        {empty ? (
          <ListEmpty className="py-8">
            <EmptyState icon={Receipt} title="Nicio factură încă" data-testid="invoices-empty">
              {emptyText}
            </EmptyState>
          </ListEmpty>
        ) : (
          <DataTable
            testId="invoices-table"
            rowTestId="invoice-row"
            label="Facturi"
            columns={columns}
            data={rows}
            rowKey={rowKey}
            status="success"
            sort={sort}
            onSortChange={(next) =>
              void navigate({
                state: keepOpener,
                replace: true,
                resetScroll: false,
                search: (prev) => ({
                  ...prev,
                  sort:
                    next.sort === defaultInvoiceSort.sort
                      ? undefined
                      : (next.sort as InvoiceSortKey),
                  order: next.order === defaultInvoiceSort.order ? undefined : next.order,
                }),
              })
            }
            empty={null}
          />
        )}
      </div>
    </section>
  );
}
