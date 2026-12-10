import type { ItmReport, ItmReportRow } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { useUpdateItmReport } from './api';
import { reportFailure } from './failures';

export function AddClientDialog({
  report,
  candidates,
  open,
  onClose,
}: {
  report: ItmReport;
  candidates: readonly ItmReportRow[];
  open: boolean;
  onClose: () => void;
}) {
  const update = useUpdateItmReport(report.semester);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = update.isPending;

  function close() {
    if (busy) return;
    setFailure(null);
    onClose();
  }

  async function include(row: ItmReportRow) {
    setFailure(null);
    try {
      await update.mutateAsync({ rows: [{ clientId: row.clientId, inclusion: 'include' }] });
      onClose();
    } catch (cause) {
      setFailure(reportFailure(cause, 'Nu am putut adăuga clientul. Încearcă din nou.'));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent
        showCloseButton={!busy}
        data-testid="itm-report-add-dialog"
        className="sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>Adaugă un client</DialogTitle>
          <DialogDescription>
            Clienții pe care aplicația nu i-a pus în raport. Adaugă-l pe cel pentru care ai lucrat
            în semestru.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-2">
          <ul className="grid text-sm">
            {candidates.map((row) => (
              <li
                key={row.clientId}
                data-testid="itm-report-add-candidate"
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-row-rule py-3 first:border-t-0"
              >
                <span className="min-w-0">
                  <span className="block font-medium">{row.cells.beneficiary.value}</span>
                  <span className="block text-muted-foreground">{row.inclusionSource}</span>
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="max-sm:w-full"
                  disabled={busy}
                  onClick={() => void include(row)}
                >
                  <Plus aria-hidden="true" />
                  Adaugă
                </Button>
              </li>
            ))}
          </ul>
        </DialogBody>
        {failure && (
          <Notice variant="destructive" data-testid="itm-report-add-error">
            {failure}
          </Notice>
        )}
        <DialogFooter className="mt-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={close}>
            Închide
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
