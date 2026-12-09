import type { WorkAccidentRoute } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@ssm-usor/ui/components/dropdown-menu';
import { toast } from '@ssm-usor/ui/lib/toast';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Download, FolderInput, MoreHorizontal, Upload } from 'lucide-react';
import { useState } from 'react';

import { resendWorkAccidentStatement } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { Masked } from '@/components/replay';

import { openStatementFile, type StatementFileKind } from './statement-files';
import {
  agreementStandingLines,
  declarantLine,
  fileable,
  type StatementDetail,
  statementFailure,
  statementStateClasses,
  statementStateLabels,
  statementWhen,
} from './statement-format';
import { useStatementsCache } from './statements-cache';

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

// The declaration keeps its own test ids: a case page shows it beside the statements.
export function StatementRow({
  clientId,
  caseId,
  route,
  statement,
  readOnly,
  main: isMain,
  onFile,
  onVoid,
  onOriginal,
  onToPaper,
  declaration = false,
}: {
  clientId: string;
  caseId: string;
  route?: WorkAccidentRoute;
  statement: StatementDetail;
  readOnly: boolean;
  main: boolean;
  onFile?: () => void;
  onVoid: () => void;
  onOriginal: () => void;
  onToPaper?: () => void;
  declaration?: boolean;
}) {
  const { request } = useApi();
  const cache = useStatementsCache(clientId, caseId);
  const [resending, setResending] = useState(false);
  const id = (name: string) => `${declaration ? 'medical-declaration' : 'statement'}-${name}`;
  const download = (kind: StatementFileKind) =>
    void openStatementFile(request, clientId, caseId, statement.id, kind);

  async function resend() {
    setResending(true);
    try {
      void cache.store(await resendWorkAccidentStatement(clientId, caseId, statement.id, request));
      toast.success('Am trimis din nou cererea.');
    } catch (cause) {
      toast.error(statementFailure(cause, 'Nu am putut trimite din nou cererea.'));
    } finally {
      setResending(false);
    }
  }

  const missingScan = statement.state === 'on_paper' && !statement.files.includes('paper_original');
  const needsOriginal = !readOnly && missingScan;
  const onlyRequesterFiles =
    !declaration &&
    route === 'minor' &&
    fileable(statement) &&
    !statement.canFile &&
    !statement.formOutdated &&
    !readOnly;
  const voidOutdated =
    !declaration && statement.formOutdated && statement.state === 'signed' && !readOnly;
  const filing =
    !declaration && fileable(statement) && statement.canFile && !readOnly && onFile !== undefined;
  const canResend = statement.state === 'requested' && !readOnly;
  const mainDownload =
    filing || voidOutdated || needsOriginal || canResend
      ? null
      : statement.files.includes('typed_copy')
        ? 'typed_copy'
        : (statement.files[0] ?? null);
  const main = filing ? (
    <Button
      type="button"
      size="sm"
      variant={isMain ? 'default' : 'secondary'}
      data-testid={id('file')}
      onClick={onFile}
    >
      <FolderInput aria-hidden="true" />
      Pune în dosar
    </Button>
  ) : voidOutdated ? (
    <Button
      type="button"
      size="sm"
      variant="destructive-soft"
      data-testid={id('void-outdated')}
      onClick={onVoid}
    >
      {statement.outsideEmployerName === null ? 'Anulează și cere din nou' : 'Anulează declarația'}
    </Button>
  ) : needsOriginal ? (
    <Button
      type="button"
      size="sm"
      variant={isMain ? 'default' : 'secondary'}
      data-testid={id('original')}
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
      data-testid={id('resend')}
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
      data-testid={id('download')}
      onClick={() => download(mainDownload)}
    >
      <Download aria-hidden="true" />
      Descarcă
    </Button>
  ) : null;

  const more: MoreItem[] = [
    ...(declaration ? [] : statement.files)
      .filter((kind) => kind !== mainDownload && (kind !== 'id_photo' || statement.canFile))
      .map((kind) => ({
        key: kind,
        label: fileLabels[kind],
        icon: Download,
        testId: id(`download-${kind}`),
        onSelect: () => download(kind),
      })),
    ...(!readOnly && statement.state === 'requested' && onToPaper
      ? [
          {
            key: 'to-paper',
            label: 'A dat-o pe hârtie',
            icon: Upload,
            testId: id('to-paper'),
            onSelect: onToPaper,
          },
        ]
      : []),
    ...(readOnly || voidOutdated
      ? []
      : [
          {
            key: 'void',
            label: 'Anulează declarația',
            testId: id('void'),
            destructive: true,
            onSelect: onVoid,
          },
        ]),
  ];
  const lone = more.length === 1 ? more[0]! : null;
  const Row = declaration ? 'div' : 'li';

  return (
    <Row
      data-testid={id('row')}
      data-state={statement.state}
      className={cn(
        'grid gap-x-6 gap-y-2 sm:items-center',
        declaration
          ? 'sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]'
          : 'py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(11rem,min-content)]'
      )}
    >
      <div className="grid gap-0.5">
        <Masked className="font-medium">{statement.declarantName}</Masked>
        <span className="text-sm text-muted-foreground">
          {declaration ? 'Declarația scrisă' : declarantLine(statement)}
        </span>
      </div>
      <div className="grid gap-0.5">
        <span className={cn('text-sm font-medium', statementStateClasses[statement.state])}>
          {statementStateLabels[statement.state]}
        </span>
        <Masked className="text-sm text-muted-foreground tabular-nums">
          {declaration && missingScan ? 'Lipsește scanarea originalului' : statementWhen(statement)}
        </Masked>
        {statement.formOutdated && (
          <span className="text-sm text-warning-foreground" data-testid={id('form-outdated')}>
            {route === 'minor'
              ? 'Semnată pe formularul comisiei. Anuleaz-o și cere-o din nou pentru accident ușor.'
              : 'Semnată pe formularul de accident ușor. Anuleaz-o și cere-o din nou pentru comisie.'}
          </span>
        )}
        {onlyRequesterFiles && (
          <span className="text-sm text-muted-foreground" data-testid={id('requester-files')}>
            Doar specialistul care a cerut declarația o poate pune în dosar.
          </span>
        )}
        {statement.agreement && (
          <span className="text-sm text-warning-foreground" data-testid={id('agreement')}>
            {agreementStandingLines[statement.agreement]}
          </span>
        )}
        {statement.correctionReportedAt && (
          <span className="text-sm text-warning-foreground" data-testid={id('correction-note')}>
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
                  aria-label={
                    declaration
                      ? 'Mai multe pentru declarație'
                      : `Mai multe pentru declarația lui ${statement.declarantName}`
                  }
                  data-testid={id('more')}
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
    </Row>
  );
}

export function VoidedStatements({
  statements,
  testId,
}: {
  statements: StatementDetail[];
  testId: string;
}) {
  if (statements.length === 0) return null;
  return (
    <details className="text-sm" data-testid={testId}>
      <summary className="cursor-pointer py-1 text-muted-foreground hover:text-foreground">
        {statements.length === 1
          ? 'O declarație anulată'
          : `${statements.length} declarații anulate`}
      </summary>
      <ul className="divide-y">
        {statements.map((statement) => (
          <li key={statement.id} className="grid gap-0.5 py-2">
            <Masked className="font-medium">{statement.declarantName}</Masked>
            <Masked className="text-muted-foreground">Anulată {statementWhen(statement)}</Masked>
          </li>
        ))}
      </ul>
    </details>
  );
}
