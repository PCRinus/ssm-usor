import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Label } from '@ssm-usor/ui/components/label';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { useState } from 'react';

import { voidWorkAccidentStatement } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { FieldMark } from '@/components/form-field';
import { Masked } from '@/components/replay';

import { type StatementDetail, statementFailure } from './statement-format';
import { useStatementsCache } from './statements-cache';

export type VoidStatementDialogProps = {
  clientId: string;
  caseId: string;
  statement: StatementDetail | null;
  onClose: () => void;
};

export function VoidStatementDialog(props: VoidStatementDialogProps) {
  return (
    <FormDialog open={props.statement !== null} onClose={props.onClose}>
      {props.statement && <VoidForm {...props} statement={props.statement} />}
    </FormDialog>
  );
}

function VoidForm({
  clientId,
  caseId,
  statement,
  onClose,
}: VoidStatementDialogProps & { statement: StatementDetail }) {
  const { request } = useApi();
  const cache = useStatementsCache(clientId, caseId);
  const [reason, setReason] = useState('');
  const [again, setAgain] = useState(
    statement.outsideEmployerName === null && statement.role !== 'medical_declaration'
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useHoldOpen(busy);

  async function confirm() {
    if (busy || reason.trim() === '') return;
    setBusy(true);
    setFailure(null);
    try {
      const list = await voidWorkAccidentStatement(
        clientId,
        caseId,
        statement.id,
        { reason: reason.trim(), requestAgain: again },
        request
      );
      void cache.store(list);
      onClose();
    } catch (cause) {
      setFailure(statementFailure(cause, 'Nu am putut anula declarația. Încearcă din nou.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent data-testid="void-statement-dialog" className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>
          Anulezi declarația lui <Masked>{statement.declarantName}</Masked>
        </DialogTitle>
        <DialogDescription>
          Declarația anulată rămâne în istoricul cazului și nu intră în dosar.
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="grid gap-4">
        <div className="grid gap-1.5">
          <Label className="inline" htmlFor="void-statement-reason">
            De ce o anulezi
            <FieldMark mark="required" />
          </Label>
          <Textarea
            id="void-statement-reason"
            required
            data-testid="void-statement-reason"
            rows={3}
            maxLength={4000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        {statement.outsideEmployerName === null && statement.role !== 'medical_declaration' && (
          <Label className="flex items-center gap-3 font-normal">
            <Checkbox
              data-testid="void-statement-again"
              checked={again}
              onCheckedChange={(checked) => setAgain(checked === true)}
            />
            Cere o declarație nouă aceleiași persoane
          </Label>
        )}
        {failure && (
          <Notice variant="destructive" data-testid="void-statement-error">
            {failure}
          </Notice>
        )}
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Renunță
        </Button>
        <Button
          type="button"
          variant="destructive"
          data-testid="void-statement-confirm"
          disabled={busy || reason.trim() === ''}
          onClick={() => void confirm()}
        >
          {busy ? 'Se anulează…' : 'Anulează declarația'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
