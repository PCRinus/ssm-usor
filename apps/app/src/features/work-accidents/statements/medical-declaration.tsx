import { Button } from '@ssm-usor/ui/components/button';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Send, Upload } from 'lucide-react';
import { useState } from 'react';

import {
  getListWorkAccidentStatementsQueryKey,
  requestWorkAccidentStatements,
  useListWorkAccidentStatements,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Masked } from '@/components/replay';

import type { AccidentCase } from '../steps/step-parts';
import { PaperStatementDialog } from './paper-statement-dialog';
import {
  agreementStandingLines,
  type StatementCandidate,
  type StatementDetail,
  statementFailure,
  statementSmsTrialMessage,
} from './statement-format';
import { StatementRow, VoidedStatements } from './statement-row';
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
        <StatementRow
          declaration
          clientId={clientId}
          caseId={caseId}
          statement={live}
          canFile={false}
          readOnly={readOnly}
          main={leading}
          onOriginal={() => setPaper(true)}
          onToPaper={() => setPaper(true)}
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
      <VoidedStatements statements={voided} testId="medical-declaration-voided" />

      {candidate && (
        <RequestDeclarationDialog
          clientId={clientId}
          caseId={caseId}
          candidate={candidate}
          open={asking}
          onClose={() => setAsking(false)}
        />
      )}
      <PaperStatementDialog
        clientId={clientId}
        caseId={caseId}
        declaration={{ victim, current: live }}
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
