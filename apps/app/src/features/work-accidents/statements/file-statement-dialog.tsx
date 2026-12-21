import {
  signatureErrorReasons,
  type WorkAccidentRoute,
  workAccidentStatementErrorReasons,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Notice } from '@ssm-usor/ui/components/notice';
import { FileText } from 'lucide-react';
import { useState } from 'react';

import {
  createMySigningSession,
  type SigningSessionResponse,
  signMySigningSession,
} from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { useApi } from '@/api/use-api';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { HelpLink } from '@/components/help-link';
import { Masked } from '@/components/replay';
import { wordingRefusalHere } from '@/features/impersonation/refusal';
import {
  signingSessionFailure,
  statementItemFailures,
} from '@/features/signatures/signature-format';
import { SigningCodeStep } from '@/features/signatures/signing-code-step';

import { openStatementFile } from './statement-files';
import {
  declarantLine,
  momentOf,
  type StatementDetail,
  statementFailure,
} from './statement-format';
import { useStatementsCache } from './statements-cache';

export type FileStatementDialogProps = {
  clientId: string;
  caseId: string;
  route: WorkAccidentRoute;
  statement: StatementDetail | null;
  onClose: () => void;
};

export function FileStatementDialog(props: FileStatementDialogProps) {
  return (
    <FormDialog open={props.statement !== null} onClose={props.onClose}>
      {props.statement && <FileFlow {...props} statement={props.statement} />}
    </FormDialog>
  );
}

type Step = { kind: 'review' } | { kind: 'code'; session: SigningSessionResponse; sent: number };

function FileFlow({
  clientId,
  caseId,
  route,
  statement,
  onClose,
}: FileStatementDialogProps & { statement: StatementDetail }) {
  const { request } = useApi();
  const cache = useStatementsCache(clientId, caseId);
  const onPaper = statement.state === 'on_paper';
  const [step, setStep] = useState<Step>({ kind: 'review' });
  const [sending, setSending] = useState(false);
  const [signing, setSigning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = sending || signing;
  useHoldOpen(busy);

  async function sendCode() {
    setSending(true);
    setFailure(null);
    try {
      const session = await createMySigningSession(
        { requestIds: [], statementIds: [statement.id] },
        wordingRefusalHere(request)
      );
      setStep({ kind: 'code', session, sent: step.kind === 'code' ? step.sent + 1 : 0 });
    } catch (cause) {
      const reason = apiErrorReason(cause);
      setFailure(
        reason === signatureErrorReasons.signingItemNotFound ||
          reason === workAccidentStatementErrorReasons.formOutdated
          ? statementFailure(cause, '')
          : signingSessionFailure(cause)
      );
    } finally {
      setSending(false);
    }
  }

  async function sign(sessionId: string, code: string) {
    setSigning(true);
    setFailure(null);
    try {
      const result = await signMySigningSession(sessionId, { code }, wordingRefusalHere(request));
      const answer = result.statements.find((each) => each.statementId === statement.id);
      await cache.refresh();
      if (answer?.signed) return onClose();
      setFailure(
        answer?.reason
          ? statementItemFailures[answer.reason]
          : 'Declarația nu a fost pusă în dosar. Încearcă din nou.'
      );
    } finally {
      setSigning(false);
    }
  }

  return (
    <DialogContent
      data-testid="file-statement-dialog"
      data-step={step.kind}
      className="sm:max-w-lg"
      showCloseButton={!busy}
    >
      {step.kind === 'code' ? (
        <SigningCodeStep
          key={step.sent}
          session={step.session}
          busy={busy}
          sending={sending}
          signing={signing}
          error={failure}
          failureOf={(cause) =>
            statementFailure(cause, 'Nu am putut semna. Verifică conexiunea și încearcă din nou.')
          }
          onResend={() => void sendCode()}
          onSign={(code) => sign(step.session.sessionId, code)}
          onClose={onClose}
        />
      ) : (
        <>
          <DialogHeader>
            <DialogTitle>
              Declarație: <Masked>{statement.declarantName}</Masked>
            </DialogTitle>
            <DialogDescription>
              {declarantLine(statement)}
              {onPaper
                ? ' · dată pe hârtie'
                : statement.signedAt && ` · semnată în portal pe ${momentOf(statement.signedAt)}`}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="grid gap-4">
            <p className="text-sm leading-relaxed">
              {onPaper
                ? 'Verifică rubrica „Dată în fața mea/noastră” de pe originalul pe hârtie. Cu codul primit, semnezi copia tehnoredactată și certifici că este conformă cu originalul. Declarația intră apoi în dosar.'
                : route === 'minor'
                  ? 'Semnezi, cu un cod pe care ți-l trimitem, rândul „Dată în fața mea/noastră … Persoana care a luat declarația” și certifici copia tehnoredactată ca fiind conformă cu originalul. Declarația intră apoi în dosar.'
                  : 'Semnezi, cu un cod pe care ți-l trimitem, rândul „Dată în fața mea/noastră … Membru comisie” și certifici copia tehnoredactată ca fiind conformă cu originalul. Declarația intră apoi în dosar.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  void openStatementFile(
                    request,
                    clientId,
                    caseId,
                    statement.id,
                    onPaper ? 'paper_original' : 'signed'
                  )
                }
              >
                <FileText aria-hidden="true" />
                {onPaper ? 'Vezi originalul' : 'Vezi declarația semnată'}
              </Button>
              <HelpLink
                topic="accidente.pune-in-dosar"
                label="Ajutor pentru Pune în dosar"
                className="self-center"
              />
            </div>
            {failure && (
              <Notice variant="destructive" data-testid="file-statement-error">
                {failure}
              </Notice>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Închide
            </Button>
            <Button
              type="button"
              data-testid="file-statement-send"
              disabled={busy}
              onClick={() => void sendCode()}
            >
              {busy ? 'Se trimite…' : 'Pune în dosar'}
            </Button>
          </DialogFooter>
        </>
      )}
    </DialogContent>
  );
}
