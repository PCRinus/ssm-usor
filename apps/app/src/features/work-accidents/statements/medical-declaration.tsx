import { Button } from '@ssm-usor/ui/components/button';
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@ssm-usor/ui/components/dropdown-menu';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { Notice } from '@ssm-usor/ui/components/notice';
import { toast } from '@ssm-usor/ui/lib/toast';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Download, MoreHorizontal, Send, Upload } from 'lucide-react';
import { useState } from 'react';

import {
  getListWorkAccidentStatementsQueryKey,
  recordPaperWorkAccidentStatement,
  requestWorkAccidentStatements,
  resendWorkAccidentStatement,
  uploadWorkAccidentStatementPaperOriginal,
  useListWorkAccidentStatements,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { useHoldOpen } from '@/components/close-guard';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { FormDialog } from '@/components/form-dialog';
import { Masked } from '@/components/replay';

import type { AccidentCase } from '../steps/step-parts';
import { openStatementFile } from './statement-files';
import {
  agreementStandingLines,
  type StatementCandidate,
  type StatementDetail,
  statementFailure,
  statementSmsTrialMessage,
  statementStateClasses,
  statementStateLabels,
  statementWhen,
} from './statement-format';
import { useStatementsCache } from './statements-cache';
import { VoidStatementDialog } from './void-statement-dialog';

type Victim = AccidentCase['victims'][number];

const received = (declaration: StatementDetail) =>
  declaration.state === 'signed' ||
  (declaration.state === 'on_paper' && declaration.files.includes('paper_original'));

export type MedicalDeclarationProps = {
  accident: AccidentCase;
  readOnly: boolean;
  current: boolean;
};

export function MedicalDeclaration({ accident, readOnly, current }: MedicalDeclarationProps) {
  const { request, key } = useApi();
  const clientId = accident.clientId;
  const caseId = accident.id;
  const query = useListWorkAccidentStatements(clientId, caseId, {
    request,
    query: { queryKey: key(getListWorkAccidentStatementsQueryKey(clientId, caseId)) },
  });
  const [asking, setAsking] = useState(false);
  const [paper, setPaper] = useState(false);
  const [voiding, setVoiding] = useState<StatementDetail | null>(null);
  const victim = accident.victims[0];

  if (!victim) return null;
  if (query.isPending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Se încarcă declarația…
      </p>
    );
  }
  if (query.isError) {
    return (
      <p role="alert" className="text-sm">
        Nu am putut încărca declarația.{' '}
        <button
          type="button"
          className="font-medium underline underline-offset-4"
          onClick={() => void query.refetch()}
        >
          Încearcă din nou
        </button>
      </p>
    );
  }

  const declarations = query.data.statements.filter(
    (statement) => statement.role === 'medical_declaration'
  );
  const live = declarations.find((statement) => statement.state !== 'voided') ?? null;
  const voided = declarations.filter((statement) => statement.state === 'voided');
  const candidate =
    victim.person.type === 'employee'
      ? (query.data.candidates.find(
          ({ employeeId }) =>
            victim.person.type === 'employee' && employeeId === victim.person.employeeId
        ) ?? null)
      : null;
  const leading = current && !readOnly;

  return (
    <div className="grid gap-2" data-testid="medical-declaration">
      {live ? (
        <DeclarationRow
          clientId={clientId}
          caseId={caseId}
          declaration={live}
          readOnly={readOnly}
          main={leading}
          onPaper={() => setPaper(true)}
          onVoid={() => setVoiding(live)}
        />
      ) : (
        <Ask
          victim={victim}
          candidate={candidate}
          readOnly={readOnly}
          main={leading}
          onAsk={() => setAsking(true)}
          onPaper={() => setPaper(true)}
        />
      )}
      {live && received(live) && !readOnly && accident.ending === 'none' && (
        <p
          className="max-w-[68ch] text-sm text-muted-foreground"
          data-testid="medical-declaration-next"
        >
          Dacă declarația arată că evenimentul nu s-a produs la muncă, arhiveaz-o. Altfel, comunică
          evenimentul.
        </p>
      )}
      {voided.length > 0 && (
        <details className="text-sm" data-testid="medical-declaration-voided">
          <summary className="cursor-pointer py-1 text-muted-foreground hover:text-foreground">
            {voided.length === 1 ? 'O declarație anulată' : `${voided.length} declarații anulate`}
          </summary>
          <ul className="divide-y">
            {voided.map((statement) => (
              <li key={statement.id} className="py-2">
                <Masked className="text-muted-foreground">
                  Anulată {statementWhen(statement)}
                </Masked>
              </li>
            ))}
          </ul>
        </details>
      )}

      {candidate && (
        <RequestDeclarationDialog
          clientId={clientId}
          caseId={caseId}
          candidate={candidate}
          open={asking}
          onClose={() => setAsking(false)}
        />
      )}
      <PaperDeclarationDialog
        clientId={clientId}
        caseId={caseId}
        victim={victim}
        declaration={live}
        open={paper}
        onClose={() => setPaper(false)}
      />
      <VoidStatementDialog
        clientId={clientId}
        caseId={caseId}
        statement={voiding}
        onClose={() => setVoiding(null)}
      />
    </div>
  );
}

function Ask({
  victim,
  candidate,
  readOnly,
  main,
  onAsk,
  onPaper,
}: {
  victim: Victim;
  candidate: StatementCandidate | null;
  readOnly: boolean;
  main: boolean;
  onAsk: () => void;
  onPaper: () => void;
}) {
  const askable =
    candidate !== null && candidate.reach !== 'unreachable' && candidate.reach !== 'withdrawn';
  const note =
    victim.person.type === 'outside'
      ? 'Lucrează la altă firmă: declarația se ia pe hârtie.'
      : !candidate
        ? 'Nu mai e printre lucrătorii activi: declarația se ia pe hârtie.'
        : candidate.reach === 'unreachable'
          ? 'Nu are e-mail sau telefon: declarația se ia pe hârtie.'
          : candidate.reach === 'invitable'
            ? 'Nu e încă în portal: primește întâi invitația.'
            : candidate.agreement
              ? agreementStandingLines[candidate.agreement]
              : null;
  return (
    <div className="grid gap-3" data-testid="medical-declaration-ask">
      <p className="max-w-[68ch] text-sm">
        Cere-i lui <Masked className="font-medium">{victim.displayName}</Masked> o declarație scrisă
        despre data, locul, modul și împrejurările evenimentului.
        {note && <span className="block text-muted-foreground">{note}</span>}
      </p>
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          {askable && (
            <Button
              type="button"
              variant={main ? 'default' : 'secondary'}
              className="max-sm:w-full"
              data-testid="medical-declaration-request"
              onClick={onAsk}
            >
              <Send aria-hidden="true" />
              Cere declarația
            </Button>
          )}
          <Button
            type="button"
            variant={!askable && main ? 'default' : 'secondary'}
            className="max-sm:w-full"
            data-testid="medical-declaration-paper"
            onClick={onPaper}
          >
            <Upload aria-hidden="true" />
            Încarcă declarația pe hârtie
          </Button>
        </div>
      )}
    </div>
  );
}

function DeclarationRow({
  clientId,
  caseId,
  declaration,
  readOnly,
  main,
  onPaper,
  onVoid,
}: {
  clientId: string;
  caseId: string;
  declaration: StatementDetail;
  readOnly: boolean;
  main: boolean;
  onPaper: () => void;
  onVoid: () => void;
}) {
  const { request } = useApi();
  const cache = useStatementsCache(clientId, caseId);
  const [resending, setResending] = useState(false);
  const file = declaration.files.includes('signed')
    ? 'signed'
    : declaration.files.includes('paper_original')
      ? 'paper_original'
      : null;

  async function resend() {
    setResending(true);
    try {
      void cache.store(
        await resendWorkAccidentStatement(clientId, caseId, declaration.id, request)
      );
      toast.success('Am trimis din nou cererea.');
    } catch (cause) {
      toast.error(statementFailure(cause, 'Nu am putut trimite din nou cererea.'));
    } finally {
      setResending(false);
    }
  }

  const action = readOnly ? null : declaration.state === 'requested' ? (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      data-testid="medical-declaration-resend"
      disabled={resending}
      onClick={() => void resend()}
    >
      {resending ? 'Se trimite…' : 'Trimite din nou'}
    </Button>
  ) : declaration.state === 'on_paper' && !file ? (
    <Button
      type="button"
      size="sm"
      variant={main ? 'default' : 'secondary'}
      data-testid="medical-declaration-original"
      onClick={onPaper}
    >
      <Upload aria-hidden="true" />
      Încarcă originalul
    </Button>
  ) : null;
  const download = file ? (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      data-testid="medical-declaration-download"
      onClick={() => void openStatementFile(request, clientId, caseId, declaration.id, file)}
    >
      <Download aria-hidden="true" />
      Descarcă
    </Button>
  ) : null;

  return (
    <div
      data-testid="medical-declaration-row"
      data-state={declaration.state}
      className="grid gap-x-6 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center"
    >
      <div className="grid gap-0.5">
        <Masked className="font-medium">{declaration.declarantName}</Masked>
        <span className="text-sm text-muted-foreground">Declarația scrisă</span>
      </div>
      <div className="grid gap-0.5">
        <span className={cn('text-sm font-medium', statementStateClasses[declaration.state])}>
          {statementStateLabels[declaration.state]}
        </span>
        <Masked className="text-sm text-muted-foreground tabular-nums">
          {declaration.state === 'on_paper' && !file
            ? 'Lipsește scanarea originalului'
            : statementWhen(declaration)}
        </Masked>
        {declaration.agreement && declaration.state === 'requested' && (
          <span className="text-sm text-warning-foreground">
            {agreementStandingLines[declaration.agreement]}
          </span>
        )}
        {declaration.correctionReportedAt && (
          <span
            className="text-sm text-warning-foreground"
            data-testid="medical-declaration-correction"
          >
            Lucrătorul spune că datele lui nu sunt corecte:{' '}
            <Masked>{declaration.correctionNote}</Masked>
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {action ?? download}
        {!readOnly &&
          (declaration.state === 'requested' ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Mai multe pentru declarație"
                  data-testid="medical-declaration-more"
                >
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem data-testid="medical-declaration-to-paper" onSelect={onPaper}>
                  <Upload aria-hidden="true" />A dat-o pe hârtie
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  data-testid="medical-declaration-void"
                  onSelect={onVoid}
                >
                  Anulează declarația
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="destructive-soft"
              data-testid="medical-declaration-void"
              onClick={onVoid}
            >
              Anulează declarația
            </Button>
          ))}
      </div>
    </div>
  );
}

function RequestDeclarationDialog({
  clientId,
  caseId,
  candidate,
  open,
  onClose,
}: {
  clientId: string;
  caseId: string;
  candidate: StatementCandidate;
  open: boolean;
  onClose: () => void;
}) {
  const { request } = useApi();
  const cache = useStatementsCache(clientId, caseId);
  const [failure, setFailure] = useState<string | null>(null);

  async function send() {
    setFailure(null);
    try {
      const { unreached, smsTrialRefused, ...list } = await requestWorkAccidentStatements(
        clientId,
        caseId,
        {
          requests: [
            {
              employeeId: candidate.employeeId,
              role: 'medical_declaration',
              victimId: null,
            },
          ],
        },
        request
      );
      void cache.store(list);
      if (smsTrialRefused?.length) {
        toast.error(statementSmsTrialMessage);
      } else if (unreached.length > 0) {
        toast.error(
          'Cererea nu a ajuns la lucrător. Verifică datele de contact sau ia declarația pe hârtie.'
        );
      } else {
        toast.success('Am cerut declarația.');
      }
      onClose();
    } catch (cause) {
      setFailure(statementFailure(cause, 'Nu am putut trimite cererea. Încearcă din nou.'));
    }
  }

  return (
    <ConfirmDialog
      open={open}
      destructive={false}
      testId="medical-declaration-request"
      title={
        <>
          Ceri declarația lui <Masked>{candidate.name}</Masked>?
        </>
      }
      confirmLabel="Cere declarația"
      pendingLabel="Se trimite…"
      error={failure}
      onConfirm={send}
      onClose={() => {
        setFailure(null);
        onClose();
      }}
    >
      Primește cererea pe e-mail sau prin SMS, apoi scrie și semnează declarația în portal.
    </ConfirmDialog>
  );
}

type PaperDeclarationDialogProps = {
  clientId: string;
  caseId: string;
  victim: Victim;
  declaration: StatementDetail | null;
  open: boolean;
  onClose: () => void;
};

function PaperDeclarationDialog(props: PaperDeclarationDialogProps) {
  return (
    <FormDialog open={props.open} onClose={props.onClose}>
      {props.open && <PaperDeclarationForm {...props} />}
    </FormDialog>
  );
}

function PaperDeclarationForm({
  clientId,
  caseId,
  victim,
  declaration,
  onClose,
}: PaperDeclarationDialogProps) {
  const { request } = useApi();
  const cache = useStatementsCache(clientId, caseId);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useHoldOpen(busy);

  async function save() {
    if (!file || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      let statementId = declaration?.state === 'on_paper' ? declaration.id : null;
      if (!statementId) {
        const list = await recordPaperWorkAccidentStatement(
          clientId,
          caseId,
          declaration
            ? {
                statementId: declaration.id,
                declarant: null,
                role: null,
                victimId: null,
                statementText: null,
                pageCount: null,
              }
            : {
                statementId: null,
                declarant:
                  victim.person.type === 'employee'
                    ? { type: 'employee', employeeId: victim.person.employeeId }
                    : {
                        type: 'outside',
                        name: victim.person.name,
                        employerName: victim.person.employerName,
                      },
                role: 'medical_declaration',
                victimId: null,
                statementText: null,
                pageCount: null,
              },
          request
        );
        void cache.store(list);
        statementId =
          declaration?.id ??
          list.statements.find(
            (statement) =>
              statement.role === 'medical_declaration' && statement.state === 'on_paper'
          )?.id ??
          null;
      }
      if (statementId) {
        void cache.store(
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
    <DialogContent data-testid="medical-declaration-paper-dialog" className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>
          Declarația pe hârtie a lui <Masked>{victim.displayName}</Masked>
        </DialogTitle>
        <DialogDescription>
          Încarcă scanarea declarației scrise și semnate de mână. Originalul se păstrează.
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor="medical-declaration-file">Scanarea</Label>
          <Input
            id="medical-declaration-file"
            data-testid="medical-declaration-file"
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </div>
        {failure && (
          <Notice variant="destructive" data-testid="medical-declaration-paper-error">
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
          data-testid="medical-declaration-paper-save"
          disabled={busy || !file}
          onClick={() => void save()}
        >
          {busy ? 'Se salvează…' : 'Salvează'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
