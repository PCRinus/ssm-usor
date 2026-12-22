import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useSecondsLeft } from '@ssm-usor/spa-runtime/countdown';
import { Button } from '@ssm-usor/ui/components/button';
import { Label } from '@ssm-usor/ui/components/label';
import { Notice } from '@ssm-usor/ui/components/notice';
import { cn } from '@ssm-usor/ui/lib/utils';
import { LoaderCircle, PenLine } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';

import {
  createPortalSigningSession,
  type SigningSessionResponse,
  signPortalSigningSession,
  type SignSessionResponse,
} from '@/api/generated/api';
import { isClientOutdatedError } from '@/api/http';
import { CodeInput } from '@/components/code-input';
import { StepHeading } from '@/components/focus-page';
import type { Participation } from '@/features/participation/participation-context';
import { useApiRequest } from '@/lib/request';

import { LeaveSigningDialog } from './leave-signing-dialog';
import {
  type CodeError,
  codeErrorOf,
  resendDelaySeconds,
  type SessionFailure,
  sessionFailureOf,
} from './signing-failures';
import { SmsRefusalNotice } from './sms-refusal-notice';

const codeLength = { min: 6, max: 6 };

export function SigningSteps({
  labels,
  current,
  className,
}: {
  labels: string[];
  current: number;
  className?: string;
}) {
  const { t } = useLingui();
  return (
    <ol
      className={cn('flex gap-1.5', className)}
      aria-label={t`Pașii semnării`}
      data-testid="signing-steps"
    >
      {labels.map((label, index) => (
        <li
          key={label}
          data-replay-copy
          aria-current={index === current ? 'step' : undefined}
          className={cn(
            'flex flex-1 flex-col gap-1.5 text-xs font-medium text-muted-foreground',
            index <= current && 'text-foreground'
          )}
        >
          <span
            className={cn(
              'h-1 rounded-full bg-muted',
              index < current && 'bg-primary',
              index === current && 'bg-brand-lime'
            )}
          />
          {label}
        </li>
      ))}
    </ol>
  );
}

/** Mounted with `key={session.sessionId}`, so a new code starts over. */
export function SigningCodeStep({
  participation,
  session,
  body,
  sentAt,
  resent,
  signLabel,
  signingNote,
  backLabel,
  children,
  onResent,
  onBack,
  onSigned,
}: {
  participation: Participation;
  session: SigningSessionResponse;
  body: Parameters<typeof createPortalSigningSession>[1];
  sentAt: number;
  resent: boolean;
  signLabel: string;
  signingNote?: ReactNode;
  backLabel: ReactNode;
  children?: ReactNode;
  onResent: (session: SigningSessionResponse) => void;
  onBack: () => void;
  /** Returns why the code signed nothing the page waits for, to show beside the code. */
  onSigned: (result: SignSessionResponse) => string | null;
}) {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const [code, setCode] = useState('');
  const [signing, setSigning] = useState(false);
  const [error, setError] = useState<CodeError | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [resend, setResend] = useState<{ busy: boolean; failure: SessionFailure | null }>({
    busy: false,
    failure: null,
  });
  const codeInput = useRef<HTMLInputElement>(null);
  const wantsFocus = useRef(true);
  const [resendUntil, setResendUntil] = useState(sentAt + resendDelaySeconds * 1000);
  const secondsLeft = useSecondsLeft(resendUntil);
  const spent = error?.kind === 'spent';

  // The field is enabled again only in the render that follows the request.
  useEffect(() => {
    if (signing || spent || !wantsFocus.current) return;
    wantsFocus.current = false;
    codeInput.current?.focus();
    codeInput.current?.select();
  });

  async function sign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signing) return;
    if (code.length < codeLength.min) {
      setError({ kind: 'other', message: msg`Scrie toate cele 6 cifre din cod.` });
      wantsFocus.current = true;
      return;
    }
    setSigning(true);
    setError(null);
    setRefused(null);
    try {
      const refusal = onSigned(
        await signPortalSigningSession(
          participation.participantId,
          session.sessionId,
          { code },
          apiRequest
        )
      );
      if (refusal === null) return;
      setSigning(false);
      setRefused(refusal);
    } catch (cause) {
      setSigning(false);
      if (isClientOutdatedError(cause)) return;
      setError(codeErrorOf(cause));
      wantsFocus.current = true;
    }
  }

  async function requestAgain() {
    setResend({ busy: true, failure: null });
    try {
      onResent(await createPortalSigningSession(participation.participantId, body, apiRequest));
    } catch (cause) {
      if (isClientOutdatedError(cause)) {
        setResend({ busy: false, failure: null });
        return;
      }
      const failure = sessionFailureOf(cause);
      setResend({ busy: false, failure });
      if (failure.retryAfterSeconds > 0) {
        setResendUntil(Date.now() + failure.retryAfterSeconds * 1000);
      }
    }
  }

  const hint = (
    <span data-testid="signing-address-hint" className="font-semibold wrap-anywhere">
      {session.addressHint}
    </span>
  );

  return (
    <div className="grid gap-5">
      {!spent && <LeaveSigningDialog signing={signing} />}
      <StepHeading
        title={<Trans>Scrie codul</Trans>}
        description={
          <span data-testid="signing-code-sent">
            {session.channel === 'sms' ? (
              <Trans>L-am trimis prin SMS la {hint}.</Trans>
            ) : (
              <Trans>L-am trimis pe email la {hint}.</Trans>
            )}
          </span>
        }
      />
      {resent && (
        <Notice variant="info" data-testid="signing-code-resent">
          <span data-replay-copy>
            <Trans>Am trimis un cod nou. Folosește-l pe cel mai recent.</Trans>
          </span>
        </Notice>
      )}
      {refused && (
        <Notice variant="destructive" data-testid="signing-refused">
          {refused}
        </Notice>
      )}
      <form className="grid gap-5" noValidate onSubmit={(event) => void sign(event)}>
        <div className="grid gap-2">
          <Label data-replay-copy htmlFor="signing-code" className="sr-only">
            <Trans>Codul de semnare</Trans>
          </Label>
          <CodeInput
            ref={codeInput}
            id="signing-code"
            data-testid="signing-code"
            value={code}
            onValueChange={setCode}
            length={codeLength}
            readOnly={signing}
            aria-busy={signing}
            disabled={spent}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'signing-code-error' : undefined}
            className="h-16 border-2 border-primary text-3xl font-medium md:text-3xl"
          />
          {error && (
            <p
              id="signing-code-error"
              data-replay-copy
              data-testid="signing-code-error"
              data-kind={error.kind}
              role="alert"
              className="text-sm text-destructive"
            >
              {error.kind === 'invalid'
                ? error.attemptsLeft === null
                  ? t`Codul nu este corect. Verifică-l și scrie-l din nou.`
                  : t({
                      message: plural(error.attemptsLeft, {
                        one: 'Codul nu este corect. Mai ai o încercare.',
                        few: 'Codul nu este corect. Mai ai # încercări.',
                        other: 'Codul nu este corect. Mai ai # de încercări.',
                      }),
                    })
                : i18n._(error.message)}
            </p>
          )}
        </div>
        {!spent && (
          <p data-replay-copy className="text-[0.9375rem] text-muted-foreground tabular-nums">
            <Trans>Codul e valabil 10 minute.</Trans>
            {secondsLeft > 0 && (
              <>
                {' '}
                {t({
                  message: plural(secondsLeft, {
                    one: 'Poți cere alt cod într-o secundă.',
                    few: 'Poți cere alt cod în # secunde.',
                    other: 'Poți cere alt cod în # de secunde.',
                  }),
                })}
              </>
            )}
          </p>
        )}
        {children}
        {!spent && (
          <Button
            type="submit"
            data-replay-copy
            data-testid="signing-sign"
            className="h-12 w-full text-base"
            disabled={signing}
          >
            {signing ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : (
              <PenLine aria-hidden="true" className="size-4.5" />
            )}
            {signing ? t`Se semnează…` : signLabel}
          </Button>
        )}
        {signing && signingNote && (
          <p role="status" className="text-sm text-muted-foreground">
            {signingNote}
          </p>
        )}
      </form>
      {resend.failure?.sms ? (
        <SmsRefusalNotice
          refusal={resend.failure.sms}
          organizationName={participation.organizationName}
          testId="signing-resend-sms-refused"
          again
        />
      ) : (
        resend.failure && (
          <Notice variant="destructive" data-testid="signing-resend-error">
            <span data-replay-copy>{i18n._(resend.failure.message)}</span>
          </Notice>
        )
      )}
      <div className="grid gap-1.5">
        {(spent || secondsLeft === 0) && (
          <Button
            type="button"
            variant={spent ? 'default' : 'link'}
            data-replay-copy
            data-testid="signing-resend"
            className="h-12 w-full text-base"
            disabled={secondsLeft > 0 || resend.busy || signing}
            onClick={() => void requestAgain()}
          >
            {resend.busy && <LoaderCircle aria-hidden="true" className="animate-spin" />}
            {secondsLeft > 0 ? t`Cere un cod nou în ${secondsLeft} s` : t`Cere un cod nou`}
          </Button>
        )}
        <Button
          type="button"
          variant="link"
          data-replay-copy
          data-testid="signing-back"
          className="h-12 w-full text-base"
          disabled={signing}
          onClick={onBack}
        >
          {backLabel}
        </Button>
      </div>
    </div>
  );
}
