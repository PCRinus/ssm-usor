import { signatureErrorReasons } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import type { SigningSessionResponse } from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { Field } from '@/components/form-field';
import { Masked } from '@/components/replay';
import { timeFormat } from '@/lib/dates';

import {
  attemptsLeftOf,
  codeNeedsRenewal,
  renewalMessages,
  wrongCodeMessage,
} from './signature-format';

const codeLength = 6;

/** Mounted with a new `key` for each code sent, so a new code starts over. */
export function SigningCodeStep({
  session,
  summary,
  children,
  busy,
  sending,
  signing,
  error,
  failureOf,
  onResend,
  onSign,
  onClose,
}: {
  session: SigningSessionResponse;
  summary?: string;
  children?: ReactNode;
  busy: boolean;
  sending: boolean;
  signing: boolean;
  error: string | null;
  failureOf: (cause: unknown) => string;
  onResend: () => void;
  /** Rejects with the API's refusal when the code signed nothing. */
  onSign: (code: string) => Promise<void>;
  onClose: () => void;
}) {
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [renewal, setRenewal] = useState<string | null>(null);
  const [signError, setSignError] = useState<string | null>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const wantsFocus = useRef(true);

  // The field exists, and is no longer busy, only in the render that follows the request.
  useEffect(() => {
    if (busy || !wantsFocus.current) return;
    wantsFocus.current = false;
    codeInput.current?.focus();
  });

  async function submit() {
    if (!new RegExp(`^\\d{${codeLength}}$`).test(code)) {
      setCodeError(`Scrie codul de ${codeLength} cifre primit.`);
      codeInput.current?.focus();
      return;
    }
    setCodeError(null);
    setSignError(null);
    try {
      await onSign(code);
    } catch (cause) {
      const reason = apiErrorReason(cause);
      if (reason === signatureErrorReasons.codeInvalid) {
        const left = attemptsLeftOf(cause);
        if (left === 0) {
          setRenewal(renewalMessages[signatureErrorReasons.codeAttemptsExceeded]!);
        } else {
          setCodeError(
            left === null
              ? 'Codul nu este corect. Verifică-l și scrie-l din nou.'
              : wrongCodeMessage(left)
          );
          setCode('');
          wantsFocus.current = true;
        }
      } else if (reason && codeNeedsRenewal.has(reason)) {
        setRenewal(renewalMessages[reason]!);
      } else {
        setSignError(failureOf(cause));
      }
    }
  }

  const failure = error ?? signError;
  return (
    <form
      className="grid gap-4"
      noValidate
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>Scrie codul</DialogTitle>
        <DialogDescription data-testid="signing-address">
          Am trimis un cod {session.channel === 'sms' ? 'prin SMS ' : ''}la{' '}
          <Masked className="font-medium text-foreground">{session.addressHint}</Masked>.
          {summary && ` ${summary}`} Este valabil până la{' '}
          <span className="tabular-nums">{timeFormat.format(new Date(session.expiresAt))}</span>.
        </DialogDescription>
      </DialogHeader>
      {children}
      {renewal ? (
        <Notice
          variant="warning"
          data-testid="signing-renewal"
          action={
            <Button
              type="button"
              variant="outline"
              data-testid="signing-renew"
              disabled={busy}
              onClick={onResend}
            >
              {sending ? 'Se trimite…' : 'Cere un cod nou'}
            </Button>
          }
        >
          {renewal}
        </Notice>
      ) : (
        <Field
          id="signing-code"
          label="Codul de semnare"
          error={codeError ? { type: 'manual', message: codeError } : undefined}
        >
          <Input
            ref={codeInput}
            id="signing-code"
            data-testid="signing-code"
            className="h-14 text-center font-mono text-2xl tracking-[0.5em] tabular-nums"
            value={code}
            onChange={(event) =>
              setCode(event.target.value.replace(/\D/g, '').slice(0, codeLength))
            }
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern={`[0-9]{${codeLength}}`}
            readOnly={busy}
            aria-busy={busy}
            aria-invalid={Boolean(codeError)}
            aria-describedby={codeError ? 'signing-code-error' : undefined}
          />
        </Field>
      )}
      {failure && (
        <Notice variant="destructive" data-testid="signing-error">
          {failure}
        </Notice>
      )}
      <DialogFooter className="items-center sm:justify-between">
        {renewal ? (
          <span />
        ) : (
          <Button
            type="button"
            variant="link"
            className="px-0"
            data-testid="signing-resend"
            disabled={busy}
            onClick={onResend}
          >
            N-a ajuns? Cere un cod nou
          </Button>
        )}
        <div className="flex flex-col-reverse gap-2 self-stretch sm:flex-row sm:self-auto">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          {!renewal && (
            <Button type="submit" data-testid="signing-submit" disabled={busy}>
              {signing ? 'Se semnează…' : 'Semnează'}
            </Button>
          )}
        </div>
      </DialogFooter>
    </form>
  );
}
