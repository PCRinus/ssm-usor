import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useSecondsLeft } from '@ssm-usor/spa-runtime/countdown';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Label } from '@ssm-usor/ui/components/label';
import { Notice } from '@ssm-usor/ui/components/notice';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react';
import { type FormEvent, useEffect, useId, useState } from 'react';

import {
  createPortalSigningSession,
  type SigningSessionResponse,
  type SignSessionResponse,
} from '@/api/generated/api';
import { apiErrorReason, isClientOutdatedError } from '@/api/http';
import { cardClass, Page, PageFailed, PageHeader, PageLoading } from '@/components/page';
import {
  type Participation,
  useParticipation,
} from '@/features/participation/participation-context';
import { useReloadContext } from '@/features/reload/reload-store';
import { TrainingMaterial } from '@/features/training/training-material';
import { useFormatDuration } from '@/lib/format';
import { useApiRequest } from '@/lib/request';

import { AgreementPdfButton } from './agreement-pdf-button';
import { SigningCodeStep, SigningSteps } from './signing-code-step';
import { outcomesOf, type SessionFailure, sessionFailureOf } from './signing-failures';
import { SigningItemText } from './signing-item-text';
import {
  agreementKey,
  agreementsSettledFor,
  defaultChoice,
  invalidateSigningQueries,
  type SigningItem,
  signingLimit,
  unsettledAgreement,
  useSigningItems,
} from './signing-items';
import { itemFailureMessages } from './signing-messages';
import { SmsRefusalNotice } from './sms-refusal-notice';

type Step =
  | { kind: 'choose'; choice: ReadonlySet<string> | null }
  | {
      kind: 'code';
      session: SigningSessionResponse;
      items: SigningItem[];
      sentAt: number;
      resent: boolean;
    }
  | { kind: 'result'; items: SigningItem[]; result: SignSessionResponse };

function sessionBody(items: SigningItem[]) {
  const requestIds = items.flatMap((item) => (item.kind === 'request' ? [item.request.id] : []));
  const agreementEmployeeIds = items.flatMap((item) =>
    item.kind === 'agreement' ? [item.employeeId] : []
  );
  return agreementEmployeeIds.length > 0 ? { requestIds, agreementEmployeeIds } : { requestIds };
}

const keysOf = (items: SigningItem[]) => new Set(items.map((item) => item.key));

const signedAnything = (result: SignSessionResponse) =>
  result.signed.length > 0 || result.agreements.some((agreement) => agreement.signed);

export function SigningPage({
  agreementOnly,
  recordOnly,
  agreementsOnly,
}: {
  agreementOnly?: string;
  recordOnly?: string;
  agreementsOnly?: boolean;
}) {
  const participation = useParticipation();
  const [step, setStep] = useState<Step>({ kind: 'choose', choice: null });
  const [signedBefore, setSignedBefore] = useState(false);
  useReloadContext(step.kind === 'result' ? { kind: 'other' } : { kind: 'signing', signedBefore });

  return (
    <Page testId="signing-page" className="max-w-[44rem]">
      <StepHeader step={step.kind} />
      {step.kind === 'choose' && (
        <ChooseStep
          participation={participation}
          agreementOnly={agreementOnly}
          recordOnly={recordOnly}
          agreementsOnly={agreementsOnly}
          initialChoice={step.choice}
          onSent={(session, items) =>
            setStep({ kind: 'code', session, items, sentAt: Date.now(), resent: false })
          }
        />
      )}
      {step.kind === 'code' && (
        <CodeStep
          key={step.session.sessionId}
          participation={participation}
          session={step.session}
          items={step.items}
          sentAt={step.sentAt}
          resent={step.resent}
          onResent={(session) => setStep({ ...step, session, sentAt: Date.now(), resent: true })}
          onBack={() => setStep({ kind: 'choose', choice: keysOf(step.items) })}
          onSigned={(result) => {
            if (signedAnything(result)) setSignedBefore(true);
            setStep({ kind: 'result', items: step.items, result });
          }}
        />
      )}
      {step.kind === 'result' && (
        <ResultStep
          participation={participation}
          items={step.items}
          result={step.result}
          onAgain={(unsigned) => setStep({ kind: 'choose', choice: keysOf(unsigned) })}
        />
      )}
    </Page>
  );
}

function StepHeader({ step }: { step: Step['kind'] }) {
  const { t } = useLingui();
  const steps: { kind: Step['kind']; label: string }[] = [
    { kind: 'choose', label: t`Alegi` },
    { kind: 'code', label: t`Codul` },
    { kind: 'result', label: t`Gata` },
  ];
  const current = steps.findIndex((each) => each.kind === step);
  const titles: Record<Step['kind'], string> = {
    choose: t`Ce semnezi`,
    code: t`Scrie codul`,
    result: t`Rezultatul`,
  };
  return (
    <div className="grid gap-4">
      <SigningSteps labels={steps.map((each) => each.label)} current={current} />
      <PageHeader replayCopy title={titles[step]} />
    </div>
  );
}

function startingChoice(
  items: SigningItem[],
  agreementOnly: string | undefined,
  recordOnly: string | undefined,
  agreementsOnly: boolean | undefined
) {
  if (agreementOnly !== undefined)
    return defaultChoice(items, new Set([agreementKey(agreementOnly)]));
  if (recordOnly !== undefined) {
    return defaultChoice(
      items.filter(
        (item) =>
          item.kind === 'request' &&
          item.request.slot === 'trainee' &&
          item.request.record?.id === recordOnly
      )
    );
  }
  if (agreementsOnly) {
    return defaultChoice(items.filter((item) => item.kind === 'agreement'));
  }
  return defaultChoice(items);
}

function ChooseStep({
  participation,
  agreementOnly,
  recordOnly,
  agreementsOnly,
  initialChoice,
  onSent,
}: {
  participation: Participation;
  agreementOnly?: string;
  recordOnly?: string;
  agreementsOnly?: boolean;
  // What the signer chose before, kept when they come back; items no longer listed fall out.
  initialChoice: ReadonlySet<string> | null;
  onSent: (session: SigningSessionResponse, items: SigningItem[]) => void;
}) {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const queryClient = useQueryClient();
  const { items, ownAgreement, isPending, isError, refetch } = useSigningItems(participation);
  const [choice, setChoice] = useState<ReadonlySet<string> | null>(initialChoice);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<SessionFailure | null>(null);
  const [retryUntil, setRetryUntil] = useState<number | null>(null);
  const secondsLeft = useSecondsLeft(retryUntil);

  if (isPending) return <PageLoading />;
  if (isError) return <PageFailed onRetry={refetch} />;
  if (items.length === 0) {
    return (
      <div data-testid="signing-nothing" className="grid gap-4">
        <p data-replay-copy className="text-[0.9375rem] leading-relaxed text-foreground/80">
          <Trans>Nimic nu mai așteaptă semnătura ta.</Trans>
        </p>
        <Button asChild variant="outline" className="h-12 sm:w-fit">
          <Link data-replay-copy to="/">
            <Trans>Înapoi la Acasă</Trans>
          </Link>
        </Button>
      </div>
    );
  }

  const chosen = choice ?? startingChoice(items, agreementOnly, recordOnly, agreementsOnly);
  const selected = items.filter((item) => chosen.has(item.key));
  const overLimit = selected.length > signingLimit;
  const toggle = (key: string) => {
    const next = new Set(chosen);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setChoice(next);
  };
  const agreementsSigned = agreementsSettledFor(
    participation.employeeId,
    ownAgreement,
    selected.flatMap((item) => (item.kind === 'agreement' ? [item.employeeId] : []))
  );
  const ownAgreementItem = items.find(
    (item) => item.kind === 'agreement' && item.party === 'employee'
  );
  const ownRecordsWithoutAgreement =
    ownAgreementItem !== undefined &&
    !chosen.has(ownAgreementItem.key) &&
    selected.some(
      (item) =>
        item.kind === 'request' &&
        item.request.record !== null &&
        item.request.employee.id === participation.employeeId &&
        unsettledAgreement(item.request)
    );

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || selected.length === 0 || overLimit) return;
    setSending(true);
    setFailure(null);
    try {
      const session = await createPortalSigningSession(
        participation.participantId,
        sessionBody(selected),
        apiRequest
      );
      onSent(session, selected);
    } catch (cause) {
      if (isClientOutdatedError(cause)) return;
      const next = sessionFailureOf(cause);
      setFailure(next);
      if (next.retryAfterSeconds > 0) setRetryUntil(Date.now() + next.retryAfterSeconds * 1000);
      if (apiErrorReason(cause) === 'signing_item_not_found') {
        setChoice(new Set(chosen));
        void invalidateSigningQueries(queryClient);
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="grid gap-5" noValidate onSubmit={(event) => void send(event)}>
      <p data-replay-copy className="text-[0.9375rem] leading-relaxed text-foreground/80">
        <Trans>
          Bifează ce vrei să semnezi. Îți trimitem un cod, iar codul semnează doar ce ai bifat.
        </Trans>
      </p>
      <ul className={cn(cardClass, 'divide-y overflow-hidden')} data-testid="signing-items">
        {items.map((item) => (
          <ChooseRow
            key={item.key}
            item={item}
            participation={participation}
            checked={chosen.has(item.key)}
            onToggle={() => toggle(item.key)}
            agreementsSigned={agreementsSigned}
          />
        ))}
      </ul>
      {ownRecordsWithoutAgreement && (
        <Notice variant="warning" data-testid="signing-agreement-warning">
          <Trans>
            Poți semna instruirile și fără actul adițional, dar specialistul le va vedea cu
            mențiunea „act adițional nesemnat” până îl semnezi.
          </Trans>
        </Notice>
      )}
      {overLimit && (
        <Notice variant="warning" data-testid="signing-limit">
          {t`Cu un cod semnezi cel mult ${signingLimit} de documente. Debifează ${selected.length - signingLimit}; pe celelalte le semnezi apoi cu alt cod.`}
        </Notice>
      )}
      {failure?.sms ? (
        <SmsRefusalNotice
          refusal={failure.sms}
          organizationName={participation.organizationName}
          testId="signing-sms-refused"
        />
      ) : (
        failure && (
          <Notice variant="destructive" data-testid="signing-send-error">
            <span data-replay-copy>
              {i18n._(failure.message)}
              {secondsLeft > 0 && ' '}
              {secondsLeft > 0 && t`Poți cere altul în ${secondsLeft} s.`}
            </span>
          </Notice>
        )
      )}
      <div className="grid gap-2">
        <Button
          type="submit"
          data-replay-copy
          data-testid="signing-send"
          className="h-12 w-full text-base sm:w-fit sm:px-8"
          disabled={
            sending ||
            selected.length === 0 ||
            overLimit ||
            secondsLeft > 0 ||
            Boolean(failure?.sms)
          }
          aria-describedby={overLimit ? 'signing-limit' : undefined}
        >
          {sending && <LoaderCircle aria-hidden="true" className="animate-spin" />}
          {sending ? t`Se trimite…` : t`Trimite codul`}
        </Button>
        <p className="text-sm text-muted-foreground" data-testid="signing-selected-count">
          {selected.length === 0
            ? t`Nu ai bifat nimic.`
            : t`Ai bifat ${selected.length} din ${items.length}.`}
        </p>
      </div>
    </form>
  );
}

function ChooseRow({
  item,
  participation,
  checked,
  onToggle,
  agreementsSigned,
}: {
  item: SigningItem;
  participation: Participation;
  checked: boolean;
  onToggle: () => void;
  agreementsSigned: ReadonlySet<string>;
}) {
  const { t } = useLingui();
  const formatDuration = useFormatDuration();
  const id = useId();
  const record = item.kind === 'request' ? item.request.record : null;
  return (
    <li data-testid="signing-item" data-kind={item.kind} className="grid gap-2 px-4 py-3.5 sm:px-5">
      <div className="flex items-start gap-3.5">
        <Checkbox
          id={id}
          data-testid="signing-item-check"
          checked={checked}
          onCheckedChange={onToggle}
          className="mt-0.5 size-6 rounded-md [&_svg]:size-4.5"
        />
        <Label htmlFor={id} className="block min-w-0 flex-1 cursor-pointer font-normal">
          <SigningItemText
            item={item}
            ownEmployeeId={participation.employeeId}
            agreementsSigned={agreementsSigned}
          />
        </Label>
      </div>
      <div className="grid gap-1.5 pl-9.5">
        {record && (
          <>
            <p className="text-[0.8125rem] text-muted-foreground">
              {record.trainer.jobTitle
                ? t`${formatDuration(record.durationMinutes)}. Instructor ${record.trainer.name}, ${record.trainer.jobTitle}.`
                : t`${formatDuration(record.durationMinutes)}. Instructor ${record.trainer.name}.`}
            </p>
            <TrainingMaterial text={record.material} />
          </>
        )}
        {item.kind === 'agreement' && (
          <AgreementPdfButton
            participation={participation}
            employeeId={item.employeeId}
            signedAt={item.party === 'employer' ? item.employeeSignedAt : null}
          />
        )}
      </div>
    </li>
  );
}

function CodeStep({
  participation,
  session,
  items,
  sentAt,
  resent,
  onResent,
  onBack,
  onSigned,
}: {
  participation: Participation;
  session: SigningSessionResponse;
  items: SigningItem[];
  sentAt: number;
  resent: boolean;
  onResent: (session: SigningSessionResponse) => void;
  onBack: () => void;
  onSigned: (result: SignSessionResponse) => void;
}) {
  const { t } = useLingui();
  const count = items.length;
  return (
    <SigningCodeStep
      participation={participation}
      session={session}
      body={sessionBody(items)}
      sentAt={sentAt}
      resent={resent}
      summary={
        <>
          <p className="text-foreground/80">
            {t({
              message: plural(count, {
                one: 'Codul e valabil 10 minute și semnează documentul ales.',
                few: 'Codul e valabil 10 minute și semnează cele # documente alese.',
                other: 'Codul e valabil 10 minute și semnează cele # de documente alese.',
              }),
            })}
          </p>
          <details data-testid="signing-code-items" className="group text-sm">
            <summary
              data-replay-copy
              className="flex min-h-11 cursor-pointer items-center font-medium"
            >
              <Trans>Ce semnează codul</Trans>
            </summary>
            <ul className={cn(cardClass, 'divide-y overflow-hidden')}>
              {items.map((item) => (
                <li key={item.key} className="px-4 py-3 sm:px-5">
                  <SigningItemText
                    item={item}
                    ownEmployeeId={participation.employeeId}
                    warnings={false}
                  />
                </li>
              ))}
            </ul>
          </details>
        </>
      }
      signingNote={<Trans>Fiecare document se semnează pe rând; poate dura câteva secunde.</Trans>}
      backLabel={<Trans>Schimbă ce semnezi</Trans>}
      onResent={onResent}
      onBack={onBack}
      onSigned={(result) => {
        onSigned(result);
        return null;
      }}
    />
  );
}

function oneSignedMessage(item: SigningItem, ownEmployeeId: string | null): MessageDescriptor {
  if (item.kind === 'agreement') {
    return item.party === 'employee'
      ? msg`Ai semnat actul adițional. Specialistul îl vede semnat de tine.`
      : msg`Ai semnat actul adițional ca angajator.`;
  }
  const own = item.request.employee.id === ownEmployeeId;
  if (item.request.kind === 'test_sheet') {
    return own ? msg`Ai semnat fișa de test.` : msg`Ai semnat fișa de test a lucrătorului.`;
  }
  return own
    ? msg`Ai semnat instruirea. Semnătura e pe fișa ta.`
    : msg`Ai semnat instruirea. Semnătura e pe fișa lucrătorului.`;
}

function ResultStep({
  participation,
  items,
  result,
  onAgain,
}: {
  participation: Participation;
  items: SigningItem[];
  result: SignSessionResponse;
  onAgain: (unsigned: SigningItem[]) => void;
}) {
  const { t, i18n } = useLingui();
  const queryClient = useQueryClient();
  const outcomes = outcomesOf(items, result);
  const signedOutcomes = outcomes.filter((outcome) => outcome.signed);
  const signed = signedOutcomes.length;
  const failed = outcomes.length - signed;

  useEffect(() => {
    void invalidateSigningQueries(queryClient);
  }, [queryClient]);

  return (
    <div className="grid gap-5" data-testid="signing-result">
      {failed === 0 ? (
        <Notice variant="success" data-testid="signing-result-summary" data-outcome="signed">
          {signed === 1
            ? i18n._(oneSignedMessage(signedOutcomes[0]!.item, participation.employeeId))
            : t({
                message: plural(signed, {
                  one: 'Ai semnat documentul.',
                  few: 'Ai semnat cele # documente.',
                  other: 'Ai semnat cele # de documente.',
                }),
              })}
        </Notice>
      ) : (
        <Notice
          variant={signed === 0 ? 'destructive' : 'warning'}
          data-testid="signing-result-summary"
          data-outcome={signed === 0 ? 'failed' : 'partial'}
        >
          {signed === 0
            ? t`Nu s-a semnat nimic. Vezi mai jos de ce.`
            : t`S-au semnat ${signed} din ${outcomes.length}. Vezi mai jos ce a rămas nesemnat și de ce.`}
        </Notice>
      )}
      <ul className={cn(cardClass, 'divide-y overflow-hidden')}>
        {outcomes.map(({ item, signed: isSigned, reason }) => (
          <li
            key={item.key}
            data-testid="signing-outcome"
            data-signed={isSigned}
            className="flex items-start gap-3 px-4 py-3.5 sm:px-5"
          >
            {isSigned ? (
              <CircleCheck
                aria-label={t`Semnat`}
                className="mt-0.5 size-5 shrink-0 text-success-foreground"
              />
            ) : (
              <CircleAlert
                aria-label={t`Nesemnat`}
                className="mt-0.5 size-5 shrink-0 text-destructive"
              />
            )}
            <span className="grid min-w-0 gap-1">
              <SigningItemText
                item={item}
                ownEmployeeId={participation.employeeId}
                warnings={false}
                signed={isSigned}
              />
              {!isSigned && (
                <span data-testid="signing-outcome-reason" className="text-sm text-destructive">
                  {i18n._(reason ?? itemFailureMessages.signing_failed)}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      <div className="grid gap-2 sm:flex">
        <Button asChild className="h-12 text-base sm:px-6">
          <Link data-replay-copy to="/" data-testid="signing-home">
            <Trans>Înapoi la Acasă</Trans>
          </Link>
        </Button>
        {failed > 0 ? (
          <Button
            type="button"
            variant="outline"
            data-replay-copy
            data-testid="signing-again"
            className="h-12"
            onClick={() =>
              onAgain(outcomes.filter((outcome) => !outcome.signed).map(({ item }) => item))
            }
          >
            <Trans>Încearcă din nou</Trans>
          </Button>
        ) : (
          participation.employeeId !== null && (
            <Button asChild variant="outline" className="h-12">
              <Link to="/instruiri" data-replay-copy data-testid="signing-trainings">
                <Trans>Vezi instruirile</Trans>
              </Link>
            </Button>
          )
        )}
      </div>
    </div>
  );
}
