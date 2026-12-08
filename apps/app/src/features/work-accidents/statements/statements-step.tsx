import { Button } from '@ssm-usor/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@ssm-usor/ui/components/dropdown-menu';
import { toast } from '@ssm-usor/ui/lib/toast';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Download, FolderInput, MoreHorizontal, Plus, Upload } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import {
  getListWorkAccidentStatementsQueryKey,
  resendWorkAccidentStatement,
  useListWorkAccidentStatements,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { HelpLink } from '@/components/help-link';
import { Masked } from '@/components/replay';

import { FileStatementDialog } from './file-statement-dialog';
import { PaperStatementDialog } from './paper-statement-dialog';
import { RequestStatementsDialog } from './request-statements-dialog';
import { openStatementFile, type StatementFileKind } from './statement-files';
import {
  agreementStandingLines,
  declarantLine,
  type StatementDetail,
  statementFailure,
  statementStateClasses,
  statementStateLabels,
  statementWhen,
} from './statement-format';
import { useStatementsCache } from './statements-cache';
import { VoidStatementDialog } from './void-statement-dialog';

export type StatementsStepBodyProps = {
  clientId: string;
  caseId: string;
  readOnly?: boolean;
  current?: boolean;
  actions?: (holdsMain: boolean) => ReactNode;
};

const fileable = (statement: StatementDetail) =>
  statement.state === 'signed' ||
  (statement.state === 'on_paper' && statement.files.includes('paper_original'));

const fileLabels: Record<StatementFileKind, string> = {
  signed: 'Declarația semnată',
  typed_copy: 'Copia conformă',
  paper_original: 'Originalul pe hârtie',
  id_photo: 'Poza actului de identitate',
};

type MoreItem = {
  key: string;
  label: string;
  icon?: typeof Download;
  testId: string;
  destructive?: boolean;
  onSelect: () => void;
};

export function StatementsStepBody({
  clientId,
  caseId,
  readOnly = false,
  current = false,
  actions,
}: StatementsStepBodyProps) {
  const { request, key } = useApi();
  const query = useListWorkAccidentStatements(clientId, caseId, {
    request,
    query: { queryKey: key(getListWorkAccidentStatementsQueryKey(clientId, caseId)) },
  });
  const [asking, setAsking] = useState(false);
  const [paper, setPaper] = useState<{
    original: StatementDetail | null;
    employeeId?: string;
  } | null>(null);
  const [filing, setFiling] = useState<StatementDetail | null>(null);
  const [voiding, setVoiding] = useState<StatementDetail | null>(null);

  if (query.isPending) {
    return (
      <>
        <p role="status" className="py-3 text-sm text-muted-foreground">
          Se încarcă declarațiile…
        </p>
        {actions?.(false)}
      </>
    );
  }
  if (query.isError) {
    return (
      <>
        <p role="alert" className="py-3 text-sm">
          Nu am putut încărca declarațiile.{' '}
          <button
            type="button"
            className="font-medium underline underline-offset-4"
            onClick={() => void query.refetch()}
          >
            Încearcă din nou
          </button>
        </p>
        {actions?.(false)}
      </>
    );
  }

  const { candidates, canFile } = query.data;
  const statements = query.data.statements.filter(
    (statement) => statement.role !== 'medical_declaration'
  );
  const shown = statements.filter((statement) => statement.state !== 'voided');
  const voided = statements.filter((statement) => statement.state === 'voided');
  const waiting = new Set(
    shown.flatMap((statement) =>
      statement.state === 'requested' && statement.employeeId ? [statement.employeeId] : []
    )
  );
  const leading = current && !readOnly;
  const mainFiling = leading && canFile ? shown.find(fileable)?.id : undefined;
  const mainRequest = leading && shown.length === 0;

  return (
    <div className="grid gap-2" data-testid="statements-step">
      <div className="flex items-center justify-between gap-2">
        <HelpLink topic="accidente.pune-in-dosar">Cum pui declarația în dosar</HelpLink>
        {!readOnly && (
          <Button
            type="button"
            variant={mainRequest ? 'default' : 'secondary'}
            data-testid="statements-request"
            onClick={() => setAsking(true)}
          >
            <Plus aria-hidden="true" />
            Cere declarații
          </Button>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground" data-testid="statements-empty">
          Nicio declarație încă. Cere-le lucrătorilor implicați sau încarcă una dată pe hârtie.
        </p>
      ) : (
        <ul className="divide-y" data-testid="statements-list">
          {shown.map((statement) => (
            <StatementRow
              key={statement.id}
              clientId={clientId}
              caseId={caseId}
              statement={statement}
              canFile={canFile}
              readOnly={readOnly}
              main={statement.id === mainFiling}
              onFile={() => setFiling(statement)}
              onVoid={() => setVoiding(statement)}
              onOriginal={() => setPaper({ original: statement })}
            />
          ))}
        </ul>
      )}
      {!readOnly && (
        <Button
          type="button"
          variant="ghost"
          className="w-fit"
          data-testid="statements-paper"
          onClick={() => setPaper({ original: null })}
        >
          <Upload aria-hidden="true" />
          Încarcă o declarație pe hârtie
        </Button>
      )}
      {voided.length > 0 && (
        <details className="text-sm" data-testid="statements-voided">
          <summary className="cursor-pointer py-1 text-muted-foreground hover:text-foreground">
            {voided.length === 1 ? 'O declarație anulată' : `${voided.length} declarații anulate`}
          </summary>
          <ul className="divide-y">
            {voided.map((statement) => (
              <li key={statement.id} className="grid gap-0.5 py-2">
                <span className="font-medium">{statement.declarantName}</span>
                <Masked className="text-muted-foreground">
                  Anulată {statementWhen(statement)}
                </Masked>
              </li>
            ))}
          </ul>
        </details>
      )}

      <RequestStatementsDialog
        clientId={clientId}
        caseId={caseId}
        candidates={candidates}
        waitingEmployeeIds={waiting}
        open={asking}
        onClose={() => setAsking(false)}
        onPaper={(employeeId) => {
          setAsking(false);
          setPaper({ original: null, employeeId });
        }}
      />
      <PaperStatementDialog
        clientId={clientId}
        caseId={caseId}
        statements={statements}
        candidates={candidates}
        original={paper?.original ?? null}
        initialEmployeeId={paper?.employeeId}
        open={paper !== null}
        onClose={() => setPaper(null)}
      />
      <FileStatementDialog
        clientId={clientId}
        caseId={caseId}
        statement={filing}
        onClose={() => setFiling(null)}
      />
      <VoidStatementDialog
        clientId={clientId}
        caseId={caseId}
        statement={voiding}
        onClose={() => setVoiding(null)}
      />
      {actions?.(mainFiling !== undefined || mainRequest)}
    </div>
  );
}

function StatementRow({
  clientId,
  caseId,
  statement,
  canFile,
  readOnly,
  main: isMain,
  onFile,
  onVoid,
  onOriginal,
}: {
  clientId: string;
  caseId: string;
  statement: StatementDetail;
  canFile: boolean;
  readOnly: boolean;
  main: boolean;
  onFile: () => void;
  onVoid: () => void;
  onOriginal: () => void;
}) {
  const { request } = useApi();
  const cache = useStatementsCache(clientId, caseId);
  const [resending, setResending] = useState(false);
  const download = (kind: StatementFileKind) =>
    void openStatementFile(request, clientId, caseId, statement.id, kind);

  async function resend() {
    setResending(true);
    try {
      void cache.store(await resendWorkAccidentStatement(clientId, caseId, statement.id, request));
      toast.success(`Am trimis din nou cererea către ${statement.declarantName}.`);
    } catch (cause) {
      toast.error(statementFailure(cause, 'Nu am putut trimite din nou cererea.'));
    } finally {
      setResending(false);
    }
  }

  const filing = fileable(statement) && canFile && !readOnly;
  const needsOriginal =
    !readOnly && statement.state === 'on_paper' && !statement.files.includes('paper_original');
  const canResend = statement.state === 'requested' && !readOnly;
  const mainDownload =
    filing || needsOriginal || canResend
      ? null
      : statement.files.includes('typed_copy')
        ? 'typed_copy'
        : (statement.files[0] ?? null);
  const main = filing ? (
    <Button
      type="button"
      size="sm"
      variant={isMain ? 'default' : 'secondary'}
      data-testid="statement-file"
      onClick={onFile}
    >
      <FolderInput aria-hidden="true" />
      Pune în dosar
    </Button>
  ) : needsOriginal ? (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      data-testid="statement-original"
      onClick={onOriginal}
    >
      <Upload aria-hidden="true" />
      Încarcă originalul
    </Button>
  ) : canResend ? (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      data-testid="statement-resend"
      disabled={resending}
      onClick={() => void resend()}
    >
      {resending ? 'Se trimite…' : 'Trimite din nou'}
    </Button>
  ) : mainDownload ? (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      data-testid="statement-download"
      onClick={() => download(mainDownload)}
    >
      <Download aria-hidden="true" />
      Descarcă
    </Button>
  ) : null;

  const more: MoreItem[] = [
    ...statement.files
      .filter((kind) => kind !== mainDownload && (kind !== 'id_photo' || canFile))
      .map((kind) => ({
        key: kind,
        label: fileLabels[kind],
        icon: Download,
        testId: `statement-download-${kind}`,
        onSelect: () => download(kind),
      })),
    ...(readOnly
      ? []
      : [
          {
            key: 'void',
            label: 'Anulează declarația',
            testId: 'statement-void',
            destructive: true,
            onSelect: onVoid,
          },
        ]),
  ];
  const lone = more.length === 1 ? more[0]! : null;

  return (
    <li
      data-testid="statement-row"
      data-state={statement.state}
      className="grid gap-x-6 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(11rem,min-content)] sm:items-center"
    >
      <div className="grid gap-0.5">
        <span className="font-medium">{statement.declarantName}</span>
        <span className="text-sm text-muted-foreground">{declarantLine(statement)}</span>
      </div>
      <div className="grid gap-0.5">
        <span className={cn('text-sm font-medium', statementStateClasses[statement.state])}>
          {statementStateLabels[statement.state]}
        </span>
        <span className="text-sm text-muted-foreground tabular-nums">
          {statementWhen(statement)}
        </span>
        {statement.agreement && (
          <span className="text-sm text-warning-foreground" data-testid="statement-agreement">
            {agreementStandingLines[statement.agreement]}
          </span>
        )}
        {statement.correctionReportedAt && (
          <span className="text-sm text-warning-foreground" data-testid="statement-correction-note">
            Lucrătorul spune că datele lui nu sunt corecte:{' '}
            <Masked>{statement.correctionNote}</Masked>
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {main}
        {lone ? (
          <Button
            type="button"
            size="sm"
            variant={lone.destructive ? 'destructive-soft' : 'secondary'}
            data-testid={lone.testId}
            onClick={lone.onSelect}
          >
            {lone.icon && <lone.icon aria-hidden="true" />}
            {lone.label}
          </Button>
        ) : (
          more.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Mai multe pentru declarația lui ${statement.declarantName}`}
                  data-testid="statement-more"
                >
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {more.map((item) => (
                  <DropdownMenuItem
                    key={item.key}
                    variant={item.destructive ? 'destructive' : undefined}
                    data-testid={item.testId}
                    onSelect={item.onSelect}
                  >
                    {item.icon && <item.icon aria-hidden="true" />}
                    {item.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )
        )}
      </div>
    </li>
  );
}
