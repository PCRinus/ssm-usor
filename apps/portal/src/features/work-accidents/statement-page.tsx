import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useSecondsLeft } from '@ssm-usor/spa-runtime/countdown';
import { Button } from '@ssm-usor/ui/components/button';
import { Label } from '@ssm-usor/ui/components/label';
import { Notice } from '@ssm-usor/ui/components/notice';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CircleCheck, LoaderCircle } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';

import {
  createPortalSigningSession,
  getGetPortalStatementQueryKey,
  getListPortalStatementsQueryKey,
  type SigningSessionResponse,
  signPortalSigningSession,
  useGetPortalStatement,
} from '@/api/generated/api';
import { isClientOutdatedError } from '@/api/http';
import { CodeInput } from '@/components/code-input';
import { cardClass, Page, PageFailed, PageHeader, PageLoading } from '@/components/page';
import {
  type Participation,
  useParticipation,
} from '@/features/participation/participation-context';
import { AgreementSection } from '@/features/signing/agreement-section';
import {
  type CodeError,
  codeErrorOf,
  resendDelaySeconds,
  type SessionFailure,
  sessionFailureOf,
} from '@/features/signing/signing-failures';
import { statementFailureMessages } from '@/features/signing/signing-messages';
import { SmsRefusalNotice } from '@/features/signing/sms-refusal-notice';
import { useApiRequest } from '@/lib/request';

import { StatementForm } from './statement-form';
import { StatementPrivacyNoticeText } from './statement-privacy-notice';
import { eventDayOf, isEmptyDraft, type PortalStatement } from './statement-values';

const codeLength = { min: 6, max: 6 };

type Step =
  | { kind: 'notice' }
  | { kind: 'form' }
  | { kind: 'code'; session: SigningSessionResponse; sentAt: number; resent: boolean }
  | { kind: 'done' };

export function StatementPage({ statementId }: { statementId: string }) {
  const participation = useParticipation();
  const apiRequest = useApiRequest();
  const query = useGetPortalStatement(participation.participantId, statementId, {
    request: apiRequest,
  });

  if (query.isPending) {
    return (
      <Page testId="statement-page">
        <PageLoading />
      </Page>
    );
  }
  if (query.isError) {
    return (
      <Page testId="statement-page">
        <PageFailed onRetry={() => void query.refetch()} />
      </Page>
    );
  }
  return <StatementSteps participation={participation} initial={query.data.statement} />;
}

function StatementSteps({
  participation,
  initial,
}: {
  participation: Participation;
  initial: PortalStatement;
}) {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const queryClient = useQueryClient();
  const [statement, setStatement] = useState(initial);
  const [step, setStep] = useState<Step>(() =>
    initial.state !== 'requested'
      ? { kind: 'done' }
      : isEmptyDraft(initial)
        ? { kind: 'notice' }
        : { kind: 'form' }
  );
  const [starting, setStarting] = useState(false);
  const [startFailure, setStartFailure] = useState<SessionFailure | null>(null);
  const day = eventDayOf(statement.occurredAt, i18n.locale);
  const { participantId } = participation;
  const agreementBlock =
    statement.signing.blocked === 'agreement_required' ||
    statement.signing.blocked === 'agreement_pending';

  function keep(next: PortalStatement) {
    setStatement(next);
    queryClient.setQueryData(getGetPortalStatementQueryKey(participantId, next.id), {
      statement: next,
    });
  }

  async function startSigning() {
    setStarting(true);
    setStartFailure(null);
    try {
      const session = await createPortalSigningSession(
        participantId,
        { requestIds: [], statementIds: [statement.id] },
        apiRequest
      );
      setStep({ kind: 'code', session, sentAt: Date.now(), resent: false });
    } catch (cause) {
      if (!isClientOutdatedError(cause)) setStartFailure(sessionFailureOf(cause));
    } finally {
      setStarting(false);
    }
  }

  async function signed() {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: getGetPortalStatementQueryKey(participantId, statement.id),
      }),
      queryClient.invalidateQueries({ queryKey: getListPortalStatementsQueryKey(participantId) }),
    ]);
    setStatement((current) => ({
      ...current,
      state: 'signed',
      signedAt: new Date().toISOString(),
    }));
    setStep({ kind: 'done' });
  }

  return (
    <Page testId="statement-page">
      {(step.kind === 'code' || step.kind === 'done') && <StepBar step={step.kind} />}
      <PageHeader
        eyebrow={statement.clientName}
        title={
          step.kind === 'code'
            ? t`Scrie codul`
            : step.kind === 'notice'
              ? t`Înainte să scrii declarația`
              : t`Declarația despre evenimentul din ${day}`
        }
      />
      {step.kind === 'notice' && (
        <section className={cn(cardClass, 'grid max-w-3xl gap-6 p-5 sm:p-7')}>
          <StatementPrivacyNoticeText
            clientName={statement.clientName}
            organizationName={participation.organizationName}
            eventDay={day}
          />
          <Button
            type="button"
            data-testid="statement-notice-continue"
            className="h-12 w-full text-base sm:w-fit sm:px-8"
            onClick={() => setStep({ kind: 'form' })}
          >
            <Trans>Am înțeles, scriu declarația</Trans>
          </Button>
        </section>
      )}
      {step.kind === 'form' && agreementBlock && (
        <div className="grid max-w-xl gap-4" data-testid="statement-agreement">
          <Notice variant="info">
            {statement.signing.blocked === 'agreement_pending' ? (
              <Trans>
                Angajatorul trebuie să contrasemneze actul adițional înainte să poți semna
                declarația.
              </Trans>
            ) : (
              <Trans>
                Ca să semnezi declarația, ai nevoie de actul adițional care acoperă și declarațiile.
                Semnează-l mai întâi.
              </Trans>
            )}
          </Notice>
          <AgreementSection participation={participation} />
        </div>
      )}
      {step.kind === 'form' && !agreementBlock && (
        <StatementForm
          participantId={participantId}
          organizationName={participation.organizationName}
          statement={statement}
          onStatement={keep}
          onSign={() => void startSigning()}
          starting={starting}
          startError={
            startFailure?.sms ? (
              <SmsRefusalNotice
                refusal={startFailure.sms}
                organizationName={participation.organizationName}
                testId="statement-sms-refused"
              />
            ) : (
              startFailure && (
                <Notice variant="destructive" data-testid="statement-start-error">
                  {i18n._(startFailure.message)}
                </Notice>
              )
            )
          }
        />
      )}
      {step.kind === 'code' && (
        <StatementCodeStep
          participation={participation}
          statementId={statement.id}
          session={step.session}
          sentAt={step.sentAt}
          resent={step.resent}
          onResent={(session) =>
            setStep({ kind: 'code', session, sentAt: Date.now(), resent: true })
          }
          onBack={() => setStep({ kind: 'form' })}
          onSigned={() => void signed()}
        />
      )}
      {step.kind === 'done' && <DoneStep statement={statement} />}
    </Page>
  );
}

function StepBar({ step }: { step: 'code' | 'done' }) {
  const { t } = useLingui();
  const steps = [t`Declarația`, t`Codul`, t`Gata`];
  const current = step === 'code' ? 1 : 2;
  return (
    <ol
      className="flex max-w-xl gap-1.5"
      aria-label={t`Pașii semnării`}
      data-testid="statement-steps"
    >
      {steps.map((label, index) => (
        <li
          key={label}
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

function StatementCodeStep({
  participation,
  statementId,
  session,
  sentAt,
  resent,
  onResent,
  onBack,
  onSigned,
}: {
  participation: Participation;
  statementId: string;
  session: SigningSessionResponse;
  sentAt: number;
  resent: boolean;
  onResent: (session: SigningSessionResponse) => void;
  onBack: () => void;
  onSigned: () => void;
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
  const [resendUntil, setResendUntil] = useState(sentAt + resendDelaySeconds * 1000);
  const secondsLeft = useSecondsLeft(resendUntil);
  const codeInput = useRef<HTMLInputElement>(null);
  const spent = error?.kind === 'spent';

  useEffect(() => {
    codeInput.current?.focus();
  }, [session.sessionId]);

  async function sign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signing) return;
    if (code.length < codeLength.min) {
      setError({ kind: 'other', message: msg`Scrie toate cele 6 cifre din cod.` });
      return;
    }
    setSigning(true);
    setError(null);
    setRefused(null);
    try {
      const result = await signPortalSigningSession(
        participation.participantId,
        session.sessionId,
        { code },
        apiRequest
      );
      const answer = result.statements.find((each) => each.statementId === statementId);
      if (answer?.signed) return onSigned();
      setSigning(false);
      setRefused(
        answer?.reason
          ? i18n._(statementFailureMessages[answer.reason])
          : t`Declarația nu a putut fi semnată. Încearcă din nou; dacă se repetă, spune-i specialistului.`
      );
    } catch (cause) {
      setSigning(false);
      if (isClientOutdatedError(cause)) return;
      setError(codeErrorOf(cause));
    }
  }

  async function requestAgain() {
    setResend({ busy: true, failure: null });
    try {
      onResent(
        await createPortalSigningSession(
          participation.participantId,
          { requestIds: [], statementIds: [statementId] },
          apiRequest
        )
      );
      setResend({ busy: false, failure: null });
      setCode('');
      setError(null);
    } catch (cause) {
      if (isClientOutdatedError(cause)) return setResend({ busy: false, failure: null });
      const failure = sessionFailureOf(cause);
      setResend({ busy: false, failure });
      if (failure.retryAfterSeconds > 0) {
        setResendUntil(Date.now() + failure.retryAfterSeconds * 1000);
      }
    }
  }

  const hint = session.addressHint;
  return (
    <div className="grid max-w-xl gap-5" data-testid="statement-code-step">
      <div className="grid gap-1.5 text-[0.9375rem] leading-relaxed">
        <p>
          {session.channel === 'sms' ? (
            <Trans>
              Am trimis un cod prin SMS la{' '}
              <span data-testid="statement-address-hint" className="font-semibold wrap-anywhere">
                {hint}
              </span>
              .
            </Trans>
          ) : (
            <Trans>
              Am trimis un cod la{' '}
              <span data-testid="statement-address-hint" className="font-semibold wrap-anywhere">
                {hint}
              </span>
              .
            </Trans>
          )}
        </p>
        <p className="text-foreground/80">
          <Trans>Codul e valabil 10 minute și semnează declarația.</Trans>
        </p>
      </div>
      {resent && (
        <Notice variant="info" data-testid="statement-code-resent">
          <Trans>Am trimis un cod nou. Folosește-l pe cel mai recent.</Trans>
        </Notice>
      )}
      {refused && (
        <Notice variant="destructive" data-testid="statement-sign-refused">
          {refused}
        </Notice>
      )}
      <form className="grid gap-5" noValidate onSubmit={(event) => void sign(event)}>
        <div className="grid gap-2">
          <Label htmlFor="statement-code">
            <Trans>Codul de semnare</Trans>
          </Label>
          <CodeInput
            ref={codeInput}
            id="statement-code"
            data-testid="statement-code"
            value={code}
            onValueChange={setCode}
            length={codeLength}
            readOnly={signing}
            aria-busy={signing}
            disabled={spent}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'statement-code-error' : undefined}
          />
          {error && (
            <p
              id="statement-code-error"
              data-testid="statement-code-error"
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
          <Button
            type="submit"
            data-testid="statement-code-sign"
            className="h-12 w-full text-base"
            disabled={signing}
          >
            {signing && <LoaderCircle aria-hidden="true" className="animate-spin" />}
            {signing ? t`Se semnează…` : t`Semnează`}
          </Button>
        )}
      </form>
      {resend.failure?.sms ? (
        <SmsRefusalNotice
          refusal={resend.failure.sms}
          organizationName={participation.organizationName}
          testId="statement-resend-sms-refused"
          again
        />
      ) : (
        resend.failure && (
          <Notice variant="destructive" data-testid="statement-resend-error">
            {i18n._(resend.failure.message)}
          </Notice>
        )
      )}
      <div className="grid gap-1">
        <Button
          type="button"
          variant={spent ? 'default' : 'outline'}
          data-testid="statement-resend"
          className={cn('h-12 w-full', spent && 'text-base')}
          disabled={secondsLeft > 0 || resend.busy || signing}
          onClick={() => void requestAgain()}
        >
          {resend.busy && <LoaderCircle aria-hidden="true" className="animate-spin" />}
          {secondsLeft > 0 ? t`Poți cere altul în ${secondsLeft} s` : t`Cere un cod nou`}
        </Button>
        <Button
          type="button"
          variant="ghost"
          data-testid="statement-back"
          className="h-12 w-full"
          disabled={signing}
          onClick={onBack}
        >
          <Trans>Înapoi la declarație</Trans>
        </Button>
      </div>
    </div>
  );
}

function DoneStep({ statement }: { statement: PortalStatement }) {
  const { i18n } = useLingui();
  const signedDay = statement.signedAt ? eventDayOf(statement.signedAt, i18n.locale) : null;
  return (
    <section
      data-testid="statement-done"
      data-state={statement.state}
      className={cn(cardClass, 'grid max-w-xl gap-4 p-5 sm:p-6')}
    >
      <p className="flex items-start gap-3 text-[0.9375rem] leading-relaxed">
        <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        <span>
          {statement.state === 'in_dossier' ? (
            <Trans>Declarația ta e semnată și a intrat în dosarul cercetării.</Trans>
          ) : signedDay ? (
            <Trans>
              Ai semnat declarația pe {signedDay}. Comisia de cercetare o primește acum; nu mai ai
              nimic de făcut.
            </Trans>
          ) : (
            <Trans>Ai semnat declarația. Nu mai ai nimic de făcut.</Trans>
          )}
        </span>
      </p>
      <Button asChild variant="outline" className="h-12 w-full sm:w-fit sm:px-6">
        <Link to="/" data-testid="statement-home">
          <Trans>Înapoi la pagina principală</Trans>
        </Link>
      </Button>
    </section>
  );
}
