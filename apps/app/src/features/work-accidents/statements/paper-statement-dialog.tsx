import { Button } from '@ssm-usor/ui/components/button';
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { useState } from 'react';

import {
  recordPaperWorkAccidentStatement,
  uploadWorkAccidentStatementPaperOriginal,
  type WorkAccidentStatementsResponse,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';

import {
  type StatementCandidate,
  type StatementDetail,
  statementFailure,
} from './statement-format';
import { useStatementsCache } from './statements-cache';

type Who = { kind: 'requested'; statementId: string } | { kind: 'employee'; employeeId: string };
type PaperRole = 'victim' | 'witness' | 'other';

export type PaperStatementDialogProps = {
  clientId: string;
  caseId: string;
  statements: StatementDetail[];
  candidates: StatementCandidate[];
  // Only a scan is missing: the typed text is already recorded.
  original: StatementDetail | null;
  initialEmployeeId?: string;
  open: boolean;
  onClose: () => void;
};

export function PaperStatementDialog(props: PaperStatementDialogProps) {
  return (
    <FormDialog open={props.open} onClose={props.onClose}>
      {props.open && <PaperForm {...props} />}
    </FormDialog>
  );
}

const whoKey = (who: Who) =>
  who.kind === 'requested' ? `s:${who.statementId}` : `e:${who.employeeId}`;

function PaperForm({
  clientId,
  caseId,
  statements,
  candidates,
  original,
  initialEmployeeId,
  onClose,
}: PaperStatementDialogProps) {
  const { request } = useApi();
  const cache = useStatementsCache(clientId, caseId);
  const requested = statements.filter((statement) => statement.state === 'requested');
  const options: { who: Who; label: string; victimId: string | null }[] = [
    ...requested.map((statement) => ({
      who: { kind: 'requested' as const, statementId: statement.id },
      label: `${statement.declarantName} (cerută)`,
      victimId: statement.victimId,
    })),
    ...candidates
      .filter((candidate) => !requested.some((s) => s.employeeId === candidate.employeeId))
      .map((candidate) => ({
        who: { kind: 'employee' as const, employeeId: candidate.employeeId },
        label: `${candidate.name}, ${candidate.jobTitle}`,
        victimId: candidate.victimId,
      })),
  ];
  const [whoValue, setWhoValue] = useState(() => {
    const pending = requested.find((statement) => statement.employeeId === initialEmployeeId);
    if (pending) return `s:${pending.id}`;
    if (initialEmployeeId) return `e:${initialEmployeeId}`;
    return options[0] ? whoKey(options[0].who) : '';
  });
  const [role, setRole] = useState<PaperRole>('witness');
  const [text, setText] = useState('');
  const [pages, setPages] = useState('1');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useHoldOpen(busy);

  const chosen = options.find((option) => whoKey(option.who) === whoValue) ?? null;
  const pageCount = Number(pages);
  const valid = original
    ? file !== null
    : chosen !== null && text.trim() !== '' && Number.isInteger(pageCount) && pageCount >= 1;

  const store = (list: WorkAccidentStatementsResponse) => void cache.store(list);

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      let statementId = original?.id ?? null;
      if (!original && chosen) {
        const before = new Set(statements.map((statement) => statement.id));
        const list = await recordPaperWorkAccidentStatement(
          clientId,
          caseId,
          chosen.who.kind === 'requested'
            ? {
                statementId: chosen.who.statementId,
                declarant: null,
                role: null,
                victimId: null,
                statementText: text.trim(),
                pageCount,
              }
            : {
                statementId: null,
                declarant: { type: 'employee', employeeId: chosen.who.employeeId },
                role,
                victimId: role === 'victim' ? chosen.victimId : null,
                statementText: text.trim(),
                pageCount,
              },
          request
        );
        store(list);
        statementId =
          chosen.who.kind === 'requested'
            ? chosen.who.statementId
            : (list.statements.find((statement) => !before.has(statement.id))?.id ?? null);
      }
      if (file && statementId) {
        store(
          await uploadWorkAccidentStatementPaperOriginal(
            clientId,
            caseId,
            statementId,
            file,
            { fileName: file.name },
            request
          )
        );
      }
      onClose();
    } catch (cause) {
      setFailure(statementFailure(cause, 'Nu am putut salva declarația. Încearcă din nou.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent data-testid="paper-statement-dialog" className="sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>
          {original
            ? `Originalul declarației lui ${original.declarantName}`
            : 'Declarație pe hârtie'}
        </DialogTitle>
        <DialogDescription>
          {original
            ? 'Încarcă scanarea declarației semnate de mână.'
            : 'Scrie textul de pe declarația semnată de mână. Din el facem copia conformă pe care o certifică un membru al comisiei.'}
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="grid gap-4">
        {!original && (
          <>
            <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
              <div className="grid gap-1.5">
                <Label htmlFor="paper-statement-who">Cine a dat-o</Label>
                <NativeSelect
                  id="paper-statement-who"
                  data-testid="paper-statement-who"
                  value={whoValue}
                  onChange={(event) => setWhoValue(event.target.value)}
                >
                  {options.map((option) => (
                    <NativeSelectOption key={whoKey(option.who)} value={whoKey(option.who)}>
                      {option.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              {chosen?.who.kind === 'employee' && (
                <div className="grid gap-1.5">
                  <Label htmlFor="paper-statement-role">Rolul</Label>
                  <NativeSelect
                    id="paper-statement-role"
                    value={role}
                    onChange={(event) => setRole(event.target.value as PaperRole)}
                  >
                    {chosen.victimId && (
                      <NativeSelectOption value="victim">Persoana accidentată</NativeSelectOption>
                    )}
                    <NativeSelectOption value="witness">Martor</NativeSelectOption>
                    <NativeSelectOption value="other">Altă persoană</NativeSelectOption>
                  </NativeSelect>
                </div>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="paper-statement-text">Textul declarației</Label>
              <Textarea
                id="paper-statement-text"
                data-testid="paper-statement-text"
                rows={8}
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            </div>
            <div className="grid w-40 gap-1.5">
              <Label htmlFor="paper-statement-pages">Câte pagini are</Label>
              <Input
                id="paper-statement-pages"
                data-testid="paper-statement-pages"
                type="number"
                min={1}
                max={99}
                value={pages}
                onChange={(event) => setPages(event.target.value)}
              />
            </div>
          </>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="paper-statement-file">
            {original ? 'Scanarea' : 'Scanarea originalului (o poți adăuga și mai târziu)'}
          </Label>
          <Input
            id="paper-statement-file"
            data-testid="paper-statement-file"
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </div>
        {failure && (
          <Notice variant="destructive" data-testid="paper-statement-error">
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
          data-testid="paper-statement-save"
          disabled={busy || !valid}
          onClick={() => void save()}
        >
          {busy ? 'Se salvează…' : 'Salvează'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
