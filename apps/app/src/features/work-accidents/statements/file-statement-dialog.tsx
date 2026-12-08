import { signatureErrorReasons, workAccidentStatementErrorReasons } from '@ssm-usor/contracts';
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
import { Notice } from '@ssm-usor/ui/components/notice';
import { FileText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import {
  createMySigningSession,
  type SigningSessionResponse,
  signMySigningSession,
} from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { useApi } from '@/api/use-api';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { HelpLink } from '@/components/help-link';
import { Masked } from '@/components/replay';
import {
  attemptsLeftOf,
  codeNeedsRenewal,
  renewalMessages,
  signingSessionFailure,
  statementItemFailures,
  wrongCodeMessage,
} from '@/features/signatures/signature-format';
import { timeFormat } from '@/lib/dates';

import { openStatementFile } from './statement-files';
import {
  declarantLine,
  momentOf,
  type StatementDetail,
  statementFailure,
} from './statement-format';
import { useStatementsCache } from './statements-cache';

const codeLength = 6;

export type FileStatementDialogProps = {
  clientId: string;
  caseId: string;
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

type Step = { kind: 'review' } | { kind: 'code'; session: SigningSessionResponse };

function FileFlow({
  clientId,
  caseId,
  statement,
  onClose,
}: FileStatementDialogProps & { statement: StatementDetail }) {
  const { request } = useApi();
  const cache = useStatementsCache(clientId, caseId);
  const onPaper = statement.state === 'on_paper';
  const [step, setStep] = useState<Step>({ kind: 'review' });
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [renewal, setRenewal] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  useHoldOpen(busy);

  useEffect(() => {
    if (step.kind === 'code') codeInput.current?.focus();
  }, [step]);

  const refresh = cache.refresh;

  async function sendCode() {
    setBusy(true);
    setFailure(null);
    try {
      const session = await createMySigningSession(
        { requestIds: [], statementIds: [statement.id] },
        request
      );
      setStep({ kind: 'code', session });
      setCode('');
      setCodeError(null);
      setRenewal(null);
    } catch (cause) {
      const reason = apiErrorReason(cause);
      setFailure(
        reason === signatureErrorReasons.signingItemNotFound ||
          reason === workAccidentStatementErrorReasons.requestAgain
          ? statementFailure(cause, '')
          : signingSessionFailure(cause)
      );
    } finally {
      setBusy(false);
    }
  }

  async function submit(sessionId: string) {
    if (!new RegExp(`^\\d{${codeLength}}$`).test(code)) {
      setCodeError(`Scrie codul de ${codeLength} cifre primit.`);
      codeInput.current?.focus();
      return;
    }
    setBusy(true);
    setCodeError(null);
    setFailure(null);
    try {
      const result = await signMySigningSession(sessionId, { code }, request);
      const answer = result.statements.find((each) => each.statementId === statement.id);
      await refresh();
      if (answer?.signed) return onClose();
      setFailure(
        answer?.reason
          ? statementItemFailures[answer.reason]
          : 'Declarația nu a fost pusă în dosar. Încearcă din nou.'
      );
    } catch (cause) {
      const reason = apiErrorReason(cause);
      if (reason === signatureErrorReasons.codeInvalid) {
        const left = attemptsLeftOf(cause);
        if (left === 0) setRenewal(renewalMessages[signatureErrorReasons.codeAttemptsExceeded]!);
        else {
          setCodeError(
            left === null
              ? 'Codul nu este corect. Verifică-l și scrie-l din nou.'
              : wrongCodeMessage(left)
          );
          setCode('');
        }
      } else if (reason && codeNeedsRenewal.has(reason)) {
        setRenewal(renewalMessages[reason]!);
      } else {
        setFailure(
          statementFailure(cause, 'Nu am putut semna. Verifică conexiunea și încearcă din nou.')
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent
      data-testid="file-statement-dialog"
      data-step={step.kind}
      className="sm:max-w-lg"
      showCloseButton={!busy}
    >
      <DialogHeader>
        <DialogTitle>
          {step.kind === 'review' ? `Declarație: ${statement.declarantName}` : 'Scrie codul'}
        </DialogTitle>
        <DialogDescription>
          {step.kind === 'review' ? (
            <>
              {declarantLine(statement)}
              {onPaper
                ? ' · dată pe hârtie'
                : statement.signedAt && ` · semnată în portal pe ${momentOf(statement.signedAt)}`}
            </>
          ) : (
            <span data-testid="file-statement-address">
              Am trimis un cod {step.session.channel === 'sms' ? 'prin SMS ' : ''}la{' '}
              <Masked className="font-medium text-foreground">{step.session.addressHint}</Masked>.
              Este valabil până la{' '}
              <span className="tabular-nums">
                {timeFormat.format(new Date(step.session.expiresAt))}
              </span>
              .
            </span>
          )}
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="grid gap-4">
        {step.kind === 'review' ? (
          <>
            <p className="text-sm leading-relaxed">
              {onPaper
                ? 'Verifică rubrica „Dată în fața mea/noastră” de pe originalul pe hârtie. Cu codul primit, semnezi copia tehnoredactată și certifici că este conformă cu originalul. Declarația intră apoi în dosar.'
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
          </>
        ) : renewal ? (
          <Notice
            variant="warning"
            data-testid="file-statement-renewal"
            action={
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void sendCode()}
              >
                Cere un cod nou
              </Button>
            }
          >
            {renewal}
          </Notice>
        ) : (
          <form
            id="file-statement-code"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void submit(step.session.sessionId);
            }}
          >
            <Field
              id="file-statement-code-input"
              label="Codul de semnare"
              error={codeError ? { type: 'manual', message: codeError } : undefined}
            >
              <Input
                ref={codeInput}
                id="file-statement-code-input"
                data-testid="file-statement-code"
                className="h-14 text-center font-mono text-2xl tracking-[0.5em] tabular-nums"
                value={code}
                onChange={(event) =>
                  setCode(event.target.value.replace(/\D/g, '').slice(0, codeLength))
                }
                inputMode="numeric"
                autoComplete="one-time-code"
                readOnly={busy}
                aria-invalid={Boolean(codeError)}
              />
            </Field>
          </form>
        )}
        {failure && (
          <Notice variant="destructive" data-testid="file-statement-error">
            {failure}
          </Notice>
        )}
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          {step.kind === 'review' ? 'Închide' : 'Renunță'}
        </Button>
        {step.kind === 'review' ? (
          <Button
            type="button"
            data-testid="file-statement-send"
            disabled={busy}
            onClick={() => void sendCode()}
          >
            {busy ? 'Se trimite…' : 'Pune în dosar'}
          </Button>
        ) : (
          !renewal && (
            <Button
              type="submit"
              form="file-statement-code"
              data-testid="file-statement-submit"
              disabled={busy}
            >
              {busy ? 'Se semnează…' : 'Semnează'}
            </Button>
          )
        )}
      </DialogFooter>
    </DialogContent>
  );
}
