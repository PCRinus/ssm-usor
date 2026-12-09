import type { WorkAccidentRoute } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Plus, Upload } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import {
  getListWorkAccidentStatementsQueryKey,
  useListWorkAccidentStatements,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { HelpLink } from '@/components/help-link';

import { FileStatementDialog } from './file-statement-dialog';
import { PaperStatementDialog } from './paper-statement-dialog';
import { RequestStatementsDialog } from './request-statements-dialog';
import { fileable, type StatementDetail } from './statement-format';
import { StatementRow, VoidedStatements } from './statement-row';
import { VoidStatementDialog } from './void-statement-dialog';

export type StatementsStepBodyProps = {
  clientId: string;
  caseId: string;
  route: WorkAccidentRoute;
  readOnly?: boolean;
  current?: boolean;
  actions?: (holdsMain: boolean) => ReactNode;
};

export function StatementsStepBody({
  clientId,
  caseId,
  route,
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

  const { candidates } = query.data;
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
  const mainFiling = leading
    ? shown.find((statement) => statement.canFile && fileable(statement))?.id
    : undefined;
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
              route={route}
              statement={statement}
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
      <VoidedStatements statements={voided} testId="statements-voided" />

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
        route={route}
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
        route={route}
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
