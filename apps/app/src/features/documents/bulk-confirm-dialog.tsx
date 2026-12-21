import type { ClientDocumentJobAction, DocumentSet } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { RefreshCw, Stamp } from 'lucide-react';

import { bulkConfirmCopy, type PackBulkSummary } from './bulk-pack';

export function BulkConfirmDialog({
  action,
  set,
  summary,
  sectionTitle,
  starting,
  onCancel,
  onConfirm,
}: {
  action: ClientDocumentJobAction | null;
  set: DocumentSet;
  summary: PackBulkSummary;
  sectionTitle?: string;
  starting: boolean;
  onCancel: () => void;
  onConfirm: (action: ClientDocumentJobAction) => void;
}) {
  const copy = action ? bulkConfirmCopy(action, set, summary, sectionTitle) : null;
  const Icon = action === 'update' ? RefreshCw : Stamp;
  return (
    <Dialog open={action !== null} onOpenChange={(open) => !open && !starting && onCancel()}>
      {action && copy && (
        <DialogContent data-testid="pack-bulk-confirm-dialog" className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-lg leading-snug">{copy.title}</DialogTitle>
            <DialogDescription>{copy.lead}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2.5 text-sm leading-relaxed">
            {copy.lines.map((line) => (
              <div key={line.lead} className="grid gap-0.5" data-testid="pack-bulk-confirm-line">
                <p>
                  <b className="font-semibold">{line.lead}</b>
                  {line.rest}
                </p>
                {line.note && <p className="text-xs text-muted-foreground">{line.note}</p>}
              </div>
            ))}
          </div>
          <DialogFooter className="mt-2">
            <Button variant="ghost" disabled={starting} onClick={onCancel}>
              Renunță
            </Button>
            <Button
              data-testid="pack-bulk-confirm"
              disabled={starting}
              onClick={() => onConfirm(action)}
            >
              <Icon aria-hidden="true" />
              {starting ? copy.pendingLabel : copy.confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
